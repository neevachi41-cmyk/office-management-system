import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient } from '../../lib/api';
import { CreateTaskModal } from '../../components/ui/CreateTaskModal';
import { LoadingSkeleton, StatCard } from '../../components/ui/StatCard';

export function AdminDashboardPage() {
  const [createOpen, setCreateOpen] = useState(false);

  const { data: summaryRes, isLoading } = useQuery({
    queryKey: ['dashboard', 'admin', 'summary'],
    queryFn: () => apiClient.getAdminSummary(),
  });

  const { data: activityRes } = useQuery({
    queryKey: ['dashboard', 'activity'],
    queryFn: () => apiClient.getActivityFeed({ limit: 12 }),
  });

  if (isLoading || !summaryRes) {
    return <LoadingSkeleton rows={5} />;
  }

  const { totals, employees } = summaryRes.data;
  const employeeUsers = employees.map((e) => e.employee);

  const pieData = [
    { name: 'Completed', value: totals.completedTasks, color: '#10b981' },
    { name: 'In Progress', value: totals.inProgressTasks, color: '#3b82f6' },
    { name: 'Not Started', value: totals.notStartedTasks, color: '#94a3b8' },
    { name: 'Overdue', value: totals.overdueTasks, color: '#e11d48' },
  ];

  const barData = employees.map((e) => ({
    name: e.employee.name.split(' ')[0],
    Completed: e.completed,
    InProgress: e.inProgress,
    Overdue: e.overdue,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Executive Command Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live employee & intern performance across the company
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Assign Task to Employee
        </button>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Total Tasks"
          value={totals.totalTasks}
          hint={`${totals.employeesCount} employees • ${totals.internsCount} interns`}
          icon={<Layers className="h-4 w-4 text-slate-400" />}
        />
        <StatCard
          label="Completed"
          value={totals.completedTasks}
          hint={`${totals.completionPercent}% completion`}
          tone="success"
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />}
        />
        <StatCard
          label="In Progress"
          value={totals.inProgressTasks}
          hint={`${totals.underReviewTasks} under review`}
          tone="info"
          icon={<Clock className="h-4 w-4 text-blue-500" />}
        />
        <StatCard
          label="Not Started"
          value={totals.notStartedTasks}
          tone="warning"
          icon={<Users className="h-4 w-4 text-amber-500" />}
        />
        <StatCard
          label="Overdue"
          value={totals.overdueTasks}
          tone="danger"
          icon={<AlertTriangle className="h-4 w-4 text-rose-600" />}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-500">
            Workload by Employee
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="Completed" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="InProgress" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Overdue" fill="#e11d48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-500">
            Task Status Breakdown
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={90} label>
                  {pieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Per-Employee Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Employee Performance & Intern Oversight
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Interns</th>
                <th className="px-4 py-3">Given</th>
                <th className="px-4 py-3">Completed</th>
                <th className="px-4 py-3">In Progress</th>
                <th className="px-4 py-3">Not Started</th>
                <th className="px-4 py-3">Remaining</th>
                <th className="px-4 py-3">Overdue</th>
                <th className="px-4 py-3">Completion %</th>
                <th className="px-4 py-3 text-right">Drill-down</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {employees.map((row) => (
                <tr key={row.employee.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {row.employee.name}
                    </div>
                    <div className="text-xs text-slate-500">{row.employee.department}</div>
                  </td>
                  <td className="px-4 py-3 font-medium">{row.internsCount}</td>
                  <td className="px-4 py-3">{row.total}</td>
                  <td className="px-4 py-3 text-emerald-600 font-semibold">{row.completed}</td>
                  <td className="px-4 py-3 text-blue-600">{row.inProgress}</td>
                  <td className="px-4 py-3 text-slate-500">{row.notStarted}</td>
                  <td className="px-4 py-3">{row.remaining}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-semibold ${row.overdue > 0 ? 'text-rose-600' : 'text-slate-400'}`}
                    >
                      {row.overdue}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${row.completionPercent}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold">{row.completionPercent}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/admin/employees/${row.employee.id}`}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Activity Feed */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
          Live Activity Feed
        </h2>
        <div className="space-y-2.5">
          {(activityRes?.data ?? []).map((log) => (
            <div
              key={log.id}
              className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
            >
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {log.user?.name ?? 'User'}
                </span>{' '}
                <span className="text-slate-500">({log.user?.role})</span> —{' '}
                <span className="font-medium text-blue-600 dark:text-blue-400">
                  {log.action.replace(/_/g, ' ')}
                </span>
              </div>
              <span className="text-slate-400">
                {new Date(log.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>

      <CreateTaskModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        assignees={employeeUsers}
      />
    </div>
  );
}
