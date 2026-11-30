import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '../store/authStore';
import { enqueue, onQueueEvent, processQueue, type QueuedMutation, type QueueEvent } from './offlineQueue';

const MUTATING = new Set(['post', 'put', 'patch', 'delete']);

/** Do not queue authentication or sync-critical calls — those must fail visibly. */
function isQueueable(url = ''): boolean {
  return !url.includes('/auth/') && !url.includes('/notifications/');
}

function newKey(method: string, url: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${method}:${url}:${random}`;
}

/**
 * Queue mutating requests while offline and replay them with their original
 * Idempotency-Key when connectivity returns. Conflicts surface as events so the
 * UI can tell the user which record needs attention.
 */
export function installOfflineBridge(client: AxiosInstance): void {
  client.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
    const method = String(config.method || 'get').toLowerCase();
    if (navigator.onLine || !MUTATING.has(method) || !isQueueable(config.url)) return config;

    const mutation: QueuedMutation = {
      key: newKey(method, config.url || ''),
      method,
      url: config.url || '',
      body: config.data,
      headers: Object.fromEntries(
        Object.entries(config.headers || {})
          .filter(([, value]) => typeof value === 'string' && !['Authorization'].includes(String(value))),
      ) as Record<string, string>,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    await enqueue(mutation);

    // Resolve the call locally so the form closes with an "offline — saved"
    // state; the real response arrives through the queue event later.
    config.adapter = async (localConfig) => ({
      data: { success: true, queued: true, key: mutation.key },
      status: 202,
      statusText: 'Queued offline',
      headers: {},
      config: localConfig,
    }) as any;
    return config;
  });

  const flush = async () => {
    if (!navigator.onLine) return;
    await processQueue(async (item) => {
      const token = useAuthStore.getState().token;
      const base = client.defaults.baseURL || '';
      const url = item.url.startsWith('http') ? item.url : `${base}${item.url.startsWith('/') ? '' : '/'}${item.url}`;
      try {
        const response = await axios({
          method: item.method as any,
          url,
          data: item.body,
          headers: {
            ...item.headers,
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            'Idempotency-Key': item.key,
          },
          timeout: 15_000,
        });
        return response.status;
      } catch (error: any) {
        if (error.response?.status) return error.response.status as number;
        throw error;
      }
    });
  };

  window.addEventListener('online', () => void flush());
  void flush();
}

export type { QueueEvent };
export { onQueueEvent };
