import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { StatCard, PageHeader, Loading, statusBadge, humanize, fmtTime, fmtDate, DUE_COLORS, Badge } from '../lib/ui';
import { useAuth } from '../lib/auth';

interface Kpis {
  todayJobs: number; pendingJobs: number; overdueJobs: number; unassignedJobs: number;
  atRiskJobs: number; availableEngineers: number; busyEngineers: number; totalEngineers: number;
  availableTools: number; totalTools: number; calibratedTools: number; toolsExpiringSoon: number; certificatesPending: number;
  highSeverityExceptions: number; dueSummary: Record<string, number>;
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<{ kpis: Kpis; upcomingWeek: any[]; myJobs?: any[] } | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/dashboard')
      .then((r: any) => setData(r.data))
      .catch((e: any) => setErr(e.message));
  }, []);

  if (err) return <div className="card p-6 text-sm text-red-600">{err}</div>;
  if (!data) return <Loading />;

  // ── Engineer view ─────────────────────────────────────────────
  if (user?.role === 'SERVICE_ENGINEER') {
    const todayKey = new Date().toISOString().slice(0, 10);
    const myToday = (data.myJobs || []).filter((j: any) => j.scheduledDate?.slice(0, 10) === todayKey).length;
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title={`Good ${new Date().getHours() < 12 ? 'Morning' : new Date().getHours() < 17 ? 'Afternoon' : 'Evening'}, ${user.name.split(' ')[0]}`} subtitle="Your field operations at a glance" />
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="Today's jobs" value={myToday} icon="🗓️" tone="blue" />
          <StatCard label="Available tools" value={`${data.kpis.availableTools}/${data.kpis.totalTools}`} icon="🧰" tone="green" />
        </div>
        <div className="mt-5 space-y-3">
          {data.myJobs?.length === 0 && (
            <div className="card p-6 text-center text-sm text-slate-500">No upcoming jobs. Enjoy the day! ☕</div>
          )}
          {data.myJobs?.map((j) => (
            <button
              key={j.id}
              onClick={() => navigate(`/engineer/jobs/${j.id}`)}
              className="card block w-full p-4 text-left transition-shadow hover:shadow-pop"
            >
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-ink-900">{j.customer.companyName}</div>
                {statusBadge(j.status)}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {fmtDate(j.scheduledDate)} · {fmtTime(j.startTime)} — {fmtTime(j.endTime)}
              </div>
              <div className="mt-2 text-xs text-slate-600">
                {j.items?.map((it: any) => it.instrument.instrumentType).join(' · ') || humanize(j.jobType)}
              </div>
              <div className="mt-2 text-[11px] font-semibold text-brand-600">VIEW DETAILS →</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── Manager view ──────────────────────────────────────────────
  const k = data.kpis;
  const dueOrder = ['OVERDUE', 'CRITICAL', 'URGENT', 'DUE_SOON', 'UPCOMING'];
  return (
    <div>
      <PageHeader
        title="Operations Dashboard"
        subtitle="Live operational picture — every number is computed from your data"
        actions={
          <Link to="/jobs?new=1" className="btn-primary">+ New Job</Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Today's Jobs" value={k.todayJobs} sub="scheduled for today" icon="🗓️" tone="blue" />
        <StatCard label="Pending" value={k.pendingJobs} sub="awaiting review" icon="📥" />
        <StatCard label="Overdue" value={k.overdueJobs} sub="past scheduled date" icon="⏰" tone="red" />
        <StatCard label="Unassigned" value={k.unassignedJobs} sub="no engineer yet" icon="🧑‍🔧" tone="amber" />
        <StatCard label="At risk" value={k.atRiskJobs} sub="this week, unassigned" icon="🚨" tone="red" />
        <StatCard label="Engineers" value={`${k.availableEngineers}/${k.totalEngineers}`} sub="currently available" icon="👷" tone="green" />
        <StatCard label="Busy engineers" value={k.busyEngineers} sub="working now" icon="💼" />
        <StatCard label="Tools added" value={k.totalTools} sub="total in inventory" icon="🧰" />
        <StatCard label="Tools calibrated" value={`${k.calibratedTools}/${k.totalTools}`} sub="valid calibration" icon="✅" tone="green" />
        <StatCard label="Tools available" value={k.availableTools} sub="free right now" icon="🔓" tone="green" />
        <StatCard label="Tools expiring" value={k.toolsExpiringSoon} sub="within 14 days" icon="⏳" tone="amber" />
        <StatCard label="Certificates" value={k.certificatesPending} sub="pending approval" icon="📄" tone="amber" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        {/* Upcoming week */}
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <h3 className="text-sm font-bold text-ink-900">Next 7 Days</h3>
            <Link to="/schedule" className="text-xs font-semibold text-brand-600 hover:underline">Open schedule board →</Link>
          </div>
          <div className="divide-y divide-slate-50">
            {data.upcomingWeek.length === 0 && <div className="px-5 py-8 text-center text-sm text-slate-400">No jobs in the next 7 days.</div>}
            {data.upcomingWeek.map((j) => (
              <Link key={j.id} to={`/jobs/${j.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-slate-50">
                <div className="w-24 shrink-0">
                  <div className="text-xs font-bold text-ink-900">{fmtDate(j.scheduledDate)}</div>
                  <div className="text-[11px] text-slate-400">{fmtTime(j.startTime)}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-800">{j.customer.companyName}</div>
                  <div className="truncate text-xs text-slate-500">{j.site.name} · {humanize(j.jobType)}</div>
                </div>
                <div className="hidden sm:block">{j.engineer ? <span className="badge bg-slate-100 text-slate-600 border border-slate-200">👷 {j.engineer.name}</span> : <span className="badge bg-amber-50 text-amber-700 border border-amber-200">Unassigned</span>}</div>
                {statusBadge(j.status)}
              </Link>
            ))}
          </div>
        </div>

        {/* Calibration due + exceptions */}
        <div className="space-y-5">
          <div className="card">
            <div className="border-b border-slate-100 px-5 py-3">
              <h3 className="text-sm font-bold text-ink-900">Calibration Due Status</h3>
            </div>
            <div className="space-y-2 px-5 py-4">
              {dueOrder.filter((s) => k.dueSummary?.[s]).map((s) => (
                <div key={s} className="flex items-center justify-between">
                  <Badge color={DUE_COLORS[s]}>{s.replace('_', ' ')}</Badge>
                  <span className="text-sm font-bold text-slate-700">{k.dueSummary[s]}</span>
                </div>
              ))}
              <Link to="/instruments" className="mt-2 inline-block text-xs font-semibold text-brand-600 hover:underline">
                View all instruments →
              </Link>
            </div>
          </div>
          <div className="card">
            <div className="border-b border-slate-100 px-5 py-3">
              <h3 className="text-sm font-bold text-ink-900">⚠ High-severity exceptions</h3>
            </div>
            <div className="px-5 py-4">
              <div className="text-3xl font-extrabold text-red-600">{k.highSeverityExceptions}</div>
              <p className="mt-1 text-xs text-slate-500">unassigned jobs, expired tools, overdue calibrations</p>
              <Link to="/exceptions" className="mt-3 inline-block text-xs font-semibold text-brand-600 hover:underline">
                Open Exceptions Center →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
