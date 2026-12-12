import Redis, { type RedisOptions } from 'ioredis';
import { Redis as UpstashRedis } from '@upstash/redis';
import { logger } from '../utils/logger';

/**
 * Optional Redis connections, split by what the data is for.
 *
 * ─── WHY TWO HANDLES ────────────────────────────────────────────────────────
 * Not all Redis use here is equal. BullMQ queues are durable work: a lost key
 * is a lost job. Sessions, idempotency keys, replay guards, cache entries and
 * indexer cursors are reconstructible: a lost key costs a re-login or a
 * recomputation. Mixing them in one database means cache pressure or a cache
 * flush can reach the queue, and it makes an eviction policy that is right for
 * one wrong for the other.
 *
 * `REDIS_URL` is the queue/worker connection. `CACHE_REDIS_URL` is the cache and
 * session connection, defaulting to `REDIS_URL` so existing deployments keep
 * working unchanged. Point them at separate Upstash databases to isolate them.
 *
 * ─── WHY REDIS IS OPTIONAL HERE ─────────────────────────────────────────────
 * Everything that uses Redis in this codebase has a correct behaviour without
 * it. The trust cache becomes a no-op that reads the database every time; the
 * queues run their processors inline instead of durably. Neither is a degraded
 * *failure*, both are the pre-Phase-3 behaviour.
 *
 * That matters because a hard Redis dependency inverts the purpose of this
 * phase. The stated goal is to stop the API crashing. A server that refuses to
 * boot when its cache is unreachable crashes harder than one that quietly reads
 * a row it needed to read anyway. So an absent URL, a down Redis, or a hanging
 * Redis all resolve to "no cache" rather than to an exception on a request path.
 *
 * The same applies to how failures are reported. ioredis emits 'error' on every
 * failed reconnect; an unhandled 'error' event on an EventEmitter throws, which
 * means a Redis that is merely down would take the process with it. Handlers
 * are attached before any connection is attempted for exactly that reason.
 */

const REDIS_URL = process.env.REDIS_URL ?? '';
const CACHE_REDIS_URL = process.env.CACHE_REDIS_URL ?? REDIS_URL;

/** Upstash REST credentials (lazy; unrelated to the TCP connections). */
const UPSTASH_REDIS_REST_URL = process.env.UPSTASH_REDIS_REST_URL ?? '';
const UPSTASH_REDIS_REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN ?? '';

/** ioredis default is 10s; these are short so a dead Redis cannot stall a request. */
const BASE_OPTIONS: RedisOptions = {
  // Do not buffer commands issued while the socket is down. A queued GET that
  // never resolves is worse than a miss: the caller would wait forever instead
  // of falling through to the database.
  enableOfflineQueue: false,
  maxRetriesPerRequest: 2,
  connectTimeout: 3000,
  // Back off up to 5s. A Redis restart should not become a reconnect storm.
  retryStrategy: (times: number) => Math.min(times * 200, 5000),
  lazyConnect: true,
};

interface RedisHandle {
  get(): Promise<Redis | null>;
  isAvailable(): boolean;
  isConfigured(): boolean;
  close(): Promise<void>;
}

function createHandle(url: string, label: string): RedisHandle {
  let client: Redis | null = null;
  let connecting: Promise<Redis | null> | null = null;
  let available = false;
  let lastFailureLogged = 0;

  function attachHandlers(instance: Redis): void {
    instance.on('error', (err: Error) => {
      available = false;
      const now = Date.now();
      if (now - lastFailureLogged > 60_000) {
        lastFailureLogged = now;
        logger.warn(`[${label}] connection error: ${err.message}`);
      }
    });
    instance.on('ready', () => {
      available = true;
      logger.info(`[${label}] connected`);
    });
    // A 'ready' after a drop is the only place `available` can truthfully go
    // back to true, since get() short-circuits on it.
    instance.on('end', () => {
      available = false;
    });
  }

  return {
    async get(): Promise<Redis | null> {
      if (!url) return null;
      if (client && available) return client;

      // Coalesce concurrent first-callers onto one connection attempt. Without
      // this, a cold start with ten requests in flight opens ten clients.
      if (!connecting) {
        connecting = (async () => {
          try {
            if (!client) {
              client = new Redis(url, BASE_OPTIONS);
              attachHandlers(client);
            }
            await client.connect();
            available = true;
            return client;
          } catch (error) {
            available = false;
            // Throttled: a down Redis produces an error every retryStrategy
            // tick, and one log line per retry buries everything else.
            const now = Date.now();
            if (now - lastFailureLogged > 60_000) {
              lastFailureLogged = now;
              logger.warn(
                `[${label}] unavailable, continuing without it: ${error instanceof Error ? error.message : String(error)}`,
              );
            }
            return null;
          } finally {
            connecting = null;
          }
        })();
      }
      return connecting;
    },

    isAvailable(): boolean {
      return available;
    },

    isConfigured(): boolean {
      return url !== '';
    },

    async close(): Promise<void> {
      if (!client) return;
      const instance = client;
      client = null;
      available = false;
      connecting = null;
      try {
        await instance.quit();
      } catch {
        instance.disconnect();
      }
    },
  };
}

