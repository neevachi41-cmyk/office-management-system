import NetInfo from '@react-native-community/netinfo';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ALLOWED_STATUS_TRANSITIONS, ASSIGNER_ONLY_STATUSES, Role, TaskStatus } from '@oms/shared';
import { mobileApi } from '../../src/lib/mobileApi';
import { enqueueOfflineMutation } from '../../src/lib/offlineQueue';
import { useMobileAuthStore } from '../../src/store/mobileAuthStore';

export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useMobileAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [comment, setComment] = useState('');

  const { data } = useQuery({
    queryKey: ['mobile-task', id],
    queryFn: () => mobileApi.getTask(id!),
    enabled: Boolean(id),
  });

  const statusMutation = useMutation({
    mutationFn: async (nextStatus: TaskStatus) => {
      const net = await NetInfo.fetch();
      if (!net.isConnected) {
        await enqueueOfflineMutation({ taskId: id!, type: 'STATUS', status: nextStatus });
        return { offline: true };
      }
      await mobileApi.updateTaskStatus(id!, { status: nextStatus });
      return { offline: false };
    },
    onSuccess: (res) => {
      if (res.offline) {
        Alert.alert('Queued Offline', 'Status update saved locally.');
      } else {
        void queryClient.invalidateQueries({ queryKey: ['mobile-task', id] });
        void queryClient.invalidateQueries({ queryKey: ['mobile-tasks'] });
      }
    },
    onError: (err: Error) => Alert.alert('Error', err.message),
  });

  const commentMutation = useMutation({
    mutationFn: () => mobileApi.addTaskComment(id!, comment.trim()),
    onSuccess: () => {
      setComment('');
      void queryClient.invalidateQueries({ queryKey: ['mobile-task', id] });
    },
  });

  if (!data) {
    return (
      <View className="flex-1 items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Text className="text-sm text-slate-500">Loading task...</Text>
      </View>
    );
  }

  const task = data.data;
  const isAssignerOrAdmin = user?.role === Role.ADMIN || task.createdBy === user?.id;
  const transitions = (ALLOWED_STATUS_TRANSITIONS[task.status] ?? []).filter(
    (s) => isAssignerOrAdmin || !ASSIGNER_ONLY_STATUSES.has(s),
  );

  return (
    <ScrollView className="flex-1 bg-slate-50 p-4 dark:bg-slate-950">
      <View className="rounded-2xl bg-white p-5 dark:bg-slate-900">
        <Text className="text-xs font-bold uppercase text-blue-600">
          {task.priority} • {task.status.replace(/_/g, ' ')}
        </Text>
        <Text className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{task.title}</Text>
        <Text className="mt-2 text-sm text-slate-600 dark:text-slate-300">{task.description}</Text>

        {task.links[0]?.driveUrl && (
          <Pressable
            onPress={() => void Linking.openURL(task.links[0].driveUrl)}
            className="mt-4 items-center rounded-xl bg-blue-600 py-3"
          >
            <Text className="font-semibold text-white">Open Task Details (Google Drive)</Text>
          </Pressable>
        )}

        <View className="mt-4 flex-row flex-wrap gap-2">
          {transitions.map((next) => (
            <Pressable
              key={next}
              onPress={() => statusMutation.mutate(next)}
              className="rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-700"
            >
              <Text className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Move to {next.replace(/_/g, ' ')}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View className="mt-4 rounded-2xl bg-white p-5 dark:bg-slate-900">
        <Text className="mb-2 text-base font-bold text-slate-900 dark:text-white">Updates</Text>
        <View className="mb-3 flex-row gap-2">
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Add comment..."
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:text-white"
          />
          <Pressable
            onPress={() => comment.trim() && commentMutation.mutate()}
            className="justify-center rounded-xl bg-blue-600 px-4"
          >
            <Text className="text-xs font-semibold text-white">Post</Text>
          </Pressable>
        </View>
        {(task.updates ?? []).map((u) => (
          <View
            key={u.id}
            className="mb-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800"
          >
            <Text className="text-xs font-bold text-slate-900 dark:text-white">
              {u.user?.name ?? 'User'}
            </Text>
            <Text className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{u.message}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
