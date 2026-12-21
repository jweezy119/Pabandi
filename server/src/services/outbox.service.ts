import { createHash } from 'crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../utils/database';

/**
 * Transactional outbox for anchor work.
 *
 * WHY THIS EXISTS
 * ---------------
 * Settlement must never wait on Arweave or Solana. The state change and the
 * intent to anchor commit together; the anchor happens afterwards, from a
 * worker, with retries. If the process dies between commit and anchor, the row
 * is still PENDING and gets picked up. That is the whole point.
 *
 * INVARIANTS
 * ----------
 * 1. enqueueOutbox MUST be called with the same tx as the state change. There
 *    is no public path that enqueues outside a transaction.
 * 2. idempotencyKey is unique. Callers must hold a row lock on the aggregate
 *    (see repairAuditChain), which makes the pre-check race-free.
 * 3. Claim uses FOR UPDATE SKIP LOCKED, so multiple workers cannot collide.
 */

export const OUTBOX_EVENT_TYPES = {
  REPAIR_ARWEAVE_ANCHOR: 'repair.anchor.arweave',
  REPAIR_SOLANA_ANCHOR: 'repair.anchor.solana',
} as const;

export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[keyof typeof OUTBOX_EVENT_TYPES];

export type OutboxStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'SKIPPED_DISABLED'
  | 'FAILED';

export const GENESIS_HASH = '0'.repeat(64);

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/** Hash of the canonical payload — stable regardless of key order. */
export function payloadHash(payload: unknown): string {
  return sha256Hex(canonicalJson(payload));
}

/** Dedupe key: aggregate + event + payload. Same intent twice == one event. */
export function idempotencyKeyFor(
  aggregateId: string,
  eventType: string,
  payloadHashValue: string,
): string {
  return sha256Hex(`${aggregateId}|${eventType}|${payloadHashValue}`);
}

export interface EnqueueOutboxArgs {
  tx: Prisma.TransactionClient;
  eventType: OutboxEventType;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  /** When false the event is recorded as SKIPPED_DISABLED instead of queued. */
  anchorEnabled?: boolean;
  maxAttempts?: number;
}

/**
 * Writes an OutboxEvent inside the caller's transaction.
 * Returns the existing event if this exact intent was already enqueued.
 */
export async function enqueueOutbox(args: EnqueueOutboxArgs): Promise<{ event: any; created: boolean }> {
  const ph = payloadHash(args.payload);
  const key = idempotencyKeyFor(args.aggregateId, args.eventType, ph);

  const existing = await args.tx.outboxEvent.findUnique({ where: { idempotencyKey: key } });
  if (existing) return { event: existing, created: false };

  const status: OutboxStatus = args.anchorEnabled === false ? 'SKIPPED_DISABLED' : 'PENDING';

  const event = await args.tx.outboxEvent.create({
    data: {
      eventType: args.eventType,
      aggregateType: args.aggregateType,
      aggregateId: args.aggregateId,
      idempotencyKey: key,
      payloadHash: ph,
      payloadJson: args.payload as Prisma.InputJsonValue,
      status,
      maxAttempts: args.maxAttempts ?? 5,
      ...(status === 'SKIPPED_DISABLED' ? { lastError: 'anchor disabled by flag' } : {}),
    },
  });

  return { event, created: true };
}

/** Thrown by a handler when the anchor is disabled or unconfigured. */
export class AnchorDisabledError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'AnchorDisabledError';
  }
}

export interface ClaimedEvent {
  id: string;
  eventType: string;
  aggregateId: string;
  payloadJson: unknown;
  attempts: number;
  maxAttempts: number;
}

/**
 * Atomically claims due events. FOR UPDATE SKIP LOCKED means N workers can run
 * this concurrently without two of them taking the same row.
 */
export async function claimDueEvents(
  tx: Prisma.TransactionClient,
  opts: { workerId: string; limit: number },
): Promise<ClaimedEvent[]> {
  const rows = await tx.$queryRaw<ClaimedEvent[]>`
    UPDATE "OutboxEvent" AS e
    SET "status" = 'PROCESSING',
        "lockedAt" = NOW(),
        "lockedBy" = ${opts.workerId},
        "attempts" = e."attempts" + 1,
        "updatedAt" = NOW()
    WHERE e."id" IN (
      SELECT sub."id"
      FROM "OutboxEvent" sub
      WHERE sub."status" = 'PENDING'
        AND sub."nextAttemptAt" <= NOW()
      ORDER BY sub."nextAttemptAt"
      LIMIT ${opts.limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING e."id", e."eventType", e."aggregateId", e."payloadJson",
              e."attempts", e."maxAttempts"
  `;
  return rows;
}

