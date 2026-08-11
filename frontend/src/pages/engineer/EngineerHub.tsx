import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { statusBadge, fmtTime, fmtDate, humanize, Loading, EmptyState, Modal } from '../../lib/ui';

const STATUS_ORDER = ['IN_PROGRESS','TRAVELING','ARRIVED','DISPATCHED','TOOLS_ASSIGNED','ENGINEER_ASSIGNED','SCHEDULED','CALIBRATION_COMPLETED','REPORT_GENERATION','CUSTOMER_APPROVAL'];

const JOB_TYPES = ['SCHEDULED_CALIBRATION','CUSTOMER_REQUEST','BREAKDOWN','RECALIBRATION','VERIFICATION','INSPECTION','AMC_VISIT','EMERGENCY_SERVICE'];

export default function EngineerHub() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<any[]>([]);
  const [tools, setTools] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(0);
  const [showAdd, setShowAdd] = useState(false);

  const load = async () => {
    try {
      const [j, t, n] = await Promise.all([
        api<any>('/jobs', { params: { pageSize: 100 } }),
        api<any>('/tools'),
        api<any>('/notifications'),
      ]);
      setJobs(j.data);
      setTools(t.data.filter((x: any) => x.status === 'ASSIGNED'));
      setUnread(n.data.filter((x: any) => !x.read).length);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const today = new Date().toISOString().slice(0, 10);
  const todays = jobs.filter((j) => j.scheduledDate?.slice(0, 10) === today);
  const upcoming = jobs
    .filter((j) => j.scheduledDate?.slice(0, 10) !== today && ['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED'].includes(j.status))
    .sort((a, b) => String(a.scheduledDate).localeCompare(String(b.scheduledDate)));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-2xl px-0 pb-24">
      {/* header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="text-2xl font-extrabold tracking-tight text-ink-900">{greeting}, {user?.name.split(' ')[0]}</div>
          <div className="text-sm text-slate-500">{todays.length} job{todays.length === 1 ? '' : 's'} today</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAdd(true)}
            className="rounded-xl bg-brand-600 px-3.5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-brand-700"
          >
            + Add Job
          </button>
          <Link to="/notifications" className="relative rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            🔔
            {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">{unread}</span>}
          </Link>
        </div>
      </div>

      {/* stats */}
      <div className="mt-5 grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-brand-600 p-3 text-white">
          <div className="text-2xl font-extrabold">{todays.length}</div>
          <div className="text-[11px] font-medium text-brand-100">Today</div>
        </div>
        <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
          <div className="text-2xl font-extrabold text-ink-900">{upcoming.length}</div>
          <div className="text-[11px] font-medium text-slate-500">Upcoming</div>
        </div>
        <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
          <div className="text-2xl font-extrabold text-ink-900">{tools.length}</div>
          <div className="text-[11px] font-medium text-slate-500">My tools</div>
        </div>
      </div>

      {/* Today's jobs */}
      <div className="mt-7">
        <h2 className="mb-2.5 text-sm font-bold uppercase tracking-wide text-slate-500">Today's Jobs</h2>
        {todays.length === 0 && <EmptyState icon="☕" title="No jobs scheduled today" hint="Enjoy the free time — new assignments will appear here." />}
        <div className="space-y-3">
          {[...todays].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)).map((j) => (
            <button key={j.id} onClick={() => navigate(`/engineer/jobs/${j.id}`)} className="card block w-full overflow-hidden text-left transition-shadow hover:shadow-pop">
              <div className={`h-1 ${j.status === 'IN_PROGRESS' ? 'bg-green-500' : j.status === 'DISPATCHED' || j.status === 'TRAVELING' ? 'bg-cyan-500' : 'bg-brand-500'}`} />
              <div className="p-4">
                <div className="flex items-center justify-between">
                  <div className="text-base font-extrabold text-ink-900">{j.customer.companyName}</div>
                  {statusBadge(j.status)}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">{j.site.name} · {j.site.address}</div>
                <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                  <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono font-bold">{fmtTime(j.startTime)}</span>
                  <span className="rounded-lg bg-slate-100 px-2 py-1">{humanize(j.jobType)}</span>
                  {j.priority === 'CRITICAL' && <span className="rounded-lg bg-red-100 px-2 py-1 font-bold text-red-700">CRITICAL</span>}
                </div>
                <div className="mt-3 flex gap-2">
                  <span className="flex-1 rounded-lg bg-brand-600 py-2 text-center text-xs font-bold text-white">VIEW DETAILS</span>
                  <span className="flex-1 rounded-lg bg-slate-100 py-2 text-center text-xs font-bold text-slate-600">🧭 NAVIGATE</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Upcoming */}
      <div className="mt-7">
        <h2 className="mb-2.5 text-sm font-bold uppercase tracking-wide text-slate-500">Upcoming Jobs</h2>
        <div className="space-y-2.5">
          {upcoming.map((j) => (
            <button key={j.id} onClick={() => navigate(`/engineer/jobs/${j.id}`)} className="card flex w-full items-center gap-3 p-3.5 text-left transition-shadow hover:shadow-pop">
              <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-slate-100 py-1.5">
                <span className="text-sm font-extrabold text-ink-900">{fmtDate(j.scheduledDate).split(' ')[0]}</span>
                <span className="text-[9px] font-bold uppercase text-slate-400">{fmtDate(j.scheduledDate).split(' ')[1]}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-ink-900">{j.customer.companyName}</div>
                <div className="truncate text-xs text-slate-500">{j.site.name} · {fmtTime(j.startTime)}</div>
              </div>
              {statusBadge(j.status)}
            </button>
          ))}
        </div>
      </div>

      {showAdd && <AddJobModal onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }} />}
    </div>
  );
}

