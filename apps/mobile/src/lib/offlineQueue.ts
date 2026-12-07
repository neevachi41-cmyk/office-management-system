import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { TaskDto, TaskStatus } from '@oms/shared';
import { mobileApi } from './mobileApi';

const TASKS_CACHE_KEY = 'oms_cached_tasks_v1';
const MUTATION_QUEUE_KEY = 'oms_offline_queue_v1';

export interface QueuedTaskMutation {
  id: string;
  taskId: string;
  type: 'STATUS' | 'PROGRESS';
  status?: TaskStatus;
  progressPercent?: number;
  comment?: string;
  createdAt: string;
}

export async function cacheTasksList(tasks: TaskDto[]): Promise<void> {
  await AsyncStorage.setItem(TASKS_CACHE_KEY, JSON.stringify(tasks));
}

export async function getCachedTasksList(): Promise<TaskDto[]> {
  const raw = await AsyncStorage.getItem(TASKS_CACHE_KEY);
  return raw ? (JSON.parse(raw) as TaskDto[]) : [];
}

export async function enqueueOfflineMutation(
  item: Omit<QueuedTaskMutation, 'id' | 'createdAt'>,
): Promise<void> {
  const existing = await getOfflineQueue();
  const next: QueuedTaskMutation[] = [
    ...existing,
    { ...item, id: `${Date.now()}-${Math.random()}`, createdAt: new Date().toISOString() },
  ];
  await AsyncStorage.setItem(MUTATION_QUEUE_KEY, JSON.stringify(next));
}

export async function getOfflineQueue(): Promise<QueuedTaskMutation[]> {
  const raw = await AsyncStorage.getItem(MUTATION_QUEUE_KEY);
  return raw ? (JSON.parse(raw) as QueuedTaskMutation[]) : [];
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const net = await NetInfo.fetch();
  if (!net.isConnected) {
    const q = await getOfflineQueue();
    return { synced: 0, remaining: q.length };
  }

  const queue = await getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const failed: QueuedTaskMutation[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      if (item.type === 'STATUS' && item.status) {
        await mobileApi.updateTaskStatus(item.taskId, {
          status: item.status,
          comment: item.comment,
        });
      } else if (item.type === 'PROGRESS' && item.progressPercent !== undefined) {
        await mobileApi.updateTaskProgress(item.taskId, {
          progressPercent: item.progressPercent,
          comment: item.comment,
        });
      }
      synced += 1;
    } catch {
      failed.push(item);
    }
  }

  await AsyncStorage.setItem(MUTATION_QUEUE_KEY, JSON.stringify(failed));
  return { synced, remaining: failed.length };
}
