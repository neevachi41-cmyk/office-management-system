import { useQueryClient } from '@tanstack/react-query';
import { Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Role } from '@oms/shared';
import { AppLayout } from './components/layout/AppLayout';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { LoadingSkeleton } from './components/ui/StatCard';
import { API_BASE_URL } from './lib/api';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminEmployeeDetailPage } from './pages/admin/AdminEmployeeDetailPage';
import { AdminEmployeesPage } from './pages/admin/AdminEmployeesPage';
import {
  AdminActivityLogPage,
  AdminReportsPage,
  AdminSettingsPage,
} from './pages/admin/AdminExtrasPages';
import { ForgotPasswordPage, LoginPage, ResetPasswordPage } from './pages/auth/AuthPages';
import { EmployeeDashboardPage, EmployeeInternsPage } from './pages/employee/EmployeePages';
import { InternDashboardPage } from './pages/intern/InternPages';
import {
  NotificationsPage,
  ProfilePage,
} from './pages/shared/NotificationsAndProfilePages';
import { TaskDetailPage } from './pages/shared/TaskDetailPage';
import { TasksPage } from './pages/shared/TasksPage';
import { useAuthStore } from './store/authStore';

function RoleHomeRedirect() {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === Role.ADMIN) return <Navigate to="/admin" replace />;
  if (user.role === Role.EMPLOYEE) return <Navigate to="/employee" replace />;
  return <Navigate to="/intern" replace />;
}

function RequireRole({ allowed, children }: { allowed: Role[]; children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (!allowed.includes(user.role)) return <RoleHomeRedirect />;
  return <>{children}</>;
}

export function App() {
  const { isBootstrapped, setBootstrapped, setSession } = useAuthStore();
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        if (res.ok) {
          const json = await res.json();
          if (active && json?.success && json.data?.user && json.data?.accessToken) {
            setSession(json.data.user, json.data.accessToken);
            queryClient.setQueryData(['me'], { data: json.data.user });
          }
        }
      } catch {
        // unauthenticated
      } finally {
        if (active) setBootstrapped(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [setBootstrapped, setSession, queryClient]);

  if (!isBootstrapped) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8">
        <div className="w-full max-w-md">
          <LoadingSkeleton rows={3} />
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Suspense fallback={<LoadingSkeleton rows={4} />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            <Route path="/" element={<AppLayout />}>
              <Route index element={<RoleHomeRedirect />} />

              {/* Admin */}
              <Route
                path="admin"
                element={
                  <RequireRole allowed={[Role.ADMIN]}>
                    <AdminDashboardPage />
                  </RequireRole>
                }
              />
              <Route
                path="admin/employees"
                element={
                  <RequireRole allowed={[Role.ADMIN]}>
                    <AdminEmployeesPage />
                  </RequireRole>
                }
              />
              <Route
                path="admin/employees/:id"
                element={
                  <RequireRole allowed={[Role.ADMIN]}>
                    <AdminEmployeeDetailPage />
                  </RequireRole>
                }
              />
              <Route
                path="admin/tasks"
                element={
                  <RequireRole allowed={[Role.ADMIN]}>
                    <TasksPage baseTaskPath="/admin/tasks" />
                  </RequireRole>
                }
              />
              <Route
                path="admin/tasks/:id"
                element={
                  <RequireRole allowed={[Role.ADMIN]}>
                    <TaskDetailPage />
                  </RequireRole>
                }
              />
              <Route
                path="admin/reports"
                element={
                  <RequireRole allowed={[Role.ADMIN]}>
                    <AdminReportsPage />
                  </RequireRole>
                }
              />
              <Route
                path="admin/activity"
                element={
                  <RequireRole allowed={[Role.ADMIN]}>
                    <AdminActivityLogPage />
                  </RequireRole>
                }
              />
              <Route
                path="admin/settings"
                element={
                  <RequireRole allowed={[Role.ADMIN]}>
                    <AdminSettingsPage />
                  </RequireRole>
                }
              />

              {/* Employee */}
              <Route
                path="employee"
                element={
                  <RequireRole allowed={[Role.EMPLOYEE]}>
                    <EmployeeDashboardPage />
                  </RequireRole>
                }
              />
              <Route
                path="employee/tasks"
                element={
                  <RequireRole allowed={[Role.EMPLOYEE]}>
                    <TasksPage baseTaskPath="/employee/tasks" />
                  </RequireRole>
                }
              />
              <Route
                path="employee/tasks/:id"
                element={
                  <RequireRole allowed={[Role.EMPLOYEE]}>
                    <TaskDetailPage />
                  </RequireRole>
                }
              />
              <Route
                path="employee/interns"
                element={
                  <RequireRole allowed={[Role.EMPLOYEE]}>
                    <EmployeeInternsPage />
                  </RequireRole>
                }
              />
              <Route
                path="employee/profile"
                element={
                  <RequireRole allowed={[Role.EMPLOYEE]}>
                    <ProfilePage />
                  </RequireRole>
                }
              />

              {/* Intern */}
              <Route
                path="intern"
                element={
                  <RequireRole allowed={[Role.INTERN]}>
                    <InternDashboardPage />
                  </RequireRole>
                }
              />
              <Route
                path="intern/tasks"
                element={
                  <RequireRole allowed={[Role.INTERN]}>
                    <TasksPage baseTaskPath="/intern/tasks" />
                  </RequireRole>
                }
              />
              <Route
                path="intern/tasks/:id"
                element={
                  <RequireRole allowed={[Role.INTERN]}>
                    <TaskDetailPage />
                  </RequireRole>
                }
              />
              <Route
                path="intern/profile"
                element={
                  <RequireRole allowed={[Role.INTERN]}>
                    <ProfilePage />
                  </RequireRole>
                }
              />

              {/* Shared */}
              <Route
                path="notifications"
                element={
                  <RequireRole allowed={[Role.ADMIN, Role.EMPLOYEE, Role.INTERN]}>
                    <NotificationsPage />
                  </RequireRole>
                }
              />
            </Route>

            <Route path="*" element={<RoleHomeRedirect />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
