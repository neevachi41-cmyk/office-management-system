import { useQuery } from '@tanstack/react-query';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TaskLinkType } from '@oms/shared';
import { apiClient } from '../../lib/api';
import { PriorityBadge, StatCard, StatusBadge } from '../../components/ui/Badges';
import { TaskCalendarView } from '../../components/ui/TaskCalendarView';

function shiftMonthStr(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function InternDashboardPage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));

  const { data: res, isLoading } = useQuery({
    queryKey: ['dashboard', 'intern', 'monthly', month],
    queryFn: () => apiClient.getInternMonthlyDashboard(month),
  });

  const dashboard = res?.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Monthly Task Dashboard</h1>
          <p className="text-sm text-slate-500">
            Browse current and previous months with calendar dots and status groups
          </p>
        </div>

        {/* Month Switcher */}
        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonthStr(m, -1))}
            className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="flex items-center gap-1.5 text-sm font-bold">
            <CalendarIcon className="h-4 w-4 text-blue-600" />
            {month}
          </span>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonthStr(m, 1))}
            className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {isLoading || !dashboard ? (
        <div className="p-6 text-sm text-slate-500">Loading monthly view...</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard label="Total in Month" value={dashboard.total} />
            <StatCard label="Completed" value={dashboard.completed} accent="emerald" />
            <StatCard label="In Progress" value={dashboard.inProgress} accent="blue" />
            <StatCard label="Not Started" value={dashboard.notStarted} accent="slate" />
            <StatCard label="Overdue" value={dashboard.overdue} accent="rose" />
          </div>

          {/* Monthly Calendar View */}
          <TaskCalendarView
            month={month}
            tasks={dashboard.tasks}
            baseTaskPath="/intern/tasks"
          />

          {/* Grouped by Status List */}
          <div className="space-y-4">
            <h2 className="text-lg font-bold">Tasks Grouped by Status</h2>
            {dashboard.groupedByStatus.length === 0 ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
                No tasks scheduled for {month}.
              </div>
            ) : (
              dashboard.groupedByStatus.map((group) => (
                <div
                  key={group.status}
                  className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <StatusBadge status={group.status} />
                    <span className="text-xs font-semibold text-slate-500">
                      {group.tasks.length} task(s)
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {group.tasks.map((task) => {
                      const driveLink =
                        task.links.find((l) => l.type === TaskLinkType.DETAILS) ?? task.links[0];
                      return (
                        <div
                          key={task.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <PriorityBadge priority={task.priority} />
                              <Link
                                to={`/intern/tasks/${task.id}`}
                                className="font-semibold text-slate-900 hover:text-blue-600 dark:text-white"
                              >
                                {task.title}
                              </Link>
                            </div>
                            <div className="mt-1 text-xs text-slate-500">
                              Deadline:{' '}
                              <span className={task.isOverdue ? 'font-bold text-rose-600' : ''}>
                                {new Date(task.deadline).toLocaleDateString()}
                              </span>{' '}
                              • Progress: {task.progressPercent}%
                            </div>
                          </div>
                          {driveLink && (
                            <a
                              href={driveLink.driveUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Open Task Details
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
