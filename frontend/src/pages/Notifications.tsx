import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, fmtDateTime } from '../lib/ui';

const TYPE_ICON: Record<string, string> = {
  JOB_ASSIGNED: '🧑‍🔧',
  JOB_STATUS: '🔁',
  TOOL_EXPIRING: '⏳',
  SCHEDULING_FAILED: '⚠️',
  JOB_CREATED: '➕',
  CERTIFICATE: '📄',
  DEFAULT: '🔔',
};

export default function Notifications() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/notifications');
      setRows(r.data);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const markAll = async () => {
    await api('/notifications/read-all', { method: 'POST' });
    load();
  };

  return (
    <div>
      <PageHeader title="Notifications" subtitle="Job assignments, scheduling failures and tool alerts"
        actions={<button className="btn-secondary" onClick={markAll}>Mark all read</button>} />
      {loading ? <Loading /> : rows.length === 0 ? (
        <EmptyState icon="🔔" title="No notifications" />
      ) : (
        <div className="card divide-y divide-slate-50">
          {rows.map((n) => (
            <button key={n.id} onClick={() => api(`/notifications/${n.id}/read`, { method: 'POST' }).then(load)}
              className={`flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 ${n.read ? 'opacity-60' : ''}`}>
              <div className="mt-0.5 text-xl">{TYPE_ICON[n.type] || TYPE_ICON.DEFAULT}</div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-ink-900">{n.title}</div>
                <div className="mt-0.5 text-sm text-slate-600">{n.message}</div>
                <div className="mt-1 text-[11px] text-slate-400">{fmtDateTime(n.createdAt)}</div>
              </div>
              {!n.read && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-500" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
