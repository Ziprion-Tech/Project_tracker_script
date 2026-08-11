import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { PageHeader, Loading, statusBadge, humanize, fmtDate, fmtTime, EmptyState, Modal } from '../lib/ui';
import { useAuth } from '../lib/auth';

const JOB_TYPES = ['SCHEDULED_CALIBRATION','CUSTOMER_REQUEST','BREAKDOWN','RECALIBRATION','VERIFICATION','INSPECTION','AMC_VISIT','EMERGENCY_SERVICE'];

export default function Jobs() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [jobs, setJobs] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(sp.get('new') === '1');
  const isManager = user?.role === 'ADMIN' || user?.role === 'SERVICE_MANAGER';

  const status = sp.get('status') || '';
  const search = sp.get('q') || '';
  const page = Number(sp.get('page') || '1');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/jobs', { params: { status, search, page, pageSize: 20 } });
      setJobs(r.data);
      setTotal(r.total);
    } finally {
      setLoading(false);
    }
  }, [status, search, page]);

  useEffect(() => { load(); }, [load]);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v); else next.delete(k);
    setSp(next, { replace: true });
  };

  return (
    <div>
      <PageHeader
        title={isManager ? 'Service Jobs' : 'My Jobs'}
        subtitle={`${total} job${total === 1 ? '' : 's'} · full state machine with audit history`}
        actions={isManager ? <button className="btn-primary" onClick={() => setShowNew(true)}>+ Create Job</button> : undefined}
      />

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          className="input max-w-xs"
          placeholder="Search job number…"
          defaultValue={search}
          onKeyDown={(e) => { if (e.key === 'Enter') setParam('q', (e.target as HTMLInputElement).value); }}
        />
        <select className="input max-w-xs" value={status} onChange={(e) => setParam('status', e.target.value)}>
          <option value="">All statuses</option>
          {['NEW','PENDING_REVIEW','READY_FOR_SCHEDULING','SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED','TRAVELING','ARRIVED','IN_PROGRESS','CALIBRATION_COMPLETED','REPORT_GENERATION','CUSTOMER_APPROVAL','COMPLETED','INVOICED','CANCELLED','ON_HOLD','FAILED','PARTIALLY_COMPLETED'].map((s) => (
            <option key={s} value={s}>{humanize(s)}</option>
          ))}
        </select>
      </div>

      {loading ? <Loading /> : jobs.length === 0 ? (
        <EmptyState icon="🛠️" title="No jobs found" hint={isManager ? 'Create a calibration job to get started.' : 'No jobs assigned to you yet.'} />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className="table-head px-4 py-2.5">Job</th>
                <th className="table-head px-4 py-2.5">Customer / Site</th>
                <th className="table-head px-4 py-2.5">Type</th>
                <th className="table-head px-4 py-2.5">Scheduled</th>
                <th className="table-head px-4 py-2.5">Engineer</th>
                <th className="table-head px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {jobs.map((j) => (
                <tr key={j.id} onClick={() => navigate(`/jobs/${j.id}`)} className="cursor-pointer transition-colors hover:bg-brand-50/40">
                  <td className="px-4 py-3 font-bold text-brand-700">{j.jobNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{j.customer.companyName}</div>
                    <div className="text-xs text-slate-400">{j.site.name}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{humanize(j.jobType)}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{fmtDate(j.scheduledDate)} {fmtTime(j.startTime)}</td>
                  <td className="px-4 py-3 text-xs">
                    {j.engineer ? <span className="font-semibold text-slate-700">{j.engineer.name}</span> : <span className="badge bg-amber-50 text-amber-700 border border-amber-200">Unassigned</span>}
                  </td>
                  <td className="px-4 py-3">{statusBadge(j.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>Page {page} · {total} total</span>
            <div className="flex gap-2">
              <button className="btn-secondary" disabled={page <= 1} onClick={() => setParam('page', String(page - 1))}>← Prev</button>
              <button className="btn-secondary" disabled={page * 20 >= total} onClick={() => setParam('page', String(page + 1))}>Next →</button>
            </div>
          </div>
        </div>
      )}

      {showNew && <NewJobModal onClose={() => setShowNew(false)} onCreated={(id) => navigate(`/jobs/${id}`)} />}
    </div>
  );
}

// ── create job modal ────────────────────────────────────────────
function NewJobModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const [customers, setCustomers] = useState<any[]>([]);
  const [sites, setSites] = useState<any[]>([]);
  const [instruments, setInstruments] = useState<any[]>([]);
  const [skills, setSkills] = useState<any[]>([]);
  const [toolTypes, setToolTypes] = useState<any[]>([]);
  const [form, setForm] = useState<{
    customerId: string; siteId: string; jobType: string; priority: string;
    scheduledDate: string; slaHours: string;
    requiredSkills: string[]; requiredToolTypes: string[]; instrumentIds: number[];
    notes: string;
  }>({
    customerId: '', siteId: '', jobType: 'SCHEDULED_CALIBRATION', priority: 'NORMAL',
    scheduledDate: '', slaHours: '48',
    requiredSkills: [], requiredToolTypes: [], instrumentIds: [],
    notes: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<any>('/customers?pageSize=100').then((r) => setCustomers(r.data));
    api<any>('/engineers/matrix/skills').then((r) => setSkills(r.data.flatMap((c: any) => c.skills)));
    api<any>('/tools').then((r) => {
      const types = [...new Set(r.data.map((t: any) => t.toolType.name))];
      setToolTypes(types);
    });
  }, []);

  // load instruments for the selected site
  useEffect(() => {
    if (!form.siteId) { setInstruments([]); return; }
    api<any>('/instruments', { params: { siteId: form.siteId, pageSize: 100 } })
      .then((r) => setInstruments(r.data))
      .catch(() => setInstruments([]));
  }, [form.siteId]);

  const loadSites = async (customerId: string) => {
    if (!customerId) { setSites([]); return; }
    const r = await api<any>('/sites', { params: { customerId } });
    setSites(r.data);
  };

  const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const submit = async () => {
    setBusy(true); setError('');
    try {
      const r = await api<any>('/jobs', {
        method: 'POST',
        body: {
          customerId: Number(form.customerId),
          siteId: Number(form.siteId),
          jobType: form.jobType,
          priority: form.priority,
          slaHours: form.slaHours ? Number(form.slaHours) : undefined,
          scheduledDate: form.scheduledDate ? new Date(form.scheduledDate).toISOString() : undefined,
          requiredSkills: form.requiredSkills,
          requiredToolTypes: form.requiredToolTypes,
          instrumentIds: form.instrumentIds,
          notes: form.notes || undefined,
        },
      });
      onCreated(r.data.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Create Calibration Job" wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Customer *</label>
          <select className="input" value={form.customerId} onChange={(e) => { setForm({ ...form, customerId: e.target.value, siteId: '' }); loadSites(e.target.value); }}>
            <option value="">Select customer…</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Site *</label>
          <select className="input" value={form.siteId} onChange={(e) => setForm({ ...form, siteId: e.target.value })} disabled={!form.customerId}>
            <option value="">Select site…</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Job type *</label>
          <select className="input" value={form.jobType} onChange={(e) => setForm({ ...form, jobType: e.target.value })}>
            {JOB_TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Priority</label>
          <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            {['LOW','NORMAL','HIGH','CRITICAL'].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Scheduled date</label>
          <input className="input" type="date" value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} />
        </div>
        <div>
          <label className="label">SLA (hours)</label>
          <input className="input" type="number" min={1} value={form.slaHours} onChange={(e) => setForm({ ...form, slaHours: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Required skills</label>
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s: any) => (
              <button key={s.id} type="button"
                onClick={() => setForm({ ...form, requiredSkills: toggle(form.requiredSkills, s.name) })}
                className={`badge border ${form.requiredSkills.includes(s.name) ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-200 hover:border-brand-300'}`}>
                {s.name}
              </button>
            ))}
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label">Required tool types</label>
          <div className="flex flex-wrap gap-1.5">
            {toolTypes.map((t) => (
              <button key={t} type="button"
                onClick={() => setForm({ ...form, requiredToolTypes: toggle(form.requiredToolTypes, t) })}
                className={`badge border ${form.requiredToolTypes.includes(t) ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label">Instruments to calibrate</label>
          {form.siteId ? (
            instruments.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-500">No instruments at this site yet — create instruments first, or continue without.</div>
            ) : (
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {instruments.map((inst: any) => (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => setForm({ ...form, instrumentIds: toggle(form.instrumentIds, inst.id) })}
                    className={`badge border ${form.instrumentIds.includes(inst.id) ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-200 hover:border-brand-300'}`}
                  >
                    {inst.instrumentId} · {inst.instrumentType}
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-500">Select a site first to choose instruments.</div>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="label">Notes</label>
          <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Access requirements, special instructions…" />
        </div>
      </div>
      {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy || !form.customerId || !form.siteId} onClick={submit}>
          {busy ? 'Creating…' : 'Create job'}
        </button>
      </div>
    </Modal>
  );
}
