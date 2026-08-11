import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';

const DEMO = [
  { label: 'Manager', email: 'manager@calibpro.com', pass: 'manager123', icon: '🧑‍💼' },
  { label: 'Engineer', email: 'rahul@calibpro.com', pass: 'engineer123', icon: '👷' },
  { label: 'Admin', email: 'admin@calibpro.com', pass: 'admin123', icon: '🛡️' },
];

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* Brand panel */}
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-ink-900 p-10 text-white lg:flex">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-600/20 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-brand-800/30 blur-3xl" />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-xl font-black">C</div>
            <div>
              <div className="text-base font-extrabold">CalibrationPro</div>
              <div className="text-[11px] uppercase tracking-widest text-slate-400">Field Operations Platform</div>
            </div>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight">
            Customer → Site → Instrument → Certificate.
            <span className="text-brand-300"> The full calibration lifecycle, in one system.</span>
          </h1>
          <ul className="mt-6 space-y-2.5 text-sm text-slate-300">
            <li>✓ Automatic calibration due tracking & job generation</li>
            <li>✓ Smart engineer + tool scheduling with conflict detection</li>
            <li>✓ Mobile-first field execution with instant pass/fail</li>
            <li>✓ PDF certificates, exceptions center & live reports</li>
          </ul>
        </div>
        <div className="relative text-xs text-slate-500">© 2026 CalibrationPro Services</div>
      </div>

      {/* Form panel */}
      <div className="flex w-full items-center justify-center bg-slate-50 px-6 lg:w-1/2">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-lg font-black text-white">C</div>
              <div className="text-lg font-extrabold text-ink-900">CalibrationPro</div>
            </div>
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">Welcome back</h2>
          <p className="mt-1 text-sm text-slate-500">Sign in to the calibration service platform.</p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <div>
              <label className="label">Email address</label>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required />
            </div>
            <div>
              <label className="label">Password</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
            </div>
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>
            )}
            <button className="btn-primary w-full py-2.5" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-8">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">Demo accounts</div>
            <div className="grid grid-cols-3 gap-2">
              {DEMO.map((d) => (
                <button
                  key={d.label}
                  onClick={() => { setEmail(d.email); setPassword(d.pass); }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-2.5 text-center text-xs font-semibold text-slate-600 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                >
                  <div className="text-lg">{d.icon}</div>
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
