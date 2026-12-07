import { ReactNode } from 'react';
import { TaskPriority, TaskStatus } from '@oms/shared';

const STATUS_CLASSES: Record<TaskStatus, string> = {
  [TaskStatus.CREATED]: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  [TaskStatus.ASSIGNED]: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  [TaskStatus.NOT_STARTED]: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  [TaskStatus.STARTED]: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
  [TaskStatus.IN_PROGRESS]: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  [TaskStatus.UNDER_REVIEW]: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  [TaskStatus.COMPLETED]: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  [TaskStatus.ON_HOLD]: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300',
  [TaskStatus.CANCELLED]: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
};

const PRIORITY_CLASSES: Record<TaskPriority, string> = {
  [TaskPriority.LOW]: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  [TaskPriority.MEDIUM]: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  [TaskPriority.HIGH]: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  [TaskPriority.URGENT]: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
};

export function StatusBadge({
  status,
  isOverdue,
  overdue,
}: {
  status: TaskStatus;
  isOverdue?: boolean;
  overdue?: boolean;
}) {
  const showOverdue = Boolean(isOverdue ?? overdue);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLASSES[status]}`}
      >
        {status.replace(/_/g, ' ')}
      </span>
      {showOverdue && (
        <span className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
          OVERDUE
        </span>
      )}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${PRIORITY_CLASSES[priority]}`}
    >
      {priority}
    </span>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  accent = 'blue',
  icon,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: 'blue' | 'emerald' | 'amber' | 'rose' | 'slate';
  icon?: ReactNode;
}) {
  const accentText: Record<string, string> = {
    blue: 'text-blue-600 dark:text-blue-400',
    emerald: 'text-emerald-600 dark:text-emerald-400',
    amber: 'text-amber-600 dark:text-amber-400',
    rose: 'text-rose-600 dark:text-rose-400',
    slate: 'text-slate-700 dark:text-slate-300',
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
        <span>{label}</span>
        {icon && <span className={accentText[accent]}>{icon}</span>}
      </div>
      <div className={`mt-2 text-2xl font-extrabold ${accentText[accent]}`}>{value}</div>
      {sublabel && <div className="mt-1 text-xs text-slate-500">{sublabel}</div>}
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50" />
  );
}
