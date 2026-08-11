import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../lib/errors.js';
import { startOfDay, endOfDay, addDays, daysUntil } from '../lib/dates.js';
import { attachDueStatus } from '../services/calibrationDue.js';
import { collectExceptions } from '../services/exceptions.js';
import { JobStatus, Role } from '@prisma/client';

const router = Router();
router.use(requireAuth);

const ACTIVE: JobStatus[] = ['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED','TRAVELING','ARRIVED','IN_PROGRESS','CALIBRATION_COMPLETED','REPORT_GENERATION','CUSTOMER_APPROVAL','ON_HOLD','PARTIALLY_COMPLETED'] as JobStatus[];

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const now = new Date();
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);
    const weekEnd = endOfDay(addDays(now, 7));

    const [
      todayJobs, pendingJobs, overdueJobs, unassignedJobs, atRiskJobs,
      engineers, engineersActive, tools, toolsExpiring, certsDraft,
      upcomingWeek, instruments,
    ] = await Promise.all([
      prisma.serviceJob.count({ where: { scheduledDate: { gte: todayStart, lte: todayEnd }, status: { not: 'CANCELLED' } } }),
      prisma.serviceJob.count({ where: { status: { in: ['NEW','PENDING_REVIEW','READY_FOR_SCHEDULING'] } } }),
      prisma.serviceJob.count({ where: { scheduledDate: { lt: todayStart }, status: { in: ACTIVE } } }),
      prisma.serviceJob.count({ where: { engineerId: null, status: { in: ['READY_FOR_SCHEDULING','SCHEDULED'] } } }),
      prisma.serviceJob.count({ where: { scheduledDate: { gte: todayStart, lte: weekEnd }, status: { in: ACTIVE }, engineerId: null } }),
      prisma.engineer.findMany({ select: { id: true, name: true, status: true } }),
      prisma.engineer.count({ where: { status: 'BUSY' } }),
      prisma.tool.findMany({ select: { id: true, status: true, calibrationDate: true, calibrationDueDate: true } }),
      prisma.tool.count({ where: { calibrationDueDate: { gte: todayStart, lte: endOfDay(addDays(now, 14)) } } }),
      prisma.certificate.count({ where: { status: 'DRAFT' } }),
      prisma.serviceJob.findMany({
        where: { scheduledDate: { gte: todayStart, lte: weekEnd }, status: { not: 'CANCELLED' } },
        include: { customer: true, site: true, engineer: true },
        orderBy: { scheduledDate: 'asc' },
      }),
      prisma.instrument.findMany({ where: { active: true } }),
    ]);

    const availableEngineers = engineers.filter((e) => e.status === 'AVAILABLE').length;
    const availableTools = tools.filter((t) => t.status === 'AVAILABLE' && (!t.calibrationDueDate || t.calibrationDueDate > now)).length;
    // Calibrated = tool has a calibration on record AND it is still valid (not expired)
    const calibratedTools = tools.filter((t) => t.status !== 'RETIRED' && t.calibrationDate && (!t.calibrationDueDate || t.calibrationDueDate > now)).length;
    const expiringTools = tools.filter((t) => {
      const d = daysUntil(t.calibrationDueDate);
      return d !== null && d <= 14;
    }).length;

    const dueSummary: Record<string, number> = {};
    for (const i of attachDueStatus(instruments)) dueSummary[i.due.status] = (dueSummary[i.due.status] || 0) + 1;

    const exceptions = (await collectExceptions()).filter((e) => e.severity === 'HIGH').length;

    const kpis = {
      todayJobs,
      pendingJobs,
      overdueJobs,
      unassignedJobs,
      atRiskJobs,
      availableEngineers,
      busyEngineers: engineersActive,
      totalEngineers: engineers.length,
      availableTools,
      totalTools: tools.length, // tools added to inventory
      calibratedTools, // tools currently calibrated & valid
      toolsExpiringSoon: expiringTools,
      certificatesPending: certsDraft,
      highSeverityExceptions: exceptions,
      dueSummary,
    };

    // Engineer view — their own schedule
    let myJobs: unknown[] = [];
    if (req.user!.role === Role.SERVICE_ENGINEER && req.user!.engineerId) {
      myJobs = await prisma.serviceJob.findMany({
        where: {
          OR: [{ engineerId: req.user!.engineerId }, { raisedById: req.user!.id }],
          scheduledDate: { gte: todayStart },
          status: { notIn: ['CANCELLED','COMPLETED','INVOICED'] },
        },
        include: { customer: true, site: true, items: { include: { instrument: true } } },
        orderBy: { scheduledDate: 'asc' },
      });
    }

    res.json({ data: { kpis, upcomingWeek: upcomingWeek.slice(0, 12), myJobs } });
  }),
);

export default router;
