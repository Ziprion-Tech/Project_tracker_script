import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { Layout } from './components/Layout';
import { Loading } from './lib/ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Jobs from './pages/Jobs';
import JobDetail from './pages/JobDetail';
import Customers from './pages/Customers';
import Sites from './pages/Sites';
import Instruments from './pages/Instruments';
import Engineers from './pages/Engineers';
import Tools from './pages/Tools';
import Schedule from './pages/Schedule';
import Calibration from './pages/Calibration';
import Certificates from './pages/Certificates';
import Exceptions from './pages/Exceptions';
import Reports from './pages/Reports';
import Notifications from './pages/Notifications';
import AuditLog from './pages/AuditLog';
import Settings from './pages/Settings';
import EngineerHub from './pages/engineer/EngineerHub';
import EngineerJob from './pages/engineer/EngineerJob';

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/schedule" element={<Schedule />} />
            <Route path="/jobs" element={<Jobs />} />
            <Route path="/jobs/:id" element={<JobDetail />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/sites" element={<Sites />} />
            <Route path="/instruments" element={<Instruments />} />
            <Route path="/engineers" element={<Engineers />} />
            <Route path="/tools" element={<Tools />} />
            <Route path="/calibration" element={<Calibration />} />
            <Route path="/certificates" element={<Certificates />} />
            <Route path="/exceptions" element={<Exceptions />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/audit" element={<AuditLog />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/engineer" element={<EngineerHub />} />
            <Route path="/engineer/jobs/:id" element={<EngineerJob />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
