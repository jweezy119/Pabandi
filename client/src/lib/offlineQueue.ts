/**
 * IndexedDB-backed queue for CRM mutations made while offline.
 *
 * Each entry carries its own Idempotency-Key so a retried request cannot create
 * duplicate records. Falls back to localStorage when IndexedDB is unavailable
 * (private browsing, older WebViews).
 */

export interface QueuedMutation {
  key: string;
  method: string;
  url: string;
  body?: unknown;
  headers?: Record<string, string>;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

const DB_NAME = 'pabandi-offline';
const STORE = 'mutations';
const LS_KEY = 'pabandi-offline-queue';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbPromise = new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
  return dbPromise;
}

function lsRead(): QueuedMutation[] {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '[]') as QueuedMutation[];
  } catch {
    return [];
  }
}

function lsWrite(items: QueuedMutation[]) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(items));
  } catch {
    // Storage full or disabled — the queue is best-effort.
  }
}

export async function enqueue(mutation: QueuedMutation): Promise<void> {
  const db = await openDb();
  if (!db) {
    const items = lsRead();
    const next = items.filter((item) => item.key !== mutation.key);
    next.push(mutation);
    lsWrite(next);
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(mutation);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function listQueue(): Promise<QueuedMutation[]> {
  const db = await openDb();
  if (!db) return lsRead();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result || []) as QueuedMutation[]);
    request.onerror = () => resolve([]);
  });
}

export async function removeFromQueue(key: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    lsWrite(lsRead().filter((item) => item.key !== key));
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function updateQueuedAttempt(key: string, attempts: number, lastError: string): Promise<void> {
  const items = await listQueue();
  const item = items.find((entry) => entry.key === key);
  if (!item) return;
  await enqueue({ ...item, attempts, lastError });
}

export async function clearQueue(): Promise<void> {
  const db = await openDb();
  if (!db) {
    lsWrite([]);
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export type QueueEvent =
  | { type: 'changed'; pending: number }
  | { type: 'synced'; count: number }
  | { type: 'conflict'; key: string; url: string };

type Listener = (event: QueueEvent) => void;
const listeners = new Set<Listener>();

export function onQueueEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(event: QueueEvent) {
  listeners.forEach((listener) => listener(event));
}

export async function notifyQueue(): Promise<void> {
  emit({ type: 'changed', pending: (await listQueue()).length });
}

/** Replay queued mutations. 4xx entries are dropped; 5xx/network stay queued. */
export async function processQueue(
  send: (item: QueuedMutation) => Promise<number>,
): Promise<{ synced: number; dropped: number; failed: number }> {
  const queue = await listQueue();
  let synced = 0;
  let dropped = 0;
  let failed = 0;

  for (const item of queue) {
    try {
      const status = await send(item);
      if (status >= 200 && status < 300) {
        await removeFromQueue(item.key);
        synced += 1;
      } else if (status === 409) {
        await removeFromQueue(item.key);
        emit({ type: 'conflict', key: item.key, url: item.url });
        dropped += 1;
      } else if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        await removeFromQueue(item.key);
        dropped += 1;
      } else {
        await updateQueuedAttempt(item.key, item.attempts + 1, `HTTP ${status}`);
        failed += 1;
      }
    } catch {
      await updateQueuedAttempt(item.key, item.attempts + 1, 'Network unavailable');
      failed += 1;
    }
  }

  emit({ type: 'synced', count: synced });
  await notifyQueue();
  return { synced, dropped, failed };
}
