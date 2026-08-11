import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound, conflict, forbidden } from '../lib/errors.js';
import { logAudit } from '../services/audit.js';
import { canTransition } from '../services/scheduling.js';
import { notify, notifyManagers } from '../services/notifications.js';
import { JobType, JobStatus, Role, Prisma } from '@prisma/client';

const router = Router();
router.use(requireAuth);

const jobSchema = z.object({
  customerId: z.number().int().positive(),
  siteId: z.number().int().positive(),
  jobType: z.nativeEnum(JobType),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).default('NORMAL'),
  slaHours: z.number().int().positive().optional(),
  requestedDate: z.coerce.date().optional(),
  scheduledDate: z.coerce.date().optional(),
  startTime: z.coerce.date().optional(),
  endTime: z.coerce.date().optional(),
  requiredSkills: z.array(z.string()).default([]),
  requiredToolTypes: z.array(z.string()).default([]),
  instrumentIds: z.array(z.number().int().positive()).default([]),
  notes: z.string().optional(),
});

const jobInclude = {
  customer: { select: { companyName: true } },
  site: { select: { name: true, address: true } },
  engineer: { select: { id: true, name: true } },
  items: { include: { instrument: true } },
  toolAssignments: { include: { tool: { include: { toolType: true } } }, where: { returnedAt: null } },
  _count: { select: { readings: true, certificates: true } },
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const status = String(req.query.status || '');
    const customerId = Number(req.query.customerId) || undefined;
    const engineerId = Number(req.query.engineerId) || undefined;
    const search = String(req.query.search || '');
    const from = req.query.from ? new Date(String(req.query.from)) : undefined;
    const to = req.query.to ? new Date(String(req.query.to)) : undefined;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 20);

    const where: Prisma.ServiceJobWhereInput = {};
    if (status) where.status = status as JobStatus;
    if (customerId) where.customerId = customerId;
    if (engineerId) where.engineerId = engineerId;
    if (search) where.jobNumber = { contains: search };
    if (from || to) {
      where.scheduledDate = {};
      if (from) where.scheduledDate.gte = from;
      if (to) where.scheduledDate.lte = to;
    }
    // Engineers see jobs assigned to them OR jobs they raised (invisible-work gap fix)
    if (req.user!.role === Role.SERVICE_ENGINEER) {
      where.OR = [{ engineerId: req.user!.engineerId ?? -1 }, { raisedById: req.user!.id }];
    }

    const [total, jobs] = await Promise.all([
      prisma.serviceJob.count({ where }),
      prisma.serviceJob.findMany({
        where,
        include: jobInclude,
        orderBy: { scheduledDate: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({ data: jobs, total, page, pageSize });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const job = await prisma.serviceJob.findUnique({
      where: { id: Number(req.params.id) },
      include: {
        ...jobInclude,
        statusHistory: { orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true } } } },
        readings: { orderBy: { testPoint: 'asc' } },
        results: true,
      },
    });
    if (!job) throw notFound('Job not found.');
    // Engineers may view jobs assigned to them OR jobs they raised (RBAC)
    if (req.user!.role === Role.SERVICE_ENGINEER && job.engineerId !== req.user!.engineerId && job.raisedById !== req.user!.id) {
      throw forbidden('You can only view jobs assigned to you or jobs you raised.');
    }
    res.json({ data: job });
  }),
);

