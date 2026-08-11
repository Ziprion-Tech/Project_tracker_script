import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound } from '../lib/errors.js';
import { attachDueStatus, computeDueStatus, DUE_COLORS } from '../services/calibrationDue.js';
import { logAudit } from '../services/audit.js';
import { addMonths, toIso } from '../lib/dates.js';
import { Role } from '@prisma/client';

const router = Router();
router.use(requireAuth);

const instrumentSchema = z.object({
  siteId: z.number().int().positive(),
  customerId: z.number().int().positive(),
  assetId: z.string().optional(),
  instrumentType: z.string().min(2),
  manufacturer: z.string().optional(),
  model: z.string().optional(),
  serialNumber: z.string().optional(),
  rangeMin: z.number().optional(),
  rangeMax: z.number().optional(),
  unit: z.string().optional(),
  accuracy: z.string().optional(),
  calibrationIntervalMonths: z.number().int().min(1).max(60).default(12),
  lastCalibrationDate: z.coerce.date().optional(),
  calibrationProcedure: z.string().optional(),
  status: z.string().default('ACTIVE'),
  active: z.boolean().default(true),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '');
    const siteId = Number(req.query.siteId) || undefined;
    const customerId = Number(req.query.customerId) || undefined;
    const due = String(req.query.due || ''); // filter by due status
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 50);
    const where: Record<string, unknown> = {};
    if (siteId) where.siteId = siteId;
    if (customerId) where.customerId = customerId;
    if (search) {
      where.OR = [
        { instrumentId: { contains: search } },
        { model: { contains: search } },
        { serialNumber: { contains: search } },
      ];
    }

    const [total, instruments] = await Promise.all([
      prisma.instrument.count({ where }),
      prisma.instrument.findMany({
        where,
        include: { site: { include: { customer: true } } },
        orderBy: { nextCalibrationDueDate: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    let withDue = attachDueStatus(instruments);
    if (due) withDue = withDue.filter((i) => i.due.status === due);
    res.json({ data: withDue, total, page, pageSize, dueColors: DUE_COLORS });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const instrument = await prisma.instrument.findUnique({
      where: { id: Number(req.params.id) },
      include: {
        site: { include: { customer: true } },
        calibrationHistory: { orderBy: { calibratedAt: 'desc' }, take: 20 },
        certificates: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    if (!instrument) throw notFound('Instrument not found.');
    res.json({ data: { ...instrument, due: computeDueStatus(instrument) } });
  }),
);

router.post(
  '/',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = instrumentSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid instrument data: ' + parsed.error.issues.map((i) => i.message).join('; '));
    // Validate the site exists and actually belongs to the given customer
    const site = await prisma.site.findUnique({ where: { id: parsed.data.siteId }, select: { customerId: true, name: true } });
    if (!site) throw badRequest('Site not found — create the site before adding instruments.');
    if (site.customerId !== parsed.data.customerId) {
      throw badRequest(`Site ${site.name} does not belong to the selected customer.`);
    }
    const { lastCalibrationDate, calibrationIntervalMonths, ...rest } = parsed.data;
    const count = await prisma.instrument.count();
    const nextDue = lastCalibrationDate ? addMonths(lastCalibrationDate, calibrationIntervalMonths) : null;
    const instrument = await prisma.instrument.create({
      data: {
        ...rest,
        instrumentId: `${parsed.data.instrumentType.slice(0, 4).toUpperCase()}-${String(count + 1).padStart(3, '0')}`,
        calibrationIntervalMonths,
        lastCalibrationDate,
        nextCalibrationDueDate: nextDue,
      },
    });
    await logAudit({ user: req.user, entity: 'Instrument', entityId: instrument.instrumentId, action: 'CREATE', after: parsed.data });
    res.status(201).json({ data: instrument });
  }),
);

router.patch(
  '/:id',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = instrumentSchema.partial().safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid instrument data.');
    const before = await prisma.instrument.findUnique({ where: { id: Number(req.params.id) } });
    if (!before) throw notFound('Instrument not found.');

    const { lastCalibrationDate, calibrationIntervalMonths, ...rest } = parsed.data;
    const interval = calibrationIntervalMonths ?? before.calibrationIntervalMonths;
    const data: Record<string, unknown> = { ...rest };
    if (calibrationIntervalMonths != null) data.calibrationIntervalMonths = calibrationIntervalMonths;
    if (lastCalibrationDate) {
      data.lastCalibrationDate = lastCalibrationDate;
      data.nextCalibrationDueDate = addMonths(lastCalibrationDate, interval);
    }
    const instrument = await prisma.instrument.update({ where: { id: before.id }, data });
    await logAudit({ user: req.user, entity: 'Instrument', entityId: instrument.instrumentId, action: 'UPDATE', before, after: data });
    res.json({ data: instrument });
  }),
);

// GET /instruments/due/overview — calibration due engine summary
router.get(
  '/due/overview',
  asyncHandler(async (_req, res) => {
    const instrumentsWithSite = await prisma.instrument.findMany({
      where: { active: true },
      include: { site: { include: { customer: true } } },
    });
    const withSiteDue = attachDueStatus(instrumentsWithSite);
    const summary2: Record<string, number> = {};
    for (const i of withSiteDue) summary2[i.due.status] = (summary2[i.due.status] || 0) + 1;
    res.json({
      data: {
        summary: summary2,
        thresholds: { upcoming: 90, soon: 30, urgent: 7, critical: 0 },
        sample: withSiteDue
          .filter((i) => i.due.status !== 'UPCOMING')
          .sort((a, b) => a.due.severity - b.due.severity)
          .slice(0, 10)
          .map((i) => ({
            instrumentId: i.instrumentId,
            site: (i as any).site?.name,
            customer: (i as any).site?.customer?.companyName,
            status: i.due.status,
            daysRemaining: i.due.daysRemaining,
            nextDue: toIso(i.nextCalibrationDueDate),
          })),
      },
    });
  }),
);

export default router;
