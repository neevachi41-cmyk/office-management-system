import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Info, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  DRIVE_SHARING_REMINDER,
  googleDriveUrlSchema,
  Role,
  TaskPriority,
  UserSummaryDto,
} from '@oms/shared';
import { apiClient } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';

const formSchema = z
  .object({
    title: z.string().trim().min(3, 'Title is required (min 3 chars)'),
    description: z.string().trim().min(5, 'Description is required'),
    priority: z.nativeEnum(TaskPriority),
    assignedTo: z.string().uuid('Select an assignee'),
    startDate: z.string().min(1, 'Start date is required'),
    deadline: z.string().min(1, 'Deadline is required'),
    driveUrl: googleDriveUrlSchema,
    driveLabel: z.string().trim().min(1).default('Task Details'),
    tags: z.string().optional(),
  })
  .refine((v) => new Date(v.deadline).getTime() > new Date(v.startDate).getTime(), {
    message: 'Deadline must be after start date',
    path: ['deadline'],
  });

type FormValues = z.infer<typeof formSchema>;

export function CreateTaskModal({
  open,
  onClose,
  assignees,
}: {
  open: boolean;
  onClose: () => void;
  assignees?: UserSummaryDto[];
}) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const { data: fetchedAssignees } = useQuery({
    queryKey: ['assignees-modal', user?.role],
    queryFn: () =>
      user?.role === Role.ADMIN
        ? apiClient.getEmployees({ limit: 50 })
        : apiClient.getInterns({ limit: 50 }),
    enabled: open && (!assignees || assignees.length === 0) && Boolean(user),
  });

  const assigneeList = assignees && assignees.length > 0 ? assignees : fetchedAssignees?.data ?? [];

  const today = new Date().toISOString().slice(0, 16);
  const nextWeek = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 16);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      priority: TaskPriority.MEDIUM,
      startDate: today,
      deadline: nextWeek,
      driveLabel: 'Task Details',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      apiClient.createTask({
        ...values,
        startDate: new Date(values.startDate).toISOString(),
        deadline: new Date(values.deadline).toISOString(),
        tags: values.tags
          ? values.tags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : [],
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      addToast({ title: 'Task assigned successfully', variant: 'success' });
      reset();
      onClose();
    },
    onError: (err: Error) => {
      addToast({ title: 'Failed to create task', description: err.message, variant: 'error' });
    },
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Assign New Task</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="mt-4 space-y-4">
          <div>
            <label className="block text-sm font-medium">Task Title *</label>
            <input
              {...register('title')}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              placeholder="e.g., Q4 Engineering Architecture Spec"
            />
            {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium">Description *</label>
            <textarea
              {...register('description')}
              rows={3}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              placeholder="Scope, deliverables, and acceptance criteria..."
            />
            {errors.description && (
              <p className="mt-1 text-xs text-rose-600">{errors.description.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium">Assignee *</label>
              <select
                {...register('assignedTo')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Select person...</option>
                {assigneeList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.role})
                  </option>
                ))}
              </select>
              {errors.assignedTo && (
                <p className="mt-1 text-xs text-rose-600">{errors.assignedTo.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium">Priority *</label>
              <select
                {...register('priority')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.values(TaskPriority).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium">Start Date *</label>
              <input
                type="datetime-local"
                {...register('startDate')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              {errors.startDate && (
                <p className="mt-1 text-xs text-rose-600">{errors.startDate.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium">Deadline *</label>
              <input
                type="datetime-local"
                {...register('deadline')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              {errors.deadline && (
                <p className="mt-1 text-xs text-rose-600">{errors.deadline.message}</p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/40">
            <label className="block text-sm font-semibold text-blue-950 dark:text-blue-200">
              Task Details Link (Google Drive / Docs URL) *
            </label>
            <input
              {...register('driveUrl')}
              className="mt-1.5 w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm dark:border-blue-800 dark:bg-slate-950"
              placeholder="https://drive.google.com/file/d/... or https://docs.google.com/..."
            />
            {errors.driveUrl && (
              <p className="mt-1 text-xs text-rose-600">{errors.driveUrl.message}</p>
            )}
            <p className="mt-2 flex items-start gap-1.5 text-xs text-blue-800 dark:text-blue-300">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {DRIVE_SHARING_REMINDER}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium">Tags (comma separated)</label>
            <input
              {...register('tags')}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              placeholder="sprint-4, urgent, frontend"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {mutation.isPending ? 'Assigning...' : 'Assign Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
