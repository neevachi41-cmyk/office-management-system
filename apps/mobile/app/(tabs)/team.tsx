import { useQuery } from '@tanstack/react-query';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { Role } from '@oms/shared';
import { mobileApi } from '../../src/lib/mobileApi';
import { useMobileAuthStore } from '../../src/store/mobileAuthStore';

export default function TeamScreen() {
  const user = useMobileAuthStore((s) => s.user);
  const isAdmin = user?.role === Role.ADMIN;

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['mobile-team', user?.role],
    queryFn: () => (isAdmin ? mobileApi.getEmployees({ limit: 50 }) : mobileApi.getInterns({ limit: 50 })),
    enabled: Boolean(user),
  });

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-950">
      <FlatList
        data={data?.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />}
        renderItem={({ item }) => (
          <View className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <Text className="text-base font-bold text-slate-900 dark:text-white">{item.name}</Text>
            <Text className="text-xs text-slate-500">
              {item.designation ?? item.role} • {item.email}
            </Text>
            {item.phone && (
              <Text className="mt-1 text-xs text-slate-400">WhatsApp: {item.phone}</Text>
            )}
          </View>
        )}
      />
    </View>
  );
}
