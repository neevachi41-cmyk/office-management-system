import { ReactNode } from 'react';

export function StatCard({
  label,
  value,
  sublabel,
  hint,
  tone = 'default',
  icon,
}: {
  label: string;
  value: number | string;
  sublabel?: string;
  hint?: string;
  tone?: 'default' | 'info' | 'success' | 'warning' | 'danger';
  icon?: ReactNode;
}) {
  const toneClasses: Record<string, string> = {
    default: 'text-slate-900 dark:text-white',
    info: 'text-blue-600 dark:text-blue-400',
    success: 'text-emerald-600 dark:text-emerald-400',
    warning: 'text-amber-600 dark:text-amber-400',
    danger: 'text-rose-600 dark:text-rose-400',
  };

  const detail = sublabel ?? hint;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
        <span>{label}</span>
        {icon}
      </div>
      <div className={`mt-2 text-2xl font-extrabold ${toneClasses[tone]}`}>{value}</div>
      {detail && <div className="mt-1 text-xs text-slate-500">{detail}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50"
        />
      ))}
    </div>
  );
}