// ── engineer "raise a job at a site" modal ─────────────────────
function AddJobModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [sites, setSites] = useState<any[]>([]);
  const [instruments, setInstruments] = useState<any[]>([]);
  const [form, setForm] = useState<{
    siteId: string; jobType: string; priority: string; scheduledDate: string; instrumentIds: number[]; notes: string;
  }>({ siteId: '', jobType: 'CUSTOMER_REQUEST', priority: 'NORMAL', scheduledDate: '', instrumentIds: [], notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<any>('/sites?pageSize=100').then((r) => setSites(r.data)).catch(() => {});
  }, []);

  // load instruments when a site is picked
  useEffect(() => {
    if (!form.siteId) { setInstruments([]); return; }
    api<any>('/instruments', { params: { siteId: form.siteId, pageSize: 100 } })
      .then((r) => setInstruments(r.data))
      .catch(() => setInstruments([]));
  }, [form.siteId]);

  const selectedSite = sites.find((s) => s.id === Number(form.siteId));

  const submit = async () => {
    if (!form.siteId) { setError('Please choose a site.'); return; }
    setBusy(true); setError('');
    try {
      await api('/jobs', {
        method: 'POST',
        body: {
          customerId: selectedSite.customerId,
          siteId: Number(form.siteId),
          jobType: form.jobType,
          priority: form.priority,
          scheduledDate: form.scheduledDate ? new Date(form.scheduledDate).toISOString() : undefined,
          instrumentIds: form.instrumentIds,
          notes: form.notes || `Raised from field by engineer — ${new Date().toLocaleDateString('en-IN')}`,
        },
      });
      onCreated();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleInst = (id: number) =>
    setForm({ ...form, instrumentIds: form.instrumentIds.includes(id) ? form.instrumentIds.filter((x) => x !== id) : [...form.instrumentIds, id] });

  return (
    <Modal open onClose={onClose} title="Raise a Job at a Site" wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label">Customer site *</label>
          <select className="input" value={form.siteId} onChange={(e) => setForm({ ...form, siteId: e.target.value, instrumentIds: [] })}>
            <option value="">Select a site…</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.customer.companyName} — {s.name}</option>
            ))}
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
          <div className="input flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600">NORMAL</span>
            <span className="text-[10px] text-slate-400">set by manager</span>
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label">Scheduled date (optional)</label>
          <input className="input" type="date" value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Instruments at this site</label>
          {form.siteId ? (
            instruments.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-500">No instruments at this site yet — the job can still be raised.</div>
            ) : (
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {instruments.map((inst) => (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => toggleInst(inst.id)}
                    className={`badge border ${form.instrumentIds.includes(inst.id) ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-200 hover:border-brand-300'}`}
                  >
                    {inst.instrumentId} · {inst.instrumentType}
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-500">Choose a site first.</div>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="label">Notes</label>
          <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Why is this job needed? Access notes…" />
        </div>
      </div>
      {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy || !form.siteId} onClick={submit}>
          {busy ? 'Submitting…' : 'Raise job'}
        </button>
      </div>
    </Modal>
  );
}
