import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { createUserSchema } from '@oms/shared';
import { apiClient } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';

export function AdminEmployeesPage() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const addToast = useUiStore((s) => s.addToast);
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const { data: res, isLoading } = useQuery({
    queryKey: ['employees', search],
    queryFn: () => apiClient.getEmployees({ limit: 50, search: search || undefined }),
    enabled: Boolean(user),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.infer<typeof createUserSchema>>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { emailOptIn: true, whatsappOptIn: true },
  });

  const createMutation = useMutation({
    mutationFn: (values: z.infer<typeof createUserSchema>) => apiClient.createEmployee(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      addToast({ title: 'Employee created', variant: 'success' });
      reset();
      setOpen(false);
    },
    onError: (err: Error) => {
      addToast({ title: 'Error', description: err.message, variant: 'error' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Employees</h1>
          <p className="text-sm text-slate-500">Manage employees, departments, and inspect their intern teams</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employees..."
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Add Employee
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {isLoading ? (
          <div className="p-6 text-sm text-slate-500">Loading employees...</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">WhatsApp</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(res?.data ?? []).map((emp) => (
                <tr key={emp.id}>
                  <td className="px-4 py-3 font-semibold">{emp.name}</td>
                  <td className="px-4 py-3 text-slate-500">{emp.email}</td>
                  <td className="px-4 py-3">{emp.department ?? '-'}</td>
                  <td className="px-4 py-3">{emp.designation ?? '-'}</td>
                  <td className="px-4 py-3">{emp.phone ?? '-'}</td>
                  <td className="px-4 py-3">{emp.status}</td>
                  <td className="px-4 py-3">
                    <Link
                      to={`/admin/employees/${emp.id}`}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      View Team & Tasks →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Add Employee</h2>
              <button type="button" onClick={() => setOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="space-y-3">
              <div>
                <label className="text-xs font-medium">Name *</label>
                <input
                  {...register('name')}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                {errors.name && <p className="text-xs text-rose-500">{errors.name.message}</p>}
              </div>
              <div>
                <label className="text-xs font-medium">Email *</label>
                <input
                  type="email"
                  {...register('email')}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="text-xs font-medium">WhatsApp / Phone (E.164)</label>
                <input
                  {...register('phone')}
                  placeholder="+919800000050"
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium">Department</label>
                  <input
                    {...register('department')}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">Designation</label>
                  <input
                    {...register('designation')}
                    className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium">Temporary Password *</label>
                <input
                  type="password"
                  {...register('password')}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpen(false)} className="rounded-lg border px-4 py-2 text-sm">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
                  Create Employee
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
