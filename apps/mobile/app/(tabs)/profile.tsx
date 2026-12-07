import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { mobileApi } from '../../src/lib/mobileApi';
import { flushOfflineQueue, getOfflineQueue } from '../../src/lib/offlineQueue';
import { useMobileAuthStore } from '../../src/store/mobileAuthStore';

export default function ProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    user,
    biometricEnabled,
    setBiometricEnabled,
    darkMode,
    toggleDarkMode,
    clearSession,
  } = useMobileAuthStore();

  const [pendingQueueCount, setPendingQueueCount] = useState(0);

  useEffect(() => {
    void getOfflineQueue().then((q) => setPendingQueueCount(q.length));
  }, []);

  const handleSyncOffline = async () => {
    const res = await flushOfflineQueue();
    setPendingQueueCount(res.remaining);
    Alert.alert('Offline Sync', `Synced ${res.synced} update(s). Remaining: ${res.remaining}`);
  };

  const handleLogout = async () => {
    await mobileApi.logout().catch(() => null);
    await clearSession();
    queryClient.clear();
    router.replace('/login');
  };

  return (
    <ScrollView className="flex-1 bg-slate-50 p-4 dark:bg-slate-950">
      <View className="rounded-2xl bg-white p-5 dark:bg-slate-900">
        <Text className="text-lg font-bold text-slate-900 dark:text-white">{user?.name}</Text>
        <Text className="text-xs text-slate-500">
          {user?.email} • {user?.role}
        </Text>

        <View className="mt-5 flex-row items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
          <Text className="text-sm font-medium text-slate-800 dark:text-slate-200">Dark Mode</Text>
          <Switch value={darkMode} onValueChange={toggleDarkMode} />
        </View>

        <View className="mt-4 flex-row items-center justify-between">
          <Text className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Biometric Unlock
          </Text>
          <Switch value={biometricEnabled} onValueChange={setBiometricEnabled} />
        </View>

        <Pressable
          onPress={handleSyncOffline}
          className="mt-5 items-center rounded-xl border border-slate-300 py-2.5 dark:border-slate-700"
        >
          <Text className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Sync Offline Queue ({pendingQueueCount} pending)
          </Text>
        </Pressable>

        <Pressable
          onPress={handleLogout}
          className="mt-3 items-center rounded-xl bg-rose-600 py-3"
        >
          <Text className="text-sm font-semibold text-white">Sign Out</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
