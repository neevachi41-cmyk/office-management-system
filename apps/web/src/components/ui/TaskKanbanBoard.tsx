import { useState } from 'react';
import { canTransitionStatus, TaskDto, TaskStatus } from '@oms/shared';
import { TaskCard } from './TaskCard';

const KANBAN_COLUMNS: Array<{ status: TaskStatus; label: string }> = [
  { status: TaskStatus.NOT_STARTED, label: 'Not Started' },
  { status: TaskStatus.STARTED, label: 'Started' },
  { status: TaskStatus.IN_PROGRESS, label: 'In Progress' },
  { status: TaskStatus.UNDER_REVIEW, label: 'Under Review' },
  { status: TaskStatus.COMPLETED, label: 'Completed' },
];

export function TaskKanbanBoard({
  tasks,
  baseTaskPath,
  onStatusChange,
}: {
  tasks: TaskDto[];
  baseTaskPath: string;
  onStatusChange: (taskId: string, nextStatus: TaskStatus) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-5">
      {KANBAN_COLUMNS.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.status);
        return (
          <div
            key={col.status}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (!draggingId) return;
              const dragged = tasks.find((t) => t.id === draggingId);
              if (dragged && canTransitionStatus(dragged.status, col.status)) {
                onStatusChange(dragged.id, col.status);
              }
              setDraggingId(null);
            }}
            className="flex min-h-[320px] flex-col rounded-xl border border-slate-200 bg-slate-100/70 p-3 dark:border-slate-800 dark:bg-slate-900/50"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {col.label}
              </h3>
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {colTasks.length}
              </span>
            </div>
            <div className="space-y-3">
              {colTasks.map((task) => (
                <div
                  key={task.id}
                  draggable
                  onDragStart={() => setDraggingId(task.id)}
                  className="cursor-grab active:cursor-grabbing"
                >
                  <TaskCard task={task} detailPath={`${baseTaskPath}/${task.id}`} />
                </div>
              ))}
              {colTasks.length === 0 && (
                <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400 dark:border-slate-700">
                  Drop tasks here
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
