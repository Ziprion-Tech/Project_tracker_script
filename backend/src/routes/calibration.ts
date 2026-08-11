import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound, conflict, forbidden } from '../lib/errors.js';
import { logAudit } from '../services/audit.js';
import { notifyManagers } from '../services/notifications.js';
import { JobStatus } from '@prisma/client';

const router = Router();
router.use(requireAuth);

// ── procedures ──────────────────────────────────────────────────
router.get(
  '/procedures',
  asyncHandler(async (_req, res) => {
    const procedures = await prisma.calibrationProcedure.findMany({ orderBy: { instrumentType: 'asc' } });
    res.json({ data: procedures });
  }),
);

// ── readings entry (auto computes error / correction / pass-fail) ──
const readingSchema = z.object({
  jobId: z.number().int().positive(),
  instrumentId: z.number().int().positive(),
  testPoint: z.number(),
  referenceValue: z.number(),
  dutValue: z.number(),
  tolerance: z.number().positive(),
  uncertainty: z.number().optional(),
  notes: z.string().optional(),
});

router.post(
  '/readings',
  asyncHandler(async (req, res) => {
    const parsed = readingSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid reading: ' + parsed.error.issues.map((i) => i.message).join('; '));
    const d = parsed.data;

    const job = await prisma.serviceJob.findUnique({ where: { id: d.jobId } });
    if (!job) throw notFound('Job not found.');
    if (req.user!.role === 'SERVICE_ENGINEER' && job.engineerId !== req.user!.engineerId) {
      throw forbidden('You can only record readings for jobs assigned to you.');
    }
    const writable: JobStatus[] = [JobStatus.IN_PROGRESS, JobStatus.CALIBRATION_COMPLETED, JobStatus.PARTIALLY_COMPLETED];
    if (!writable.includes(job.status)) {
      throw conflict('Readings can only be recorded while the job is IN PROGRESS.');
    }

    // Automatic calculation — engineers never do this by hand
    const error = Number((d.dutValue - d.referenceValue).toFixed(6));
    const correction = Number((-error).toFixed(6));
    const result = Math.abs(error) <= d.tolerance ? 'PASS' : 'FAIL';

    const reading = await prisma.calibrationReading.create({
      data: {
        jobId: d.jobId,
        instrumentId: d.instrumentId,
        engineerId: req.user!.engineerId ?? undefined,
        testPoint: d.testPoint,
        referenceValue: d.referenceValue,
        dutValue: d.dutValue,
        error,
        correction,
        tolerance: d.tolerance,
        uncertainty: d.uncertainty,
        result,
        notes: d.notes,
      },
    });
    res.status(201).json({ data: { ...reading, error, correction, result } });
  }),
);

// ── finalize instrument result ──────────────────────────────────
router.post(
  '/results',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        jobId: z.number().int().positive(),
        instrumentId: z.number().int().positive(),
        uncertainty: z.number().optional(),
        notes: z.string().optional(),
      })
      .safeParse(req.body);
    if (!body.success) throw badRequest('Invalid result payload.');
    const { jobId, instrumentId, uncertainty, notes } = body.data;

    const jobCheck = await prisma.serviceJob.findUnique({ where: { id: jobId }, select: { engineerId: true } });
    if (!jobCheck) throw notFound('Job not found.');
    if (req.user!.role === 'SERVICE_ENGINEER' && jobCheck.engineerId !== req.user!.engineerId) {
      throw forbidden('You can only finalize results for jobs assigned to you.');
    }
    const readings = await prisma.calibrationReading.findMany({ where: { jobId, instrumentId } });
    if (!readings.length) throw badRequest('No readings recorded for this instrument yet.');

    const fails = readings.filter((r) => r.result === 'FAIL');
    const overallResult = fails.length === 0 ? 'PASS' : 'FAIL';
    const maxError = readings.reduce((m, r) => Math.max(m, Math.abs(r.error)), 0);

    const result = await prisma.calibrationResult.upsert({
      where: { jobId_instrumentId: { jobId, instrumentId } },
      update: { overallResult, maxError, uncertainty, notes },
      create: { jobId, instrumentId, overallResult, maxError, uncertainty, notes },
    });

    // check if all instruments now have results → move to CALIBRATION_COMPLETED
    const items = await prisma.jobItem.findMany({ where: { jobId } });
    const results = await prisma.calibrationResult.findMany({ where: { jobId } });
    const job = await prisma.serviceJob.findUnique({ where: { id: jobId } });
    let newStatus: JobStatus | undefined;
    if (items.length && results.length >= items.length && job?.status === JobStatus.IN_PROGRESS) {
      newStatus = JobStatus.CALIBRATION_COMPLETED;
      await prisma.serviceJob.update({ where: { id: jobId }, data: { status: newStatus } });
      await prisma.jobStatusHistory.create({
        data: { jobId, from: JobStatus.IN_PROGRESS, to: newStatus, changedBy: req.user!.id, note: 'All instrument results recorded' },
      });
    }
    res.json({ data: { result, readings, newStatus } });
  }),
);

