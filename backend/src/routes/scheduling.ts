import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, notFound } from '../lib/errors.js';
import { runScheduling } from '../services/scheduling.js';
import { logAudit } from '../services/audit.js';
import { Role } from '@prisma/client';

const router = Router();
router.use(requireAuth);

// POST /scheduling/:jobId/recommend — run the engine, return ranked candidates
router.post(
  '/:jobId/recommend',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const job = await prisma.serviceJob.findUnique({ where: { id: Number(req.params.jobId) } });
    if (!job) throw notFound('Job not found.');
    const result = await runScheduling(job.id);
    await logAudit({ user: req.user, entity: 'ServiceJob', entityId: job.jobNumber, action: 'SCHEDULE_RECOMMEND', after: { candidates: result.candidates.length } });
    res.json({ data: result });
  }),
);

// POST /scheduling/:jobId/auto-assign — recommend + accept best candidate
router.post(
  '/:jobId/auto-assign',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const job = await prisma.serviceJob.findUnique({ where: { id: Number(req.params.jobId) } });
    if (!job) throw notFound('Job not found.');
    const result = await runScheduling(job.id);
    if (!result.recommended) {
      res.status(422).json({
        error: `Job ${job.jobNumber} cannot be automatically scheduled.`,
        details: { failures: result.failures, options: result.options },
      });
      return;
    }

    // Assign engineer (auto path) — advance status through the workflow
    const newStatus = job.status === 'READY_FOR_SCHEDULING' || job.status === 'SCHEDULED'
      ? 'ENGINEER_ASSIGNED'
      : job.status;
    const updated = await prisma.serviceJob.update({
      where: { id: job.id },
      data: { engineerId: result.recommended.engineerId, status: newStatus },
    });
    await prisma.jobStatusHistory.create({
      data: { jobId: job.id, from: job.status, to: newStatus, changedBy: req.user!.id, note: `Auto-assigned ${result.recommended.name} (score ${result.recommended.score})` },
    });

    // Assign tools (auto path) — only if tools were found
    // Guards: skip tools already on this job (idempotent re-runs), skip tools already
    // assigned elsewhere, and reserve at most ONE tool per required type (no over-booking).
    let toolsAssigned = false;
    const toolIds: number[] = [];
    const alreadyAssigned = await prisma.toolAssignment.findMany({
      where: { jobId: job.id, returnedAt: null },
      select: { toolId: true },
    });
    const onJob = new Set(alreadyAssigned.map((a) => a.toolId));
    const seenTypes = new Set<string>();
    for (const t of result.recommended.tools) {
      if (!t.toolId || onJob.has(t.toolId)) continue;
      const tool = await prisma.tool.findUnique({ where: { id: t.toolId }, include: { toolType: true } });
      if (!tool) continue;
      if (seenTypes.has(tool.toolType.name)) continue; // one tool per required type
      seenTypes.add(tool.toolType.name);
      const openElsewhere = await prisma.toolAssignment.findFirst({
        where: { toolId: t.toolId, returnedAt: null, jobId: { not: job.id } },
      });
      if (openElsewhere) continue; // already reserved by another job
      await prisma.toolAssignment.create({ data: { toolId: t.toolId, jobId: job.id } });
      await prisma.tool.update({ where: { id: t.toolId }, data: { status: 'ASSIGNED' } });
      onJob.add(t.toolId);
      toolIds.push(t.toolId);
      toolsAssigned = true;
    }
    if (toolsAssigned && newStatus === 'ENGINEER_ASSIGNED') {
      await prisma.serviceJob.update({ where: { id: job.id }, data: { status: 'TOOLS_ASSIGNED' } });
      await prisma.jobStatusHistory.create({
        data: { jobId: job.id, from: 'ENGINEER_ASSIGNED', to: 'TOOLS_ASSIGNED', changedBy: req.user!.id, note: `Auto-assigned ${toolIds.length} tool(s)` },
      });
    }

    await logAudit({
      user: req.user, entity: 'ServiceJob', entityId: job.jobNumber, action: 'AUTO_ASSIGN',
      after: { engineerId: result.recommended.engineerId, score: result.recommended.score, tools: result.recommended.tools.length },
    });

    res.json({ data: { ...result, assigned: true, engineer: result.recommended } });
  }),
);

export default router;
