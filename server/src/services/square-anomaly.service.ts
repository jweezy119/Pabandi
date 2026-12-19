import { Prisma } from '@prisma/client';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';

/**
 * Payment anomaly + webhook outbox.
 *
 * WHY THIS EXISTS
 * ---------------
 * A Square webhook that reveals a persistent business problem (a taxed legacy
 * invoice with no grand total, an amount mismatch, a missing entitlement, an
 * unmatched off-ramp, a refund over the ceiling) must be acknowledged without
 * pretending the problem is resolved. The anomaly is the durable record; the
 * outbox row is the high-severity alert. Both are written in one transaction,
 * so a crash between commit and send cannot lose the alert, and a retry finds
 * the same anomaly instead of piling up duplicates.
 *
 * IDEMPOTENCY
 * -----------
 * PaymentAnomaly has a unique (type, externalId, localEntityId). A redelivered
 * event updates lastSeenAt/metadata and does not create a second row or a second
 * outbox alert. Transient database failures still surface as 5xx so Square can
 * retry; the caller must not turn those into a 200.
 */

export type AnomalySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface SquareAnomalyInput {
  type: string;
  externalId: string;
  localEntityId: string;
  severity?: AnomalySeverity;
  payload?: Prisma.InputJsonValue;
  metadata?: Prisma.InputJsonValue;
}

export interface SquareAnomalyResult {
  anomaly: any;
  created: boolean;
}

type AnomalyDb = Prisma.TransactionClient;

export async function recordSquareAnomalyInTx(
  tx: AnomalyDb,
  input: SquareAnomalyInput,
): Promise<SquareAnomalyResult> {
  const severity = input.severity ?? 'HIGH';
  const dedupeKey = `anomaly:${input.type}:${input.externalId}:${input.localEntityId}`;

  try {
    const anomaly = await tx.paymentAnomaly.create({
      data: {
        type: input.type,
        externalId: input.externalId,
        localEntityId: input.localEntityId,
        severity,
        status: 'OPEN',
        payload: input.payload ?? undefined,
        metadata: input.metadata ?? undefined,
      },
    });

    await tx.webhookOutboxEvent.create({
      data: {
        dedupeKey,
        eventType: 'payment_anomaly',
        subjectType: 'PaymentAnomaly',
        subjectId: anomaly.id,
        severity,
        payload: {
          anomalyId: anomaly.id,
          type: anomaly.type,
          externalId: anomaly.externalId,
          localEntityId: anomaly.localEntityId,
        },
        status: 'PENDING',
      },
    });

    return { anomaly, created: true };
  } catch (err: any) {
    if (err?.code !== 'P2002') throw err;

    // The anomaly already existed (or, very rarely, the outbox dedupe key did).
    // Update the existing row's last-seen/metadata; do not send a second alert
    // for the same key.
    const existing = await tx.paymentAnomaly.findUnique({
      where: {
        type_externalId_localEntityId: {
          type: input.type,
          externalId: input.externalId,
          localEntityId: input.localEntityId,
        },
      },
    });
    if (!existing) throw err;

    const anomaly = await tx.paymentAnomaly.update({
      where: { id: existing.id },
      data: {
        lastSeenAt: new Date(),
        metadata: {
          ...(existing.metadata as Record<string, unknown> | null),
          ...(input.metadata as Record<string, unknown> | null),
        } as Prisma.InputJsonValue,
        severity: existing.severity === 'LOW' && severity === 'HIGH' ? severity : existing.severity,
      },
    });

    return { anomaly, created: false };
  }
}

export async function recordSquareAnomaly(
  input: SquareAnomalyInput,
): Promise<SquareAnomalyResult> {
  return prisma.$transaction((tx) => recordSquareAnomalyInTx(tx, input));
}

/** Convenience: a high-severity anomaly with a small payload. */
export async function recordHighSeverityAnomaly(
  input: Omit<SquareAnomalyInput, 'severity'>,
): Promise<SquareAnomalyResult> {
  return recordSquareAnomaly({ ...input, severity: 'HIGH' });
}

export async function resolveSquareAnomaly(
  id: string,
  resolution: string,
  severity?: AnomalySeverity,
): Promise<any> {
  return prisma.paymentAnomaly
    .update({
      where: { id },
      data: { status: 'RESOLVED', resolvedAt: new Date(), resolution, ...(severity ? { severity } : {}) },
    })
    .catch(() => null);
}

export function anomalyKey(type: string, externalId: string, localEntityId: string): string {
  return `${type}\u0000${externalId}\u0000${localEntityId}`;
}

export function logAnomaly(
  action: string,
  anomaly: { id: string; type: string; severity: string; status: string },
  extra?: Record<string, unknown>,
): void {
  logger.warn(`[SquareAnomaly] ${action} anomaly=${anomaly.id} type=${anomaly.type} severity=${anomaly.severity} status=${anomaly.status}`, extra ?? {});
}