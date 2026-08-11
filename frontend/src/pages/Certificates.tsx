import { useCallback, useEffect, useState } from 'react';
import { api, getToken } from '../lib/api';
import { PageHeader, Loading, EmptyState, Badge, humanize, fmtDate } from '../lib/ui';

export default function Certificates() {
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<any>('/certificates', { params: { status, pageSize: 100 } });
      setRows(r.data);
      setTotal(r.total);
    } finally { setLoading(false); }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  const approve = async (id: number) => {
    try {
      await api(`/certificates/${id}/approve`, { method: 'POST' });
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  const download = (id: number) => {
    const a = document.createElement('a');
    a.href = `/api/v1/certificates/${id}/download`;
    a.setAttribute('download', '');
    // fetch with auth header then blob
    fetch(a.href, { headers: { Authorization: `Bearer ${getToken()}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'certificate.pdf';
        link.click();
        URL.revokeObjectURL(url);
      })
      .catch((e) => setMsg('Download failed: ' + e.message));
  };

  return (
    <div>
      <PageHeader title="Certificates" subtitle={`${total} certificates · unique numbering · PDF generated on demand`} />
      <select className="input mb-4 max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">All statuses</option>
        {['DRAFT','APPROVED','ISSUED'].map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      {msg && <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">{msg}</div>}

      {loading ? <Loading /> : rows.length === 0 ? <EmptyState icon="📄" title="No certificates yet" hint="Certificates are generated automatically when a job is completed." /> : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className="table-head px-4 py-2.5">Certificate</th>
                <th className="table-head px-4 py-2.5">Customer / Instrument</th>
                <th className="table-head px-4 py-2.5">Result</th>
                <th className="table-head px-4 py-2.5">Calibrated</th>
                <th className="table-head px-4 py-2.5">Status</th>
                <th className="table-head px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map((c) => (
                <tr key={c.id} className="transition-colors hover:bg-brand-50/40">
                  <td className="px-4 py-3 font-bold text-brand-700">{c.certificateNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{c.customer.companyName}</div>
                    <div className="text-xs text-slate-400">{c.instrument.instrumentId} · {c.instrument.instrumentType}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge color={c.result === 'PASS' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}>{c.result}</Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{fmtDate(c.calibratedAt)}</td>
                  <td className="px-4 py-3">
                    <Badge color={c.status === 'DRAFT' ? 'bg-amber-50 text-amber-700 border-amber-200' : c.status === 'APPROVED' ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-green-100 text-green-700 border-green-200'}>{c.status}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1.5">
                      {c.status === 'DRAFT' && <button className="btn-secondary px-2.5 py-1 text-xs" onClick={() => approve(c.id)}>Approve</button>}
                      <button className="btn-secondary px-2.5 py-1 text-xs" onClick={() => download(c.id)}>⬇ PDF</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