// Engineers may raise jobs for a specific site (extra/ad-hoc work); managers schedule them.
router.post(
  '/',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER, Role.SERVICE_ENGINEER),
  asyncHandler(async (req, res) => {
    const parsed = jobSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid job data: ' + parsed.error.issues.map((i) => i.message).join('; '));
    const { instrumentIds, ...data } = parsed.data;

    // Validate that the site actually belongs to the given customer
    const site = await prisma.site.findUnique({ where: { id: data.siteId }, select: { customerId: true, name: true } });
    if (!site) throw notFound('Site not found.');
    if (site.customerId !== data.customerId) {
      throw badRequest(`Site ${site.name} does not belong to the selected customer.`);
    }

    const isEngineer = req.user!.role === Role.SERVICE_ENGINEER;
    // Engineers may only raise NORMAL-priority jobs; manager-level fields are ignored
    const createData: Record<string, unknown> = {
      ...data,
      priority: isEngineer ? 'NORMAL' : data.priority,
      requiredSkills: JSON.stringify(isEngineer ? [] : data.requiredSkills),
      requiredToolTypes: JSON.stringify(isEngineer ? [] : data.requiredToolTypes),
      slaHours: isEngineer ? undefined : data.slaHours,
      status: JobStatus.NEW,
      jobNumber: '',
      raisedById: isEngineer ? req.user!.id : undefined,
    };

    // Race-safe unique job number: derive from the max existing number, retry on collision
    const year = new Date().getFullYear();
    let job: any = null;
    for (let attempt = 0; attempt < 5 && !job; attempt++) {
      const latest = await prisma.serviceJob.findFirst({
        where: { jobNumber: { startsWith: `JOB-${year}-` } },
        orderBy: { jobNumber: 'desc' },
        select: { jobNumber: true },
      });
      const seq = latest ? Number(latest.jobNumber.split('-').pop()) + 1 : 1;
      createData.jobNumber = `JOB-${year}-${String(seq).padStart(4, '0')}`;
      try {
        job = await prisma.serviceJob.create({
          data: {
            ...(createData as any),
            items: instrumentIds.length ? { create: instrumentIds.map((instrumentId) => ({ instrumentId })) } : undefined,
          },
          include: jobInclude,
        });
      } catch (e: any) {
        if (e?.code !== 'P2002') throw e; // only retry on number collision
      }
    }
    if (!job) throw new Error('Unable to allocate a unique job number. Please retry.');
    await prisma.jobStatusHistory.create({
      data: { jobId: job.id, to: JobStatus.NEW, changedBy: req.user!.id, note: isEngineer ? 'Job raised by field engineer' : 'Job created' },
    });
    await logAudit({ user: req.user, entity: 'ServiceJob', entityId: job.jobNumber, action: 'CREATE', after: data });
    notifyManagers('JOB_CREATED', 'New job created', `Job ${job.jobNumber} (${job.jobType}) created for ${site.name} by ${req.user!.name}.`).catch(() => {});
    res.status(201).json({ data: job });
  }),
);

// ── state machine transition ────────────────────────────────────
router.post(
  '/:id/transition',
  asyncHandler(async (req, res) => {
    const body = z.object({ to: z.nativeEnum(JobStatus), note: z.string().optional() }).safeParse(req.body);
    if (!body.success) throw badRequest('Invalid transition payload.');
    const job = await prisma.serviceJob.findUnique({ where: { id: Number(req.params.id) } });
    if (!job) throw notFound('Job not found.');
    // Engineers may only advance THEIR OWN jobs (RBAC)
    if (req.user!.role === Role.SERVICE_ENGINEER && job.engineerId !== req.user!.engineerId) {
      throw forbidden('You can only update jobs assigned to you.');
    }
    if (req.user!.role === Role.SERVICE_ENGINEER && ['CANCELLED', 'ON_HOLD', 'FAILED', 'RESCHEDULED'].includes(body.data.to)) {
      throw forbidden('Engineers cannot cancel, hold or fail jobs — contact your manager.');
    }
    if (!canTransition(job.status, body.data.to)) {
      throw conflict(`Cannot move job ${job.jobNumber} from ${job.status} to ${body.data.to}.`);
    }
    const before = job.status;
    const updated = await prisma.serviceJob.update({
      where: { id: job.id },
      data: { status: body.data.to },
      include: jobInclude,
    });
    await prisma.jobStatusHistory.create({
      data: { jobId: job.id, from: before, to: body.data.to, changedBy: req.user!.id, note: body.data.note },
    });
    await logAudit({ user: req.user, entity: 'ServiceJob', entityId: job.jobNumber, action: 'STATUS_CHANGE', before, after: body.data.to });
    // Notify the engineer who owns the job (not the actor who changed it)
    if (updated.engineerId) {
      const eng = await prisma.engineer.findUnique({ where: { id: updated.engineerId }, select: { userId: true } });
      if (eng?.userId) {
        notify({ userId: eng.userId, type: 'JOB_STATUS', title: `Job ${job.jobNumber} moved to ${body.data.to}`, message: `Status changed from ${before} to ${body.data.to}.` }).catch(() => {});
      }
    }
    res.json({ data: updated });
  }),
);

