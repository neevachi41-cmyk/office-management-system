import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Columns3, List, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Role, TaskPriority, TaskStatus } from '@oms/shared';
import { apiClient } from '../../lib/api';
import { PriorityBadge, StatusBadge } from '../../components/ui/Badges';
import { CreateTaskModal } from '../../components/ui/CreateTaskModal';
import { LoadingSkeleton } from '../../components/ui/StatCard';
import { TaskCalendarView } from '../../components/ui/TaskCalendarView';
import { TaskKanbanBoard } from '../../components/ui/TaskKanbanBoard';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';

export function TasksPage({ baseTaskPath }: { baseTaskPath: string }) {
  const user = useAuthStore((s) => s.user);
  const addToast = useUiStore((s) => s.addToast);
  const queryClient = useQueryClient();

  const [view, setView] = useState<'table' | 'kanban' | 'calendar'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [priorityFilter, setPriorityFilter] = useState<string>('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  const canAssign = user?.role === Role.ADMIN || user?.role === Role.EMPLOYEE;

  const { data: tasksRes, isLoading } = useQuery({
    queryKey: ['tasks', { search, statusFilter, priorityFilter, overdueOnly }],
    queryFn: () =>
      apiClient.getTasks({
        limit: 100,
        search: search || undefined,
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        overdue: overdueOnly ? 'true' : undefined,
      }),
  });

  const { data: assigneesRes } = useQuery({
    queryKey: ['assignees', user?.role],
    queryFn: () =>
      user?.role === Role.ADMIN
        ? apiClient.getEmployees({ limit: 50 })
        : apiClient.getInterns({ limit: 50 }),
    enabled: canAssign,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      apiClient.updateTaskStatus(id, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      addToast({ title: 'Task status updated', variant: 'success' });
    },
    onError: (err: Error) => {
      addToast({ title: 'Transition not allowed', description: err.message, variant: 'error' });
    },
  });

  const handleBulkHold = async () => {
    for (const id of selectedIds) {
      await apiClient.updateTaskStatus(id, { status: TaskStatus.ON_HOLD }).catch(() => null);
    }
    setSelectedIds([]);
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    addToast({ title: 'Bulk update complete', variant: 'info' });
  };

  const tasks = tasksRes?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tasks</h1>
          <p className="text-sm text-slate-500">Filter, track live progress, or switch board views</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                view === 'table' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <List className="h-3.5 w-3.5" /> Table
            </button>
            <button
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                view === 'kanban' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" /> Kanban
            </button>
            <button
              onClick={() => setView('calendar')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                view === 'calendar' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" /> Calendar
            </button>
          </div>

          {canAssign && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              New Task
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All Statuses</option>
          {Object.values(TaskStatus).map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All Priorities</option>
          {Object.values(TaskPriority).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
            className="rounded border-slate-300"
          />
          Overdue Only
        </label>
        {view === 'calendar' && (
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        )}
        {selectedIds.length > 0 && canAssign && (
          <button
            onClick={handleBulkHold}
            className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800"
          >
            Put {selectedIds.length} On Hold
          </button>
        )}
      </div>

      {isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : view === 'kanban' ? (
        <TaskKanbanBoard
          tasks={tasks}
          baseTaskPath={baseTaskPath}
          onStatusChange={(id, status) => statusMutation.mutate({ id, status })}
        />
      ) : view === 'calendar' ? (
        <TaskCalendarView month={month} tasks={tasks} baseTaskPath={baseTaskPath} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  {canAssign && <th className="px-4 py-3 w-8"></th>}
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Deadline</th>
                  <th className="px-4 py-3">Drive</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tasks.map((task) => {
                  const primaryLink = task.links[0]?.driveUrl;
                  return (
                    <tr
                      key={task.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      {canAssign && (
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(task.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, task.id]
                                  : prev.filter((x) => x !== task.id),
                              )
                            }
                          />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <Link
                          to={`${baseTaskPath}/${task.id}`}
                          className="font-semibold text-slate-900 hover:text-blue-600 dark:text-white"
                        >
                          {task.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {task.assignee?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <PriorityBadge priority={task.priority} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={task.status} isOverdue={task.isOverdue} />
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {task.progressPercent}%
                      </td>
                      <td
                        className={`px-4 py-3 text-xs font-medium ${
                          task.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {new Date(task.deadline).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        {primaryLink && (
                          <a
                            href={primaryLink}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-semibold text-blue-600 hover:underline"
                          >
                            Open Details
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {tasks.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                      No tasks match your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {canAssign && (
        <CreateTaskModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          assignees={assigneesRes?.data ?? []}
        />
      )}
    </div>
  );
}
