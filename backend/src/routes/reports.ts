import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../lib/errors.js';
import {
  jobsByMonth, jobsByEngineer, jobsByCustomer, statusDistribution,
  passFailStats, toolExpiry, slaPerformance, engineerUtilization, toCsv,
} from '../services/reports.js';
import { Role } from '@prisma/client';

const router = Router();
router.use(requireAuth, requireRole(Role.ADMIN, Role.SERVICE_MANAGER));

const reportHandlers: Record<string, () => Promise<unknown>> = {
  'jobs-by-month': () => jobsByMonth(12),
  'jobs-by-engineer': jobsByEngineer,
  'jobs-by-customer': jobsByCustomer,
  'status-distribution': statusDistribution,
  'pass-fail': passFailStats,
  'tool-expiry': () => toolExpiry(6),
  'sla-performance': slaPerformance,
  'engineer-utilization': engineerUtilization,
  'instruments-due': async () => {
    const instruments = await prisma.instrument.findMany({
      where: { active: true, nextCalibrationDueDate: { not: null } },
      select: { instrumentId: true, instrumentType: true, model: true, lastCalibrationDate: true, nextCalibrationDueDate: true, site: { select: { name: true, customer: { select: { companyName: true } } } } },
      orderBy: { nextCalibrationDueDate: 'asc' },
    });
    return instruments;
  },
};

router.get(
  '/:name',
  asyncHandler(async (req, res) => {
    const handler = reportHandlers[req.params.name];
    if (!handler) {
      res.status(404).json({ error: `Unknown report '${req.params.name}'. Available: ${Object.keys(reportHandlers).join(', ')}` });
      return;
    }
    const data = await handler();
    res.json({ data });
  }),
);

router.get(
  '/:name/export',
  asyncHandler(async (req, res) => {
    const handler = reportHandlers[req.params.name];
    if (!handler) {
      res.status(404).json({ error: 'Unknown report.' });
      return;
    }
    const data = (await handler()) as unknown;
    const rows = Array.isArray(data) ? data : ((data as any).rows ?? []);
    const csv = toCsv(rows as Record<string, unknown>[]);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}.csv"`);
    res.send(csv);
  }),
);

export default router;
