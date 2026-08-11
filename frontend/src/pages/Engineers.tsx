import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PageHeader, Loading, EmptyState, Modal, Badge, ENGINEER_STATUS_COLORS, initials, humanize } from '../lib/ui';

const LEVEL_COLORS: Record<string, string> = {
  EXPERT: 'bg-green-100 text-green-700 border-green-200',
  INTERMEDIATE: 'bg-sky-100 text-sky-700 border-sky-200',
  BEGINNER: 'bg-slate-100 text-slate-500 border-slate-200',
};

export default function Engineers() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/engineers');
      setRows(r.data);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const available = rows.filter((e) => e.status === 'AVAILABLE').length;

  return (
    <div>
      <PageHeader title="Engineers" subtitle={`${rows.length} engineers · ${available} currently available · skill matrix, availability & workload`} actions={<button className="btn-primary" onClick={() => setShowNew(true)}>+ Add Engineer</button>} />

      {loading ? <Loading /> : rows.length === 0 ? <EmptyState icon="👷" title="No engineers yet" /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((e) => (
            <div key={e.id} className="card p-4 transition-shadow hover:shadow-pop">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">{initials(e.name)}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-ink-900">{e.name}</div>
                  <div className="text-xs text-slate-400">{e.employeeId} · {e.branch || '—'}</div>
                </div>
                <Badge color={ENGINEER_STATUS_COLORS[e.status]}>{humanize(e.status)}</Badge>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-slate-500">Workload: <b className="text-slate-800">{e.workload}</b> active jobs</span>
                <span className="text-slate-500">Skills: <b className="text-slate-800">{e.skills.length}</b></span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {e.skills.slice(0, 4).map((s: any) => (
                  <span key={s.id} className="badge border border-slate-200 bg-white text-slate-600">{s.skill.name} <span className="text-[9px] text-slate-400">· {s.level}</span></span>
                ))}
                {e.skills.length > 4 && <span className="badge bg-slate-100 text-slate-500">+{e.skills.length - 4}</span>}
              </div>
              <button className="btn-ghost mt-3 w-full" onClick={() => api(`/engineers/${e.id}`).then((r: any) => setDetail(r.data))}>View profile</button>
            </div>
          ))}
        </div>
      )}

      {showNew && <NewEngineer onClose={() => setShowNew(false)} onDone={() => { setShowNew(false); load(); }} />}
      {detail && <EngineerDetail data={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function NewEngineer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ name: '', phone: '', email: '', branch: '', homeBase: '', status: 'AVAILABLE' });
  const [skillRows, setSkillRows] = useState<{ skillName: string; level: string }[]>([{ skillName: '', level: 'INTERMEDIATE' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true); setError('');
    try {
      await api('/engineers', {
        method: 'POST',
        body: {
          name: form.name, phone: form.phone || undefined, email: form.email || undefined,
          branch: form.branch || undefined, homeBase: form.homeBase || undefined, status: form.status,
          skills: skillRows.filter((s) => s.skillName).map((s) => ({ skillName: s.skillName, level: s.level })),
        },
      });
      onDone();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Add Engineer" wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label">Full name *</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div><label className="label">Status</label>
          <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            {['AVAILABLE','BUSY','ON_LEAVE','OFFLINE','TRAVELING','UNAVAILABLE'].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </select>
        </div>
        <div><label className="label">Phone</label><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
        <div><label className="label">Email</label><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div><label className="label">Branch</label><input className="input" value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} /></div>
        <div><label className="label">Home base</label><input className="input" value={form.homeBase} onChange={(e) => setForm({ ...form, homeBase: e.target.value })} /></div>
        <div className="sm:col-span-2">
          <label className="label">Skills (skill + level)</label>
          <div className="space-y-2">
            {skillRows.map((s, idx) => (
              <div key={idx} className="flex gap-2">
                <input className="input flex-1" placeholder="e.g. RTD, Pressure Gauge" value={s.skillName} onChange={(e) => setSkillRows(skillRows.map((x, i) => i === idx ? { ...x, skillName: e.target.value } : x))} />
                <select className="input w-40" value={s.level} onChange={(e) => setSkillRows(skillRows.map((x, i) => i === idx ? { ...x, level: e.target.value } : x))}>
                  {['BEGINNER','INTERMEDIATE','EXPERT'].map((l) => <option key={l}>{l}</option>)}
                </select>
                <button className="btn-ghost" onClick={() => setSkillRows(skillRows.filter((_, i) => i !== idx))}>✕</button>
              </div>
            ))}
            <button className="btn-secondary" onClick={() => setSkillRows([...skillRows, { skillName: '', level: 'INTERMEDIATE' }])}>+ Add skill</button>
          </div>
        </div>
      </div>
      {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy || !form.name} onClick={submit}>{busy ? 'Saving…' : 'Add engineer'}</button>
      </div>
    </Modal>
  );
}

function EngineerDetail({ data, onClose }: { data: any; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={data.name} wide>
      <div className="mb-4 flex items-center gap-2">
        <Badge color={ENGINEER_STATUS_COLORS[data.status]}>{humanize(data.status)}</Badge>
        <span className="text-xs text-slate-400">{data.employeeId} · {data.branch || '—'}</span>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Phone</div><div className="font-semibold">{data.phone || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Email</div><div className="font-semibold">{data.email || '—'}</div></div>
        <div><div className="text-[11px] font-bold uppercase text-slate-400">Home base</div><div className="font-semibold">{data.homeBase || '—'}</div></div>
      </div>
      <div className="mb-4">
        <div className="text-xs font-bold uppercase text-slate-400">Skill matrix</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {data.skills.map((s: any) => (
            <span key={s.id} className="badge border border-slate-200 bg-white">
              {s.skill.name} <span className={`ml-1 rounded px-1 text-[10px] ${s.level === 'EXPERT' ? 'bg-green-100 text-green-700' : s.level === 'INTERMEDIATE' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-500'}`}>{s.level}</span>
            </span>
          ))}
        </div>
      </div>
      {data.jobs?.length > 0 && (
        <div>
          <div className="text-xs font-bold uppercase text-slate-400">Recent jobs ({data.jobs.length})</div>
          <div className="mt-1.5 space-y-1">
            {data.jobs.slice(0, 5).map((j: any) => (
              <div key={j.id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                <span className="font-semibold text-slate-700">{j.jobNumber} · {j.customer.companyName}</span>
                <span className="text-slate-400">{j.site.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