const backoffMs = (attempts: number) => {
  // 1s, 2s, 4s, 8s, 16s … capped at 5 minutes, with jitter.
  const base = Math.min(2 ** attempts * 1000, 300_000);
  return base + Math.floor(Math.random() * 1000);
};

export async function markCompleted(
  tx: Prisma.TransactionClient,
  id: string,
  opts: { arweaveTxId?: string | null; solanaTxSignature?: string | null; chainHash?: string | null },
): Promise<void> {
  await tx.outboxEvent.update({
    where: { id },
    data: {
      status: 'COMPLETED',
      lockedAt: null,
      lockedBy: null,
      lastError: null,
      ...(opts.arweaveTxId ? { arweaveTxId: opts.arweaveTxId } : {}),
      ...(opts.solanaTxSignature ? { solanaTxSignature: opts.solanaTxSignature } : {}),
      ...(opts.chainHash ? { chainHash: opts.chainHash } : {}),
    },
  });
}

export async function markSkippedDisabled(
  tx: Prisma.TransactionClient,
  id: string,
  reason: string,
): Promise<void> {
  await tx.outboxEvent.update({
    where: { id },
    data: { status: 'SKIPPED_DISABLED', lockedAt: null, lockedBy: null, lastError: reason.slice(0, 500) },
  });
}

export async function markFailed(
  tx: Prisma.TransactionClient,
  id: string,
  opts: { error: string; attempts: number; maxAttempts: number },
): Promise<void> {
  const exhausted = opts.attempts >= opts.maxAttempts;
  await tx.outboxEvent.update({
    where: { id },
    data: {
      status: exhausted ? 'FAILED' : 'PENDING',
      lockedAt: null,
      lockedBy: null,
      lastError: opts.error.slice(0, 500),
      nextAttemptAt: new Date(Date.now() + backoffMs(opts.attempts)),
    },
  });
}

export interface OutboxBatchResult {
  claimed: number;
  completed: number;
  skipped: number;
  retried: number;
  failed: number;
}

/**
 * Claims and processes due events. Dispatches are pluggable: pass handlers for
 * the anchor types you support. Unknown types are FAILED loudly rather than
 * silently dropped.
 */
export async function runOutboxBatch(opts: {
  workerId: string;
  limit?: number;
  handlers: Record<string, (event: ClaimedEvent) => Promise<{ arweaveTxId?: string | null; solanaTxSignature?: string | null; chainHash?: string | null }>>;
}): Promise<OutboxBatchResult> {
  const limit = opts.limit ?? 10;
  const result: OutboxBatchResult = { claimed: 0, completed: 0, skipped: 0, retried: 0, failed: 0 };

  await prisma.$transaction(async (tx) => {
    const events = await claimDueEvents(tx, { workerId: opts.workerId, limit });
    result.claimed = events.length;

    for (const event of events) {
      const handler = opts.handlers[event.eventType];
      if (!handler) {
        await markFailed(tx, event.id, {
          error: `no handler for ${event.eventType}`,
          attempts: event.attempts,
          maxAttempts: event.maxAttempts,
        });
        result.failed += 1;
        continue;
      }

      try {
        const done = await handler(event);
        await markCompleted(tx, event.id, done);
        result.completed += 1;
      } catch (err) {
        if (err instanceof AnchorDisabledError) {
          // Disabled at execution time (flag flipped between enqueue and drain):
          // record why, do not burn retries.
          await markSkippedDisabled(tx, event.id, err.message);
          result.skipped += 1;
          continue;
        }
        const message = err instanceof Error ? err.message : String(err);
        await markFailed(tx, event.id, {
          error: message,
          attempts: event.attempts,
          maxAttempts: event.maxAttempts,
        });
        if (event.attempts >= event.maxAttempts) result.failed += 1;
        else result.retried += 1;
      }
    }
  });

  return result;
}

/** True when both anchors are configured. Used to decide enqueue vs skip. */
export function anchorsEnabled(): { arweave: boolean; solana: boolean } {
  return {
    arweave: process.env.ARWEAVE_ANCHOR_ENABLED === 'true',
    solana: process.env.SOLANA_ANCHOR_ENABLED === 'true',
  };
}
