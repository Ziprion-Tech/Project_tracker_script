import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, Modal, Badge, TOOL_STATUS_COLORS, humanize, fmtDate, fmtDateTime } from '../lib/ui';

export default function Tools() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/tools');
      setRows(r.data);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = filter ? rows.filter((t) => t.status === filter || t.calValidity === filter) : rows;
  const available = rows.filter((t) => t.status === 'AVAILABLE').length;
  const expired = rows.filter((t) => t.calValidity === 'EXPIRED').length;

  return (
    <div>
      <PageHeader title="Tools & Reference Standards" subtitle={`${rows.length} tools · ${available} available · ${expired} with expired calibration`} actions={<button className="btn-primary" onClick={() => setShowNew(true)}>+ Add Tool</button>} />

      <div className="mb-4 flex flex-wrap gap-2">
        {['AVAILABLE','ASSIGNED','EXPIRED','VALID','EXPIRING'].map((s) => (
          <button key={s} onClick={() => setFilter(filter === s ? '' : s)}
            className={`badge border py-1.5 ${filter === s ? 'ring-2 ring-brand-400 bg-brand-50 text-brand-700 border-brand-200' : 'bg-white text-slate-600 border-slate-200'}`}>
            {humanize(s)}
          </button>
        ))}
      </div>

      {loading ? <Loading /> : filtered.length === 0 ? <EmptyState icon="🧰" title="No tools found" /> : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className="table-head px-4 py-2.5">Tool</th>
                <th className="table-head px-4 py-2.5">Type / Accuracy</th>
                <th className="table-head px-4 py-2.5">Calibration due</th>
                <th className="table-head px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((t) => (
                <tr key={t.id} onClick={() => setDetail(t)} className={`cursor-pointer transition-colors hover:bg-brand-50/40 ${t.calValidity === 'EXPIRED' ? 'bg-red-50/50' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="font-bold text-brand-700">{t.model || t.toolId}</div>
                    <div className="text-[11px] text-slate-400">{t.toolId} · SN {t.serialNumber || '—'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{t.toolType.name}</div>
                    <div className="text-xs text-slate-400">{t.accuracy || '—'}{t.rangeMin != null ? ` · ${t.rangeMin}–${t.rangeMax} ${t.unit}` : ''}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className={t.calValidity === 'EXPIRED' ? 'font-bold text-red-600' : t.calValidity === 'EXPIRING' ? 'font-bold text-amber-600' : 'text-slate-500'}>
                      {fmtDate(t.calibrationDueDate)}
                    </div>
                    {t.daysUntilCal != null && t.daysUntilCal <= 90 && (
                      <div className="text-[11px] text-slate-400">{t.daysUntilCal < 0 ? 'expired' : `${t.daysUntilCal} days`}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge color={TOOL_STATUS_COLORS[t.status]}>{humanize(t.status)}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showNew && <NewTool onClose={() => setShowNew(false)} onDone={() => { setShowNew(false); load(); }} />}
      {detail && <ToolDetail data={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function NewTool({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ toolTypeName: '', manufacturer: '', model: '', serialNumber: '', rangeMin: '', rangeMax: '', unit: '', accuracy: '', location: '', calibrationDate: '', calibrationMonths: '12' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true); setError('');
    try {
      const calDate = form.calibrationDate ? new Date(form.calibrationDate) : undefined;
      const due = calDate ? new Date(calDate.getTime()) : undefined;
      if (due) due.setMonth(due.getMonth() + Number(form.calibrationMonths));
      await api('/tools', {
        method: 'POST',
        body: {
          toolTypeName: form.toolTypeName,
          manufacturer: form.manufacturer || undefined, model: form.model || undefined,
          serialNumber: form.serialNumber || undefined,
          rangeMin: form.rangeMin ? Number(form.rangeMin) : undefined, rangeMax: form.rangeMax ? Number(form.rangeMax) : undefined,
          unit: form.unit || undefined, accuracy: form.accuracy || undefined, location: form.location || undefined,
          calibrationDate: calDate?.toISOString(), calibrationDueDate: due?.toISOString(),
        },
      });
      onDone();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Add Tool" wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label">Tool type *</label><input className="input" value={form.toolTypeName} onChange={(e) => setForm({ ...form, toolTypeName: e.target.value })} placeholder="Temperature Calibrator" /></div>
        <div><label className="label">Model</label><input className="input" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Fluke 724" /></div>
        <div><label className="label">Manufacturer</label><input className="input" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} /></div>
        <div><label className="label">Serial number</label><input className="input" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></div>
        <div><label className="label">Range min</label><input className="input" type="number" value={form.rangeMin} onChange={(e) => setForm({ ...form, rangeMin: e.target.value })} /></div>
        <div><label className="label">Range max</label><input className="input" type="number" value={form.rangeMax} onChange={(e) => setForm({ ...form, rangeMax: e.target.value })} /></div>
        <div><label className="label">Unit</label><input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
        <div><label className="label">Accuracy</label><input className="input" value={form.accuracy} onChange={(e) => setForm({ ...form, accuracy: e.target.value })} /></div>
        <div><label className="label">Location</label><input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
        <div><label className="label">Last calibration date</label><input className="input" type="date" value={form.calibrationDate} onChange={(e) => setForm({ ...form, calibrationDate: e.target.value })} /></div>
        <div><label className="label">Calibration interval (months)</label><input className="input" type="number" min={1} value={form.calibrationMonths} onChange={(e) => setForm({ ...form, calibrationMonths: e.target.value })} /></div>
      </div>
      {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy || !form.toolTypeName} onClick={submit}>{busy ? 'Saving…' : 'Add tool'}</button>
      </div>
    </Modal>
  );
}

function ToolDetail({ data, onClose }: { data: any; onClose: () => void }) {
  const [full, setFull] = useState<any>(data);
  const [calForm, setCalForm] = useState({ date: '', months: '12' });
  const [msg, setMsg] = useState('');

  useEffect(() => { api(`/tools/${data.id}`).then((r: any) => setFull(r.data)).catch(() => {}); }, [data.id]);

  const recordCal = async () => {
    try {
      await api(`/tools/${full.id}/record-calibration`, {
        method: 'POST',
        body: { calibratedAt: new Date(calForm.date).toISOString(), months: Number(calForm.months) },
      });
      setMsg('Calibration recorded — tool validity updated ✓');
      const r = await api<any>(`/tools/${full.id}`);
      setFull(r.data);
    } catch (e: any) { setMsg(e.message); }
  };

  return (
    <Modal open onClose={onClose} title={full.model || full.toolId} wide>
      <div className="mb-4 flex items-center gap-2">
        <Badge color={TOOL_STATUS_COLORS[full.status]}>{humanize(full.status)}</Badge>
        {full.calibrationDueDate && (
          <span className={`text-xs ${new Date(full.calibrationDueDate) < new Date() ? 'font-bold text-red-600' : 'text-slate-400'}`}>
            Calibration due {fmtDate(full.calibrationDueDate)}
          </span>
        )}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Type</div><div className="font-semibold">{full.toolType?.name}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Serial</div><div className="font-semibold">{full.serialNumber || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Accuracy</div><div className="font-semibold">{full.accuracy || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Range</div><div className="font-semibold">{full.rangeMin != null ? `${full.rangeMin}–${full.rangeMax} ${full.unit}` : '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Location</div><div className="font-semibold">{full.location || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Asset</div><div className="font-semibold">{full.assetNumber || '—'}</div></div>
      </div>

      {full.status !== 'RETIRED' && (
        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-xs font-bold uppercase text-slate-500">Record tool calibration</div>
          <div className="mt-2 flex gap-2">
            <input className="input" type="date" value={calForm.date} onChange={(e) => setCalForm({ ...calForm, date: e.target.value })} />
            <input className="input w-28" type="number" min={1} value={calForm.months} onChange={(e) => setCalForm({ ...calForm, months: e.target.value })} />
            <button className="btn-primary shrink-0" disabled={!calForm.date} onClick={recordCal}>Record</button>
          </div>
          {msg && <div className="mt-2 text-xs font-medium text-brand-700">{msg}</div>}
        </div>
      )}

      {full.calibrationHistory?.length > 0 && (
        <div className="mb-4">
          <div className="text-xs font-bold uppercase text-slate-400">Calibration history</div>
          <div className="mt-1 space-y-1">
            {full.calibrationHistory.map((h: any) => (
              <div key={h.id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                <span>{fmtDate(h.calibratedAt)}</span>
                <span className="text-slate-400">due {fmtDate(h.dueDate)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {full.maintenance?.length > 0 && (
        <div>
          <div className="text-xs font-bold uppercase text-slate-400">Maintenance</div>
          <div className="mt-1 space-y-1">
            {full.maintenance.slice(0, 3).map((m: any) => (
              <div key={m.id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                <span>{m.type} — {m.description}</span>
                <span className="text-slate-400">{fmtDateTime(m.date)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
