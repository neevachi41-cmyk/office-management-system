import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiClient, API_BASE_URL } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';

export function AdminReportsPage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const accessToken = useAuthStore((s) => s.accessToken);

  const { data: reportRes, isLoading } = useQuery({
    queryKey: ['reports', 'monthly', month],
    queryFn: () =>
      apiClient.request<{
        month: string;
        total: number;
        completed: number;
        overdue: number;
        tasks: Array<{
          id: string;
          title: string;
          status: string;
          priority: string;
          progressPercent: number;
          deadline: string;
          assignee?: { name: string; role: string };
        }>;
      }>(`/reports/monthly?month=${month}`),
  });

  const handleCsvDownload = async () => {
    const res = await fetch(`${API_BASE_URL}/reports/monthly?month=${month}&format=csv`, {
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oms-report-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const report = reportRes?.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Monthly Performance Reports</h1>
          <p className="text-sm text-slate-500">Export company-wide task metrics to Excel/CSV</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="button"
            onClick={handleCsvDownload}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-slate-500">Month:</span> <strong>{report?.month}</strong>
            </div>
            <div>
              <span className="text-slate-500">Total Tasks:</span> <strong>{report?.total ?? 0}</strong>
            </div>
            <div>
              <span className="text-slate-500">Completed:</span>{' '}
              <strong className="text-emerald-600">{report?.completed ?? 0}</strong>
            </div>
            <div>
              <span className="text-slate-500">Overdue:</span>{' '}
              <strong className="text-rose-600">{report?.overdue ?? 0}</strong>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950">
                <tr>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Assignee</th>
                  <th className="px-3 py-2">Priority</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Progress</th>
                  <th className="px-3 py-2">Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(report?.tasks ?? []).map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-2 font-medium">{t.title}</td>
                    <td className="px-3 py-2">
                      {t.assignee?.name} ({t.assignee?.role})
                    </td>
                    <td className="px-3 py-2">{t.priority}</td>
                    <td className="px-3 py-2">{t.status.replace(/_/g, ' ')}</td>
                    <td className="px-3 py-2">{t.progressPercent}%</td>
                    <td className="px-3 py-2">{new Date(t.deadline).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminActivityLogPage() {
  const [search, setSearch] = useState('');
  const { data: res, isLoading } = useQuery({
    queryKey: ['audit', search],
    queryFn: () =>
      apiClient.request<
        Array<{
          id: string;
          action: string;
          entityType: string;
          entityId: string;
          ipAddress: string | null;
          createdAt: string;
          user?: { name: string; email: string; role: string };
        }>
      >(`/audit?limit=50${search ? `&search=${encodeURIComponent(search)}` : ''}`),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Audit & Activity Trail</h1>
          <p className="text-sm text-slate-500">Immutable timestamped actions across your company</p>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by action or entity..."
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {isLoading ? (
          <div className="p-6 text-sm text-slate-500">Loading audit logs...</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(res?.data ?? []).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 text-xs text-slate-500">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium">{log.user?.name ?? 'System'}</div>
                    <div className="text-xs text-slate-500">{log.user?.role}</div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-blue-600">{log.action}</td>
                  <td className="px-4 py-2.5 text-xs">
                    {log.entityType} ({log.entityId.slice(0, 8)}...)
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-400">{log.ipAddress ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function AdminSettingsPage() {
  const addToast = useUiStore((s) => s.addToast);
  const queryClient = useQueryClient();

  const { data: res } = useQuery({
    queryKey: ['settings', 'company'],
    queryFn: () => apiClient.request<{ id: string; name: string; timezone: string }>('/settings/company'),
  });

  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      apiClient.request<{ id: string; name: string; timezone: string }>('/settings/company', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name || res?.data.name,
          timezone: timezone || res?.data.timezone,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['settings', 'company'] });
      addToast({ title: 'Company settings saved', variant: 'success' });
    },
  });

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Company Settings</h1>
        <p className="text-sm text-slate-500">Configure company display name and scheduler timezone</p>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="block text-sm font-medium">Company Name</label>
          <input
            defaultValue={res?.data.name ?? ''}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block text-sm font-medium">Timezone (IANA)</label>
          <select
            value={timezone || res?.data.timezone || 'Asia/Kolkata'}
            onChange={(e) => setTimezone(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
            <option value="UTC">UTC</option>
            <option value="America/New_York">America/New_York (EST)</option>
            <option value="Europe/London">Europe/London (GMT)</option>
            <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          {mutation.isPending ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}
