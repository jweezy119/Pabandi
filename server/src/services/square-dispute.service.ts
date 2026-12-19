import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { squareService } from './squareCheckout.service';
import {
  parseInvoiceNote,
  parseBookingNote,
  parseAgentEscrowNote,
  parseUniversalEscrowNote,
} from './square-connection.service';
import { canUniversalTransition } from './universal-escrow.rules';
import { recordSquareAnomalyInTx } from './square-anomaly.service';

/**
 * Square dispute/chargeback handling.
 *
 * A dispute is a hold on the customer's payment and, if it becomes a chargeback,
 * a reversal. The entitlement must not be left funded while the card is disputed,
 * and must not be released silently when the chargeback lands.
 *
 * POLICY
 * ------
 * - OPEN / UNDER_REVIEW / RESERVED: hold the matching invoice/booking/escrow.
 *   The entitlement is marked disputed/held; a high-severity anomaly is written.
 * - CHARGED_BACK: reverse the entitlement (invoice REFUNDED, booking/universal
 *   escrow refunded, agent escrow REFUNDED) and write a high-severity anomaly.
 * - Unknown status: hold conservatively and anomaly it.
 *
 * The state transitions are conditional on the current status, so redelivered
 * events cannot flip a terminal entitlement twice. All writes and the anomaly
 * All writes and the anomaly/outbox row commit in one transaction.
 */

export interface SquareDisputeEvent {
  disputeId: string;
  paymentId: string;
  status: string;
  amountCents: number | null;
  currency: string | null;
  reason: string | null;
  note?: string | null;
}

export interface DisputeResult {
  handled: boolean;
  status: string;
  anomalyId?: string;
  reason?: string;
}

type Target =
  | { kind: 'invoice'; id: string }
  | { kind: 'booking'; id: string }
  | { kind: 'agentEscrow'; id: string }
  | { kind: 'universalEscrow'; id: string };

function parseTargets(note: string | null): Target[] {
  const invoice = parseInvoiceNote(note);
  const booking = parseBookingNote(note);
  const escrow = parseAgentEscrowNote(note);
  const universal = parseUniversalEscrowNote(note);
  return [
    invoice?.invoiceId ? { kind: 'invoice', id: invoice.invoiceId } : null,
    booking?.bookingId ? { kind: 'booking', id: booking.bookingId } : null,
    escrow?.escrowId ? { kind: 'agentEscrow', id: escrow.escrowId } : null,
    universal?.referenceId ? { kind: 'universalEscrow', id: universal.referenceId } : null,
  ].filter((t): t is Target => t !== null);
}

function metadataMerge(existing: unknown, patch: Record<string, unknown>): any {
  const base = existing && typeof existing === 'object' ? (existing as Record<string, unknown>) : {};
  return { ...base, ...patch };
}

