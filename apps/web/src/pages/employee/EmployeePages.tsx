import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router-dom';
import { z } from 'zod';
import { createUserSchema } from '@oms/shared';
import { apiClient } from '../../lib/api';
import { StatCard } from '../../components/ui/Badges';
import { CreateTaskModal } from '../../components/ui/CreateTaskModal';
import { TaskCard } from '../../components/ui/TaskCard';
import { useUiStore } from '../../store/uiStore';

export function EmployeeDashboardPage() {
  const [createOpen, setCreateOpen] = useState(false);

  const { data: summaryRes, isLoading } = useQuery({
    queryKey: ['dashboard', 'employee', 'summary'],
    queryFn: () => apiClient.getEmployeeSummary(),
  });

  const { data: internsRes } = useQuery({
    queryKey: ['dashboard', 'employee', 'interns'],
    queryFn: () => apiClient.getEmployeeInternsDashboard(),
  });

  const { data: myTasksRes } = useQuery({
    queryKey: ['tasks', 'employee-own'],
    queryFn: () => apiClient.getTasks({ limit: 6 }),
  });

  const summary = summaryRes?.data;
  const interns = internsRes?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Employee Workspace</h1>
          <p className="text-sm text-slate-500">
            Track tasks assigned by Admin and monitor your interns live
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Assign Task to Intern
        </button>
      </div>

      {isLoading || !summary ? (
        <div className="p-6 text-sm text-slate-500">Loading workspace...</div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatCard label="My Tasks" value={summary.ownTasks.total} />
          <StatCard label="My Completed" value={summary.ownTasks.completed} accent="emerald" />
          <StatCard label="My Overdue" value={summary.ownTasks.overdue} accent="rose" />
          <StatCard label="My Interns" value={summary.internsStats.totalInterns} accent="amber" />
          <StatCard label="Intern Overdue" value={summary.internsStats.overdue} accent="rose" />
        </div>
      )}

      {/* Live Intern Progress */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Users className="h-4 w-4 text-blue-600" />
            Live Intern Tracking
          </h2>
          <Link to="/employee/interns" className="text-xs font-semibold text-blue-600 hover:underline">
            Manage Interns →
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {interns.map((row) => (
            <Link
              key={row.intern.id}
              to={`/employee/interns/${row.intern.id}`}
              className="rounded-xl border border-slate-200 p-4 hover:border-blue-400 dark:border-slate-800"
            >
              <div className="font-bold">{row.intern.name}</div>
              <div className="text-xs text-slate-500">{row.intern.designation}</div>
              <div className="mt-3 flex justify-between text-xs font-semibold">
                <span>Done: {row.completed}/{row.total}</span>
                <span className="text-rose-600">Overdue: {row.overdue}</span>
                <span className="text-blue-600">{row.completionPercent}%</span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Recent Tasks */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold">Recent Tasks</h2>
          <Link to="/employee/tasks" className="text-xs font-semibold text-blue-600 hover:underline">
            View All →
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(myTasksRes?.data ?? []).map((t) => (
            <TaskCard key={t.id} task={t} detailPath={`/employee/tasks/${t.id}`} />
          ))}
        </div>
      </div>

      <CreateTaskModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        assignees={interns.map((i) => i.intern)}
      />
    </div>
  );
}

export function EmployeeInternsPage() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const { data: internsRes, isLoading } = useQuery({
    queryKey: ['dashboard', 'employee', 'interns'],
    queryFn: () => apiClient.getEmployeeInternsDashboard(),
  });

  const { register, handleSubmit, reset } = useForm<z.infer<typeof createUserSchema>>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { emailOptIn: true, whatsappOptIn: true },
  });

  const createMutation = useMutation({
    mutationFn: (v: z.infer<typeof createUserSchema>) => apiClient.createIntern(v),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['assignees'] });
      addToast({ title: 'Intern created under your team', variant: 'success' });
      reset();
      setOpen(false);
    },
    onError: (err: Error) => addToast({ title: 'Error', description: err.message, variant: 'error' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">My Interns</h1>
          <p className="text-sm text-slate-500">Create and monitor interns under your supervision</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Add Intern
        </button>
      </div>

      {isLoading ? (
        <div className="p-6 text-sm text-slate-500">Loading interns...</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(internsRes?.data ?? []).map((row) => (
            <div
              key={row.intern.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="font-bold text-base">{row.intern.name}</div>
              <div className="text-xs text-slate-500">
                {row.intern.designation} • {row.intern.email}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
                  <div className="font-bold">{row.total}</div>
                  <div className="text-slate-400">Tasks</div>
                </div>
                <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/30">
                  <div className="font-bold text-emerald-600">{row.completed}</div>
                  <div className="text-slate-400">Done</div>
                </div>
                <div className="rounded-lg bg-rose-50 p-2 dark:bg-rose-950/30">
                  <div className="font-bold text-rose-600">{row.overdue}</div>
                  <div className="text-slate-400">Overdue</div>
                </div>
              </div>
              <Link
                to={`/employee/interns/${row.intern.id}`}
                className="mt-4 block text-center text-xs font-semibold text-blue-600 hover:underline"
              >
                Inspect Intern Tasks →
              </Link>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Add Intern</h2>
              <button type="button" onClick={() => setOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="space-y-3">
              <input {...register('name')} placeholder="Full name" className="w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <input type="email" {...register('email')} placeholder="Email" className="w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <input {...register('phone')} placeholder="WhatsApp (+919800000000)" className="w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <input {...register('designation')} placeholder="Designation (e.g., Frontend Intern)" className="w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <input type="password" {...register('password')} placeholder="Temporary password" className="w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpen(false)} className="rounded-lg border px-4 py-2 text-sm">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
                  Create Intern
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function EmployeeInternDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: tasksRes, isLoading } = useQuery({
    queryKey: ['tasks', 'intern-detail', id],
    queryFn: () => apiClient.getTasks({ assignedTo: id, limit: 50 }),
    enabled: Boolean(id),
  });

  if (isLoading) return <div className="p-6 text-sm text-slate-500">Loading intern tasks...</div>;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/employee/interns" className="text-xs font-semibold text-blue-600 hover:underline">
          ← Back to My Interns
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Intern Tasks</h1>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(tasksRes?.data ?? []).map((t) => (
          <TaskCard key={t.id} task={t} detailPath={`/employee/tasks/${t.id}`} />
        ))}
      </div>
    </div>
  );
}
