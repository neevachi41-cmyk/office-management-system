import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { SOCKET_EVENTS } from '@oms/shared';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';

export function useSocketSync() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const addToast = useUiStore((s) => s.addToast);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!accessToken || !user) return;

    const wsUrl = (import.meta.env.VITE_WS_URL ?? 'http://localhost:4000') + '/realtime';
    const socket = io(wsUrl, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
    });

    const invalidateAll = () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    };

    socket.on(SOCKET_EVENTS.TASK_CREATED, () => {
      invalidateAll();
      addToast({ title: 'New task assigned', variant: 'info' });
    });

    socket.on(SOCKET_EVENTS.TASK_STATUS_CHANGED, (payload: { newStatus?: string }) => {
      invalidateAll();
      addToast({
        title: 'Task status updated',
        description: payload?.newStatus ? `Moved to ${payload.newStatus.replace('_', ' ')}` : undefined,
        variant: 'success',
      });
    });

    socket.on(SOCKET_EVENTS.TASK_UPDATED, () => invalidateAll());
    socket.on(SOCKET_EVENTS.TASK_COMMENTED, () => {
      invalidateAll();
      addToast({ title: 'New comment on task', variant: 'info' });
    });
    socket.on(SOCKET_EVENTS.DASHBOARD_STATS_UPDATED, () => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, user, queryClient, addToast]);
}