const queueHandle = createHandle(REDIS_URL, 'Redis');
// Same URL means one connection, not two to the same database.
const cacheHandle = CACHE_REDIS_URL === REDIS_URL ? queueHandle : createHandle(CACHE_REDIS_URL, 'RedisCache');

/** Queue/worker connection (BullMQ, durable jobs). */
export function getRedis(): Promise<Redis | null> {
  return queueHandle.get();
}

/** Cache/session connection (reconstructible data). */
export function getCacheRedis(): Promise<Redis | null> {
  return cacheHandle.get();
}

/**
 * Whether the queue Redis answered most recently. Callers that have already
 * awaited `getRedis()` should branch on its result rather than this, since this
 * is a snapshot that can be stale by the next line.
 */
export function isRedisAvailable(): boolean {
  return queueHandle.isAvailable();
}

export function isRedisConfigured(): boolean {
  return queueHandle.isConfigured();
}

export function isCacheRedisConfigured(): boolean {
  return cacheHandle.isConfigured();
}

/**
 * Read and JSON-parse a key. Returns null on a miss, on malformed JSON, and on
 * any connection problem -- all three mean the same thing to a cache: we do not
 * have it, so compute it.
 */
export async function cacheGet<T>(key: string): Promise<T | null> {
  const redis = await getCacheRedis();
  if (!redis) return null;

  try {
    const raw = await redis.get(key);
    if (raw === null) return null;
    return JSON.parse(raw) as T;
  } catch (error) {
    // Malformed JSON is a real bug worth surfacing; a connection error is not.
    if (error instanceof SyntaxError) {
      logger.warn(`[Redis] corrupt value at ${key}: ${error.message}`);
    }
    return null;
  }
}

/**
 * Write a key with a TTL. Failures are swallowed: a cache that cannot be
 * written must not fail the request that produced the value.
 */
export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const redis = await getCacheRedis();
  if (!redis) return;

  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (error) {
    logger.warn(`[Redis] failed to cache ${key}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Drop keys. Called when a score is recomputed, so that the next read cannot
 * serve a stale value for up to the TTL. Non-fatal.
 */
export async function cacheDel(...keys: string[]): Promise<void> {
  if (keys.length === 0) return;

  const redis = await getCacheRedis();
  if (!redis) return;

  try {
    await redis.del(...keys);
  } catch (error) {
    logger.warn(`[Redis] failed to invalidate ${keys.join(',')}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Close both connections. Used by tests and by a graceful worker shutdown;
 * without it a ts-node process holding an open socket never exits.
 */
export async function closeRedis(): Promise<void> {
  await Promise.all([queueHandle.close(), cacheHandle.close()]);
}

// ─── Upstash REST client ───────────────────────────────────────────────────

let upstashClient: UpstashRedis | null = null;

/**
 * Upstash REST client, created on first use.
 *
 * Separate from the TCP handles on purpose: the REST API works from
 * serverless/edge runtimes that cannot hold a connection, but it cannot back
 * BullMQ, which needs a real connection. Returns null when unconfigured,
 * matching the optional-Redis contract above.
 */
export function getUpstashRedis(): UpstashRedis | null {
  if (!UPSTASH_REDIS_REST_URL || !UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }
  if (!upstashClient) {
    upstashClient = new UpstashRedis({
      url: UPSTASH_REDIS_REST_URL,
      token: UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return upstashClient;
}

export function isUpstashConfigured(): boolean {
  return UPSTASH_REDIS_REST_URL !== '' && UPSTASH_REDIS_REST_TOKEN !== '';
}
