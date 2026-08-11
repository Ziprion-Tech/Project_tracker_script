import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState } from '../lib/ui';

const SEV_STYLES: Record<string, { dot: string; card: string; label: string }> = {
  HIGH: { dot: 'bg-red-500', card: 'border-l-4 border-l-red-500', label: 'bg-red-50 text-red-700' },
  MEDIUM: { dot: 'bg-amber-500', card: 'border-l-4 border-l-amber-400', label: 'bg-amber-50 text-amber-700' },
  LOW: { dot: 'bg-sky-400', card: 'border-l-4 border-l-sky-300', label: 'bg-sky-50 text-sky-700' },
};

export default function Exceptions() {
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    api<any>('/exceptions').then((r) => setData(r.data)).finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;
  if (!data) return null;

  const list = filter ? data.exceptions.filter((e: any) => e.severity === filter) : data.exceptions;

  return (
    <div>
      <PageHeader title="Exception Center" subtitle="Operational issues that need attention — computed live from your data" />
      <div className="mb-4 flex gap-2">
        {['HIGH', 'MEDIUM', 'LOW'].map((s) => (
          <button key={s} onClick={() => setFilter(filter === s ? '' : s)}
            className={`badge border py-1.5 ${SEV_STYLES[s].label} ${filter === s ? 'ring-2 ring-offset-1 ring-slate-300' : ''}`}>
            {s} · {data.summary[s.toLowerCase()]}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <EmptyState icon="🎉" title="No exceptions" hint="Everything looks healthy. New exceptions appear here as they occur." />
      ) : (
        <div className="space-y-2.5">
          {list.map((e: any, i: number) => (
            <div key={i} className={`card flex items-start gap-3 p-4 ${SEV_STYLES[e.severity].card}`}>
              <div className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${SEV_STYLES[e.severity].dot}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-ink-900">{e.reason}</span>
                  <span className={`badge border ${SEV_STYLES[e.severity].label}`}>{e.severity}</span>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {e.entity} {e.entityId} · Suggested: <span className="font-semibold text-slate-600">{e.suggestedAction}</span>
                </div>
                {e.relatedJob && (
                  <button onClick={() => navigate(`/jobs/${e.relatedJob}`)} className="mt-2 text-xs font-semibold text-brand-600 hover:underline">
                    Open job → {e.relatedJob}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
