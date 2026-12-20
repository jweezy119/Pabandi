import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { telegramNotificationService } from './telegram-notification.service';

/**
 * Durable delivery for payment anomalies and other high-signal webhook events.
 *
 * WHY THIS EXISTS
 * ---------------
 * A payout can be collected and then blocked because the business has no
 * destination. The money is safe, but a human still has to act. The
 * PaymentAnomaly row is the durable record; the WebhookOutboxEvent row is the
 * alert. Writing the outbox row in the same transaction as the anomaly means a
 * crash between commit and delivery cannot lose the alert, and a retry finds
 * the same dedupe key instead of sending duplicates.
 *
 * This dispatcher is the missing half of that design: it claims due rows,
 * delivers them to the operator desk, and records success/failure. A crash
 * after claiming is recovered by the stale PROCESSING reaper; a delivery
 * failure is retried with exponential backoff and eventually marked FAILED so
 * a broken channel cannot spin forever.
 *
 * CONCURRENCY
 * -----------
 * The claim is a conditional updateMany (PENDING -> PROCESSING), so multiple
 * app instances can run the same sweep without double-delivering. The reaper
 * resets PROCESSING rows whose updatedAt is older than five minutes.
 */

const MAX_ATTEMPTS = 8;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 30 * 60_000;
const STALE_PROCESSING_MS = 5 * 60_000;
const MESSAGE_LIMIT = 3500;

interface OutboxRow {
  id: string;
  eventType: string;
  severity: string;
  subjectType: string;
  subjectId: string;
  payload: any;
  attempts: number;
}

export interface DispatchResult {
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
}

export async function dispatchDueWebhookOutbox(limit = 20): Promise<DispatchResult> {
  const now = new Date();

  // Recover rows from a process that died while claimed. updatedAt is the
  // claim/transition timestamp; a delivery that takes longer than five
  // minutes would be pathological, and the next sweep retries it.
  await prisma.webhookOutboxEvent.updateMany({
    where: {
      status: 'PROCESSING',
      updatedAt: { lt: new Date(now.getTime() - STALE_PROCESSING_MS) },
    },
    data: {
      status: 'PENDING',
      lastError: 'Reset from stale PROCESSING by outbox dispatcher',
    },
  });

  const rows = (await prisma.webhookOutboxEvent.findMany({
    where: {
      status: 'PENDING',
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    orderBy: [{ createdAt: 'asc' }],
    take: limit,
  })) as unknown as OutboxRow[];

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const row of rows) {
    const claimed = await prisma.webhookOutboxEvent.updateMany({
      where: {
        id: row.id,
        status: 'PENDING',
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
      },
      data: {
        status: 'PROCESSING',
        attempts: { increment: 1 },
      },
    });

    if (claimed.count !== 1) {
      // Another instance claimed it between the read and the claim.
      skipped++;
      continue;
    }

    const attemptNumber = row.attempts + 1;
    try {
      await deliverOutboxEvent(row);
      await prisma.webhookOutboxEvent.update({
        where: { id: row.id },
        data: { status: 'SENT', sentAt: new Date(), lastError: null },
      });
      sent++;
    } catch (err: any) {
      const message = String(err?.message || err).slice(0, 1000);
      const exhausted = attemptNumber >= MAX_ATTEMPTS;
      await prisma.webhookOutboxEvent.update({
        where: { id: row.id },
        data: {
          status: exhausted ? 'FAILED' : 'PENDING',
          lastError: message,
          nextAttemptAt: exhausted ? null : new Date(Date.now() + backoffFor(attemptNumber)),
        },
      });
      failed++;
      logger.warn(
        `[OutboxDispatcher] delivery failed id=${row.id} type=${row.eventType} attempt=${attemptNumber}${exhausted ? ' (FAILED)' : ''}`,
        { error: message },
      );
    }
  }

  return { processed: rows.length, sent, failed, skipped };
}

async function deliverOutboxEvent(row: OutboxRow): Promise<void> {
  if (row.eventType !== 'payment_anomaly') {
    throw new Error(`Unsupported outbox event type: ${row.eventType}`);
  }

  const anomalyId =
    typeof row.payload?.anomalyId === 'string' ? row.payload.anomalyId : row.subjectId;
  const anomaly = await prisma.paymentAnomaly.findUnique({ where: { id: anomalyId } });
  if (!anomaly) {
    throw new Error(`Payment anomaly ${anomalyId} not found for outbox ${row.id}`);
  }

  const sent = await telegramNotificationService.sendOperatorAlert(
    formatAnomalyAlert(anomaly, row),
  );
  if (!sent) {
    throw new Error('Operator Telegram delivery failed or no operator chat/admin is configured');
  }
}

function formatAnomalyAlert(anomaly: any, row: OutboxRow): string {
  const lines = [
    `🚨 PAYMENT ANOMALY — ${anomaly.severity}`,
    '──────────────────────────',
    `Type: ${anomaly.type}`,
    `Status: ${anomaly.status}${anomaly.resolvedAt ? ' (resolved)' : ''}`,
    `Entity: ${anomaly.localEntityId}`,
    `External ID: ${anomaly.externalId}`,
    `Created: ${anomaly.createdAt.toISOString()}`,
    `Last seen: ${anomaly.lastSeenAt.toISOString()}`,
  ];

  if (anomaly.payload) {
    lines.push('', 'Payload:', truncate(JSON.stringify(anomaly.payload), 2000));
  }
  if (anomaly.metadata) {
    lines.push('', 'Metadata:', truncate(JSON.stringify(anomaly.metadata), 1000));
  }

  lines.push('', `Outbox: ${row.id}`, `Review: ${operatorUrl()}`);

  return lines.join('\n').slice(0, MESSAGE_LIMIT);
}

function operatorUrl(): string {
  const base = (process.env.FRONTEND_URL || process.env.CLIENT_URL || 'https://pabandi.com').replace(
    /\/+$/,
    '',
  );
  return `${base}/operator/lp`;
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max)}\n…(truncated)`;
}

function backoffFor(attemptNumber: number): number {
  const exponential = Math.min(
    MAX_BACKOFF_MS,
    BASE_BACKOFF_MS * 2 ** Math.max(0, attemptNumber - 1),
  );
  // Jitter keeps multiple instances/replicas from retrying in lockstep.
  return exponential + Math.floor(Math.random() * 15_000);
}