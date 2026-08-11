import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, Badge, humanize, fmtDate } from '../lib/ui';

export default function Calibration() {
  const [procedures, setProcedures] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'procedures' | 'jobs'>('procedures');

  useEffect(() => {
    (async () => {
      try {
        const [p, j] = await Promise.all([
          api<any>('/calibration/procedures'),
          api<any>('/jobs', { params: { pageSize: 100 } }),
        ]);
        setProcedures(p.data);
        setJobs(j.data);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div>
      <PageHeader title="Calibration" subtitle="Procedures, readings and results" />
      <div className="mb-4 inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        {(['procedures', 'jobs'] as const).map((v) => (
          <button key={v} onClick={() => setTab(v)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${tab === v ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-slate-700'}`}>
            {v}
          </button>
        ))}
      </div>

      {loading ? <Loading /> : tab === 'procedures' ? (
        procedures.length === 0 ? <EmptyState icon="⚗️" title="No procedures defined" /> : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {procedures.map((p) => {
              const points = JSON.parse(p.testPoints || '[]');
              return (
                <div key={p.id} className="card p-4">
                  <div className="badge border border-brand-100 bg-brand-50 text-brand-700">{p.instrumentType}</div>
                  <div className="mt-2 text-sm font-bold text-ink-900">{p.name}</div>
                  <div className="mt-1 text-xs text-slate-500">{p.steps}</div>
                  <div className="mt-3 flex items-center gap-2 text-xs">
                    <span className="text-slate-400">Test points:</span>
                    {points.map((pt: number, i: number) => (
                      <span key={i} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-600">{pt}</span>
                    ))}
                  </div>
                  {p.tolerance && <div className="mt-2 text-xs text-slate-500">Tolerance: <b className="text-slate-700">{p.tolerance}</b></div>}
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className="table-head px-4 py-2.5">Job</th>
                <th className="table-head px-4 py-2.5">Instruments</th>
                <th className="table-head px-4 py-2.5">Readings</th>
                <th className="table-head px-4 py-2.5">Results</th>
                <th className="table-head px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {jobs.map((j) => (
                <tr key={j.id} className="transition-colors hover:bg-brand-50/40">
                  <td className="px-4 py-3">
                    <Link to={`/jobs/${j.id}`} className="font-bold text-brand-700 hover:underline">{j.jobNumber}</Link>
                    <div className="text-xs text-slate-400">{j.customer.companyName}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{j.items?.length} instrument(s)</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{j._count?.readings ?? 0}</td>
                  <td className="px-4 py-3">
                    {j.results?.length ? (
                      <div className="flex gap-1">
                        {j.results.map((r: any) => (
                          <Badge key={r.id} color={r.overallResult === 'PASS' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}>{r.overallResult}</Badge>
                        ))}
                      </div>
                    ) : <span className="text-xs text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`badge border ${['IN_PROGRESS','CALIBRATION_COMPLETED'].includes(j.status) ? 'bg-green-50 text-green-700 border-green-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>{humanize(j.status)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 py-3 text-xs text-slate-400">Readings are entered by engineers in the field app — error, correction and pass/fail are computed automatically.</div>
        </div>
      )}
    </div>
  );
}
