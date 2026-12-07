import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { mobileApi } from '../../src/lib/mobileApi';

export default function NotificationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['mobile-notifications'],
    queryFn: () => mobileApi.getNotifications({ limit: 50 }),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => mobileApi.markNotificationRead(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['mobile-notifications'] }),
  });

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-950">
      <FlatList
        data={data?.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              if (!item.readAt) markReadMutation.mutate(item.id);
              if (item.taskId) router.push(`/tasks/${item.taskId}`);
            }}
            className={`rounded-2xl border p-4 ${
              item.readAt
                ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                : 'border-blue-300 bg-blue-50 dark:border-blue-900 dark:bg-blue-950'
            }`}
          >
            <Text className="font-bold text-slate-900 dark:text-white">{item.title}</Text>
            <Text className="mt-1 text-xs text-slate-600 dark:text-slate-300">{item.body}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}
