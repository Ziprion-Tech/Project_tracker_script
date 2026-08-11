import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, Modal, Badge, DUE_COLORS, humanize, fmtDate, initials } from '../lib/ui';

export default function Instruments() {
  const [sp] = useSearchParams();
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [dueFilter, setDueFilter] = useState('');
  const [sites, setSites] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [siteFilter, setSiteFilter] = useState(sp.get('site') || '');
  const [search, setSearch] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/instruments', { params: { search, due: dueFilter, siteId: siteFilter || undefined, pageSize: 200 } });
      setRows(r.data); setTotal(r.total);
    } finally { setLoading(false); }
  }, [search, dueFilter, siteFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api<any>('/sites?pageSize=100').then((r) => setSites(r.data));
    api<any>('/customers?pageSize=100').then((r) => setCustomers(r.data));
  }, []);

  const dueCounts = rows.reduce((acc: Record<string, number>, i: any) => {
    acc[i.due.status] = (acc[i.due.status] || 0) + 1;
    return acc;
  }, {});

  return (
    <div>
      <PageHeader title="Instruments" subtitle={`${total} instruments · auto-calibration-due engine active`} actions={<button className="btn-primary" onClick={() => setShowNew(true)}>+ Add Instrument</button>} />

      {/* Due summary chips */}
      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(dueCounts).map(([s, n]) => (
          <button key={s} onClick={() => setDueFilter(dueFilter === s ? '' : s)}
            className={`badge border py-1.5 ${dueFilter === s ? 'ring-2 ring-brand-400' : ''} ${DUE_COLORS[s]}`}>
            {humanize(s)} · {n}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search ID, model, serial…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input max-w-xs" value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)}>
          <option value="">All sites</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>

      {loading ? <Loading /> : rows.length === 0 ? <EmptyState icon="🌡️" title="No instruments found" /> : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className="table-head px-4 py-2.5">Instrument</th>
                <th className="table-head px-4 py-2.5">Type / Model</th>
                <th className="table-head px-4 py-2.5">Site</th>
                <th className="table-head px-4 py-2.5">Next due</th>
                <th className="table-head px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map((i) => (
                <tr key={i.id} onClick={() => setDetail(i)} className="cursor-pointer transition-colors hover:bg-brand-50/40">
                  <td className="px-4 py-3">
                    <div className="font-bold text-brand-700">{i.instrumentId}</div>
                    <div className="text-[11px] text-slate-400">SN {i.serialNumber || '—'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{i.instrumentType}</div>
                    <div className="text-xs text-slate-400">{i.model}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    <div className="font-semibold text-slate-600">{i.site?.name}</div>
                    <div className="text-slate-400">{i.site?.customer?.companyName}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{fmtDate(i.nextCalibrationDueDate)}</td>
                  <td className="px-4 py-3">
                    <Badge color={DUE_COLORS[i.due.status]}>
                      {humanize(i.due.status)}{i.due.daysRemaining != null && i.due.daysRemaining >= 0 ? ` · ${i.due.daysRemaining}d` : ''}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showNew && <NewInstrument sites={sites} customers={customers} onClose={() => setShowNew(false)} onDone={() => { setShowNew(false); load(); }} />}
      {detail && <InstrumentDetail data={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function NewInstrument({ sites, customers, onClose, onDone }: { sites: any[]; customers: any[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ siteId: '', instrumentType: '', manufacturer: '', model: '', serialNumber: '', rangeMin: '', rangeMax: '', unit: '', accuracy: '', calibrationIntervalMonths: '12', lastCalibrationDate: '', calibrationProcedure: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const site = sites.find((s) => s.id === Number(form.siteId));

  const submit = async () => {
    setBusy(true); setError('');
    try {
      await api('/instruments', {
        method: 'POST',
        body: {
          siteId: Number(form.siteId),
          customerId: site.customerId,
          instrumentType: form.instrumentType,
          manufacturer: form.manufacturer || undefined, model: form.model || undefined,
          serialNumber: form.serialNumber || undefined,
          rangeMin: form.rangeMin ? Number(form.rangeMin) : undefined, rangeMax: form.rangeMax ? Number(form.rangeMax) : undefined,
          unit: form.unit || undefined, accuracy: form.accuracy || undefined,
          calibrationIntervalMonths: Number(form.calibrationIntervalMonths),
          lastCalibrationDate: form.lastCalibrationDate ? new Date(form.lastCalibrationDate).toISOString() : undefined,
          calibrationProcedure: form.calibrationProcedure || undefined,
        },
      });
      onDone();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Add Instrument" wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label">Site *</label>
          <select className="input" value={form.siteId} onChange={(e) => setForm({ ...form, siteId: e.target.value })}>
            <option value="">Select…</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name} ({customers.find((c) => c.id === s.customerId)?.companyName})</option>)}
          </select>
        </div>
        <div><label className="label">Instrument type *</label><input className="input" value={form.instrumentType} onChange={(e) => setForm({ ...form, instrumentType: e.target.value })} placeholder="Temperature Sensor" /></div>
        <div><label className="label">Manufacturer</label><input className="input" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} /></div>
        <div><label className="label">Model</label><input className="input" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /></div>
        <div><label className="label">Serial number</label><input className="input" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></div>
        <div><label className="label">Accuracy</label><input className="input" value={form.accuracy} onChange={(e) => setForm({ ...form, accuracy: e.target.value })} placeholder="±0.1°C" /></div>
        <div><label className="label">Range min</label><input className="input" type="number" value={form.rangeMin} onChange={(e) => setForm({ ...form, rangeMin: e.target.value })} /></div>
        <div><label className="label">Range max</label><input className="input" type="number" value={form.rangeMax} onChange={(e) => setForm({ ...form, rangeMax: e.target.value })} /></div>
        <div><label className="label">Unit</label><input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="°C, bar, V" /></div>
        <div><label className="label">Interval (months) *</label><input className="input" type="number" min={1} max={60} value={form.calibrationIntervalMonths} onChange={(e) => setForm({ ...form, calibrationIntervalMonths: e.target.value })} /></div>
        <div><label className="label">Last calibration date</label><input className="input" type="date" value={form.lastCalibrationDate} onChange={(e) => setForm({ ...form, lastCalibrationDate: e.target.value })} /></div>
        <div><label className="label">Procedure</label><input className="input" value={form.calibrationProcedure} onChange={(e) => setForm({ ...form, calibrationProcedure: e.target.value })} placeholder="PT100 Comparison" /></div>
      </div>
      {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy || !form.siteId || !form.instrumentType} onClick={submit}>{busy ? 'Saving…' : 'Add instrument'}</button>
      </div>
    </Modal>
  );
}

function InstrumentDetail({ data, onClose }: { data: any; onClose: () => void }) {
  const [full, setFull] = useState<any>(data);
  useEffect(() => {
    api(`/instruments/${data.id}`).then((r: any) => setFull(r.data)).catch(() => {});
  }, [data.id]);

  return (
    <Modal open onClose={onClose} title={`${full.instrumentId} — ${full.instrumentType}`} wide>
      <div className="mb-4 flex items-center gap-2">
        <Badge color={DUE_COLORS[full.due?.status]}>{humanize(full.due?.status)}{full.due?.daysRemaining != null && full.due.daysRemaining >= 0 ? ` · ${full.due.daysRemaining}d remaining` : ''}</Badge>
        <span className="text-xs text-slate-400">next due {fmtDate(full.nextCalibrationDueDate)}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Model</div><div className="font-semibold">{full.model || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Serial</div><div className="font-semibold">{full.serialNumber || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Range</div><div className="font-semibold">{full.rangeMin != null ? `${full.rangeMin}–${full.rangeMax} ${full.unit}` : '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Accuracy</div><div className="font-semibold">{full.accuracy || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Interval</div><div className="font-semibold">{full.calibrationIntervalMonths} months</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Site</div><div className="font-semibold">{full.site?.name}</div></div>
      </div>
      {full.calibrationHistory?.length > 0 && (
        <div className="mt-4">
          <div className="text-xs font-bold uppercase text-slate-400">Calibration history</div>
          <div className="mt-1 space-y-1">
            {full.calibrationHistory.map((h: any) => (
              <div key={h.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                <span>{fmtDate(h.calibratedAt)}</span>
                <Badge color={h.result === 'PASS' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}>{h.result}</Badge>
                <span className="text-slate-400">next due {fmtDate(h.nextDueDate)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {full.certificates?.length > 0 && (
        <div className="mt-4">
          <div className="text-xs font-bold uppercase text-slate-400">Certificates</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {full.certificates.map((c: any) => (
              <span key={c.id} className="badge border border-slate-200 bg-white text-slate-600">{c.certificateNumber}</span>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
