import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, statusBadge, fmtDate, fmtTime, humanize } from '../lib/ui';

interface DayJobs {
  date: string;
  jobs: any[];
}

export default function Schedule() {
  const navigate = useNavigate();
  const [days, setDays] = useState<DayJobs[]>([]);
  const [engineers, setEngineers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'days' | 'engineer'>('days');
  const [engFilter, setEngFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [jobsRes, engRes] = await Promise.all([api<any>('/jobs?pageSize=100'), api<any>('/engineers')]);
      setEngineers(engRes.data);
      const grouped: Record<string, any[]> = {};
      for (const j of jobsRes.data) {
        if (!j.scheduledDate) continue;
        const d = new Date(j.scheduledDate);
        if (d < new Date(Date.now() - 86400000)) continue; // from today
        if (d > new Date(Date.now() + 14 * 86400000)) continue; // next 14 days
        const key = d.toISOString().slice(0, 10);
        (grouped[key] ||= []).push(j);
      }
      const dayList = Object.keys(grouped).sort().map((date) => ({ date, jobs: grouped[date] }));
      setDays(dayList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filteredEngineers = engFilter ? engineers.filter((e) => e.id === Number(engFilter)) : engineers;

  return (
    <div>
      <PageHeader title="Schedule Board" subtitle="Dispatch view — next 14 days, grouped by day or engineer" />
      <div className="mb-4 flex items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          {(['days', 'engineer'] as const).map((v) => (
            <button key={v} onClick={() => setView(v)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${view === v ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-slate-700'}`}>
              {v === 'days' ? 'By day' : 'By engineer'}
            </button>
          ))}
        </div>
        {view === 'engineer' && (
          <select className="input max-w-xs" value={engFilter} onChange={(e) => setEngFilter(e.target.value)}>
            <option value="">All engineers</option>
            {engineers.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        )}
      </div>

      {loading ? <Loading /> : view === 'days' ? (
        <div className="space-y-4">
          {days.length === 0 && <EmptyState icon="📅" title="No jobs scheduled in the next 14 days" />}
          {days.map((d) => (
            <div key={d.date} className="card">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-2.5">
                <h3 className="text-sm font-bold text-ink-900">{fmtDate(d.date)} <span className="ml-2 text-xs font-normal text-slate-400">{d.jobs.length} job{d.jobs.length === 1 ? '' : 's'}</span></h3>
                <span className={`badge border ${d.jobs.length >= 3 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-green-50 text-green-700 border-green-200'}`}>{d.jobs.length >= 3 ? 'Heavy day' : 'Manageable'}</span>
              </div>
              <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
                {d.jobs.map((j) => (
                  <button key={j.id} onClick={() => navigate(`/jobs/${j.id}`)} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-left transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-ink-900">{j.customer.companyName}</div>
                      {statusBadge(j.status)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">{j.site.name}</div>
                    <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="badge bg-white border border-slate-200">🕙 {fmtTime(j.startTime)}—{fmtTime(j.endTime)}</span>
                      <span className="badge bg-white border border-slate-200">{humanize(j.jobType)}</span>
                    </div>
                    <div className="mt-2 text-[11px]">
                      {j.engineer
                        ? <span className="font-semibold text-slate-600">👷 {j.engineer.name}</span>
                        : <span className="badge bg-amber-50 text-amber-700 border border-amber-200">Unassigned</span>}
                      {j.priority === 'CRITICAL' && <span className="ml-1 badge bg-red-100 text-red-700 border border-red-200">CRITICAL</span>}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredEngineers.map((e) => {
            const jobs = days.flatMap((d) => d.jobs).filter((j) => j.engineerId === e.id);
            return (
              <div key={e.id} className="card">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-2.5">
                  <h3 className="text-sm font-bold text-ink-900">👷 {e.name}</h3>
                  <span className={`badge border ${e.status === 'AVAILABLE' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-amber-100 text-amber-700 border-amber-200'}`}>{humanize(e.status)} · {jobs.length} jobs</span>
                </div>
                <div className="divide-y divide-slate-50">
                  {jobs.length === 0 && <div className="px-5 py-6 text-center text-xs text-slate-400">No jobs in window</div>}
                  {jobs.map((j) => (
                    <button key={j.id} onClick={() => navigate(`/jobs/${j.id}`)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-slate-50">
                      <div className="w-20 shrink-0 text-xs font-bold text-slate-700">{fmtDate(j.scheduledDate).slice(0, 6)}</div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-slate-800">{j.customer.companyName} — {j.site.name}</div>
                        <div className="text-[11px] text-slate-400">{j.jobNumber} · {fmtTime(j.startTime)}</div>
                      </div>
                      {statusBadge(j.status)}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
