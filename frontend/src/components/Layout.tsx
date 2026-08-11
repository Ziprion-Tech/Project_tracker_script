import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { initials } from '../lib/ui';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';

const NAV = [
  { section: 'Operations', items: [
    { to: '/dashboard', label: 'Dashboard', icon: '📊' },
    { to: '/schedule', label: 'Schedule Board', icon: '📅' },
    { to: '/jobs', label: 'Service Jobs', icon: '🛠️' },
    { to: '/exceptions', label: 'Exceptions', icon: '⚠️' },
  ]},
  { section: 'Directory', items: [
    { to: '/customers', label: 'Customers', icon: '🏢' },
    { to: '/sites', label: 'Sites', icon: '📍' },
    { to: '/instruments', label: 'Instruments', icon: '🌡️' },
    { to: '/engineers', label: 'Engineers', icon: '👷' },
    { to: '/tools', label: 'Tools', icon: '🧰' },
  ]},
  { section: 'Calibration', items: [
    { to: '/calibration', label: 'Calibration', icon: '⚗️' },
    { to: '/certificates', label: 'Certificates', icon: '📄' },
  ]},
  { section: 'Insight', items: [
    { to: '/reports', label: 'Reports', icon: '📈' },
    { to: '/audit', label: 'Audit Log', icon: '📝' },
    { to: '/settings', label: 'Settings', icon: '⚙️' },
  ]},
];

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () =>
      api<{ data: { read: boolean }[] }>('/notifications')
        .then((r) => live && setUnread(r.data.filter((n) => !n.read).length))
        .catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => { live = false; clearInterval(t); };
  }, []);

  const isManager = user?.role === 'ADMIN' || user?.role === 'SERVICE_MANAGER';
  const nav = isManager ? NAV : [
    { section: 'My Work', items: [
      { to: '/engineer', label: 'My Dashboard', icon: '👷' },
      { to: '/jobs', label: 'My Jobs', icon: '🛠️' },
      { to: '/notifications', label: 'Notifications', icon: '🔔' },
    ]},
  ];

  const sidebar = (
    <div className="flex h-full flex-col bg-ink-900 text-slate-300">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-lg font-black text-white">C</div>
        <div>
          <div className="text-sm font-extrabold tracking-tight text-white">CalibrationPro</div>
          <div className="text-[10px] font-medium uppercase tracking-widest text-slate-500">Field Ops Platform</div>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6">
        {nav.map((group) => (
          <div key={group.section}>
            <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-600">{group.section}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                      isActive ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  <span className="text-base leading-none">{item.icon}</span>
                  {item.label}
                  {item.to === '/notifications' && unread > 0 && (
                    <span className="ml-auto rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{unread}</span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">
            {user ? initials(user.name) : '?'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-white">{user?.name}</div>
            <div className="truncate text-[11px] text-slate-500">{user?.role.replace('_', ' ')}</div>
          </div>
          <button
            onClick={() => { logout(); navigate('/login'); }}
            title="Sign out"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            ⏻
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 lg:block">{sidebar}</aside>
      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64">{sidebar}</aside>
        </div>
      )}
      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:px-6">
          <button className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)}>
            ☰
          </button>
          <div className="hidden text-[13px] font-medium text-slate-500 sm:block">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <NavLink
              to="/notifications"
              className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              title="Notifications"
            >
              🔔
              {unread > 0 && (
                <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
              )}
            </NavLink>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