export async function processSquareDispute(input: SquareDisputeEvent): Promise<DisputeResult> {
  const status = (input.status ?? '').toUpperCase();
  const isChargeback =
    status === 'CHARGED_BACK' ||
    status === 'CHARGE_BACK' ||
    status === 'CLOSED_CHARGED_BACK' ||
    status === 'WARRANTY_CHARGED_BACK';
  const isHold = !isChargeback;
  const note = input.note ?? (await loadDisputeNote(input.paymentId));

  try {
    return await prisma.$transaction(async (tx) => {
      // Lock the local payment if it exists; a dispute for a payment that has
      // not been settled locally still resolves the target from the note.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Payment" WHERE "transactionId" = ${input.paymentId} FOR UPDATE
      `;
      void locked;

      const targets = parseTargets(note);
      if (targets.length !== 1) {
        const anomaly = await recordSquareAnomalyInTx(tx, {
          type: 'DISPUTE_NO_TARGET',
          externalId: input.disputeId,
          localEntityId: input.paymentId,
          severity: 'HIGH',
          payload: {
            disputeId: input.disputeId,
            paymentId: input.paymentId,
            status: input.status,
            amountCents: input.amountCents,
            currency: input.currency,
            targetCount: targets.length,
            targets,
          },
          metadata: { reason: targets.length === 0 ? 'no_entitlement_target' : 'multiple_entitlement_targets' },
        });
        return { handled: true, status: input.status, anomalyId: anomaly.anomaly.id, reason: 'no_or_multiple_targets' };
      }

      const target = targets[0];
      const now = new Date();
      let targetState = 'unknown';

      if (target.kind === 'invoice') {
        const current = await tx.invoice.findUnique({ where: { id: target.id }, select: { status: true, notes: true } });
        if (!current) {
          const anomaly = await recordSquareAnomalyInTx(tx, {
            type: 'DISPUTE_NO_TARGET',
            externalId: input.disputeId,
            localEntityId: target.id,
            severity: 'HIGH',
            payload: { disputeId: input.disputeId, paymentId: input.paymentId, target: target.kind, targetId: target.id },
            metadata: { reason: 'invoice_not_found' },
          });
          return { handled: true, status: input.status, anomalyId: anomaly.anomaly.id, reason: 'invoice_not_found' };
        }
        const nextStatus = isChargeback ? 'REFUNDED' : 'DISPUTED';
        const isPaid = current.status === 'PAID' || current.status === 'paid';
        const isDisputed = current.status === 'DISPUTED' || current.status === 'disputed';
        if (current.status === nextStatus || current.status.toLowerCase() === nextStatus.toLowerCase()) {
          targetState = current.status;
        } else if (isPaid || (isChargeback && isDisputed)) {
          // Invoice.notes may be the canonical plain-text payment note
          // (`pabandi:invoice:<id>:<number>`) or a JSON metadata object. Never
          // JSON.parse the former: it is the webhook's trust anchor, and
          // overwriting it with a JSON blob would break every later payment
          // lookup. Preserve plain notes and append a JSON suffix.
          let parsedNotes: unknown = null;
          try { parsedNotes = current.notes ? JSON.parse(current.notes) : null; } catch { parsedNotes = null; }
          const disputeMeta = {
            disputeId: input.disputeId,
            disputeStatus: input.status,
            ...(isChargeback ? { disputeReversedAt: now.toISOString() } : { disputeHeldAt: now.toISOString() }),
          };
          const nextNotes =
            parsedNotes && typeof parsedNotes === 'object'
              ? JSON.stringify(metadataMerge(parsedNotes, disputeMeta))
              : `${current.notes ?? ''}|${JSON.stringify(disputeMeta)}`;
          const updated = await tx.invoice.updateMany({
            where: { id: target.id, status: { in: isChargeback ? ['PAID', 'paid', 'DISPUTED', 'disputed'] : ['PAID', 'paid'] } },
            data: {
              status: nextStatus,
              notes: nextNotes,
            },
          });
          targetState = updated.count === 1 ? nextStatus : current.status;
        } else {
          targetState = current.status;
        }
      } else if (target.kind === 'booking') {
        const referenceId = `booking:${target.id}`;
        const escrow = await tx.universalEscrow.findUnique({
          where: { referenceId },
          select: { status: true, metadata: true },
        });
        if (!escrow) {
          const anomaly = await recordSquareAnomalyInTx(tx, {
            type: 'DISPUTE_NO_TARGET',
            externalId: input.disputeId,
            localEntityId: target.id,
            severity: 'HIGH',
            payload: { disputeId: input.disputeId, paymentId: input.paymentId, target: 'booking', targetId: target.id },
            metadata: { reason: 'booking_universal_escrow_not_found' },
          });
          return { handled: true, status: input.status, anomalyId: anomaly.anomaly.id, reason: 'booking_escrow_not_found' };
        }
        const nextStatus = isChargeback ? 'refunded' : 'disputed';
        if (escrow.status === nextStatus) {
          targetState = escrow.status;
        } else if (canUniversalTransition(escrow.status, nextStatus)) {
          const updated = await tx.universalEscrow.updateMany({
            where: { referenceId, status: escrow.status },
            data: {
              status: nextStatus,
              settledAt: now,
              metadata: metadataMerge(escrow.metadata, {
                disputeId: input.disputeId,
                disputeStatus: input.status,
                ...(isChargeback ? { disputeReversedAt: now.toISOString() } : { disputeHeldAt: now.toISOString() }),
              }),
            },
          });
          if (updated.count === 1) {
            await tx.booking.updateMany({
              where: { id: target.id, depositStatus: { not: nextStatus } },
              data: {
                depositStatus: nextStatus,
                ...(isChargeback ? { depositPaid: false } : {}),
              },
            });
            targetState = nextStatus;
          } else {
            targetState = escrow.status;
          }
        } else {
          targetState = escrow.status;
        }
      } else if (target.kind === 'agentEscrow') {
        const current = await tx.escrow.findUnique({ where: { id: target.id }, select: { status: true } });
        if (!current) {
          const anomaly = await recordSquareAnomalyInTx(tx, {
            type: 'DISPUTE_NO_TARGET',
            externalId: input.disputeId,
            localEntityId: target.id,
            severity: 'HIGH',
            payload: { disputeId: input.disputeId, paymentId: input.paymentId, target: 'agentEscrow', targetId: target.id },
            metadata: { reason: 'escrow_not_found' },
          });
          return { handled: true, status: input.status, anomalyId: anomaly.anomaly.id, reason: 'escrow_not_found' };
        }
        const nextStatus = isChargeback ? 'REFUNDED' : 'HELD';
        if (current.status === nextStatus) {
          targetState = current.status;
        } else if (['PENDING', 'HELD', 'FUNDED'].includes(current.status)) {
          const updated = await tx.escrow.updateMany({
            where: { id: target.id, status: current.status },
            data: {
              status: nextStatus,
              refundReason: isChargeback ? 'dispute_charged_back' : 'dispute_hold',
              releasedAt: now,
            },
          });
          targetState = updated.count === 1 ? nextStatus : current.status;
        } else {
          targetState = current.status;
        }
      } else {
        const current = await tx.universalEscrow.findUnique({
          where: { referenceId: target.id },
          select: { status: true, metadata: true },
        });
        if (!current) {
          const anomaly = await recordSquareAnomalyInTx(tx, {
            type: 'DISPUTE_NO_TARGET',
            externalId: input.disputeId,
            localEntityId: target.id,
            severity: 'HIGH',
            payload: { disputeId: input.disputeId, paymentId: input.paymentId, target: 'universalEscrow', targetId: target.id },
            metadata: { reason: 'universal_escrow_not_found' },
          });
          return { handled: true, status: input.status, anomalyId: anomaly.anomaly.id, reason: 'universal_escrow_not_found' };
        }
        const nextStatus = isChargeback ? 'refunded' : 'disputed';
        if (current.status === nextStatus) {
          targetState = current.status;
        } else if (canUniversalTransition(current.status, nextStatus)) {
          const updated = await tx.universalEscrow.updateMany({
            where: { referenceId: target.id, status: current.status },
            data: {
              status: nextStatus,
              settledAt: now,
              metadata: metadataMerge(current.metadata, {
                disputeId: input.disputeId,
                disputeStatus: input.status,
                ...(isChargeback ? { disputeReversedAt: now.toISOString() } : { disputeHeldAt: now.toISOString() }),
              }),
            },
          });
          targetState = updated.count === 1 ? nextStatus : current.status;
        } else {
          targetState = current.status;
        }
      }

      const anomaly = await recordSquareAnomalyInTx(tx, {
        type: isChargeback ? 'DISPUTE_CHARGED_BACK' : 'DISPUTE_HOLD',
        externalId: input.disputeId,
        localEntityId: input.paymentId,
        severity: 'HIGH',
        payload: {
          disputeId: input.disputeId,
          paymentId: input.paymentId,
          status: input.status,
          amountCents: input.amountCents,
          currency: input.currency,
          targetKind: target.kind,
          targetId: target.id,
          targetState,
        },
        metadata: {
          reason: isChargeback ? 'chargeback_reversed_entitlement' : 'dispute_held_entitlement',
          chargeback: isChargeback,
        },
      });

      logger.warn(
        `[SquareDispute] ${input.status} ${input.disputeId} payment=${input.paymentId} ` +
          `target=${target.kind}:${target.id} -> ${targetState}`,
      );

      return { handled: true, status: input.status, anomalyId: anomaly.anomaly.id };
    });
  } catch (err) {
    logger.error(`[SquareDispute] Failed to process ${input.disputeId}: ${err instanceof Error ? err.message : err}`);
    return { handled: false, status: input.status, reason: err instanceof Error ? err.message : 'dispute_processing_failed' };
  }
}

async function loadDisputeNote(paymentId: string): Promise<string | null> {
  try {
    const payment = await squareService.getPayment(paymentId);
    return payment?.note ?? null;
  } catch {
    return null;
  }
}
