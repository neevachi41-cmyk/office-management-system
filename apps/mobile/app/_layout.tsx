import '../global.css';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { flushOfflineQueue } from '../src/lib/offlineQueue';
import { registerForPushNotificationsAsync } from '../src/lib/pushNotifications';
import { useMobileAuthStore } from '../src/store/mobileAuthStore';

const queryClient = new QueryClient();

function RootNavigator() {
  const { user, isReady, bootstrap, accessToken } = useMobileAuthStore();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!isReady) return;
    const inAuthGroup = segments[0] === 'login';
    if (!user && !accessToken && !inAuthGroup) {
      router.replace('/login');
    } else if (user && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [isReady, user, accessToken, segments, router]);

  useEffect(() => {
    if (!user) return;
    void registerForPushNotificationsAsync();

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const taskId = response.notification.request.content.data?.taskId as string | undefined;
      if (taskId) {
        router.push(`/tasks/${taskId}`);
      }
    });

    const netUnsub = NetInfo.addEventListener((state) => {
      if (state.isConnected) {
        void flushOfflineQueue().then((res) => {
          if (res.synced > 0) {
            void queryClient.invalidateQueries({ queryKey: ['tasks'] });
          }
        });
      }
    });

    return () => {
      sub.remove();
      netUnsub();
    };
  }, [user, router]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="tasks/[id]" options={{ headerShown: true, title: 'Task Details' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <RootNavigator />
    </QueryClientProvider>
  );
}
