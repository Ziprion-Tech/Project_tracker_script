import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../lib/errors.js';
import { collectExceptions } from '../services/exceptions.js';
import { Role } from '@prisma/client';

const router = Router();
router.use(requireAuth, requireRole(Role.ADMIN, Role.SERVICE_MANAGER));

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const exceptions = await collectExceptions();
    const summary = {
      high: exceptions.filter((e) => e.severity === 'HIGH').length,
      medium: exceptions.filter((e) => e.severity === 'MEDIUM').length,
      low: exceptions.filter((e) => e.severity === 'LOW').length,
      total: exceptions.length,
    };
    // quick counts for suggested quick actions
    const [readyJobs, openAssignments] = await Promise.all([
      prisma.serviceJob.count({ where: { status: 'READY_FOR_SCHEDULING' } }),
      prisma.toolAssignment.count({ where: { returnedAt: null } }),
    ]);
    res.json({ data: { exceptions, summary, quickActions: { readyJobs, openAssignments } } });
  }),
);

export default router;
