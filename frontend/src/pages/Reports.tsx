import { useEffect, useState } from 'react';
import { api, getToken } from '../lib/api';
import { PageHeader, Loading, humanize, fmtDate } from '../lib/ui';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid, Legend } from 'recharts';

const PIE_COLORS = ['#1b62f5', '#22c55e', '#ef4444', '#f59e0b', '#8b5cf6', '#06b6d4', '#f43f5e', '#84cc16', '#e11d48', '#64748b'];

const REPORTS = [
  { name: 'jobs-by-month', label: 'Jobs by Month', chart: 'bar' },
  { name: 'jobs-by-engineer', label: 'Jobs by Engineer', chart: 'bar' },
  { name: 'jobs-by-customer', label: 'Jobs by Customer', chart: 'bar' },
  { name: 'status-distribution', label: 'Job Status Distribution', chart: 'pie' },
  { name: 'pass-fail', label: 'Pass / Fail Statistics', chart: 'pie' },
  { name: 'tool-expiry', label: 'Tool Calibration Expiry', chart: 'table' },
  { name: 'sla-performance', label: 'SLA Performance', chart: 'summary' },
  { name: 'engineer-utilization', label: 'Engineer Utilization', chart: 'table' },
  { name: 'instruments-due', label: 'Instruments Due', chart: 'table' },
];

export default function Reports() {
  const [active, setActive] = useState('jobs-by-month');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api<any>(`/reports/${active}`)
      .then((r) => setData(r.data))
      .catch(() => setData([]))
      .finally(() => setLoading(false));
  }, [active]);

  const exportCsv = () => {
    const a = document.createElement('a');
    fetch(`/api/v1/reports/${active}/export`, { headers: { Authorization: `Bearer ${getToken()}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${active}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      });
  };

  return (
    <div>
      <PageHeader title="Reports & Analytics" subtitle="Operational insight derived from live data" />
      <div className="grid gap-5 lg:grid-cols-4">
        <div className="card h-fit p-2">
          {REPORTS.map((r) => (
            <button key={r.name} onClick={() => setActive(r.name)}
              className={`block w-full rounded-lg px-3 py-2 text-left text-[13px] font-semibold transition-colors ${active === r.name ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50'}`}>
              {r.label}
            </button>
          ))}
        </div>
        <div className="lg:col-span-3">
          <div className="card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink-900">{REPORTS.find((r) => r.name === active)?.label}</h3>
              <button className="btn-secondary px-3 py-1.5 text-xs" onClick={exportCsv}>⬇ Export CSV</button>
            </div>
            {loading ? <Loading /> : <ReportBody name={active} data={data} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function ReportBody({ name, data }: { name: string; data: any }) {
  const cfg = REPORTS.find((r) => r.name === name)!;

  if (cfg.chart === 'bar') {
    const rows = Array.isArray(data) ? data.map((r: any) => ({ label: r.month || r.engineer || r.customer || '—', value: r.total ?? r.count ?? 0 })) : [];
    return (
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
            <Tooltip />
            <Bar dataKey="value" fill="#1b62f5" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (cfg.chart === 'pie') {
    const rows = (Array.isArray(data) ? data : []).map((r: any) => ({ name: r.status || r.result, value: r.count ?? 0 }));
    return (
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={rows} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={110} label={(p: any) => `${p.name}: ${p.value}`}>
              {rows.map((_: any, i: number) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
            </Pie>
            <Tooltip />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (cfg.chart === 'summary') {
    return (
      <div>
        <div className="mb-4 grid grid-cols-3 gap-3">
          <div className="rounded-lg bg-slate-50 p-4 text-center"><div className="text-2xl font-extrabold text-slate-800">{data?.total ?? 0}</div><div className="text-xs text-slate-500">Jobs measured</div></div>
          <div className="rounded-lg bg-green-50 p-4 text-center"><div className="text-2xl font-extrabold text-green-600">{data?.met ?? 0}</div><div className="text-xs text-slate-500">Within SLA</div></div>
          <div className="rounded-lg bg-red-50 p-4 text-center"><div className="text-2xl font-extrabold text-red-600">{data?.missed ?? 0}</div><div className="text-xs text-slate-500">Missed SLA</div></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b border-slate-100"><tr><th className="px-3 py-2 text-left font-bold text-slate-500">Job</th><th className="px-3 py-2 text-left font-bold text-slate-500">SLA (h)</th><th className="px-3 py-2 text-left font-bold text-slate-500">On time?</th></tr></thead>
            <tbody className="divide-y divide-slate-50">
              {data?.rows?.slice(0, 10).map((r: any, i: number) => (
                <tr key={i}><td className="px-3 py-1.5 font-semibold">{r.jobNumber}</td><td className="px-3 py-1.5">{r.slaHours}</td><td className="px-3 py-1.5">{r.withinSla ? '✅' : '❌'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const rows = Array.isArray(data) ? data : [];
  const keys = rows.length ? Object.keys(rows[0]).filter((k) => k !== 'id') : [];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="border-b border-slate-100">
          <tr>{keys.map((k) => <th key={k} className="px-3 py-2 text-left font-bold text-slate-500">{humanize(k)}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {rows.slice(0, 25).map((r: any, i: number) => (
            <tr key={i}>
              {keys.map((k) => (
                <td key={k} className="px-3 py-1.5 text-slate-600">
                  {k.includes('Date') || k.includes('date') ? fmtDate(r[k]) : typeof r[k] === 'object' ? JSON.stringify(r[k]).slice(0, 30) : String(r[k] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
