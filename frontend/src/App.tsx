import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './state/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Companies from './pages/Companies';
import UsersPage from './pages/UsersPage';
import FormsList from './pages/FormsList';
import CreateForm from './pages/CreateForm';
import FormBuilder from './pages/FormBuilder';
import Categories from './pages/Categories';
import QuestionBank from './pages/QuestionBank';
import AiImport from './pages/AiImport';
import LiveSessions from './pages/LiveSessions';
import Responses from './pages/Responses';
import SessionDetail from './pages/SessionDetail';
import Analytics from './pages/Analytics';
import Reports from './pages/Reports';
import AuditLogs from './pages/AuditLogs';
import SettingsPage from './pages/SettingsPage';
import PublicForm from './pages/PublicForm';
import PublicStats from './pages/PublicStats';
import RestrictedStats from './pages/RestrictedStats';
import Forbidden from './pages/Forbidden';
import { PageLoader } from './components/ui';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><PageLoader /></div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequirePerm({ perm, any, children }: { perm?: string; any?: string[]; children: React.ReactNode }) {
  const { hasPerm, hasAnyPerm } = useAuth();
  const ok = (perm && hasPerm(perm)) || (any && hasAnyPerm(...any));
  if (!ok) return <Forbidden />;
  return <>{children}</>;
}

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user?.restrictedFormId ? '/my-stats' : '/dashboard'} replace />;
}

export default function App() {
  const { user, loading } = useAuth();
  return (
    <Routes>
      {/* Public participation (no auth) */}
      <Route path="/forms/:token" element={<PublicForm />} />
      {/* Public read-only stats for a single form (no auth) */}
      <Route path="/stats/:token" element={<PublicStats />} />

      <Route path="/login" element={<Login />} />

      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/my-stats" element={<RequirePerm perm="analytics.view"><RestrictedStats /></RequirePerm>} />
        <Route path="/companies" element={<RequirePerm perm="__super__"><Companies /></RequirePerm>} />
        <Route path="/users" element={<RequirePerm perm="__super__"><UsersPage /></RequirePerm>} />
        <Route path="/forms" element={<RequirePerm perm="forms.view"><FormsList /></RequirePerm>} />
        <Route path="/forms/new" element={<RequirePerm perm="forms.edit"><CreateForm /></RequirePerm>} />
        <Route path="/forms/:id/builder" element={<RequirePerm perm="forms.view"><FormBuilder /></RequirePerm>} />
        <Route path="/questions" element={<RequirePerm any={['forms.view', 'questions.manage']}><QuestionBank /></RequirePerm>} />
        <Route path="/categories" element={<RequirePerm any={['forms.view', 'categories.manage', 'departments.manage']}><Categories /></RequirePerm>} />
        <Route path="/ai-import" element={<RequirePerm perm="aiimport.run"><AiImport /></RequirePerm>} />
        <Route path="/live" element={<RequirePerm perm="sessions.live"><LiveSessions /></RequirePerm>} />
        <Route path="/responses" element={<RequirePerm any={['responses.view', 'participants.view']}><Responses /></RequirePerm>} />
        <Route path="/sessions/:id" element={<RequirePerm perm="responses.view"><SessionDetail /></RequirePerm>} />
        <Route path="/analytics" element={<RequirePerm perm="analytics.view"><Analytics /></RequirePerm>} />
        <Route path="/reports" element={<RequirePerm perm="reports.export"><Reports /></RequirePerm>} />
        <Route path="/audit" element={<RequirePerm perm="audit.view"><AuditLogs /></RequirePerm>} />
        <Route path="/settings" element={<RequirePerm perm="settings.manage"><SettingsPage /></RequirePerm>} />
        <Route path="/forbidden" element={<Forbidden />} />
      </Route>

      <Route path="*" element={<Navigate to={user ? (user.restrictedFormId ? '/my-stats' : '/dashboard') : '/login'} replace />} />
    </Routes>
  );
}

