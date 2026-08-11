import { useCallback, useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { PageHeader, Loading, statusBadge, humanize, fmtDate, fmtTime, Badge, EmptyState } from '../../lib/ui';

const STATUS_FLOW = [
  { from: 'ENGINEER_ASSIGNED', to: 'DISPATCHED', label: 'Start dispatch', icon: '🚀' },
  { from: 'DISPATCHED', to: 'TRAVELING', label: 'Heading to site', icon: '🧭' },
  { from: 'TRAVELING', to: 'ARRIVED', label: 'Arrived at site', icon: '📍' },
  { from: 'ARRIVED', to: 'IN_PROGRESS', label: 'Start job', icon: '▶️' },
];

export default function EngineerJob() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [activeInst, setActiveInst] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<any>(`/jobs/${id}`);
      setJob(r.data);
      const firstItem = r.data.items?.[0];
      if (firstItem && !r.data.results?.find((x: any) => x.instrumentId === firstItem.instrumentId)) {
        setActiveInst(firstItem.instrumentId);
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const transition = async (to: string) => {
    try {
      await api(`/jobs/${id}/transition`, { method: 'POST', body: { to } });
      setMsg(`Status updated → ${humanize(to)} ✓`);
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const completeJob = async () => {
    if (!window.confirm('Complete this job? Calibration history will update and certificates will be generated for every instrument.')) return;
    try {
      const r = await api<any>('/calibration/complete-job', { method: 'POST', body: { jobId: Number(id), remarks: 'Completed via engineer mobile workflow' } });
      setMsg(`🎉 Job completed! ${r.data.certificatesGenerated} certificate(s) generated.`);
      load();
    } catch (e: any) { setErr(e.message); }
  };

  if (err && !job) return <div className="card p-6 text-sm text-red-600">{err}</div>;
  if (loading || !job) return <Loading />;

  const resultsByInst = new Map<number, any>((job.results || []).map((r: any) => [r.instrumentId, r]));
  const allResultsDone = job.items.length > 0 && job.items.every((it: any) => resultsByInst.has(it.instrumentId));

  return (
    <div className="mx-auto max-w-2xl pb-24">
      <Link to="/engineer" className="mb-3 inline-block text-xs font-semibold text-brand-600 hover:underline">← Back to dashboard</Link>
      <PageHeader title={job.jobNumber} subtitle={`${job.customer.companyName} · ${job.site.name}`} actions={statusBadge(job.status)} />
      {msg && <div className="mb-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{msg}</div>}
      {err && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{err}</div>}

      {/* Site info */}
      <div className="card p-4">
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="col-span-2">
            <div className="text-[11px] font-bold uppercase text-slate-400">Site</div>
            <div className="font-semibold text-ink-900">📍 {job.site.name}</div>
            <div className="text-xs text-slate-500">{job.site.address}</div>
          </div>
          <div><div className="text-[11px] font-bold uppercase text-slate-400">Contact</div><div className="font-semibold">{job.site.contactPerson || '—'}</div><div className="text-xs text-slate-500">{job.site.contactNumber}</div></div>
          <div><div className="text-[11px] font-bold uppercase text-slate-400">Window</div><div className="font-semibold">{fmtDate(job.scheduledDate)} {fmtTime(job.startTime)}–{fmtTime(job.endTime)}</div></div>
          {job.site.accessRequirements && <div className="col-span-2 text-xs text-slate-500">🔐 Access: {job.site.accessRequirements}</div>}
          {job.site.safetyRequirements && <div className="col-span-2 text-xs text-amber-600">⚠️ Safety: {job.site.safetyRequirements}</div>}
        </div>
      </div>

      {/* Status actions */}
      {['ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED','TRAVELING','ARRIVED'].includes(job.status) && (
        <div className="card mt-3 p-4">
          <div className="mb-2 text-xs font-bold uppercase text-slate-400">Job progress</div>
          <div className="flex flex-wrap gap-2">
            {STATUS_FLOW.filter((s) => s.from === job.status).map((s) => (
              <button key={s.to} className="btn-primary flex-1 py-3 text-sm" onClick={() => transition(s.to)}>{s.icon} {s.label}</button>
            ))}
            {job.status === 'TOOLS_ASSIGNED' && <button className="btn-primary flex-1 py-3" onClick={() => transition('DISPATCHED')}>🚀 Dispatch</button>}
          </div>
        </div>
      )}

      {/* Assigned tools */}
      {job.toolAssignments.length > 0 && (
        <div className="card mt-3 p-4">
          <div className="mb-2 text-xs font-bold uppercase text-slate-400">Assigned tools</div>
          <div className="flex flex-wrap gap-1.5">
            {job.toolAssignments.map((a: any) => (
              <span key={a.id} className="badge border border-violet-200 bg-violet-50 text-violet-700">🧰 {a.tool.model} <span className="text-violet-400">· {a.tool.toolType.name}</span></span>
            ))}
          </div>
        </div>
      )}

      {/* Instruments + readings */}
      <div className="card mt-3">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-bold text-ink-900">Calibration ({job.items.length} instrument{job.items.length === 1 ? '' : 's'})</h3>
        </div>
        <div className="divide-y divide-slate-50">
          {job.items.map((it: any) => {
            const res = resultsByInst.get(it.instrumentId);
            return (
              <div key={it.id} className="px-4 py-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-ink-900">{it.instrument.instrumentId} <span className="font-normal text-slate-400">· {it.instrument.instrumentType}</span></div>
                    <div className="text-xs text-slate-400">{it.instrument.model} · SN {it.instrument.serialNumber || '—'} · Range {it.instrument.rangeMin}–{it.instrument.rangeMax} {it.instrument.unit}</div>
                  </div>
                  {res ? (
                    <Badge color={res.overallResult === 'PASS' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}>{res.overallResult}</Badge>
                  ) : (
                    <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => setActiveInst(activeInst === it.instrumentId ? null : it.instrumentId)}>
                      {activeInst === it.instrumentId ? 'Close' : 'Enter readings'}
                    </button>
                  )}
                </div>
                {activeInst === it.instrumentId && !res && (
                  <ReadingsEntry jobId={job.id} instrument={it.instrument} onDone={load} />
                )}
                {res && (
                  <div className="mt-2 space-y-1">
                    {job.readings?.filter((r: any) => r.instrumentId === it.instrumentId).map((r: any) => (
                      <div key={r.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-xs">
                        <span className="w-16 font-bold text-slate-600">{r.testPoint}{it.instrument.unit}</span>
                        <span className="text-slate-400">ref {r.referenceValue.toFixed(2)}</span>
                        <span className="text-slate-400">dut {r.dutValue.toFixed(2)}</span>
                        <span className={`font-bold ${r.result === 'PASS' ? 'text-green-600' : 'text-red-600'}`}>{r.error >= 0 ? '+' : ''}{r.error.toFixed(3)}</span>
                        <Badge color={r.result === 'PASS' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}>{r.result}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Complete */}
      {allResultsDone && !['COMPLETED','INVOICED','CANCELLED'].includes(job.status) && (
        <div className="card mt-4 border-green-200 bg-green-50/60 p-4">
          <div className="text-sm font-bold text-green-800">All instruments have results 🎯</div>
          <p className="mt-0.5 text-xs text-green-700">Completing the job updates calibration history, rolls the next due date and generates certificates for each instrument.</p>
          <button className="btn-primary mt-3 w-full py-3.5 text-sm" onClick={completeJob}>✅ COMPLETE JOB</button>
        </div>
      )}
      {['CALIBRATION_COMPLETED','REPORT_GENERATION','CUSTOMER_APPROVAL'].includes(job.status) && !['COMPLETED','INVOICED'].includes(job.status) && (
        <button className="btn-primary mt-4 w-full py-3.5" onClick={completeJob}>✅ Finalize job (generate certificates)</button>
      )}
      {['COMPLETED','INVOICED'].includes(job.status) && (
        <div className="card mt-4 border-green-200 bg-green-50 p-4 text-center text-sm font-bold text-green-800">✅ Job completed — certificates generated & history updated</div>
      )}
    </div>
  );
}

// ── readings entry ──────────────────────────────────────────────
function ReadingsEntry({ jobId, instrument, onDone }: { jobId: number; instrument: any; onDone: () => void }) {
  const [points, setPoints] = useState<{ point: string; ref: string; dut: string; tolerance: string }[]>([{ point: '', ref: '', dut: '', tolerance: '0.5' }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const addPoint = () => setPoints([...points, { point: '', ref: '', dut: '', tolerance: '0.5' }]);
  const setP = (i: number, k: string, v: string) => setPoints(points.map((p, idx) => (idx === i ? { ...p, [k]: v } : p)));

  const submit = async () => {
    setBusy(true); setErr('');
    try {
      for (const p of points) {
        if (p.point === '' || p.ref === '' || p.dut === '') continue;
        await api('/calibration/readings', {
          method: 'POST',
          body: {
            jobId,
            instrumentId: instrument.id,
            testPoint: Number(p.point),
            referenceValue: Number(p.ref),
            dutValue: Number(p.dut),
            tolerance: Number(p.tolerance),
          },
        });
      }
      // finalize result for this instrument
      await api('/calibration/results', { method: 'POST', body: { jobId, instrumentId: instrument.id } });
      setPoints([{ point: '', ref: '', dut: '', tolerance: '0.5' }]);
      onDone();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-brand-100 bg-brand-50/50 p-3">
      <div className="mb-2 text-xs font-bold uppercase text-brand-700">Enter readings — error, correction & pass/fail are computed automatically</div>
      <div className="space-y-2">
        {points.map((p, i) => (
          <div key={i} className="flex gap-1.5">
            <input className="input w-20 font-mono" placeholder="Point" value={p.point} onChange={(e) => setP(i, 'point', e.target.value)} />
            <input className="input flex-1 font-mono" placeholder="Reference value" value={p.ref} onChange={(e) => setP(i, 'ref', e.target.value)} />
            <input className="input flex-1 font-mono" placeholder="DUT value" value={p.dut} onChange={(e) => setP(i, 'dut', e.target.value)} />
            <input className="input w-20 font-mono" placeholder="Tol ±" value={p.tolerance} onChange={(e) => setP(i, 'tolerance', e.target.value)} />
            <button className="btn-ghost px-2" onClick={() => setPoints(points.filter((_, idx) => idx !== i))}>✕</button>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button className="btn-secondary px-3 py-1.5 text-xs" onClick={addPoint}>+ Test point</button>
        <button className="btn-primary ml-auto px-4 py-1.5 text-xs" disabled={busy} onClick={submit}>{busy ? 'Saving…' : 'Save & finalize instrument'}</button>
      </div>
      {err && <div className="mt-2 text-xs font-medium text-red-600">{err}</div>}
    </div>
  );
}