// ── assign engineer (auto or manual override — override logged) ──
router.post(
  '/:id/assign-engineer',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const body = z.object({ engineerId: z.number().int().positive(), note: z.string().optional() }).safeParse(req.body);
    if (!body.success) throw badRequest('engineerId is required.');
    const job = await prisma.serviceJob.findUnique({ where: { id: Number(req.params.id) }, include: { site: { select: { name: true } } } });
    if (!job) throw notFound('Job not found.');

    const engineer = await prisma.engineer.findUnique({
      where: { id: body.data.engineerId },
      include: { skills: { include: { skill: true } } },
    });
    if (!engineer) throw notFound('Engineer not found.');

    const requiredSkills = JSON.parse(job.requiredSkills || '[]') as string[];
    if (requiredSkills.length) {
      const missing = requiredSkills.filter((s) => !engineer.skills.some((sk) => sk.skill.name === s && sk.level !== 'BEGINNER'));
      if (missing.length) {
        throw conflict(`Engineer ${engineer.name} does not have the required skill(s): ${missing.join(', ')}. (Rule 2)`);
      }
    }

    // overlap check (Rule 5) — inspect ALL non-terminal jobs (any status that occupies
    // the engineer's time, including NEW/PENDING_REVIEW jobs that were already assigned)
    const start = job.startTime ?? job.scheduledDate ?? new Date();
    const end = job.endTime ?? new Date(start.getTime() + 2 * 3600000);
    const otherJobs = await prisma.serviceJob.findMany({
      where: {
        engineerId: engineer.id,
        status: { notIn: ['CANCELLED', 'COMPLETED', 'INVOICED', 'FAILED'] },
        id: { not: job.id },
      },
      select: { jobNumber: true, startTime: true, scheduledDate: true, endTime: true },
    });
    for (const other of otherJobs) {
      const oStart = other.startTime ?? other.scheduledDate ?? new Date();
      const oEnd = other.endTime ?? new Date(oStart.getTime() + 2 * 3600000);
      if (start < oEnd && oStart < end) {
        throw conflict(`Engineer ${engineer.name} already has ${other.jobNumber} in an overlapping time window. (Rule 5)`);
      }
    }

    // Advance the workflow whenever the job has an engineer, regardless of where it entered
    // the pipeline (NEW / PENDING_REVIEW / READY_FOR_SCHEDULING / SCHEDULED all → ENGINEER_ASSIGNED)
    const advanceFrom: JobStatus[] = [JobStatus.NEW, JobStatus.PENDING_REVIEW, JobStatus.READY_FOR_SCHEDULING, JobStatus.SCHEDULED];
    const newStatus = advanceFrom.includes(job.status) ? JobStatus.ENGINEER_ASSIGNED : job.status;
    const wasManual = req.body.note !== 'auto';
    const updated = await prisma.serviceJob.update({
      where: { id: job.id },
      data: { engineerId: engineer.id, status: newStatus },
      include: jobInclude,
    });
    await prisma.jobStatusHistory.create({
      data: { jobId: job.id, from: job.status, to: updated.status, changedBy: req.user!.id, note: `Engineer assigned: ${engineer.name}` },
    });
    await logAudit({
      user: req.user, entity: 'ServiceJob', entityId: job.jobNumber,
      action: wasManual ? 'OVERRIDE_ASSIGN_ENGINEER' : 'ASSIGN_ENGINEER',
      before: { engineerId: job.engineerId }, after: { engineerId: engineer.id }, note: body.data.note,
    });

    // notify engineer
    if (engineer.userId) {
      notify({
        userId: engineer.userId,
        type: 'JOB_ASSIGNED',
        title: 'New calibration job assigned',
        message: `Job ${job.jobNumber} (${job.jobType}) scheduled for ${job.site?.name ?? ''}.`,
      }).catch(() => {});
    }
    res.json({ data: updated });
  }),
);

// ── assign tools ────────────────────────────────────────────────
router.post(
  '/:id/assign-tools',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const body = z.object({ toolIds: z.array(z.number().int().positive()).min(1), note: z.string().optional() }).safeParse(req.body);
    if (!body.success) throw badRequest('toolIds are required.');
    const job = await prisma.serviceJob.findUnique({ where: { id: Number(req.params.id) } });
    if (!job) throw notFound('Job not found.');

    const tools = await prisma.tool.findMany({ where: { id: { in: body.data.toolIds } } });
    for (const t of tools) {
      if (t.calibrationDueDate && t.calibrationDueDate <= new Date()) {
        throw conflict(`Unable to assign ${t.model || t.toolId}: its calibration certificate expired on ${t.calibrationDueDate.toISOString().slice(0, 10)}. (Rule 3)`);
      }
      if (t.status !== 'AVAILABLE') {
        throw conflict(`${t.model || t.toolId} is not available (status: ${t.status}).`);
      }
      const open = await prisma.toolAssignment.findFirst({ where: { toolId: t.id, returnedAt: null } });
      if (open) throw conflict(`${t.model || t.toolId} is already assigned to job #${open.jobId}. (Rule 4)`);
    }

    for (const toolId of body.data.toolIds) {
      await prisma.toolAssignment.create({ data: { toolId, jobId: job.id } });
      await prisma.tool.update({ where: { id: toolId }, data: { status: 'ASSIGNED' } });
    }
    const hasEngineer = job.engineerId != null;
    const advanceFromTools: JobStatus[] = [JobStatus.NEW, JobStatus.PENDING_REVIEW, JobStatus.READY_FOR_SCHEDULING, JobStatus.SCHEDULED, JobStatus.ENGINEER_ASSIGNED];
    let newStatus = job.status;
    if (advanceFromTools.includes(job.status)) newStatus = hasEngineer ? JobStatus.TOOLS_ASSIGNED : JobStatus.ENGINEER_ASSIGNED;
    const updated = await prisma.serviceJob.update({
      where: { id: job.id },
      data: { status: newStatus },
      include: jobInclude,
    });
    await logAudit({ user: req.user, entity: 'ServiceJob', entityId: job.jobNumber, action: 'ASSIGN_TOOLS', after: { toolIds: body.data.toolIds } });
    res.json({ data: updated });
  }),
);

