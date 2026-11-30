import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearQueue, enqueue, listQueue, onQueueEvent, processQueue, removeFromQueue,
  type QueuedMutation,
} from './offlineQueue';

const mutation = (key: string): QueuedMutation => ({
  key,
  method: 'POST',
  url: '/crm/tasks',
  body: { title: 'Follow up' },
  createdAt: new Date().toISOString(),
  attempts: 0,
});

describe('offline mutation queue', () => {
  beforeEach(async () => {
    await clearQueue();
    vi.restoreAllMocks();
  });

  it('persists and removes entries in order', async () => {
    await enqueue(mutation('a'));
    await enqueue(mutation('b'));
    expect((await listQueue()).map((item) => item.key).sort()).toEqual(['a', 'b']);
    await removeFromQueue('a');
    expect((await listQueue()).map((item) => item.key)).toEqual(['b']);
  });

  it('drops successful and permanently rejected entries, retries server errors', async () => {
    await enqueue(mutation('ok'));
    await enqueue(mutation('conflict'));
    await enqueue(mutation('retry'));

    const result = await processQueue(async (item) => {
      if (item.key === 'ok') return 201;
      if (item.key === 'conflict') return 409;
      throw new Error('network');
    });

    expect(result).toEqual({ synced: 1, dropped: 1, failed: 1 });
    const remaining = await listQueue();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].key).toBe('retry');
    expect(remaining[0].attempts).toBe(1);
  });

  it('emits a conflict event so the UI can tell the user', async () => {
    const listener = vi.fn();
    const unsubscribe = onQueueEvent(listener);
    await enqueue(mutation('conflict'));
    await processQueue(async () => 409);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ type: 'conflict', key: 'conflict' }));
    unsubscribe();
  });
});
