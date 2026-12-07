import NetInfo from '@react-native-community/netinfo';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Alert, FlatList, Linking, Pressable, RefreshControl, Text, View } from 'react-native';
import { TaskDto, TaskStatus } from '@oms/shared';
import { mobileApi } from '../../src/lib/mobileApi';
import {
  cacheTasksList,
  enqueueOfflineMutation,
  getCachedTasksList,
} from '../../src/lib/offlineQueue';

export default function TasksScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: tasks, isFetching, refetch } = useQuery({
    queryKey: ['mobile-tasks'],
    queryFn: async () => {
      const net = await NetInfo.fetch();
      if (!net.isConnected) {
        return getCachedTasksList();
      }
      const res = await mobileApi.getTasks({ limit: 50 });
      await cacheTasksList(res.data);
      return res.data;
    },
  });

  const quickStartMutation = useMutation({
    mutationFn: async (task: TaskDto) => {
      const nextStatus =
        task.status === TaskStatus.NOT_STARTED
          ? TaskStatus.STARTED
          : task.status === TaskStatus.STARTED
            ? TaskStatus.IN_PROGRESS
            : TaskStatus.UNDER_REVIEW;

      const net = await NetInfo.fetch();
      if (!net.isConnected) {
        await enqueueOfflineMutation({
          taskId: task.id,
          type: 'STATUS',
          status: nextStatus,
          comment: 'Queued offline from mobile',
        });
        return { offline: true };
      }
      await mobileApi.updateTaskStatus(task.id, { status: nextStatus });
      return { offline: false };
    },
    onSuccess: (res) => {
      if (res.offline) {
        Alert.alert('Offline Mode', 'Update queued and will sync when online.');
      } else {
        void queryClient.invalidateQueries({ queryKey: ['mobile-tasks'] });
      }
    },
    onError: (err: Error) => Alert.alert('Cannot update', err.message),
  });

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-950">
      <FlatList
        data={tasks ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />}
        renderItem={({ item }) => (
          <View className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <Pressable onPress={() => router.push(`/tasks/${item.id}`)}>
              <View className="flex-row items-center justify-between">
                <Text className="text-[11px] font-bold uppercase text-blue-600">
                  {item.priority}
                </Text>
                <Text
                  className={`text-[11px] font-bold ${
                    item.isOverdue ? 'text-rose-600' : 'text-slate-500'
                  }`}
                >
                  {item.isOverdue ? 'OVERDUE • ' : ''}
                  {item.status.replace(/_/g, ' ')}
                </Text>
              </View>

              <Text className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                {item.title}
              </Text>
              <Text className="mt-1 text-xs text-slate-500">
                Progress: {item.progressPercent}% • Due:{' '}
                {new Date(item.deadline).toLocaleDateString()}
              </Text>
            </Pressable>

            <View className="mt-3 flex-row gap-2">
              {item.links[0]?.driveUrl && (
                <Pressable
                  onPress={() => void Linking.openURL(item.links[0].driveUrl)}
                  className="flex-1 items-center rounded-xl bg-blue-50 py-2 dark:bg-blue-950"
                >
                  <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                    Open Task Details
                  </Text>
                </Pressable>
              )}
              {(item.status === TaskStatus.NOT_STARTED ||
                item.status === TaskStatus.STARTED ||
                item.status === TaskStatus.IN_PROGRESS) && (
                <Pressable
                  onPress={() => quickStartMutation.mutate(item)}
                  className="flex-1 items-center rounded-xl bg-blue-600 py-2"
                >
                  <Text className="text-xs font-semibold text-white">Advance Status</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      />
    </View>
  );
}
