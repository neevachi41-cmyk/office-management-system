import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  MessageSquare,
  Send,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ALLOWED_STATUS_TRANSITIONS,
  ASSIGNER_ONLY_STATUSES,
  Role,
  TaskLinkType,
  TaskStatus,
} from '@oms/shared';
import { apiClient } from '../../lib/api';
import { PriorityBadge, StatusBadge } from '../../components/ui/Badges';
import { LoadingSkeleton } from '../../components/ui/StatCard';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';

export function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useAuthStore((s) => s.user);
  const addToast = useUiStore((s) => s.addToast);
  const queryClient = useQueryClient();

  const [comment, setComment] = useState('');
  const [submissionUrl, setSubmissionUrl] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);

  const { data: taskRes, isLoading } = useQuery({
    queryKey: ['tasks', id],
    queryFn: () => apiClient.getTask(id!),
    enabled: Boolean(id),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const statusMutation = useMutation({
    mutationFn: (payload: { status: TaskStatus; submissionDriveUrl?: string }) =>
      apiClient.updateTaskStatus(id!, payload),
    onSuccess: () => {
      invalidate();
      setSubmissionUrl('');
      addToast({ title: 'Task status updated', variant: 'success' });
    },
    onError: (err: Error) => addToast({ title: 'Error', description: err.message, variant: 'error' }),
  });

  const progressMutation = useMutation({
    mutationFn: (progressPercent: number) =>
      apiClient.updateTaskProgress(id!, { progressPercent }),
    onSuccess: () => {
      invalidate();
      addToast({ title: 'Progress saved', variant: 'success' });
    },
  });

  const commentMutation = useMutation({
    mutationFn: (msg: string) => apiClient.addTaskComment(id!, msg),
    onSuccess: () => {
      setComment('');
      invalidate();
    },
  });

  const addLinkMutation = useMutation({
    mutationFn: () =>
      apiClient.addTaskLink(id!, {
        label: newLinkLabel,
        driveUrl: newLinkUrl,
        type: TaskLinkType.DETAILS,
      }),
    onSuccess: () => {
      setNewLinkLabel('');
      setNewLinkUrl('');
      invalidate();
      addToast({ title: 'Google Drive link added', variant: 'success' });
    },
    onError: (err: Error) => addToast({ title: 'Invalid Drive URL', description: err.message, variant: 'error' }),
  });

  const approveMutation = useMutation({
    mutationFn: () => apiClient.approveTask(id!, 'Approved by reviewer'),
    onSuccess: () => {
      invalidate();
      addToast({ title: 'Task approved & completed', variant: 'success' });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: () => apiClient.rejectTask(id!, rejectReason),
    onSuccess: () => {
      setShowRejectBox(false);
      setRejectReason('');
      invalidate();
      addToast({ title: 'Task returned for revision', variant: 'warning' });
    },
  });

  const toggleChecklistMutation = useMutation({
    mutationFn: (itemId: string) =>
      apiClient.request(`/tasks/${id}/checklists/${itemId}/toggle`, { method: 'PATCH' }),
    onSuccess: () => invalidate(),
  });

  if (isLoading || !taskRes) return <LoadingSkeleton rows={6} />;

  const task = taskRes.data;
  const isAssignerOrAdmin = user?.role === Role.ADMIN || task.createdBy === user?.id;
  const availableTransitions = (ALLOWED_STATUS_TRANSITIONS[task.status] ?? []).filter(
    (s) => isAssignerOrAdmin || !ASSIGNER_ONLY_STATUSES.has(s),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <PriorityBadge priority={task.priority} />
              <StatusBadge status={task.status} isOverdue={task.isOverdue} />
            </div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{task.title}</h1>
            <p className="mt-1 text-xs text-slate-500">
              Assigned by <strong>{task.creator?.name}</strong> to{' '}
              <strong>{task.assignee?.name}</strong> • Deadline:{' '}
              <span className={task.isOverdue ? 'font-bold text-rose-600' : ''}>
                {new Date(task.deadline).toLocaleString()}
              </span>
            </p>
          </div>

          {task.links[0] && (
            <a
              href={task.links[0].driveUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <ExternalLink className="h-4 w-4" />
              Open Task Details
            </a>
          )}
        </div>

        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {task.description}
        </p>

        {/* Progress Bar & Slider */}
        <div className="mt-6 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Progress</span>
            <span>{task.progressPercent}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={task.progressPercent}
            onChange={(e) => progressMutation.mutate(Number(e.target.value))}
            className="mt-2 w-full accent-blue-600"
          />
        </div>

        {/* Status Transition & Review Actions */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          {availableTransitions.map((nextStatus) => (
            <button
              key={nextStatus}
              onClick={() =>
                statusMutation.mutate({
                  status: nextStatus,
                  submissionDriveUrl:
                    nextStatus === TaskStatus.UNDER_REVIEW && submissionUrl
                      ? submissionUrl
                      : undefined,
                })
              }
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Move to {nextStatus.replace(/_/g, ' ')}
            </button>
          ))}

          {task.status === TaskStatus.UNDER_REVIEW && isAssignerOrAdmin && (
            <>
              <button
                onClick={() => approveMutation.mutate()}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Complete
              </button>
              <button
                onClick={() => setShowRejectBox(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <XCircle className="h-3.5 w-3.5" /> Reject
              </button>
            </>
          )}
        </div>

        {task.status === TaskStatus.IN_PROGRESS && (
          <div className="mt-3">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Completed Work Submission Google Drive Link (optional before moving to Under Review)
            </label>
            <input
              value={submissionUrl}
              onChange={(e) => setSubmissionUrl(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        )}

        {showRejectBox && (
          <div className="mt-3 space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/40">
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Provide reason for returning task to In Progress..."
              className="w-full rounded-lg border border-rose-200 bg-white p-2 text-sm dark:border-rose-800 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowRejectBox(false)}
                className="rounded-lg px-3 py-1 text-xs"
              >
                Cancel
              </button>
              <button
                onClick={() => rejectMutation.mutate()}
                className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Drive Links & Checklists */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
            <Link2 className="h-4 w-4 text-blue-600" />
            Google Drive Resources
          </h2>
          <div className="space-y-2">
            {task.links.map((link) => (
              <a
                key={link.id}
                href={link.driveUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
              >
                <div>
                  <div className="font-semibold">{link.label}</div>
                  <div className="text-[11px] text-slate-400">{link.type}</div>
                </div>
                <ExternalLink className="h-4 w-4 text-blue-600" />
              </a>
            ))}
          </div>
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <input
              value={newLinkLabel}
              onChange={(e) => setNewLinkLabel(e.target.value)}
              placeholder="Link label (e.g., Reference Sheet)"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2">
              <input
                value={newLinkUrl}
                onChange={(e) => setNewLinkUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                onClick={() => addLinkMutation.mutate()}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-blue-600"
              >
                Add
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-base font-bold">Checklist</h2>
          {(task.checklists ?? []).length === 0 ? (
            <p className="text-xs text-slate-400">No checklist items on this task.</p>
          ) : (
            <div className="space-y-2">
              {(task.checklists ?? []).map((item) => (
                <label
                  key={item.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-100 p-2.5 text-sm dark:border-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={item.isDone}
                    onChange={() => toggleChecklistMutation.mutate(item.id)}
                  />
                  <span className={item.isDone ? 'line-through text-slate-400' : ''}>
                    {item.text}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Comments & Activity Timeline */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
          <MessageSquare className="h-4 w-4 text-blue-600" />
          Updates & Activity Timeline
        </h2>

        <div className="mb-4 flex gap-2">
          <input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Write a progress update or comment..."
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            onClick={() => comment.trim() && commentMutation.mutate(comment.trim())}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Send className="h-4 w-4" /> Post
          </button>
        </div>

        <div className="space-y-3">
          {(task.updates ?? []).map((u) => (
            <div
              key={u.id}
              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-white">
                  {u.user?.name ?? 'User'} ({u.user?.role})
                </span>
                <span className="text-slate-400">{new Date(u.createdAt).toLocaleString()}</span>
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-300">{u.message}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
