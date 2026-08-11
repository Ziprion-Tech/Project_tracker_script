import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PageHeader, Loading } from '../lib/ui';

export default function Settings() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api<any>('/settings').then((r) => setData(r.data));
  }, []);

  return (
    <div>
      <PageHeader title="Settings" subtitle="Business rules are configurable, not hard-coded" />
      {!data ? <Loading /> : (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="card p-5">
            <h3 className="mb-3 text-sm font-bold text-ink-900">Calibration Due Thresholds (days)</h3>
            <div className="space-y-2.5">
              {Object.entries(data.dueThresholds as Record<string, number>).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-semibold capitalize text-slate-600">{k.replace(/([A-Z])/g, ' $1')}</span>
                  <span className="font-mono font-bold text-brand-700">{v} days</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-400">UPCOMING → DUE SOON → URGENT → CRITICAL → OVERDUE</p>
          </div>

          <div className="card p-5">
            <h3 className="mb-3 text-sm font-bold text-ink-900">Scheduling Match Weights</h3>
            <div className="space-y-2.5">
              {Object.entries(data.schedulingWeights as Record<string, number>).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-semibold capitalize text-slate-600">{k}</span>
                  <span className="font-mono font-bold text-brand-700">{v}%</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-400">Deterministic, explainable rule-based engine — AI-ready later</p>
          </div>

          <div className="card p-5">
            <h3 className="mb-3 text-sm font-bold text-ink-900">Operations</h3>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <span className="font-semibold text-slate-600">Working hours</span>
                <span className="font-mono font-bold text-brand-700">{data.workingHours}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <span className="font-semibold text-slate-600">Avg travel speed</span>
                <span className="font-mono font-bold text-brand-700">{data.avgSpeedKmh} km/h</span>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">Used by the scheduling engine for travel-time feasibility (Rule 6)</p>
          </div>
        </div>
      )}
    </div>
  );
}
