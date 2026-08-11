import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, fmtDateTime, humanize } from '../lib/ui';

export default function AuditLog() {
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/audit-logs', { params: { page, pageSize: 50 } });
      setRows(r.data); setTotal(r.total);
    } finally { setLoading(false); }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const actionColor = (a: string) => {
    if (a.includes('OVERRIDE')) return 'bg-amber-50 text-amber-700 border-amber-200';
    if (a.includes('DELETE') || a.includes('FAIL')) return 'bg-red-50 text-red-700 border-red-200';
    if (a.includes('CREATE') || a.includes('ASSIGN') || a.includes('APPROVE') || a.includes('COMPLETE')) return 'bg-green-50 text-green-700 border-green-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
  };

  return (
    <div>
      <PageHeader title="Audit Log" subtitle={`${total} events · append-only trail of every important action`} />
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState icon="📝" title="No audit events yet" /> : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className="table-head px-4 py-2.5">When</th>
                <th className="table-head px-4 py-2.5">User</th>
                <th className="table-head px-4 py-2.5">Action</th>
                <th className="table-head px-4 py-2.5">Entity</th>
                <th className="table-head px-4 py-2.5">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map((l) => (
                <tr key={l.id} className="transition-colors hover:bg-slate-50/60">
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">{fmtDateTime(l.createdAt)}</td>
                  <td className="px-4 py-2.5 text-xs font-semibold text-slate-700">{l.user?.name || 'System'}</td>
                  <td className="px-4 py-2.5"><span className={`badge border ${actionColor(l.action)}`}>{humanize(l.action)}</span></td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{l.entity} {l.entityId ? `#${l.entityId}` : ''}</td>
                  <td className="max-w-xs truncate px-4 py-2.5 text-xs text-slate-400">{l.note || (l.after || '').slice(0, 80)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>Page {page}</span>
            <div className="flex gap-2">
              <button className="btn-secondary px-3 py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button>
              <button className="btn-secondary px-3 py-1" disabled={page * 50 >= total} onClick={() => setPage(page + 1)}>Next →</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
