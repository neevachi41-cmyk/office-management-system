import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { StatCard, StatusBadge } from '../../components/ui/Badges';
import { apiClient } from '../../lib/api';

export function AdminEmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data: res, isLoading } = useQuery({
    queryKey: ['dashboard', 'admin', 'employee', id],
    queryFn: () => apiClient.getAdminEmployeeDetail(id!),
    enabled: Boolean(id),
  });

  if (isLoading || !res) {
    return <div className="p-6 text-sm text-slate-500">Loading employee drill-down...</div>;
  }

  const { stats, interns, tasks } = res.data;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/employees" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Employees
        </Link>
        <h1 className="mt-2 text-2xl font-bold">{stats.employee.name}</h1>
        <p className="text-sm text-slate-500">
          {stats.employee.designation} • {stats.employee.department} • {stats.employee.email}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Assigned" value={stats.total} />
        <StatCard label="Completed" value={stats.completed} accent="emerald" />
        <StatCard label="Remaining" value={stats.remaining} accent="blue" />
        <StatCard label="Overdue" value={stats.overdue} accent="rose" />
        <StatCard label="Interns" value={stats.internsCount} accent="amber" />
      </div>

      {/* Employee's Own Tasks */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-base font-bold">Tasks Assigned to {stats.employee.name}</h2>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {tasks.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <div>
                <Link to={`/admin/tasks/${t.id}`} className="font-semibold hover:text-blue-600">
                  {t.title}
                </Link>
                <div className="text-xs text-slate-500">
                  Deadline: {new Date(t.deadline).toLocaleDateString()} • {t.progressPercent}%
                </div>
              </div>
              <StatusBadge status={t.status} isOverdue={t.isOverdue} />
            </div>
          ))}
        </div>
      </div>

      {/* Interns & Their Tasks */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold">Interns Under {stats.employee.name} (Dashboard Tracking)</h2>
        {interns.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-sm text-slate-500">
            This employee currently has no interns.
          </div>
        ) : (
          interns.map((entry) => (
            <div
              key={entry.intern.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold">{entry.intern.name}</h3>
                  <p className="text-xs text-slate-500">{entry.intern.designation}</p>
                </div>
                <div className="flex gap-3 text-xs font-semibold">
                  <span>Total: {entry.total}</span>
                  <span className="text-emerald-600">Done: {entry.completed}</span>
                  <span className="text-rose-600">Overdue: {entry.overdue}</span>
                </div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {entry.tasks.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                    <Link to={`/admin/tasks/${t.id}`} className="font-medium hover:text-blue-600">
                      {t.title} ({t.progressPercent}%)
                    </Link>
                    <div className="flex items-center gap-2">
                      {t.links?.[0] && (
                        <a
                          href={t.links[0].driveUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" /> Drive
                        </a>
                      )}
                      <StatusBadge status={t.status} isOverdue={t.isOverdue} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
