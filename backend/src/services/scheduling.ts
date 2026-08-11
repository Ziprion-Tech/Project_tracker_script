import { config } from '../config.js';
import { prisma } from '../lib/prisma.js';
import { distanceKm, travelMinutes, startOfDay, endOfDay, fmtDate } from '../lib/dates.js';
import type { JobType, JobStatus, ServiceJob } from '@prisma/client';

export interface ScheduleCandidate {
  engineerId: number;
  name: string;
  score: number; // 0-100
  reasons: string[];      // ✓ why selected
  gaps: string[];         // ⚠ warnings
  distanceKm: number;
  travelMin: number;
  workload: number;       // number of active jobs
  tools: { toolId: number; toolLabel: string }[];
}

export interface ScheduleResult {
  jobId: number;
  jobNumber: string;
  recommended: ScheduleCandidate | null;
  candidates: ScheduleCandidate[];
  failures: { severity: 'ERROR' | 'WARNING'; message: string }[];
  options: string[];
}

// ── helpers ──────────────────────────────────────────────────────

function jsonArr(s: string | null): string[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

function jobWindow(job: ServiceJob): { start: Date; end: Date } {
  const start = job.startTime ?? job.scheduledDate ?? new Date();
  const durHours = 2; // default job duration
  const end = job.endTime ?? new Date(start.getTime() + durHours * 3600000);
  return { start, end };
}

function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd;
}

const PRIORITY_BOOST: Record<string, number> = { LOW: 0, NORMAL: 0, HIGH: 5, CRITICAL: 10 };

// ── main engine ──────────────────────────────────────────────────

