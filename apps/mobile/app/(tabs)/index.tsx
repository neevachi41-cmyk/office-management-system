import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Role } from '@oms/shared';
import { mobileApi } from '../../src/lib/mobileApi';
import { useMobileAuthStore } from '../../src/store/mobileAuthStore';

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export default function DashboardScreen() {
  const router = useRouter();
  const user = useMobileAuthStore((s) => s.user);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));

  const adminQuery = useQuery({
    queryKey: ['mobile-admin-summary'],
    queryFn: () => mobileApi.getAdminSummary(),
    enabled: user?.role === Role.ADMIN,
  });

  const employeeQuery = useQuery({
    queryKey: ['mobile-emp-summary'],
    queryFn: () => mobileApi.getEmployeeSummary(),
    enabled: user?.role === Role.EMPLOYEE,
  });

  const internQuery = useQuery({
    queryKey: ['mobile-intern-monthly', month],
    queryFn: () => mobileApi.getInternMonthlyDashboard(month),
    enabled: user?.role === Role.INTERN,
  });

  const isRefreshing =
    adminQuery.isFetching || employeeQuery.isFetching || internQuery.isFetching;

  const onRefresh = () => {
    if (user?.role === Role.ADMIN) void adminQuery.refetch();
    if (user?.role === Role.EMPLOYEE) void employeeQuery.refetch();
    if (user?.role === Role.INTERN) void internQuery.refetch();
  };

  return (
    <ScrollView
      className="flex-1 bg-slate-50 p-4 dark:bg-slate-950"
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
    >
      <Text className="text-xl font-bold text-slate-900 dark:text-white">
        Welcome, {user?.name ?? 'User'}
      </Text>
      <Text className="mb-4 text-xs text-slate-500">Role: {user?.role}</Text>

      {user?.role === Role.ADMIN && adminQuery.data && (
        <View className="gap-3">
          <View className="flex-row gap-3">
            <View className="flex-1 rounded-2xl bg-white p-4 dark:bg-slate-900">
              <Text className="text-xs text-slate-500">Total Tasks</Text>
              <Text className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {adminQuery.data.data.totals.totalTasks}
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-white p-4 dark:bg-slate-900">
              <Text className="text-xs text-slate-500">Overdue</Text>
              <Text className="mt-1 text-2xl font-bold text-rose-600">
                {adminQuery.data.data.totals.overdueTasks}
              </Text>
            </View>
          </View>

          <Text className="mt-2 text-base font-bold text-slate-900 dark:text-white">
            Employees ({adminQuery.data.data.employees.length})
          </Text>
          {adminQuery.data.data.employees.map((emp) => (
            <View
              key={emp.employee.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <View className="flex-row items-center justify-between">
                <Text className="font-bold text-slate-900 dark:text-white">
                  {emp.employee.name}
                </Text>
                <Text className="font-bold text-blue-600">{emp.completionPercent}%</Text>
              </View>
              <Text className="mt-1 text-xs text-slate-500">
                Given: {emp.total} • Done: {emp.completed} • Overdue: {emp.overdue} • Interns:{' '}
                {emp.internsCount}
              </Text>
            </View>
          ))}
        </View>
      )}

      {user?.role === Role.EMPLOYEE && employeeQuery.data && (
        <View className="gap-3">
          <View className="rounded-2xl bg-white p-4 dark:bg-slate-900">
            <Text className="text-sm font-bold text-slate-900 dark:text-white">
              My Tasks Overview
            </Text>
            <Text className="mt-1 text-xs text-slate-500">
              Total: {employeeQuery.data.data.ownTasks.total} • Completed:{' '}
              {employeeQuery.data.data.ownTasks.completed} • Overdue:{' '}
              {employeeQuery.data.data.ownTasks.overdue}
            </Text>
          </View>
          <View className="rounded-2xl bg-white p-4 dark:bg-slate-900">
            <Text className="text-sm font-bold text-slate-900 dark:text-white">
              Interns Summary ({employeeQuery.data.data.internsStats.totalInterns} Interns)
            </Text>
            <Text className="mt-1 text-xs text-slate-500">
              Tasks: {employeeQuery.data.data.internsStats.totalTasks} • Completed:{' '}
              {employeeQuery.data.data.internsStats.completed} • Overdue:{' '}
              {employeeQuery.data.data.internsStats.overdue}
            </Text>
          </View>
        </View>
      )}

      {user?.role === Role.INTERN && internQuery.data && (
        <View className="gap-3 pb-10">
          {/* Swipeable/Interactive Month Switcher */}
          <View className="flex-row items-center justify-between rounded-2xl bg-white p-3 dark:bg-slate-900">
            <Pressable
              onPress={() => setMonth((m) => shiftMonth(m, -1))}
              className="rounded-lg bg-slate-100 px-3 py-1.5 dark:bg-slate-800"
            >
              <Text className="text-xs font-semibold dark:text-white">← Prev</Text>
            </Pressable>
            <Text className="text-base font-bold text-slate-900 dark:text-white">{month}</Text>
            <Pressable
              onPress={() => setMonth((m) => shiftMonth(m, 1))}
              className="rounded-lg bg-slate-100 px-3 py-1.5 dark:bg-slate-800"
            >
              <Text className="text-xs font-semibold dark:text-white">Next →</Text>
            </Pressable>
          </View>

          <View className="flex-row gap-2">
            <View className="flex-1 rounded-xl bg-white p-3 dark:bg-slate-900">
              <Text className="text-[11px] text-slate-500">Total</Text>
              <Text className="text-xl font-bold dark:text-white">
                {internQuery.data.data.total}
              </Text>
            </View>
            <View className="flex-1 rounded-xl bg-white p-3 dark:bg-slate-900">
              <Text className="text-[11px] text-slate-500">Done</Text>
              <Text className="text-xl font-bold text-emerald-600">
                {internQuery.data.data.completed}
              </Text>
            </View>
            <View className="flex-1 rounded-xl bg-white p-3 dark:bg-slate-900">
              <Text className="text-[11px] text-slate-500">Overdue</Text>
              <Text className="text-xl font-bold text-rose-600">
                {internQuery.data.data.overdue}
              </Text>
            </View>
          </View>

          {/* Grouped by Status */}
          {internQuery.data.data.groupedByStatus.map((group) => (
            <View
              key={group.status}
              className="rounded-2xl bg-white p-4 dark:bg-slate-900"
            >
              <Text className="mb-2 text-xs font-bold uppercase text-blue-600">
                {group.status.replace(/_/g, ' ')} ({group.tasks.length})
              </Text>
              {group.tasks.map((task) => (
                <View
                  key={task.id}
                  className="mb-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800"
                >
                  <Pressable onPress={() => router.push(`/tasks/${task.id}`)}>
                    <Text className="font-semibold text-slate-900 dark:text-white">
                      {task.title}
                    </Text>
                    <Text className="mt-1 text-xs text-slate-500">
                      Due: {new Date(task.deadline).toLocaleDateString()} • {task.progressPercent}%
                    </Text>
                  </Pressable>
                  {task.links[0]?.driveUrl && (
                    <Pressable
                      onPress={() => void Linking.openURL(task.links[0].driveUrl)}
                      className="mt-2 items-center rounded-lg bg-blue-50 py-1.5 dark:bg-blue-950"
                    >
                      <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                        Open Task Details
                      </Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}
