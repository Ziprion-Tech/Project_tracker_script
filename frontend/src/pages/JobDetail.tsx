import { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { PageHeader, Loading, statusBadge, humanize, fmtDate, fmtTime, fmtDateTime, Badge, EmptyState } from '../lib/ui';
import { useAuth } from '../lib/auth';

export default function JobDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const isManager = user?.role === 'ADMIN' || user?.role === 'SERVICE_MANAGER';

  const load = useCallback(async () => {
    try {
      const r = await api<any>(`/jobs/${id}`);
      setJob(r.data);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const transition = async (to: string, note?: string) => {
    try {
      await api(`/jobs/${id}/transition`, { method: 'POST', body: { to, note } });
      load();
    } catch (e: any) { alert(e.message); }
  };

  if (err) return <div className="card p-6 text-sm text-red-600">{err}</div>;
  if (loading || !job) return <Loading />;

  const requiredSkills = JSON.parse(job.requiredSkills || '[]');
  const requiredTools = JSON.parse(job.requiredToolTypes || '[]');

  return (
    <div>
      <Link to="/jobs" className="mb-3 inline-block text-xs font-semibold text-brand-600 hover:underline">← Back to jobs</Link>
      <PageHeader
        title={job.jobNumber}
        subtitle={`${job.customer.companyName} · ${job.site.name} · ${humanize(job.jobType)}`}
        actions={statusBadge(job.status)}
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Details */}
          <div className="card">
            <div className="border-b border-slate-100 px-5 py-3"><h3 className="text-sm font-bold text-ink-900">Job Details</h3></div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-3">
              <div><div className="text-[11px] font-bold uppercase text-slate-400">Priority</div><div className="mt-0.5 font-semibold">{job.priority}</div></div>
              <div><div className="text-[11px] font-bold uppercase text-slate-400">SLA</div><div className="mt-0.5 font-semibold">{job.slaHours ? `${job.slaHours} hours` : '—'}</div></div>
              <div><div className="text-[11px] font-bold uppercase text-slate-400">Requested</div><div className="mt-0.5">{fmtDate(job.requestedDate)}</div></div>
              <div><div className="text-[11px] font-bold uppercase text-slate-400">Scheduled</div><div className="mt-0.5">{fmtDate(job.scheduledDate)}</div></div>
              <div><div className="text-[11px] font-bold uppercase text-slate-400">Window</div><div className="mt-0.5">{fmtTime(job.startTime)} — {fmtTime(job.endTime)}</div></div>
              <div><div className="text-[11px] font-bold uppercase text-slate-400">Site address</div><div className="mt-0.5">{job.site.address || '—'}</div></div>
            </div>
            {job.notes && <div className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">📝 {job.notes}</div>}
          </div>

          {/* Instruments */}
          <div className="card">
            <div className="border-b border-slate-100 px-5 py-3"><h3 className="text-sm font-bold text-ink-900">Instruments ({job.items.length})</h3></div>
            <div className="divide-y divide-slate-50">
              {job.items.map((it: any) => (
                <div key={it.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <div className="font-semibold text-slate-800">{it.instrument.instrumentId} <span className="text-slate-400">·</span> {it.instrument.instrumentType}</div>
                    <div className="text-xs text-slate-400">{it.instrument.model} · SN {it.instrument.serialNumber || '—'} · Range {it.instrument.rangeMin}–{it.instrument.rangeMax} {it.instrument.unit}</div>
                  </div>
                  {job.results?.find((r: any) => r.instrumentId === it.instrument.id) ? (
                    <Badge color={job.results.find((r: any) => r.instrumentId === it.instrument.id).overallResult === 'PASS' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}>
                      {job.results.find((r: any) => r.instrumentId === it.instrument.id).overallResult}
                    </Badge>
                  ) : <span className="text-xs text-slate-400">No result yet</span>}
                </div>
              ))}
            </div>
          </div>

          {/* Assigned tools */}
          <div className="card">
            <div className="border-b border-slate-100 px-5 py-3"><h3 className="text-sm font-bold text-ink-900">Assigned Tools</h3></div>
            <div className="px-5 py-4">
              {job.toolAssignments.length === 0 ? (
                <EmptyState icon="🧰" title="No tools assigned" hint={isManager ? 'Run scheduling or assign tools manually.' : '—'} />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {job.toolAssignments.map((a: any) => (
                    <span key={a.id} className="badge border border-violet-200 bg-violet-50 text-violet-700">🧰 {a.tool.model || a.tool.toolId} <span className="text-violet-400">({a.tool.toolType.name})</span></span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Status history */}
          <div className="card">
            <div className="border-b border-slate-100 px-5 py-3"><h3 className="text-sm font-bold text-ink-900">Status History</h3></div>
            <div className="px-5 py-4">
              <div className="relative space-y-4 pl-5 before:absolute before:left-1.5 before:top-1 before:bottom-1 before:w-px before:bg-slate-200">
                {job.statusHistory.map((h: any) => (
                  <div key={h.id} className="relative before:absolute before:-left-[17px] before:top-1 before:h-2.5 before:w-2.5 before:rounded-full before:bg-brand-500">
                    <div className="text-sm font-semibold text-slate-700">{humanize(h.to)}</div>
                    <div className="text-xs text-slate-400">
                      {h.from ? `from ${humanize(h.from)} · ` : ''}{h.user?.name || 'System'} · {fmtDateTime(h.createdAt)}{h.note ? ` · ${h.note}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar — assignment & actions */}
        <div className="space-y-5">
          {isManager && <SchedulingPanel job={job} onChanged={load} />}
          {isManager && <AssignmentPanel job={job} onChanged={load} />}
          {isManager && (
            <div className="card">
              <div className="border-b border-slate-100 px-5 py-3"><h3 className="text-sm font-bold text-ink-900">Actions</h3></div>
              <div className="space-y-2 px-5 py-4">
                {job.status === 'NEW' && <button className="btn-secondary w-full" onClick={() => transition('PENDING_REVIEW')}>Send for review</button>}
                {job.status === 'PENDING_REVIEW' && <button className="btn-secondary w-full" onClick={() => transition('READY_FOR_SCHEDULING')}>Ready for scheduling</button>}
                {job.status === 'READY_FOR_SCHEDULING' && <button className="btn-secondary w-full" onClick={() => transition('SCHEDULED')}>Mark scheduled</button>}
                {job.status === 'COMPLETED' && <button className="btn-primary w-full" onClick={() => transition('INVOICED')}>Mark invoiced</button>}
                {['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED'].includes(job.status) && (
                  <button className="btn-danger w-full" onClick={() => transition('CANCELLED', 'Cancelled by manager')}>Cancel job</button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── scheduling panel ────────────────────────────────────────────
function SchedulingPanel({ job, onChanged }: { job: any; onChanged: () => void }) {
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const recommend = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await api<any>(`/scheduling/${job.id}/recommend`, { method: 'POST' });
      setResult(r.data);
      if (!r.data.recommended) {
        setMsg(`Job ${job.jobNumber} cannot be automatically scheduled. Reasons: ${r.data.failures.map((f: any) => f.message).join(' ')}`);
      }
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };

  const accept = async (engineerId: number) => {
    setBusy(true); setMsg('');
    try {
      await api(`/jobs/${job.id}/assign-engineer`, { method: 'POST', body: { engineerId, note: 'auto' } });
      // assign recommended tools
      const tools = result?.recommended?.tools?.filter((t: any) => t.toolId).map((t: any) => t.toolId);
      if (tools?.length) {
        await api(`/jobs/${job.id}/assign-tools`, { method: 'POST', body: { toolIds: tools, note: 'auto' } }).catch((e: ApiError) => setMsg(e.message));
      }
      setMsg('Assignment accepted ✓');
      onChanged();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="card">
      <div className="border-b border-slate-100 px-5 py-3">
        <h3 className="text-sm font-bold text-ink-900">⚡ Automatic Scheduling</h3>
      </div>
      <div className="px-5 py-4">
        {!result ? (
          <button className="btn-primary w-full" disabled={busy} onClick={recommend}>
            {busy ? 'Analyzing…' : 'Run scheduling engine'}
          </button>
        ) : (
          <div>
            {result.recommended ? (
              <div>
                <div className="rounded-lg border border-green-200 bg-green-50 p-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-green-700">Recommended Engineer</div>
                  <div className="mt-1 text-lg font-extrabold text-ink-900">
                    {result.recommended.name} <span className="text-sm font-bold text-green-600">{result.recommended.score}%</span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-xs text-slate-600">
                    {result.recommended.reasons.map((r: string, i: number) => <li key={i}>{r}</li>)}
                    {result.recommended.gaps.map((g: string, i: number) => <li key={i} className="text-amber-600">{g}</li>)}
                  </ul>
                </div>
                <button className="btn-primary mt-3 w-full" disabled={busy} onClick={() => accept(result.recommended.engineerId)}>
                  {busy ? 'Assigning…' : 'Accept & assign'}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {result.failures.map((f: any, i: number) => (
                  <div key={i} className={`rounded-lg border p-2.5 text-xs ${f.severity === 'ERROR' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                    {f.severity === 'ERROR' ? '❌' : '⚠'} {f.message}
                  </div>
                ))}
                {result.options?.length > 0 && (
                  <div className="text-xs text-slate-500">
                    <div className="font-semibold">Recommended options:</div>
                    <ul className="list-inside list-disc">{result.options.map((o: string, i: number) => <li key={i}>{o}</li>)}</ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {msg && <div className="mt-3 text-xs font-medium text-brand-700">{msg}</div>}
      </div>
    </div>
  );
}

// ── assignment panel ────────────────────────────────────────────
function AssignmentPanel({ job, onChanged }: { job: any; onChanged: () => void }) {
  const [engineers, setEngineers] = useState<any[]>([]);
  const [tools, setTools] = useState<any[]>([]);
  const [engId, setEngId] = useState('');
  const [toolIds, setToolIds] = useState<number[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<any>('/engineers').then((r) => setEngineers(r.data));
    api<any>('/tools').then((r) => setTools(r.data.filter((t: any) => t.status === 'AVAILABLE')));
  }, []);

  const assignEng = async () => {
    if (!engId) return;
    setBusy(true); setMsg('');
    try {
      await api(`/jobs/${job.id}/assign-engineer`, { method: 'POST', body: { engineerId: Number(engId), note: 'manual override' } });
      setMsg('Engineer assigned (override logged to audit trail) ✓');
      onChanged();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };

  const assignTools = async () => {
    if (!toolIds.length) return;
    setBusy(true); setMsg('');
    try {
      await api(`/jobs/${job.id}/assign-tools`, { method: 'POST', body: { toolIds } });
      setMsg('Tools assigned ✓');
      onChanged();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="card">
      <div className="border-b border-slate-100 px-5 py-3"><h3 className="text-sm font-bold text-ink-900">Manual Assignment</h3></div>
      <div className="space-y-4 px-5 py-4">
        <div>
          <label className="label">Engineer (overrides auto)</label>
          <div className="flex gap-2">
            <select className="input" value={engId} onChange={(e) => setEngId(e.target.value)}>
              <option value="">Select…</option>
              {engineers.map((e) => <option key={e.id} value={e.id}>{e.name} — {e.status}</option>)}
            </select>
            <button className="btn-secondary shrink-0" disabled={busy || !engId} onClick={assignEng}>Assign</button>
          </div>
        </div>
        <div>
          <label className="label">Available tools (multi)</label>
          <select className="input" multiple size={4} value={toolIds.map(String)} onChange={(e) => setToolIds([...e.target.selectedOptions].map((o) => Number(o.value)))}>
            {tools.map((t) => <option key={t.id} value={t.id}>{t.model || t.toolId} ({t.toolType.name}){t.calValidity === 'EXPIRED' ? ' — EXPIRED' : ''}</option>)}
          </select>
          <button className="btn-secondary mt-2 w-full" disabled={busy || !toolIds.length} onClick={assignTools}>Assign tools</button>
        </div>
        {msg && <div className="text-xs font-medium text-brand-700">{msg}</div>}
      </div>
    </div>
  );
}
