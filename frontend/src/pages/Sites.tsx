import { useCallback, useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, Modal, Badge } from '../lib/ui';

export default function Sites() {
  const [sp] = useSearchParams();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerFilter, setCustomerFilter] = useState(sp.get('customer') || '');
  const [showNew, setShowNew] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/sites', { params: { customerId: customerFilter || undefined, pageSize: 100 } });
      setRows(r.data);
    } finally { setLoading(false); }
  }, [customerFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { api<any>('/customers?pageSize=100').then((r) => setCustomers(r.data)); }, []);

  return (
    <div>
      <PageHeader title="Sites" subtitle="Customer locations with GPS, access and safety requirements" actions={<button className="btn-primary" onClick={() => setShowNew(true)}>+ Add Site</button>} />
      <select className="input mb-4 max-w-xs" value={customerFilter} onChange={(e) => setCustomerFilter(e.target.value)}>
        <option value="">All customers</option>
        {customers.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
      </select>

      {loading ? <Loading /> : rows.length === 0 ? <EmptyState icon="📍" title="No sites found" /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((s) => (
            <div key={s.id} className="card p-4 transition-shadow hover:shadow-pop">
              <div className="flex items-start justify-between">
                <div className="text-sm font-bold text-ink-900">📍 {s.name}</div>
                <Badge color={s.status === 'ACTIVE' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-slate-100 text-slate-500 border-slate-200'}>{s.status}</Badge>
              </div>
              <div className="text-xs text-slate-400">{s.customer.companyName}</div>
              <div className="mt-2 text-xs text-slate-500">{s.address}</div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>🌡️ {s._count.instruments} instruments</span>
                {s.latitude && <span>🌐 {s.latitude.toFixed(2)}, {s.longitude?.toFixed(2)}</span>}
                <span>⏰ {s.workingHours || '—'}</span>
              </div>
              <Link to={`/instruments?site=${s.id}`} className="mt-3 inline-block text-xs font-semibold text-brand-600 hover:underline">View instruments →</Link>
            </div>
          ))}
        </div>
      )}

      {showNew && <NewSite customers={customers} onClose={() => setShowNew(false)} onDone={() => { setShowNew(false); load(); }} />}
    </div>
  );
}

function NewSite({ customers, onClose, onDone }: { customers: any[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ customerId: '', name: '', address: '', latitude: '', longitude: '', contactPerson: '', contactNumber: '', workingHours: '', accessRequirements: '', safetyRequirements: '', priority: '3' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true); setError('');
    try {
      await api('/sites', {
        method: 'POST',
        body: {
          customerId: Number(form.customerId), name: form.name, address: form.address || undefined,
          latitude: form.latitude ? Number(form.latitude) : undefined, longitude: form.longitude ? Number(form.longitude) : undefined,
          contactPerson: form.contactPerson || undefined, contactNumber: form.contactNumber || undefined,
          workingHours: form.workingHours || undefined, accessRequirements: form.accessRequirements || undefined,
          safetyRequirements: form.safetyRequirements || undefined, priority: Number(form.priority),
        },
      });
      onDone();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Add Site" wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label">Customer *</label>
          <select className="input" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
            <option value="">Select…</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
          </select>
        </div>
        <div><label className="label">Site name *</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Kolkata Plant" /></div>
        <div className="sm:col-span-2"><label className="label">Address</label><input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
        <div><label className="label">GPS latitude</label><input className="input" type="number" step="0.0001" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} /></div>
        <div><label className="label">GPS longitude</label><input className="input" type="number" step="0.0001" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} /></div>
        <div><label className="label">Contact person</label><input className="input" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></div>
        <div><label className="label">Contact number</label><input className="input" value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} /></div>
        <div><label className="label">Working hours</label><input className="input" value={form.workingHours} onChange={(e) => setForm({ ...form, workingHours: e.target.value })} placeholder="09:00-18:00" /></div>
        <div><label className="label">Priority (1=highest)</label><input className="input" type="number" min={1} max={5} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} /></div>
        <div><label className="label">Access requirements</label><input className="input" value={form.accessRequirements} onChange={(e) => setForm({ ...form, accessRequirements: e.target.value })} /></div>
        <div><label className="label">Safety requirements</label><input className="input" value={form.safetyRequirements} onChange={(e) => setForm({ ...form, safetyRequirements: e.target.value })} /></div>
      </div>
      {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy || !form.customerId || !form.name} onClick={submit}>{busy ? 'Saving…' : 'Add site'}</button>
      </div>
    </Modal>
  );
}
