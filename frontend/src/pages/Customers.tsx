import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, Modal, Badge, fmtDate } from '../lib/ui';

export default function Customers() {
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/customers', { params: { search, pageSize: 100 } });
      setRows(r.data); setTotal(r.total);
    } finally { setLoading(false); }
  }, [search]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <PageHeader title="Customers" subtitle={`${total} customers with sites, instruments and service history`} actions={<button className="btn-primary" onClick={() => setShowNew(true)}>+ Add Customer</button>} />
      <input className="input mb-4 max-w-xs" placeholder="Search customers…" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loading ? <Loading /> : rows.length === 0 ? <EmptyState icon="🏢" title="No customers yet" hint="Add your first calibration customer." /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => (
            <div key={c.id} className="card p-4 transition-shadow hover:shadow-pop">
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-lg font-black text-brand-700">{c.companyName[0]}</div>
                <Badge color={c.status === 'ACTIVE' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-slate-100 text-slate-500 border-slate-200'}>{c.status}</Badge>
              </div>
              <div className="mt-3 text-sm font-bold text-ink-900">{c.companyName}</div>
              <div className="text-xs text-slate-400">{c.industry || '—'} · {c.customerId}</div>
              <div className="mt-3 flex items-center gap-3 text-xs text-slate-500">
                <span>📍 {c._count.sites} sites</span>
                <span>🌡️ {c._count.instruments} instruments</span>
                <span>🛠️ {c._count.jobs} jobs</span>
              </div>
              <div className="mt-3 flex gap-2">
                <button className="btn-secondary flex-1" onClick={() => api(`/customers/${c.id}`).then((r: any) => setDetail(r.data))}>View</button>
                <Link to={`/sites?customer=${c.id}`} className="btn-ghost flex-1">Sites</Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {showNew && <NewCustomer onClose={() => setShowNew(false)} onDone={() => { setShowNew(false); load(); }} />}
      {detail && <CustomerDetail data={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function NewCustomer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ companyName: '', industry: '', gstNumber: '', billingAddress: '', slaText: '', contactName: '', contactPhone: '', contactEmail: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true); setError('');
    try {
      await api('/customers', {
        method: 'POST',
        body: {
          companyName: form.companyName, industry: form.industry || undefined, gstNumber: form.gstNumber || undefined,
          billingAddress: form.billingAddress || undefined, slaText: form.slaText || undefined,
          contacts: form.contactName ? [{ name: form.contactName, phone: form.contactPhone, email: form.contactEmail, isPrimary: true }] : [],
        },
      });
      onDone();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Add Customer" wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label">Company name *</label><input className="input" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} /></div>
        <div><label className="label">Industry</label><input className="input" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} placeholder="Pharmaceuticals" /></div>
        <div><label className="label">GST number</label><input className="input" value={form.gstNumber} onChange={(e) => setForm({ ...form, gstNumber: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className="label">Billing address</label><input className="input" value={form.billingAddress} onChange={(e) => setForm({ ...form, billingAddress: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className="label">SLA</label><input className="input" value={form.slaText} onChange={(e) => setForm({ ...form, slaText: e.target.value })} placeholder="72-hour SLA for calibration visits" /></div>
        <div className="sm:col-span-2"><div className="text-xs font-bold uppercase text-slate-400">Primary contact</div></div>
        <div><label className="label">Name</label><input className="input" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></div>
        <div><label className="label">Phone</label><input className="input" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className="label">Email</label><input className="input" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} /></div>
      </div>
      {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy || !form.companyName} onClick={submit}>{busy ? 'Saving…' : 'Add customer'}</button>
      </div>
    </Modal>
  );
}

function CustomerDetail({ data, onClose }: { data: any; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={data.companyName} wide>
      <div className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><div className="text-[11px] font-bold uppercase text-slate-400">ID</div><div className="font-semibold">{data.customerId}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">GST</div><div className="font-semibold">{data.gstNumber || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Industry</div><div className="font-semibold">{data.industry || '—'}</div></div>
        <div className="col-span-2 sm:col-span-3"><div className="text-[11px] font-bold uppercase text-slate-400">Billing</div><div className="font-semibold">{data.billingAddress || '—'}</div></div>
        <div className="col-span-2 sm:col-span-3"><div className="text-[11px] font-bold uppercase text-slate-400">SLA</div><div className="font-semibold">{data.slaText || '—'}</div></div>
      </div>
      {data.contacts?.length > 0 && (
        <div className="mb-4">
          <div className="text-xs font-bold uppercase text-slate-400">Contacts</div>
          {data.contacts.map((c: any) => (
            <div key={c.id} className="mt-1 text-sm"><span className="font-semibold">{c.name}</span> <span className="text-slate-400">· {c.role || '—'}</span> <span className="text-slate-500">{c.phone} {c.email}</span></div>
          ))}
        </div>
      )}
      <div>
        <div className="text-xs font-bold uppercase text-slate-400">Sites ({data.sites?.length || 0})</div>
        <div className="mt-1 space-y-1.5">
          {data.sites?.map((s: any) => (
            <div key={s.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="font-semibold text-slate-700">📍 {s.name}</span>
              <span className="text-xs text-slate-400">{s.instruments.length} instruments</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