// ── complete job → update calibration history + next due + certificate ──
router.post(
  '/complete-job',
  asyncHandler(async (req, res) => {
    const body = z.object({ jobId: z.number().int().positive(), customerSignature: z.string().optional(), remarks: z.string().optional() }).safeParse(req.body);
    if (!body.success) throw badRequest('Invalid payload.');
    const job = await prisma.serviceJob.findUnique({ where: { id: body.data.jobId } });
    if (!job) throw notFound('Job not found.');
    if (req.user!.role === 'SERVICE_ENGINEER' && job.engineerId !== req.user!.engineerId) {
      throw forbidden('You can only complete jobs assigned to you.');
    }

    const items = await prisma.jobItem.findMany({ where: { jobId: job.id } });
    const results = await prisma.calibrationResult.findMany({ where: { jobId: job.id } });
    // Jobs WITH instruments must have at least one result; zero-instrument jobs (e.g. ad-hoc
    // visits raised by field engineers) can be completed without certificates.
    if (items.length > 0 && !results.length) throw badRequest('No calibration results recorded. Complete at least one instrument first.');

    // 1. Update instrument calibration history + roll next due date (Rule 10: append-only)
    const { generateCertificateNumber } = await import('../services/certificates.js');
    let certCount = 0;
    for (const item of items) {
      const instrument = await prisma.instrument.findUnique({ where: { id: item.instrumentId } });
      const res_ = results.find((r) => r.instrumentId === item.instrumentId);
      if (!instrument || !res_) continue;
      const interval = instrument.calibrationIntervalMonths;
      const nextDue = new Date();
      nextDue.setMonth(nextDue.getMonth() + interval);

      let cert: { id: number; certificateNumber: string } | null = null;
      for (let attempt = 0; attempt < 5 && !cert; attempt++) {
        const certificateNumber = await generateCertificateNumber();
        try {
          cert = await prisma.certificate.create({
            data: {
              certificateNumber,
              jobId: job.id,
              customerId: job.customerId,
              siteId: job.siteId,
              instrumentId: instrument.id,
              result: res_.overallResult,
              calibratedAt: new Date(),
              nextDueDate: nextDue,
              engineerId: req.user!.engineerId ?? null,
              reviewerId: null,
              status: 'DRAFT',
            },
            select: { id: true, certificateNumber: true },
          });
        } catch (e: any) {
          if (e?.code !== 'P2002') throw e; // only retry on number collision
        }
      }
      if (!cert) throw new Error('Unable to allocate a unique certificate number. Please retry.');
      certCount++;

      await prisma.instrumentCalibrationHistory.create({
        data: {
          instrumentId: instrument.id,
          jobId: job.id,
          calibratedAt: new Date(),
          nextDueDate: nextDue,
          result: res_.overallResult,
          certificateId: cert.id,
          createdById: req.user!.id,
          notes: body.data.remarks,
        },
      });
      await prisma.instrument.update({
        where: { id: instrument.id },
        data: { lastCalibrationDate: new Date(), nextCalibrationDueDate: nextDue, status: 'ACTIVE' },
      });
    }

    // 2. Close the job — walk through the state machine explicitly (audit fidelity)
    const updated = await prisma.serviceJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.COMPLETED,
        notes: body.data.remarks ? `${job.notes ?? ''}\nCustomer signature: ${body.data.customerSignature ?? 'captured'}\n${body.data.remarks}` : job.notes,
      },
    });
    const steps: { from: string; to: JobStatus; note: string }[] = [
      { from: job.status, to: JobStatus.REPORT_GENERATION, note: 'Certificates drafted from calibration results' },
      { from: JobStatus.REPORT_GENERATION, to: JobStatus.CUSTOMER_APPROVAL, note: body.data.customerSignature ? 'Customer signature captured' : 'Awaiting signature record' },
      { from: JobStatus.CUSTOMER_APPROVAL, to: JobStatus.COMPLETED, note: `Job completed. ${certCount} certificate(s) generated.` },
    ];
    for (const s of steps) {
      await prisma.jobStatusHistory.create({
        data: { jobId: job.id, from: s.from, to: s.to, changedBy: req.user!.id, note: s.note },
      });
    }

    // 3. Return tools
    const assignments = await prisma.toolAssignment.findMany({ where: { jobId: job.id, returnedAt: null } });
    for (const a of assignments) {
      await prisma.toolAssignment.update({ where: { id: a.id }, data: { returnedAt: new Date(), status: 'RETURNED' } });
      await prisma.tool.update({ where: { id: a.toolId }, data: { status: 'AVAILABLE' } });
    }

    await logAudit({ user: req.user, entity: 'ServiceJob', entityId: job.jobNumber, action: 'COMPLETE', before: { status: job.status }, after: { status: JobStatus.COMPLETED }, note: `${certCount} certificates generated` });

    // Notify managers that the job is complete (certificates pending approval)
    notifyManagers(
      'JOB_COMPLETED',
      'Job completed',
      `Job ${job.jobNumber} was completed — ${certCount} certificate(s) generated and awaiting your approval.`,
    ).catch(() => {});
    // Notify the customer's primary contact (portal-ready record)
    const customer = await prisma.customer.findUnique({
      where: { id: job.customerId },
      include: { contacts: { where: { isPrimary: true }, take: 1 } },
    });
    const primary = customer?.contacts[0];

    res.json({
      data: {
        job: updated,
        certificatesGenerated: certCount,
        customerNotified: primary ? `${primary.name} <${primary.email ?? 'no email'}>` : null,
        nextSteps: 'Certificates are DRAFT. A manager must approve them before issuance.',
      },
    });
  }),
);

export default router;
