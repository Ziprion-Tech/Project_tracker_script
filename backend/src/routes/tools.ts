import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound } from '../lib/errors.js';
import { logAudit } from '../services/audit.js';
import { addMonths, daysUntil, fmtDate } from '../lib/dates.js';
import { ToolStatus, Role } from '@prisma/client';

const router = Router();
router.use(requireAuth);

const toolSchema = z.object({
  toolTypeName: z.string().min(2),
  manufacturer: z.string().optional(),
  model: z.string().optional(),
  serialNumber: z.string().optional(),
  rangeMin: z.number().optional(),
  rangeMax: z.number().optional(),
  unit: z.string().optional(),
  accuracy: z.string().optional(),
  location: z.string().optional(),
  status: z.nativeEnum(ToolStatus).default(ToolStatus.AVAILABLE),
  calibrationDate: z.coerce.date().optional(),
  calibrationDueDate: z.coerce.date().optional(),
  notes: z.string().optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '');
    const status = String(req.query.status || '');
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (search) where.OR = [{ model: { contains: search } }, { toolId: { contains: search } }, { serialNumber: { contains: search } }];
    const tools = await prisma.tool.findMany({
      where,
      include: { toolType: true, assignments: { where: { returnedAt: null }, include: { job: { select: { jobNumber: true } } } } },
      orderBy: [{ calibrationDueDate: 'asc' }],
    });
    const enriched = tools.map((t) => {
      const days = daysUntil(t.calibrationDueDate);
      return {
        ...t,
        calValidity: !t.calibrationDueDate
          ? 'NO_DATE'
          : days! < 0
            ? 'EXPIRED'
            : days! <= 14
              ? 'EXPIRING'
              : 'VALID',
        daysUntilCal: days,
      };
    });
    res.json({ data: enriched });
  }),
);

router.get(
  '/availability',
  asyncHandler(async (_req, res) => {
    const tools = await prisma.tool.findMany({ select: { id: true, model: true, status: true, calibrationDueDate: true, toolTypeId: true } });
    const byStatus: Record<string, number> = {};
    for (const t of tools) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    const available = tools.filter((t) => t.status === 'AVAILABLE' && (!t.calibrationDueDate || t.calibrationDueDate > new Date())).length;
    res.json({ data: { tools, byStatus, available, total: tools.length } });
  }),
);

router.get(
  '/calibration-due',
  asyncHandler(async (_req, res) => {
    const tools = await prisma.tool.findMany({
      where: { status: { not: 'RETIRED' }, calibrationDueDate: { lte: new Date(Date.now() + 90 * 86400000) } },
      include: { toolType: true },
      orderBy: { calibrationDueDate: 'asc' },
    });
    res.json({
      data: tools.map((t) => ({
        ...t,
        days: daysUntil(t.calibrationDueDate),
        status: daysUntil(t.calibrationDueDate)! < 0 ? 'EXPIRED' : 'DUE',
      })),
    });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const tool = await prisma.tool.findUnique({
      where: { id: Number(req.params.id) },
      include: {
        toolType: true,
        calibrationHistory: { orderBy: { calibratedAt: 'desc' }, take: 20 },
        maintenance: { orderBy: { date: 'desc' }, take: 20 },
        assignments: { include: { job: { select: { jobNumber: true } } } },
      },
    });
    if (!tool) throw notFound('Tool not found.');
    res.json({ data: tool });
  }),
);

router.post(
  '/',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = toolSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid tool data: ' + parsed.error.issues.map((i) => i.message).join('; '));
    const { toolTypeName, ...data } = parsed.data;
    const toolType = await prisma.toolType.upsert({
      where: { name: toolTypeName },
      update: {},
      create: { name: toolTypeName },
    });
    const count = await prisma.tool.count();
    const tool = await prisma.tool.create({
      data: {
        ...data,
        toolId: `TOOL-${String(count + 1).padStart(3, '0')}`,
        toolTypeId: toolType.id,
      },
      include: { toolType: true },
    });
    await logAudit({ user: req.user, entity: 'Tool', entityId: tool.toolId, action: 'CREATE', after: parsed.data });
    res.status(201).json({ data: tool });
  }),
);

router.patch(
  '/:id',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = toolSchema.partial().safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid tool data.');
    const before = await prisma.tool.findUnique({ where: { id: Number(req.params.id) } });
    if (!before) throw notFound('Tool not found.');
    const { toolTypeName, ...data } = parsed.data;
    const updateData: Record<string, unknown> = { ...data };
    if (toolTypeName) {
      const toolType = await prisma.toolType.upsert({ where: { name: toolTypeName }, update: {}, create: { name: toolTypeName } });
      updateData.toolTypeId = toolType.id;
    }
    const tool = await prisma.tool.update({ where: { id: before.id }, data: updateData });
    await logAudit({ user: req.user, entity: 'Tool', entityId: tool.toolId, action: 'UPDATE', before, after: updateData });
    res.json({ data: tool });
  }),
);

// Record tool calibration → validity rollover
router.post(
  '/:id/record-calibration',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const body = z.object({ calibratedAt: z.coerce.date(), months: z.number().int().min(1).max(36).default(12), certificate: z.string().optional() }).safeParse(req.body);
    if (!body.success) throw badRequest('Invalid calibration record.');
    const before = await prisma.tool.findUnique({ where: { id: Number(req.params.id) } });
    if (!before) throw notFound('Tool not found.');
    const due = addMonths(body.data.calibratedAt, body.data.months);
    const tool = await prisma.tool.update({
      where: { id: before.id },
      data: { calibrationDate: body.data.calibratedAt, calibrationDueDate: due, status: ToolStatus.AVAILABLE },
    });
    await prisma.toolCalibrationHistory.create({
      data: { toolId: tool.id, calibratedAt: body.data.calibratedAt, dueDate: due, certificate: body.data.certificate },
    });
    await logAudit({ user: req.user, entity: 'Tool', entityId: tool.toolId, action: 'CALIBRATE', before: { due: before.calibrationDueDate }, after: { due }, note: fmtDate(due) });
    res.json({ data: tool });
  }),
);

export default router;
