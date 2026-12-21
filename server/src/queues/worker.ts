import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { logger } from '../utils/logger';
import { EMAIL_QUEUE, runEmailJob } from './email.queue';
import type { EmailJob } from './email.queue';
import { syncAllChannels } from '../services/channelSync.service';
import { anchorReceiptBatch } from '../services/agentReceiptAnchor.service';
import {
  EscrowV2Indexer,
  createPrismaEventRepo,
  createSolanaReader,
} from '../services/escrowV2Indexer.service';
import { runOutboxBatch } from '../services/outbox.service';
import { outboxHandlers } from '../services/outbox.handlers';

/**
 * Dedicated worker process. Render runs this as a separate service with
 * REDIS_URL set; without Redis there is no durable queue, so exit loudly rather
 * than silently running a worker that never consumes anything.
 */
const redisUrl = process.env.REDIS_URL || '';
if (!redisUrl) {
  logger.error('[Worker] REDIS_URL is required — exiting');
  process.exit(1);
}

const connection = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

connection.on('error', (err) => logger.warn(`[Worker] Redis error: ${err.message}`));

const worker = new Worker<EmailJob>(
  EMAIL_QUEUE,
  async (job) => {
    logger.info(`[Worker] processing ${job.name} (${job.id})`);
    await runEmailJob(job.data);
  },
  {
    connection,
    concurrency: 2,
    // Every blocked fetch and stalled check is a command against Upstash, which
    // is billed per request. Email is not latency-sensitive: waiting 30s (not
    // 5s) when idle, and checking for stalled jobs every 5 minutes (not 30s),
    // cuts the worker's baseline Redis traffic without delaying real mail.
    drainDelay: 30,
    stalledInterval: 300_000,
  },
);

worker.on('completed', (job) => logger.info(`[Worker] completed ${job?.name} (${job?.id})`));
worker.on('failed', (job, err) => logger.error(`[Worker] failed ${job?.name}: ${err?.message}`));

// Channel sync also lives here when enabled, so the API service does not need
// to run a second timer. ENABLE_CHANNEL_SYNC defaults off in the API.
if (process.env.ENABLE_CHANNEL_SYNC === 'true') {
  setInterval(() => void syncAllChannels(), 5 * 60 * 1000);
  void syncAllChannels();
}

// Receipt anchoring commits Merkle roots of agent receipts on-chain. Off by
// default because it spends SOL and needs SOLANA_ORACLE_SECRET_KEY; enable it
// with RECEIPT_ANCHOR_ENABLED=true once the oracle wallet is funded.
if (process.env.RECEIPT_ANCHOR_ENABLED === 'true') {
  const intervalMs = Number(process.env.RECEIPT_ANCHOR_INTERVAL_MS || 15 * 60 * 1000);
  const anchor = async () => {
    try {
      const result = await anchorReceiptBatch();
      if (result.anchored) {
        logger.info(
          `[Worker] anchored receipt batch ${result.batchId} (${result.leafCount} receipts) at ${result.txSignature}`,
        );
      }
    } catch (error) {
      logger.warn(
        `[Worker] receipt anchoring failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  setInterval(() => void anchor(), intervalMs);
  void anchor();
}

// Repair outbox worker. Claims due rows with FOR UPDATE SKIP LOCKED and runs
// the anchor handlers. When both anchors are off the events were written as
// SKIPPED_DISABLED at enqueue time, so this drains to zero and costs nothing.
if (process.env.OUTBOX_WORKER_ENABLED !== 'false') {
  const outboxIntervalMs = Number(process.env.OUTBOX_WORKER_INTERVAL_MS || 30_000);
  const drainOutbox = async () => {
    try {
      const result = await runOutboxBatch({
        workerId: 'repair-outbox',
        limit: 10,
        handlers: outboxHandlers,
      });
      if (result.claimed > 0) logger.info('[Outbox] batch result', result);
    } catch (error) {
      logger.warn(`[Outbox] batch failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  setInterval(() => void drainOutbox(), outboxIntervalMs);
  void drainOutbox();
}

// Escrow v2 event indexer. Off by default: it needs a reachable RPC and the
// v2 program to actually be deployed, and it advances a Redis cursor.
if (process.env.ESCROW_V2_INDEXER_ENABLED === 'true') {
  const indexer = new EscrowV2Indexer({
    reader: createSolanaReader(),
    repo: createPrismaEventRepo(),
  });
  const intervalMs = Number(process.env.ESCROW_V2_INDEXER_INTERVAL_MS || 60_000);
  const tick = async () => {
    try {
      const result = await indexer.poll(25);
      if (result.scanned > 0) {
        logger.info(
          `[Worker] escrow v2 indexer: scanned ${result.scanned}, inserted ${result.inserted}`,
        );
      }
    } catch (error) {
      logger.warn(
        `[Worker] escrow v2 indexer failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  setInterval(() => void tick(), intervalMs);
  void tick();
}

logger.info(`[Worker] listening on ${EMAIL_QUEUE}`);

async function shutdown() {
  await worker.close();
  await connection.quit();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
