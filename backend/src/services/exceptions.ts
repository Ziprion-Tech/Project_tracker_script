import { prisma } from '../lib/prisma.js';
import { daysUntil, fmtDate } from '../lib/dates.js';
import { config } from '../config.js';

export interface Exception {
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  reason: string;
  entity: string;
  entityId: string;
  suggestedAction: string;
  relatedJob?: string;
}

export async function collectExceptions(): Promise<Exception[]> {
  const exceptions: Exception[] = [];

  // 1. Jobs with no engineer (READY/SCHEDULED without engineer)
  const unassigned = await prisma.serviceJob.findMany({
    where: { status: { in: ['READY_FOR_SCHEDULING', 'SCHEDULED'] }, engineerId: null },
    take: 50,
    orderBy: { priority: 'asc' },
  });
  for (const j of unassigned) {
    exceptions.push({
      severity: 'HIGH',
      reason: `Job ${j.jobNumber} has no engineer assigned`,
      entity: 'ServiceJob',
      entityId: j.jobNumber,
      suggestedAction: 'Run automatic scheduling or assign an engineer manually',
      relatedJob: j.jobNumber,
    });
  }

  // 2. Expired / expiring tools
  const tools = await prisma.tool.findMany({
    where: { status: { not: 'RETIRED' } },
    select: { toolId: true, model: true, status: true, calibrationDueDate: true },
  });
  for (const t of tools) {
    const d = daysUntil(t.calibrationDueDate);
    if (d === null) continue;
    if (d < 0) {
      exceptions.push({
        severity: 'HIGH',
        reason: `${t.model || t.toolId} calibration expired on ${fmtDate(t.calibrationDueDate)}`,
        entity: 'Tool',
        entityId: t.toolId,
        suggestedAction: 'Send tool for calibration immediately — it cannot be assigned to jobs',
      });
    } else if (d <= 14) {
      exceptions.push({
        severity: 'MEDIUM',
        reason: `${t.model || t.toolId} calibration due in ${d} day(s)`,
        entity: 'Tool',
        entityId: t.toolId,
        suggestedAction: 'Schedule tool calibration before it expires',
      });
    }
  }

  // 3. Overdue instrument calibrations
  const overdueInstruments = await prisma.instrument.findMany({
    where: { active: true, nextCalibrationDueDate: { lt: new Date() } },
    take: 50,
  });
  for (const i of overdueInstruments) {
    exceptions.push({
      severity: 'HIGH',
      reason: `Instrument ${i.instrumentId} calibration overdue (${fmtDate(i.nextCalibrationDueDate)})`,
      entity: 'Instrument',
      entityId: i.instrumentId,
      suggestedAction: 'Create a calibration job for this instrument',
    });
  }

  // 4. Engineer overload (>= 3 active jobs)
  const engineers = await prisma.engineer.findMany({
    include: { _count: { select: { jobs: true } } },
    where: {
      jobs: { some: { status: { in: ['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED','TRAVELING','ARRIVED','IN_PROGRESS'] } } },
    },
  });
  for (const e of engineers) {
    const active = await prisma.serviceJob.count({
      where: { engineerId: e.id, status: { in: ['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED','TRAVELING','ARRIVED','IN_PROGRESS'] } },
    });
    if (active >= 3) {
      exceptions.push({
        severity: 'MEDIUM',
        reason: `Engineer ${e.name} overloaded with ${active} active jobs`,
        entity: 'Engineer',
        entityId: e.employeeId,
        suggestedAction: 'Re-balance workload across available engineers',
      });
    }
  }

  // 5. Jobs at SLA risk (in progress for > slaHours)
  const slaRisk = await prisma.serviceJob.findMany({
    where: {
      status: { in: ['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED','TRAVELING','ARRIVED','IN_PROGRESS'] },
      slaHours: { not: null },
    },
    take: 50,
  });
  const now = Date.now();
  for (const j of slaRisk) {
    const created = j.createdAt.getTime();
    const elapsedH = (now - created) / 3600000;
    if (elapsedH > (j.slaHours ?? 0)) {
      exceptions.push({
        severity: 'MEDIUM',
        reason: `Job ${j.jobNumber} likely to miss SLA (${Math.round(elapsedH)}h elapsed of ${j.slaHours}h)`,
        entity: 'ServiceJob',
        entityId: j.jobNumber,
        suggestedAction: 'Prioritize this job or reallocate resources',
        relatedJob: j.jobNumber,
      });
    }
  }

  // 6. Certificates pending approval
  const pendingCerts = await prisma.certificate.findMany({ where: { status: 'DRAFT' }, take: 50 });
  for (const c of pendingCerts) {
    exceptions.push({
      severity: 'LOW',
      reason: `Certificate ${c.certificateNumber} pending approval`,
      entity: 'Certificate',
      entityId: c.certificateNumber,
      suggestedAction: 'Review and approve certificate',
    });
  }

  // 7. Due-soon instruments (within thresholds)
  const soonInstruments = await prisma.instrument.findMany({
    where: {
      active: true,
      nextCalibrationDueDate: {
        gte: new Date(),
        lte: new Date(Date.now() + config.due.soon * 86400000),
      },
    },
    take: 50,
  });
  for (const i of soonInstruments) {
    exceptions.push({
      severity: 'LOW',
      reason: `Instrument ${i.instrumentId} calibration due in ${daysUntil(i.nextCalibrationDueDate)} day(s)`,
      entity: 'Instrument',
      entityId: i.instrumentId,
      suggestedAction: 'Schedule calibration job before due date',
    });
  }

  return exceptions;
}
