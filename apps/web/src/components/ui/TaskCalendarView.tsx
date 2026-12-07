import { Link } from 'react-router-dom';
import { TaskDto, TaskStatus, toIsoDateKey } from '@oms/shared';

const DOT_COLOR: Record<TaskStatus, string> = {
  [TaskStatus.CREATED]: 'bg-slate-400',
  [TaskStatus.ASSIGNED]: 'bg-sky-500',
  [TaskStatus.NOT_STARTED]: 'bg-slate-400',
  [TaskStatus.STARTED]: 'bg-indigo-500',
  [TaskStatus.IN_PROGRESS]: 'bg-blue-500',
  [TaskStatus.UNDER_REVIEW]: 'bg-amber-500',
  [TaskStatus.COMPLETED]: 'bg-emerald-500',
  [TaskStatus.ON_HOLD]: 'bg-orange-500',
  [TaskStatus.CANCELLED]: 'bg-rose-400',
};

export function TaskCalendarView({
  month,
  tasks,
  baseTaskPath,
}: {
  month: string;
  tasks: TaskDto[];
  baseTaskPath: string;
}) {
  const [year, monthNum] = month.split('-').map(Number);
  const firstDay = new Date(Date.UTC(year, monthNum - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const startWeekday = firstDay.getUTCDay();

  const tasksByDate = new Map<string, TaskDto[]>();
  for (const t of tasks) {
    const key = toIsoDateKey(t.deadline);
    const list = tasksByDate.get(key) ?? [];
    list.push(t);
    tasksByDate.set(key, list);
  }

  const cells: Array<number | null> = [
    ...Array.from({ length: startWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, idx) => idx + 1),
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((day, idx) => {
          if (!day) {
            return (
              <div
                key={`empty-${idx}`}
                className="min-h-[92px] border-b border-r border-slate-100 bg-slate-50/40 dark:border-slate-800/60 dark:bg-slate-950/30"
              />
            );
          }
          const dateKey = `${month}-${String(day).padStart(2, '0')}`;
          const dayTasks = tasksByDate.get(dateKey) ?? [];

          return (
            <div
              key={dateKey}
              className="min-h-[92px] border-b border-r border-slate-100 p-1.5 dark:border-slate-800/60"
            >
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {day}
                </span>
                {dayTasks.length > 0 && (
                  <div className="flex gap-0.5">
                    {dayTasks.slice(0, 4).map((t) => (
                      <span
                        key={t.id}
                        title={`${t.title} (${t.status})`}
                        className={`h-2 w-2 rounded-full ${t.isOverdue ? 'bg-rose-600' : DOT_COLOR[t.status]}`}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-1">
                {dayTasks.slice(0, 2).map((t) => (
                  <Link
                    key={t.id}
                    to={`${baseTaskPath}/${t.id}`}
                    className={`block truncate rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      t.isOverdue
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    }`}
                  >
                    {t.title}
                  </Link>
                ))}
                {dayTasks.length > 2 && (
                  <div className="px-1 text-[10px] font-medium text-slate-400">
                    +{dayTasks.length - 2} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
