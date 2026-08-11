import type { ReactNode } from 'react';

// ── status → color maps (design system) ────────────────────────
export const JOB_STATUS_COLORS: Record<string, string> = {
  NEW: 'bg-slate-100 text-slate-600 border-slate-200',
  PENDING_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  READY_FOR_SCHEDULING: 'bg-sky-50 text-sky-700 border-sky-200',
  SCHEDULED: 'bg-blue-50 text-blue-700 border-blue-200',
  ENGINEER_ASSIGNED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  TOOLS_ASSIGNED: 'bg-violet-50 text-violet-700 border-violet-200',
  DISPATCHED: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  TRAVELING: 'bg-teal-50 text-teal-700 border-teal-200',
  ARRIVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  IN_PROGRESS: 'bg-green-50 text-green-700 border-green-200',
  CALIBRATION_COMPLETED: 'bg-lime-50 text-lime-700 border-lime-200',
  REPORT_GENERATION: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  CUSTOMER_APPROVAL: 'bg-orange-50 text-orange-700 border-orange-200',
  COMPLETED: 'bg-green-100 text-green-800 border-green-300',
  INVOICED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  CANCELLED: 'bg-red-50 text-red-600 border-red-200',
  RESCHEDULED: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
  ON_HOLD: 'bg-stone-100 text-stone-600 border-stone-200',
  FAILED: 'bg-red-100 text-red-700 border-red-300',
  PARTIALLY_COMPLETED: 'bg-amber-100 text-amber-800 border-amber-300',
};

export const DUE_COLORS: Record<string, string> = {
  UPCOMING: 'bg-blue-50 text-blue-700 border-blue-200',
  DUE_SOON: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  URGENT: 'bg-orange-50 text-orange-700 border-orange-200',
  CRITICAL: 'bg-red-50 text-red-700 border-red-200',
  OVERDUE: 'bg-red-100 text-red-700 border-red-300',
  NOT_DUE: 'bg-slate-100 text-slate-500 border-slate-200',
  NO_DATE: 'bg-slate-100 text-slate-500 border-slate-200',
};

export const ENGINEER_STATUS_COLORS: Record<string, string> = {
  AVAILABLE: 'bg-green-100 text-green-700 border-green-200',
  BUSY: 'bg-blue-100 text-blue-700 border-blue-200',
  ON_LEAVE: 'bg-amber-100 text-amber-700 border-amber-200',
  OFFLINE: 'bg-slate-200 text-slate-600 border-slate-300',
  TRAVELING: 'bg-teal-100 text-teal-700 border-teal-200',
  UNAVAILABLE: 'bg-red-100 text-red-700 border-red-200',
};

export const TOOL_STATUS_COLORS: Record<string, string> = {
  AVAILABLE: 'bg-green-100 text-green-700 border-green-200',
  ASSIGNED: 'bg-blue-100 text-blue-700 border-blue-200',
  IN_USE: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  IN_TRANSIT: 'bg-cyan-100 text-cyan-700 border-cyan-200',
  UNDER_CALIBRATION: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  UNDER_REPAIR: 'bg-orange-100 text-orange-700 border-orange-200',
  EXPIRED: 'bg-red-100 text-red-700 border-red-300',
  LOST: 'bg-slate-200 text-slate-600 border-slate-300',
  RETIRED: 'bg-slate-200 text-slate-500 border-slate-200',
};

// ── shared components ───────────────────────────────────────────
export function Badge({ color, children }: { color: string; children: ReactNode }) {
  return <span className={`badge border ${color}`}>{children}</span>;
}

export function statusBadge(status: string, map: Record<string, string> = JOB_STATUS_COLORS) {
  return <Badge color={map[status] ?? 'bg-slate-100 text-slate-600 border-slate-200'}>{humanize(status)}</Badge>;
}

export function humanize(s: string | null | undefined): string {
  if (!s) return '—';
  return s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c: string) => c.toUpperCase());
}

export function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  const x = new Date(d);
  if (isNaN(x.getTime())) return '—';
  return x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtTime(d: string | null | undefined): string {
  if (!d) return '—';
  const x = new Date(d);
  if (isNaN(x.getTime())) return '—';
  return x.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export function fmtDateTime(d: string | null | undefined): string {
  return `${fmtDate(d)} ${fmtTime(d)}`;
}

export function initials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function EmptyState({ icon = '🗂️', title, hint }: { icon?: string; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/60 px-6 py-16 text-center">
      <div className="mb-3 text-4xl">{icon}</div>
      <div className="text-sm font-semibold text-slate-600">{title}</div>
      {hint && <div className="mt-1 max-w-sm text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-600" />
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone = 'default',
  icon,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  tone?: 'default' | 'green' | 'red' | 'amber' | 'blue';
  icon?: string;
}) {
  const tones: Record<string, string> = {
    default: 'text-slate-900',
    green: 'text-green-600',
    red: 'text-red-600',
    amber: 'text-amber-600',
    blue: 'text-brand-600',
  };
  return (
    <div className="card flex items-start gap-3 p-4">
      {icon && <div className="mt-0.5 text-xl leading-none">{icon}</div>}
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
        <div className={`mt-0.5 text-2xl font-extrabold ${tones[tone]}`}>{value}</div>
        {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-ink-900">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-900/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className={`card my-8 w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} shadow-pop`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-sm font-bold text-ink-900">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            ✕
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
