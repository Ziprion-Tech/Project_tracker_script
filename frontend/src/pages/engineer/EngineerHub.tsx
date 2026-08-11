import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { statusBadge, fmtTime, fmtDate, humanize, Loading, EmptyState } from '../../lib/ui';

const STATUS_ORDER = ['IN_PROGRESS','TRAVELING','ARRIVED','DISPATCHED','TOOLS_ASSIGNED','ENGINEER_ASSIGNED','SCHEDULED','CALIBRATION_COMPLETED','REPORT_GENERATION','CUSTOMER_APPROVAL'];

export default function EngineerHub() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<any[]>([]);
  const [tools, setTools] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const [j, t, n] = await Promise.all([
          api<any>('/jobs', { params: { pageSize: 100 } }),
          api<any>('/tools'),
          api<any>('/notifications'),
        ]);
        setJobs(j.data);
        setTools(t.data.filter((x: any) => x.status === 'ASSIGNED'));
        setUnread(n.data.filter((x: any) => !x.read).length);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const todays = jobs.filter((j) => j.scheduledDate?.slice(0, 10) === today);
  const upcoming = jobs
    .filter((j) => j.scheduledDate?.slice(0, 10) !== today && ['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED'].includes(j.status))
    .sort((a, b) => String(a.scheduledDate).localeCompare(String(b.scheduledDate)));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-2xl px-0 pb-24">
      {/* header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="text-2xl font-extrabold tracking-tight text-ink-900">{greeting}, {user?.name.split(' ')[0]}</div>
          <div className="text-sm text-slate-500">{todays.length} job{todays.length === 1 ? '' : 's'} today</div>
        </div>
        <Link to="/notifications" className="relative rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          🔔
          {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">{unread}</span>}
        </Link>
      </div>

      {/* stats */}
      <div className="mt-5 grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-brand-600 p-3 text-white">
          <div className="text-2xl font-extrabold">{todays.length}</div>
          <div className="text-[11px] font-medium text-brand-100">Today</div>
        </div>
        <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
          <div className="text-2xl font-extrabold text-ink-900">{upcoming.length}</div>
          <div className="text-[11px] font-medium text-slate-500">Upcoming</div>
        </div>
        <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
          <div className="text-2xl font-extrabold text-ink-900">{tools.length}</div>
          <div className="text-[11px] font-medium text-slate-500">My tools</div>
        </div>
      </div>

      {/* Today's jobs */}
      <div className="mt-7">
        <h2 className="mb-2.5 text-sm font-bold uppercase tracking-wide text-slate-500">Today's Jobs</h2>
        {todays.length === 0 && <EmptyState icon="☕" title="No jobs scheduled today" hint="Enjoy the free time — new assignments will appear here." />}
        <div className="space-y-3">
          {[...todays].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)).map((j) => (
            <button key={j.id} onClick={() => navigate(`/engineer/jobs/${j.id}`)} className="card block w-full overflow-hidden text-left transition-shadow hover:shadow-pop">
              <div className={`h-1 ${j.status === 'IN_PROGRESS' ? 'bg-green-500' : j.status === 'DISPATCHED' || j.status === 'TRAVELING' ? 'bg-cyan-500' : 'bg-brand-500'}`} />
              <div className="p-4">
                <div className="flex items-center justify-between">
                  <div className="text-base font-extrabold text-ink-900">{j.customer.companyName}</div>
                  {statusBadge(j.status)}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">{j.site.name} · {j.site.address}</div>
                <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                  <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono font-bold">{fmtTime(j.startTime)}</span>
                  <span className="rounded-lg bg-slate-100 px-2 py-1">{humanize(j.jobType)}</span>
                  {j.priority === 'CRITICAL' && <span className="rounded-lg bg-red-100 px-2 py-1 font-bold text-red-700">CRITICAL</span>}
                </div>
                <div className="mt-3 flex gap-2">
                  <span className="flex-1 rounded-lg bg-brand-600 py-2 text-center text-xs font-bold text-white">VIEW DETAILS</span>
                  <span className="flex-1 rounded-lg bg-slate-100 py-2 text-center text-xs font-bold text-slate-600">🧭 NAVIGATE</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Upcoming */}
      <div className="mt-7">
        <h2 className="mb-2.5 text-sm font-bold uppercase tracking-wide text-slate-500">Upcoming Jobs</h2>
        <div className="space-y-2.5">
          {upcoming.map((j) => (
            <button key={j.id} onClick={() => navigate(`/engineer/jobs/${j.id}`)} className="card flex w-full items-center gap-3 p-3.5 text-left transition-shadow hover:shadow-pop">
              <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-slate-100 py-1.5">
                <span className="text-sm font-extrabold text-ink-900">{fmtDate(j.scheduledDate).split(' ')[0]}</span>
                <span className="text-[9px] font-bold uppercase text-slate-400">{fmtDate(j.scheduledDate).split(' ')[1]}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-ink-900">{j.customer.companyName}</div>
                <div className="truncate text-xs text-slate-500">{j.site.name} · {fmtTime(j.startTime)}</div>
              </div>
              {statusBadge(j.status)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
