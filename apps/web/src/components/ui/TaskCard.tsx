import { ExternalLink, Clock, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateInTimezone, TaskDto, TaskLinkType } from '@oms/shared';
import { PriorityBadge, StatusBadge } from './Badges';

export function TaskCard({
  task,
  detailPath,
}: {
  task: TaskDto;
  detailPath?: string;
}) {
  const detailsLink =
    task.links?.find((l) => l.type === TaskLinkType.DETAILS) ?? task.links?.[0];

  const msLeft = new Date(task.deadline).getTime() - Date.now();
  const hoursLeft = Math.floor(msLeft / 3600000);
  const isUpcoming = !task.isOverdue && hoursLeft >= 0 && hoursLeft <= 24;

  return (
    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-800">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PriorityBadge priority={task.priority} />
          <StatusBadge status={task.status} isOverdue={task.isOverdue} />
        </div>

        <Link
          to={detailPath ?? `/tasks/${task.id}`}
          className="block text-base font-bold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
        >
          {task.title}
        </Link>

        <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
          {task.description}
        </p>

        <div>
          <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-500">
            <span>Progress</span>
            <span>{task.progressPercent}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all ${
                task.isOverdue ? 'bg-rose-600' : 'bg-blue-600'
              }`}
              style={{ width: `${task.progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <User className="h-3.5 w-3.5 text-slate-400" />
            {task.assignee?.name ?? 'Assignee'}
          </span>
          <span
            className={`flex items-center gap-1 font-medium ${
              task.isOverdue
                ? 'text-rose-600'
                : isUpcoming
                  ? 'text-amber-600'
                  : 'text-slate-500'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {formatDateInTimezone(task.deadline, 'UTC', { month: 'short', day: '2-digit' })}
          </span>
        </div>

        {detailsLink && (
          <a
            href={detailsLink.driveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Task Details
          </a>
        )}
      </div>
    </div>
  );
}