// ── add an extra (field-found) instrument to a job ──────────────
// Engineers on-site often find additional instruments not on the job list that also need
// calibration. This creates the instrument (linked to the job's site/customer), marks it
// FIELD_ADDED, and attaches it to the job so readings/results/certificates work as usual.
const addInstrumentSchema = z.object({
  instrumentType: z.string().min(2),
  manufacturer: z.string().optional(),
  model: z.string().optional(),
  serialNumber: z.string().optional(),
  rangeMin: z.number().optional(),
  rangeMax: z.number().optional(),
  unit: z.string().optional(),
  accuracy: z.string().optional(),
  calibrationIntervalMonths: z.number().int().min(1).max(60).default(12),
  calibrationProcedure: z.string().optional(),
});

router.post(
  '/:id/instruments',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER, Role.SERVICE_ENGINEER),
  asyncHandler(async (req, res) => {
    const parsed = addInstrumentSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid instrument data: ' + parsed.error.issues.map((i) => i.message).join('; '));
    const job = await prisma.serviceJob.findUnique({ where: { id: Number(req.params.id) } });
    if (!job) throw notFound('Job not found.');
    // Engineers may only add instruments to their own assigned job (RBAC)
    if (req.user!.role === Role.SERVICE_ENGINEER && job.engineerId !== req.user!.engineerId) {
      throw forbidden('You can only add instruments to jobs assigned to you.');
    }
    if (['CANCELLED', 'COMPLETED', 'INVOICED', 'FAILED'].includes(job.status)) {
      throw conflict(`Cannot add instruments to a ${job.status} job.`);
    }

    const d = parsed.data;
    const prefix = d.instrumentType.slice(0, 4).toUpperCase();
    // Race-safe unique instrument ID within this type prefix
    let instrument: any = null;
    for (let attempt = 0; attempt < 5 && !instrument; attempt++) {
      const latest = await prisma.instrument.findFirst({
        where: { instrumentId: { startsWith: prefix + '-' } },
        orderBy: { instrumentId: 'desc' },
        select: { instrumentId: true },
      });
      const seq = latest ? Number(latest.instrumentId.split('-').pop()) + 1 : 1;
      try {
        instrument = await prisma.instrument.create({
          data: {
            instrumentId: `${prefix}-${String(seq).padStart(3, '0')}`,
            customerId: job.customerId,
            siteId: job.siteId,
            origin: 'FIELD_ADDED',
            ...d,
          },
        });
      } catch (e: any) {
        if (e?.code !== 'P2002') throw e; // only retry on ID collision
      }
    }
    if (!instrument) throw new Error('Unable to allocate a unique instrument ID. Please retry.');

    // Attach to the job (unique [jobId, instrumentId] prevents duplicates)
    await prisma.jobItem.create({ data: { jobId: job.id, instrumentId: instrument.id } });
    await prisma.jobStatusHistory.create({
      data: { jobId: job.id, to: job.status, changedBy: req.user!.id, note: `Field-added instrument ${instrument.instrumentId} (${d.instrumentType})` },
    });
    await logAudit({
      user: req.user, entity: 'Instrument', entityId: instrument.instrumentId, action: 'FIELD_ADD',
      after: { ...d, jobNumber: job.jobNumber }, note: `Extra instrument added to job ${job.jobNumber}`,
    });

    const updated = await prisma.serviceJob.findUnique({
      where: { id: job.id },
      include: {
        ...jobInclude,
        results: true,
        readings: { orderBy: { testPoint: 'asc' } },
      },
    });
    res.status(201).json({ data: { job: updated, instrument } });
  }),
);

export default router;
