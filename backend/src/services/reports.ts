import { prisma } from '../lib/prisma.js';
import { startOfDay, endOfDay } from '../lib/dates.js';

export async function jobsByMonth(months = 12) {
  const since = new Date();
  since.setMonth(since.getMonth() - (months - 1));
  since.setDate(1);
  const jobs = await prisma.serviceJob.findMany({
    where: { createdAt: { gte: since } },
    select: { createdAt: true, status: true, jobType: true },
  });
  const buckets = new Map<string, { month: string; total: number; completed: number; cancelled: number }>();
  for (let i = 0; i < months; i++) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    buckets.set(key, { month: key, total: 0, completed: 0, cancelled: 0 });
  }
  for (const j of jobs) {
    const key = `${j.createdAt.getFullYear()}-${String(j.createdAt.getMonth() + 1).padStart(2, '0')}`;
    const b = buckets.get(key);
    if (!b) continue;
    b.total++;
    if (j.status === 'COMPLETED' || j.status === 'INVOICED') b.completed++;
    if (j.status === 'CANCELLED') b.cancelled++;
  }
  return [...buckets.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export async function jobsByEngineer() {
  const jobs = await prisma.serviceJob.groupBy({
    by: ['engineerId'],
    _count: { _all: true },
  });
  const engineers = await prisma.engineer.findMany({ select: { id: true, name: true } });
  return jobs
    .map((j) => ({
      engineer: engineers.find((e) => e.id === j.engineerId)?.name ?? 'Unassigned',
      count: j._count._all,
    }))
    .sort((a, b) => b.count - a.count);
}

export async function jobsByCustomer() {
  const jobs = await prisma.serviceJob.groupBy({
    by: ['customerId'],
    _count: { _all: true },
  });
  const customers = await prisma.customer.findMany({ select: { id: true, companyName: true } });
  return jobs
    .map((j) => ({
      customer: customers.find((c) => c.id === j.customerId)?.companyName ?? 'Unknown',
      count: j._count._all,
    }))
    .sort((a, b) => b.count - a.count);
}

export async function statusDistribution() {
  const jobs = await prisma.serviceJob.groupBy({ by: ['status'], _count: { _all: true } });
  return jobs.map((j) => ({ status: j.status, count: j._count._all }));
}

export async function passFailStats() {
  const results = await prisma.calibrationResult.groupBy({ by: ['overallResult'], _count: { _all: true } });
  return results.map((r) => ({ result: r.overallResult, count: r._count._all }));
}

export async function toolExpiry(months = 3) {
  const horizon = new Date();
  horizon.setMonth(horizon.getMonth() + months);
  const tools = await prisma.tool.findMany({
    where: { calibrationDueDate: { lte: horizon } },
    select: { toolId: true, model: true, calibrationDueDate: true, status: true },
    orderBy: { calibrationDueDate: 'asc' },
  });
  return tools;
}

export async function slaPerformance() {
  const jobs = await prisma.serviceJob.findMany({
    where: { slaHours: { not: null }, status: { in: ['COMPLETED', 'INVOICED'] } },
    select: { jobNumber: true, slaHours: true, createdAt: true },
  });
  const rows = jobs.map((j) => {
    const elapsedH = (new Date().getTime() - j.createdAt.getTime()) / 3600000;
    return { jobNumber: j.jobNumber, slaHours: j.slaHours, withinSla: elapsedH <= (j.slaHours ?? 0) };
  });
  const met = rows.filter((r) => r.withinSla).length;
  return {
    total: rows.length,
    met,
    missed: rows.length - met,
    pct: rows.length ? Math.round((met / rows.length) * 100) : 0,
    rows: rows.slice(0, 100),
  };
}

export async function engineerUtilization() {
  const engineers = await prisma.engineer.findMany({
    select: { id: true, name: true, status: true },
  });
  const active = await prisma.serviceJob.groupBy({
    by: ['engineerId'],
    _count: { _all: true },
    where: { engineerId: { not: null }, status: { in: ['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED','TRAVELING','ARRIVED','IN_PROGRESS'] } },
  });
  return engineers.map((e) => ({
    name: e.name,
    status: e.status,
    activeJobs: active.find((a) => a.engineerId === e.id)?._count._all ?? 0,
  }));
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
}

export async function todaySummary() {
  const today = new Date();
  const [todayJobs, totalJobs, completedJobs, invoices, engineers] = await Promise.all([
    prisma.serviceJob.count({ where: { scheduledDate: { gte: startOfDay(today), lte: endOfDay(today) } } }),
    prisma.serviceJob.count(),
    prisma.serviceJob.count({ where: { status: { in: ['COMPLETED', 'INVOICED'] } } }),
    prisma.serviceJob.count({ where: { status: 'INVOICED' } }),
    prisma.engineer.count(),
  ]);
  return { todayJobs, totalJobs, completedJobs, invoices, engineers };
}
