import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { logger } from '../utils/logger';
import { EMAIL_QUEUE, runEmailJob } from './email.queue';
import type { EmailJob } from './email.queue';
import { anchorReceiptBatch } from '../services/agentReceiptAnchor.service';
import {
  EscrowV2Indexer,
  createPrismaEventRepo,
  createSolanaReader,
} from '../services/escrowV2Indexer.service';

export interface InProcessWorkerHandle {
  stop: () => Promise<void>;
}

/**
 * Runs the Upstash-friendly BullMQ email consumer (+ optional receipt anchor &
 * EscrowV2 indexer timers) inside the main API process so Fly.io does not need
 * a separate 24/7 1 GB `worker` VM.
 */
export function startInProcessWorker(): InProcessWorkerHandle | null {
  const redisUrl = (process.env.REDIS_URL || '').trim();
  if (!redisUrl) {
    logger.info('[InProcessWorker] REDIS_URL not set — email jobs already run inline');
    return null;
  }

  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
  connection.on('error', (err) => logger.warn(`[InProcessWorker] Redis error: ${err.message}`));

  const worker = new Worker<EmailJob>(
    EMAIL_QUEUE,
    async (job) => {
      logger.info(`[InProcessWorker] processing ${job.name} (${job.id})`);
      await runEmailJob(job.data);
    },
    {
      connection,
      concurrency: 2,
      drainDelay: 30,
      stalledInterval: 300_000,
    },
  );

  worker.on('completed', (job) => logger.info(`[InProcessWorker] completed ${job?.name} (${job?.id})`));
  worker.on('failed', (job, err) => logger.error(`[InProcessWorker] failed ${job?.name}: ${err?.message}`));

  const timers: NodeJS.Timeout[] = [];

  if (process.env.RECEIPT_ANCHOR_ENABLED === 'true') {
    const intervalMs = Number(process.env.RECEIPT_ANCHOR_INTERVAL_MS || 15 * 60 * 1000);
    const anchor = async () => {
      try {
        const result = await anchorReceiptBatch();
        if (result.anchored) {
          logger.info(
            `[InProcessWorker] anchored receipt batch ${result.batchId} (${result.leafCount} receipts) at ${result.txSignature}`,
          );
        }
      } catch (error) {
        logger.warn(
          `[InProcessWorker] receipt anchoring failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };
    const timer = setInterval(() => void anchor(), intervalMs);
    timer.unref();
    timers.push(timer);
    setTimeout(() => void anchor(), 20_000).unref();
  }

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
            `[InProcessWorker] escrow v2 indexer: scanned ${result.scanned}, inserted ${result.inserted}`,
          );
        }
      } catch (error) {
        logger.warn(
          `[InProcessWorker] escrow v2 indexer failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };
    const timer = setInterval(() => void tick(), intervalMs);
    timer.unref();
    timers.push(timer);
  }

  logger.info(`[InProcessWorker] listening on ${EMAIL_QUEUE}`);

  let stopped = false;
  return {
    stop: async () => {
      if (stopped) return;
      stopped = true;
      for (const t of timers) clearInterval(t);
      await worker.close().catch(() => {});
      await connection.quit().catch(() => {});
    },
  };
}
