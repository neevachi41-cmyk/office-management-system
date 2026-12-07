import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { apiClient } from '../../lib/api';
import { LoadingSkeleton } from '../../components/ui/StatCard';
import { useUiStore } from '../../store/uiStore';

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiClient.getNotifications({ limit: 50 }),
  });

  const markRead = useMutation({
    mutationFn: (id: string) => apiClient.markNotificationRead(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAll = useMutation({
    mutationFn: () => apiClient.markAllNotificationsRead(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (isLoading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Bell className="h-5 w-5 text-blue-600" /> Notifications
        </h1>
        <button
          onClick={() => markAll.mutate()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <CheckCheck className="h-4 w-4" /> Mark all read
        </button>
      </div>

      <div className="space-y-2.5">
        {(data?.data ?? []).map((n) => (
          <div
            key={n.id}
            onClick={() => !n.readAt && markRead.mutate(n.id)}
            className={`cursor-pointer rounded-2xl border p-4 transition ${
              n.readAt
                ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                : 'border-blue-200 bg-blue-50/70 dark:border-blue-900 dark:bg-blue-950/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">{n.title}</span>
              <span className="text-[11px] text-slate-400">
                {new Date(n.createdAt).toLocaleString()}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
          </div>
        ))}
        {(data?.data ?? []).length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-400">
            You are all caught up!
          </div>
        )}
      </div>
    </div>
  );
}

export function ProfilePage() {
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const { data: meRes, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: () => apiClient.getMe(),
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const prefMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiClient.updateNotificationPreferences(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      addToast({ title: 'Notification preferences updated', variant: 'success' });
    },
  });

  const consentMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiClient.updateMe(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      addToast({ title: 'Opt-in consent saved', variant: 'success' });
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () => apiClient.changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      addToast({ title: 'Password updated', variant: 'success' });
    },
    onError: (err: Error) => addToast({ title: 'Error', description: err.message, variant: 'error' }),
  });

  if (isLoading || !meRes) return <LoadingSkeleton rows={4} />;

  const me = meRes.data;
  const pref = me.notificationPreference;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Profile & Notification Preferences</h1>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-lg font-bold">{me.name}</div>
        <div className="text-sm text-slate-500">
          {me.email} • {me.role} • {me.department ?? 'General'}
        </div>

        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <h2 className="text-sm font-bold">Messaging Consent (Opt-In)</h2>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={me.emailOptIn}
              onChange={(e) => consentMutation.mutate({ emailOptIn: e.target.checked })}
            />
            I opt in to receive Email task alerts
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={me.whatsappOptIn}
              onChange={(e) => consentMutation.mutate({ whatsappOptIn: e.target.checked })}
            />
            I opt in to receive WhatsApp task alerts ({me.phone ?? 'No phone set'})
          </label>
        </div>

        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <h2 className="text-sm font-bold">Channel Controls & Quiet Hours</h2>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={pref?.emailEnabled ?? true}
              onChange={(e) => prefMutation.mutate({ emailEnabled: e.target.checked })}
            />
            Email Notifications
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={pref?.whatsappEnabled ?? true}
              onChange={(e) => prefMutation.mutate({ whatsappEnabled: e.target.checked })}
            />
            WhatsApp Notifications
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={pref?.pushEnabled ?? true}
              onChange={(e) => prefMutation.mutate({ pushEnabled: e.target.checked })}
            />
            Mobile / Browser Push Notifications
          </label>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold">Change Password</h2>
        <input
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          placeholder="Current password"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        />
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="New password (8+ chars, uppercase & digit)"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        />
        <button
          onClick={() => passwordMutation.mutate()}
          className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Update Password
        </button>
      </div>
    </div>
  );
}