export async function runScheduling(jobId: number): Promise<ScheduleResult> {
  const job = await prisma.serviceJob.findUnique({
    where: { id: jobId },
    include: { site: true, customer: true, items: { include: { instrument: true } } },
  });
  if (!job) throw new Error('Job not found');

  const failures: ScheduleResult['failures'] = [];
  const options: string[] = [];

  const requiredSkills = jsonArr(job.requiredSkills);
  const requiredToolTypes = jsonArr(job.requiredToolTypes);
  const { start, end } = jobWindow(job);

  // 1. Tool check (Rules 3 & 4) — do this first; no point matching engineers without tools
  const toolCheck = await checkTools(requiredToolTypes, job.id);
  const availableToolIds = toolCheck.available;
  failures.push(...toolCheck.failures);
  // Hard rule: if a required tool type is completely unavailable, block auto-assignment
  const toolBlocked = requiredToolTypes.length > 0 && toolCheck.failures.length > 0;

  // 2. Engineers
  const engineers = await prisma.engineer.findMany({
    where: { status: { not: 'ON_LEAVE' } },
    include: {
      skills: { include: { skill: true } },
      // Any non-terminal job occupies the engineer's time (incl. NEW jobs already assigned)
      jobs: { where: { status: { notIn: ['CANCELLED', 'COMPLETED', 'INVOICED', 'FAILED'] } } },
      availabilities: { where: { date: startOfDay(start) } },
    },
  });

  const candidates: ScheduleCandidate[] = [];
  for (const eng of engineers) {
    const reasons: string[] = [];
    const gaps: string[] = [];
    let score = 0;

    // Skill match (30) — Rule 2
    const hasSkills = requiredSkills.length === 0 || requiredSkills.every((s) =>
      eng.skills.some((sk) => sk.skill.name === s && sk.level !== 'BEGINNER'));
    if (requiredSkills.length > 0) {
      const matched = requiredSkills.filter((s) =>
        eng.skills.some((sk) => sk.skill.name === s && sk.level !== 'BEGINNER')).length;
      const skillScore = (matched / requiredSkills.length) * 30;
      if (matched > 0) reasons.push(`✓ Has ${matched}/${requiredSkills.length} required skill(s)`);
      if (!hasSkills) gaps.push('⚠ Missing required skill(s): ' + requiredSkills.filter((s) => !eng.skills.some((sk) => sk.skill.name === s)).join(', '));
      score += skillScore;
    } else {
      score += 30;
    }

    // Availability (15) — Rule 1
    const slot = eng.availabilities[0];
    const isAvailable = eng.status === 'AVAILABLE' || eng.status === 'TRAVELING';
    const slotOk = !slot || slot.status === 'AVAILABLE';
    if (isAvailable && slotOk) { score += 15; reasons.push('✓ Available at requested time'); }
    else gaps.push('⚠ Engineer not marked available for this date');

    // Overlap check (Rule 5)
    const conflict = eng.jobs.find((j) => {
      const w = jobWindow(j as ServiceJob);
      return overlaps(start, end, w.start, w.end);
    });
    if (conflict) { gaps.push(`⚠ Overlapping job ${conflict.jobNumber} on ${fmtDate(conflict.scheduledDate)}`); continue; }

    // Distance (20)
    let distance = 0;
    if (eng.latitude != null && eng.longitude != null && job.site.latitude != null && job.site.longitude != null) {
      distance = distanceKm(eng.latitude, eng.longitude, job.site.latitude!, job.site.longitude!);
      const t = travelMinutes(distance, config.avgSpeedKmh);
      if (distance <= 15) { score += 20; reasons.push(`✓ ${distance.toFixed(1)} km from site`); }
      else if (distance <= 50) { score += 12; reasons.push(`✓ ${distance.toFixed(1)} km from site`); gaps.push('⚠ Moderate travel distance'); }
      else { score += 5; reasons.push(`✓ ${distance.toFixed(1)} km from site`); gaps.push('⚠ Long travel distance'); }
      if (t > 120) gaps.push('⚠ Travel time ' + t + ' min exceeds 2 hours');
    } else {
      score += 10; reasons.push('✓ Distance not available — assumed acceptable');
    }

    // Workload (10)
    const workload = eng.jobs.length;
    const workloadScore = Math.max(0, 10 - workload * 2.5);
    score += workloadScore;
    if (workload === 0) reasons.push('✓ Lowest workload among qualified engineers');
    else reasons.push(`✓ Current workload: ${workload} active job(s)`);
    if (workload >= 3) gaps.push('⚠ Engineer overloaded (' + workload + ' active jobs)');

    // Tools (20) — Rule 3 & 4
    const compatibleTools = availableToolIds;
    if (requiredToolTypes.length > 0) {
      if (compatibleTools.length > 0) { score += 20; reasons.push('✓ All required tools available & calibrated'); }
      else gaps.push('⚠ Required tools unavailable'); // already reported in failures
    } else {
      score += 20;
    }

    // Customer preference (5) — nearest site history bonus
    score += 5;

    if (score > 0) {
      const t = distance ? travelMinutes(distance, config.avgSpeedKmh) : 0;
      candidates.push({
        engineerId: eng.id,
        name: eng.name,
        score: Math.round(score + (PRIORITY_BOOST[job.priority] || 0)),
        reasons,
        gaps,
        distanceKm: Math.round(distance * 10) / 10,
        travelMin: t,
        workload,
        tools: compatibleTools.length ? compatibleTools.map((tid) => ({ toolId: tid, toolLabel: '' })) : [],
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  // Hard rule: missing required tools block the entire assignment (explainable failure)
  if (toolBlocked) {
    return {
      jobId: job.id,
      jobNumber: job.jobNumber,
      recommended: null,
      candidates: [],
      failures,
      options: ['Reschedule the job to a later date', 'Transfer required tool(s) from another branch', 'Manually assign an available compatible tool (override)'],
    };
  }

  // Failure explanations
  if (candidates.length === 0) {
    failures.unshift({
      severity: 'ERROR',
      message: 'No qualified engineer is available for the requested time window.',
    });
    const qualifiedNearby = engineers
      .filter((e) => e.latitude != null && e.longitude != null && job.site.latitude != null && job.site.longitude != null)
      .sort((a, b) =>
        distanceKm(a.latitude!, a.longitude!, job.site.latitude!, job.site.longitude!) -
        distanceKm(b.latitude!, b.longitude!, job.site.latitude!, job.site.longitude!))
      .slice(0, 1);
    if (qualifiedNearby[0]) {
      const d = distanceKm(qualifiedNearby[0].latitude!, qualifiedNearby[0].longitude!, job.site.latitude!, job.site.longitude!);
      failures.push({ severity: 'WARNING', message: `Nearest qualified engineer: ${qualifiedNearby[0].name}, ${d.toFixed(0)} km away.` });
    }
    options.push('Reschedule the job to a later date', 'Transfer required tool(s) from another branch', 'Manually assign an engineer (override)');
  }

  return {
    jobId: job.id,
    jobNumber: job.jobNumber,
    recommended: candidates[0] ?? null,
    candidates,
    failures,
    options,
  };
}

// ── tool checks ──────────────────────────────────────────────────

async function checkTools(requiredToolTypes: string[], currentJobId: number): Promise<{ available: number[]; failures: ScheduleResult['failures'] }> {
  const failures: ScheduleResult['failures'] = [];
  const available: number[] = [];
  if (requiredToolTypes.length === 0) return { available, failures };

  const tools = await prisma.tool.findMany({
    where: { toolType: { name: { in: requiredToolTypes } } },
    include: {
      toolType: true,
      assignments: { where: { returnedAt: null }, select: { jobId: true } },
    },
  });

  // A tool reserved by THIS job is not "busy" for this job — only other jobs count.
  const busyElsewhere = (t: { assignments: { jobId: number }[] }) =>
    t.assignments.some((a) => a.jobId !== currentJobId);

  for (const type of requiredToolTypes) {
    const candidatesOfType = tools.filter((t) => t.toolType.name === type);
    const free = candidatesOfType.filter(
      (t) =>
        (t.status === 'AVAILABLE' || t.assignments.every((a) => a.jobId === currentJobId)) &&
        !busyElsewhere(t) &&
        (!t.calibrationDueDate || t.calibrationDueDate > new Date()),
    );
    const expired = candidatesOfType.filter((t) => t.calibrationDueDate && t.calibrationDueDate <= new Date() && !free.includes(t));
    const busy = candidatesOfType.filter((t) => busyElsewhere(t));
    const unavailable = candidatesOfType.filter((t) => t.status !== 'AVAILABLE' && t.status !== 'EXPIRED' && !free.includes(t));

    if (free.length > 0) {
      available.push(...free.map((t) => t.id));
    } else {
      if (expired.length > 0) {
        failures.push({
          severity: 'ERROR',
          message: `${type} calibration expired on ${fmtDate(expired[0].calibrationDueDate)} (${expired[0].model || expired[0].toolId}).`,
        });
      } else if (busy.length > 0) {
        failures.push({ severity: 'ERROR', message: `${type} is already assigned to another job.` });
      } else if (unavailable.length > 0) {
        failures.push({ severity: 'ERROR', message: `${type} unavailable (${unavailable[0].status}).` });
      } else {
        failures.push({ severity: 'ERROR', message: `No ${type} exists in inventory.` });
      }
    }
  }
  return { available, failures };
}

// ── job transition state machine ────────────────────────────────

export const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  NEW: ['PENDING_REVIEW', 'CANCELLED', 'ON_HOLD'],
  PENDING_REVIEW: ['READY_FOR_SCHEDULING', 'NEW', 'CANCELLED', 'ON_HOLD'],
  READY_FOR_SCHEDULING: ['SCHEDULED', 'CANCELLED', 'ON_HOLD', 'PENDING_REVIEW'],
  SCHEDULED: ['ENGINEER_ASSIGNED', 'READY_FOR_SCHEDULING', 'RESCHEDULED', 'CANCELLED', 'ON_HOLD'],
  ENGINEER_ASSIGNED: ['TOOLS_ASSIGNED', 'DISPATCHED', 'SCHEDULED', 'CANCELLED', 'ON_HOLD', 'RESCHEDULED'],
  TOOLS_ASSIGNED: ['DISPATCHED', 'ENGINEER_ASSIGNED', 'CANCELLED', 'ON_HOLD'],
  DISPATCHED: ['TRAVELING', 'ARRIVED', 'CANCELLED', 'ON_HOLD', 'FAILED'],
  TRAVELING: ['ARRIVED', 'IN_PROGRESS', 'CANCELLED', 'ON_HOLD', 'FAILED'],
  ARRIVED: ['IN_PROGRESS', 'CANCELLED', 'ON_HOLD', 'FAILED'],
  IN_PROGRESS: ['CALIBRATION_COMPLETED', 'PARTIALLY_COMPLETED', 'ON_HOLD', 'FAILED'],
  CALIBRATION_COMPLETED: ['REPORT_GENERATION', 'IN_PROGRESS', 'FAILED'],
  REPORT_GENERATION: ['CUSTOMER_APPROVAL', 'COMPLETED', 'IN_PROGRESS'],
  CUSTOMER_APPROVAL: ['COMPLETED', 'IN_PROGRESS', 'FAILED'],
  COMPLETED: ['INVOICED', 'REPORT_GENERATION'],
  INVOICED: [],
  CANCELLED: [],
  RESCHEDULED: ['READY_FOR_SCHEDULING', 'SCHEDULED'],
  ON_HOLD: ['READY_FOR_SCHEDULING', 'SCHEDULED', 'IN_PROGRESS'],
  FAILED: ['READY_FOR_SCHEDULING', 'SCHEDULED', 'CANCELLED'],
  PARTIALLY_COMPLETED: ['COMPLETED', 'IN_PROGRESS'],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  const allowed = ALLOWED_TRANSITIONS[from] || [];
  return allowed.includes(to);
}

export function isActiveStatus(s: JobStatus): boolean {
  return [
    'SCHEDULED', 'ENGINEER_ASSIGNED', 'TOOLS_ASSIGNED', 'DISPATCHED', 'TRAVELING',
    'ARRIVED', 'IN_PROGRESS', 'CALIBRATION_COMPLETED', 'REPORT_GENERATION',
    'CUSTOMER_APPROVAL', 'ON_HOLD', 'PARTIALLY_COMPLETED',
  ].includes(s);
}

export type { JobType };
