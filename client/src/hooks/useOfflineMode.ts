import { useCallback, useEffect, useState } from 'react';
import {
  clearQueue, enqueue, listQueue, onQueueEvent, processQueue, type QueuedMutation,
} from '../lib/offlineQueue';

/** Online state + persisted mutation queue for offline-first CRM forms. */
export function useOfflineMode() {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [offlineQueue, setOfflineQueue] = useState<QueuedMutation[]>([]);

  useEffect(() => {
    const refresh = () => void listQueue().then(setOfflineQueue);
    const onOnline = () => { setIsOnline(true); void refresh(); };
    const onOffline = () => setIsOnline(false);
    const unsubscribe = onQueueEvent(() => refresh());
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    void refresh();
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      unsubscribe();
    };
  }, []);

  const queueAction = useCallback(async (action: Omit<QueuedMutation, 'key' | 'createdAt' | 'attempts'> & { key?: string }) => {
    const mutation: QueuedMutation = {
      key: action.key || `manual:${Date.now()}:${Math.random().toString(36).slice(2)}`,
      method: action.method,
      url: action.url,
      body: action.body,
      headers: action.headers,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    await enqueue(mutation);
    setOfflineQueue(await listQueue());
    return mutation.key;
  }, []);

  const flushQueue = useCallback(async (processor: (action: QueuedMutation) => Promise<unknown>) => {
    if (!isOnline) return { synced: 0, dropped: 0, failed: offlineQueue.length };
    const result = await processQueue(async (item) => {
      try {
        await processor(item);
        return 200;
      } catch {
        return 500;
      }
    });
    setOfflineQueue(await listQueue());
    return result;
  }, [isOnline, offlineQueue.length]);

  const discardQueue = useCallback(async () => {
    await clearQueue();
    setOfflineQueue([]);
  }, []);

  return { isOnline, offlineQueue, queueAction, flushQueue, discardQueue };
}
