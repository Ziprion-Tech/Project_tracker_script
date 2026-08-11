import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../lib/errors.js';
import { Role } from '@prisma/client';

// ── notifications ───────────────────────────────────────────────
const notifRouter = Router();
notifRouter.use(requireAuth);

notifRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ data: notifications });
  }),
);

notifRouter.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const n = await prisma.notification.update({
      where: { id: Number(req.params.id), userId: req.user!.id },
      data: { read: true },
    });
    res.json({ data: n });
  }),
);

notifRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({ where: { userId: req.user!.id, read: false }, data: { read: true } });
    res.json({ ok: true });
  }),
);

// ── audit log ───────────────────────────────────────────────────
const auditRouter = Router();
auditRouter.use(requireAuth, requireRole(Role.ADMIN, Role.SERVICE_MANAGER));

auditRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Number(req.query.pageSize) || 50);
    const entity = String(req.query.entity || '');
    const where: Record<string, unknown> = {};
    if (entity) where.entity = entity;
    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({ data: logs, total, page, pageSize });
  }),
);

// ── settings (readable, configurable thresholds) ────────────────
const settingsRouter = Router();
settingsRouter.use(requireAuth);

settingsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({
      data: {
        dueThresholds: { upcoming: 90, soon: 30, urgent: 7, critical: 0 },
        schedulingWeights: { skill: 30, tool: 20, distance: 20, availability: 15, workload: 10, preference: 5 },
        workingHours: '08:00 – 20:00',
        avgSpeedKmh: 40,
      },
    });
  }),
);

export { notifRouter, auditRouter, settingsRouter };
