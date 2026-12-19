import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { logAnomaly, recordSquareAnomaly, recordSquareAnomalyInTx } from './square-anomaly.service';
import { squareService } from './squareCheckout.service';
import {
  parseInvoiceNote,
  parseBookingNote,
  parseAgentEscrowNote,
  parseUniversalEscrowNote,
} from './square-connection.service';
import { canTransition, type EscrowStatus } from './booking-escrow.rules';
import { canUniversalTransition } from './universal-escrow.rules';

/**
 * Square refund -> Pabandi entitlement reversal.
 *
 * WHY THIS FILE EXISTS
 * -------------------
 * A Square refund is money leaving the platform, but it is also a decision
 * about what Pabandi still owes the customer: an invoice is no longer payable,
 * a booking deposit is no longer held, an agent escrow is no longer funds-in-
 * transit, a universal escrow is no longer funded. The old refund path only
 * wrote Payment.refundAmount and left every entitlement in place, so a refund
 * could be followed by a service, a payout, or a second refund.
 *
 * INVARIANTS
 * ----------
 * 1. The Square payment amount and currency are authoritative. A refund is
 *    never accepted above what Square says remains.
 * 2. Entitlements reverse only when the cumulative refunded amount reaches the
 *    payment amount. Partial refunds update the ledger and nothing else; the
 *    customer still holds the service/deposit.
 * 3. Every transition is conditional on the current row status, so a redelivered
 *    webhook cannot flip a terminal entitlement again.
 * 4. If the money back cannot be matched to a reversal (settled off-ramp,
 *    released escrow, multiple targets, missing payment), the refund is marked
 *    MANUAL_REVIEW and the entitlement is left intact. A human reconciles the
 *    receivable; the code does not pretend the reversal happened.
 * 5. The SquareRefund row is the ledger. Payment.refundAmount is derived from
 *    it, so a retried event cannot double-count.
 */

export type SquareRefundStatus =
  | 'processed'
  | 'duplicate'
  | 'partial'
  | 'pending'
  | 'manual_review'
  | 'failed';

export interface ProcessSquareRefundInput {
  paymentId: string;
  squareRefundId?: string | null;
  idempotencyKey?: string | null;
  amountCents: number;
  currency?: string | null;
  squareStatus?: string | null;
  reason?: string | null;
  source: 'webhook' | 'manual';
  invoiceId?: string | null;
  bookingId?: string | null;
  escrowId?: string | null;
  universalEscrowRef?: string | null;
}

export interface SquareRefundResult {
  status: SquareRefundStatus;
  recordId: string;
  squareRefundId?: string | null;
  amountCents: number;
  cumulativeCents: number;
  paymentId: string;
  entitlementReversed: boolean;
  manualReview: boolean;
  invoiceId?: string | null;
  bookingId?: string | null;
  offrampIntentId?: string | null;
  reason?: string | null;
}

interface RefundedTarget {
  invoiceId?: string | null;
  bookingId?: string | null;
  escrowId?: string | null;
  universalEscrowRef?: string | null;
}

const COUNTED_STATUSES = new Set(['COMPLETED', 'PARTIAL', 'MANUAL_REVIEW']);
// Money reserved for a refund: completed/partial, plus anything still pending
// or in manual review. The ceiling must include pending requests, or two
// concurrent refunds can each pass an individual check and together exceed
// Square's payment total.
const RESERVED_STATUSES = new Set(['REQUESTED', 'PARTIAL', 'COMPLETED', 'MANUAL_REVIEW']);
const REFUNDABLE_OFFRAMP_STATUSES = new Set([
  'PENDING_ESCROW_LOCK',
  'PENDING_LP',
  'PENDING_MANUAL_REVIEW',
  'REJECTED',
]);

function moneyCents(money: any): number | null {
  if (!money || money.amount == null) return null;
  const value = Number(money.amount);
  return value != null && Number.isFinite(value) ? Math.round(value) : null;
}

function parseMetadata(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { text: raw };
  } catch {
    return { text: raw };
  }
}

function resolveTargets(
  squarePayment: any,
  input: ProcessSquareRefundInput,
  payment: { bookingId?: string | null },
): RefundedTarget | { error: string } {
  const note = squarePayment?.note ?? null;
  const invoice = parseInvoiceNote(note);
  const booking = parseBookingNote(note);
  const escrow = parseAgentEscrowNote(note);
  const universal = parseUniversalEscrowNote(note);

  const invoiceId = input.invoiceId ?? invoice?.invoiceId ?? null;
  const bookingId = input.bookingId ?? booking?.bookingId ?? payment.bookingId ?? null;
  const escrowId = input.escrowId ?? escrow?.escrowId ?? null;
  const universalEscrowRef = input.universalEscrowRef ?? universal?.referenceId ?? null;

  const targets = [invoiceId, bookingId, escrowId, universalEscrowRef].filter(
    (value): value is string => Boolean(value),
  );
  if (targets.length > 1) return { error: 'multiple_targets' };
  if (!targets[0]) return { error: 'no_target' };

  return {
    invoiceId: invoiceId ?? null,
    bookingId: bookingId ?? null,
    escrowId: escrowId ?? null,
    universalEscrowRef: universalEscrowRef ?? null,
  };
}

async function findInvoiceOfframp(
  tx: any,
  args: { invoiceId: string; paymentId: string },
) {
  // The settlement path keys the off-ramp by the Square payment id. The
  // metadata lookup is the fallback for rows created before that key existed.
  const byKey = await tx.offrampIntent.findUnique({
    where: { idempotencyKey: `square_${args.paymentId}` },
  });
  if (byKey) return byKey;
  return tx.offrampIntent.findFirst({
    where: { metadata: { path: ['invoiceId'], equals: args.invoiceId } },
    orderBy: { createdAt: 'desc' },
  });
}

async function applyInvoiceRefund(
  tx: any,
  args: {
    invoiceId: string;
    paymentId: string;
    amountCents: number;
    reason: string | null;
  },
): Promise<{
  invoiceRefunded: boolean;
  offrampIntentId?: string | null;
  offrampStatus?: string | null;
  manualReview: boolean;
  reason?: string | null;
}> {
  const invoice = await tx.invoice.findUnique({ where: { id: args.invoiceId } });
  if (!invoice) return { invoiceRefunded: false, manualReview: true, reason: 'invoice_not_found' };
  if (invoice.status === 'REFUNDED' || invoice.status === 'refunded') {
    return { invoiceRefunded: true, offrampStatus: invoice.status, manualReview: false };
  }
  if (invoice.status !== 'PAID' && invoice.status !== 'paid') {
    return { invoiceRefunded: false, manualReview: true, reason: `invoice_${invoice.status}` };
  }

  const offramp = await findInvoiceOfframp(tx, { invoiceId: args.invoiceId, paymentId: args.paymentId });
  let offrampStatus: string | null = offramp?.status ?? null;

  if (offramp) {
    if (offramp.status === 'SETTLED') {
      return {
        invoiceRefunded: false,
        offrampIntentId: offramp.id,
        offrampStatus,
        manualReview: true,
        reason: 'offramp_settled',
      };
    }
    if (offramp.status === 'DISPUTED') {
      return {
        invoiceRefunded: false,
        offrampIntentId: offramp.id,
        offrampStatus,
        manualReview: true,
        reason: 'offramp_disputed',
      };
    }
    if (offramp.status === 'REFUNDED' || offramp.status === 'refunded') {
      // Already reversed; just close the invoice. A second full refund of the
      // same payment is a duplicate, but the invoice terminal state is what
      // matters here.
      offrampStatus = 'REFUNDED';
    } else if (REFUNDABLE_OFFRAMP_STATUSES.has(offramp.status)) {
      const metadata = parseMetadata(offramp.metadata as any);
      const updated = await tx.offrampIntent.updateMany({
        where: { id: offramp.id, status: { in: [...REFUNDABLE_OFFRAMP_STATUSES] } },
        data: {
          status: 'REFUNDED',
          metadata: {
            ...metadata,
            refundPaymentId: args.paymentId,
            refundCents: args.amountCents,
            refundedAt: new Date().toISOString(),
            refundReason: args.reason,
          },
        },
      });
      if (updated.count !== 1) {
        return {
          invoiceRefunded: false,
          offrampIntentId: offramp.id,
          offrampStatus,
          manualReview: true,
          reason: 'offramp_concurrent',
        };
      }
      offrampStatus = 'REFUNDED';
    } else {
      // REJECTED means no LP payout was made; the invoice refund can still
      // close the receivable. Anything else is not safe to reverse blind.
      if (offramp.status !== 'REJECTED') {
        return {
          invoiceRefunded: false,
          offrampIntentId: offramp.id,
          offrampStatus,
          manualReview: true,
          reason: `offramp_${offramp.status}`,
        };
      }
    }
  }

  const metadata = parseMetadata(invoice.notes as any);
  const updated = await tx.invoice.updateMany({
    where: { id: invoice.id, status: { in: ['PAID', 'paid'] } },
    data: {
      status: 'REFUNDED',
      notes: JSON.stringify({
        ...metadata,
        refundPaymentId: args.paymentId,
        refundCents: args.amountCents,
        refundedAt: new Date().toISOString(),
        refundReason: args.reason,
      }),
    },
  });
  if (updated.count !== 1) {
    return {
      invoiceRefunded: false,
      offrampIntentId: offramp?.id ?? null,
      offrampStatus,
      manualReview: true,
      reason: 'invoice_concurrent',
    };
  }

  return {
    invoiceRefunded: true,
    offrampIntentId: offramp?.id ?? null,
    offrampStatus,
    manualReview: false,
  };
}

async function applyBookingRefund(
  tx: any,
  args: {
    bookingId: string;
    paymentId: string;
    amountCents: number;
    reason: string | null;
  },
): Promise<{
  bookingRefunded: boolean;
  manualReview: boolean;
  reason?: string | null;
}> {
  const booking = await tx.booking.findUnique({ where: { id: args.bookingId } });
  if (!booking) return { bookingRefunded: false, manualReview: true, reason: 'booking_not_found' };
  if (booking.depositStatus === 'refunded') return { bookingRefunded: true, manualReview: false };

  const referenceId = `booking:${args.bookingId}`;
  const escrow = await tx.universalEscrow.findUnique({
    where: { referenceId },
    select: { status: true, metadata: true },
  });
  if (!escrow) return { bookingRefunded: false, manualReview: true, reason: 'booking_escrow_not_found' };
  if (escrow.status === 'refunded') {
    await tx.booking.updateMany({
      where: { id: args.bookingId, depositStatus: { not: 'refunded' } },
      data: { depositStatus: 'refunded', depositPaid: false, paidVia: 'square_refund' },
    });
    return { bookingRefunded: true, manualReview: false };
  }
  if (!canTransition(escrow.status as EscrowStatus, 'refunded')) {
    return {
      bookingRefunded: false,
      manualReview: true,
      reason: `booking_escrow_${escrow.status}`,
    };
  }

  const metadata = parseMetadata(escrow.metadata as any);
  const updated = await tx.universalEscrow.updateMany({
    where: { referenceId, status: escrow.status },
    data: {
      status: 'refunded',
      settledAt: new Date(),
      metadata: {
        ...metadata,
        refundPaymentId: args.paymentId,
        refundCents: args.amountCents,
        refundedAt: new Date().toISOString(),
        refundReason: args.reason,
      },
    },
  });
  if (updated.count !== 1) {
    return { bookingRefunded: false, manualReview: true, reason: 'booking_escrow_concurrent' };
  }

  const updatedBooking = await tx.booking.updateMany({
    where: { id: args.bookingId, depositStatus: { not: 'refunded' } },
    data: { depositStatus: 'refunded', depositPaid: false, paidVia: 'square_refund' },
  });
  if (updatedBooking.count !== 1) {
    return { bookingRefunded: false, manualReview: true, reason: 'booking_concurrent' };
  }

  return { bookingRefunded: true, manualReview: false };
}

async function applyAgentEscrowRefund(
  tx: any,
  args: { escrowId: string; paymentId: string; amountCents: number; reason: string | null },
): Promise<{ escrowRefunded: boolean; manualReview: boolean; reason?: string | null }> {
  const escrow = await tx.escrow.findUnique({
    where: { id: args.escrowId },
    select: { status: true },
  });
  if (!escrow) return { escrowRefunded: false, manualReview: true, reason: 'escrow_not_found' };
  if (escrow.status === 'REFUNDED') return { escrowRefunded: true, manualReview: false };
  if (escrow.status !== 'PENDING' && escrow.status !== 'HELD') {
    return { escrowRefunded: false, manualReview: true, reason: `escrow_${escrow.status}` };
  }

  const updated = await tx.escrow.updateMany({
    where: { id: args.escrowId, status: { in: ['PENDING', 'HELD'] } },
    data: {
      status: 'REFUNDED',
      refundReason: args.reason,
      releasedAt: new Date(),
    },
  });
  if (updated.count !== 1) {
    return { escrowRefunded: false, manualReview: true, reason: 'escrow_concurrent' };
  }

  // The Square refund is the money movement; this row only records the
  // entitlement decision. Do not touch escrow.paymentId: that is the crypto
  // payment id for a different rail, not the Square payment being refunded.
  void args.paymentId;
  void args.amountCents;
  return { escrowRefunded: true, manualReview: false };
}

async function applyUniversalEscrowRefund(
  tx: any,
  args: {
    referenceId: string;
    paymentId: string;
    amountCents: number;
    reason: string | null;
  },
): Promise<{ universalRefunded: boolean; manualReview: boolean; reason?: string | null }> {
  const escrow = await tx.universalEscrow.findUnique({
    where: { referenceId: args.referenceId },
    select: { status: true, metadata: true },
  });
  if (!escrow) return { universalRefunded: false, manualReview: true, reason: 'universal_escrow_not_found' };
  if (escrow.status === 'refunded') return { universalRefunded: true, manualReview: false };
  if (!canUniversalTransition(escrow.status, 'refunded')) {
    return {
      universalRefunded: false,
      manualReview: true,
      reason: `universal_escrow_${escrow.status}`,
    };
  }

  const metadata = parseMetadata(escrow.metadata as any);
  const updated = await tx.universalEscrow.updateMany({
    where: { referenceId: args.referenceId, status: escrow.status },
    data: {
      status: 'refunded',
      settledAt: new Date(),
      metadata: {
        ...metadata,
        refundPaymentId: args.paymentId,
        refundCents: args.amountCents,
        refundedAt: new Date().toISOString(),
        refundReason: args.reason,
      },
    },
  });
  if (updated.count !== 1) {
    return { universalRefunded: false, manualReview: true, reason: 'universal_escrow_concurrent' };
  }

  return { universalRefunded: true, manualReview: false };
}

function squareAmountCents(payment: any): number | null {
  const money = payment?.amount_money ?? payment?.amountMoney;
  const value = money?.amount != null ? Number(money.amount) : null;
  return value != null && Number.isFinite(value) ? Math.round(value) : null;
}

function normalizeSquareStatus(status?: string | null): string {
  return (status ?? '').toString().toUpperCase();
}

function duplicateResult(
  existing: {
    id: string;
    squareRefundId: string | null;
    amountCents: number;
    status: string;
    invoiceId?: string | null;
    bookingId?: string | null;
    offrampIntentId?: string | null;
  },
  input: ProcessSquareRefundInput,
  paymentId: string,
  cumulativeCents: number,
): SquareRefundResult {
  const status: SquareRefundStatus =
    existing.status === 'PARTIAL'
      ? 'partial'
      : existing.status === 'MANUAL_REVIEW'
        ? 'manual_review'
        : existing.status === 'FAILED'
          ? 'failed'
          : 'duplicate';
  return {
    status,
    recordId: existing.id,
    squareRefundId: existing.squareRefundId,
    amountCents: existing.amountCents,
    cumulativeCents,
    paymentId,
    entitlementReversed: existing.status === 'COMPLETED',
    manualReview: existing.status === 'MANUAL_REVIEW',
    invoiceId: existing.invoiceId ?? null,
    bookingId: existing.bookingId ?? null,
    offrampIntentId: existing.offrampIntentId ?? null,
    reason: existing.status === 'FAILED' ? 'square_refund_failed' : null,
  };
}

export async function processSquareRefund(
  input: ProcessSquareRefundInput,
): Promise<SquareRefundResult> {
  const amountCents = Math.round(Number(input.amountCents));
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return {
      status: 'failed',
      recordId: '',
      amountCents: Number.isFinite(amountCents) ? amountCents : 0,
      cumulativeCents: 0,
      paymentId: input.paymentId,
      entitlementReversed: false,
      manualReview: true,
      reason: 'invalid_amount',
    };
  }
  const currency = (input.currency ?? 'USD').toUpperCase();
  if (currency !== 'USD') {
    return {
      status: 'failed',
      recordId: '',
      amountCents,
      cumulativeCents: 0,
      paymentId: input.paymentId,
      entitlementReversed: false,
      manualReview: true,
      reason: 'currency_not_supported',
    };
  }

  const squarePayment = await squareService.getPayment(input.paymentId);
  const payment = await prisma.payment.findUnique({
    where: { transactionId: input.paymentId },
  });
  if (!payment) {
    await recordSquareAnomaly({
      type: 'REFUND_PAYMENT_NOT_FOUND',
      externalId: input.squareRefundId ?? input.idempotencyKey ?? input.paymentId,
      localEntityId: input.paymentId,
      severity: 'HIGH',
      payload: { paymentId: input.paymentId, amountCents, squareRefundId: input.squareRefundId ?? null },
      metadata: { reason: 'payment_row_missing' },
    }).catch((err: unknown) => logger.error(`[SquareRefund] Could not record missing-payment anomaly: ${err instanceof Error ? err.message : err}`));
    return {
      status: 'failed',
      recordId: '',
      amountCents,
      cumulativeCents: 0,
      paymentId: input.paymentId,
      entitlementReversed: false,
      manualReview: true,
      reason: 'payment_not_found',
    };
  }

  // Square is authoritative for the payment total. The local row can lag a
  // webhook or be seeded with a rounded value; using it as the refund ceiling
  // would let a full refund stop short (or over-reverse) on a stale amount.
  const squarePaymentCents = squareAmountCents(squarePayment);
  const paymentCents = squarePaymentCents ?? Math.round(Number(payment.amount) * 100);
  const paymentCurrency = (payment.currency ?? 'USD').toUpperCase();
  if (paymentCurrency !== 'USD') {
    await recordSquareAnomaly({
      type: 'REFUND_CURRENCY_NOT_SUPPORTED',
      externalId: input.squareRefundId ?? input.idempotencyKey ?? input.paymentId,
      localEntityId: input.paymentId,
      severity: 'HIGH',
      payload: { paymentId: input.paymentId, amountCents, currency: paymentCurrency },
      metadata: { reason: 'payment_currency_not_supported' },
    }).catch((err: unknown) => logger.error(`[SquareRefund] Could not record currency anomaly: ${err instanceof Error ? err.message : err}`));
    return {
      status: 'failed',
      recordId: '',
      amountCents,
      cumulativeCents: 0,
      paymentId: input.paymentId,
      entitlementReversed: false,
      manualReview: true,
      reason: 'payment_currency_not_supported',
    };
  }

  const targets = resolveTargets(squarePayment, input, payment);
  const target = 'error' in targets ? null : targets;
  const targetError = 'error' in targets ? targets.error : null;

  // A Square refund only moves money when it reaches COMPLETED. A PENDING
  // refund is a request; reversing entitlements now would refund the customer's
  // service before Square confirms the money is back. FAILED/CANCELED must not
  // reverse anything either.
  const squareStatus = normalizeSquareStatus(input.squareStatus);
  const isSettled = squareStatus === 'COMPLETED';
  const isFailed = squareStatus === 'FAILED' || squareStatus === 'CANCELED';

  try {
    return await prisma.$transaction(async (tx) => {
      // Serialize all refund decisions for this payment. The row lock is held
      // until the transaction commits, so a concurrent refund waits and then
      // sees this row's REQUESTED/COMPLETED amount in the reserved total.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Payment" WHERE "transactionId" = ${input.paymentId} FOR UPDATE
      `;
      if (locked.length === 0) {
        const anomaly = await recordSquareAnomalyInTx(tx, {
          type: 'REFUND_PAYMENT_NOT_FOUND',
          externalId: input.squareRefundId ?? input.idempotencyKey ?? input.paymentId,
          localEntityId: input.paymentId,
          severity: 'HIGH',
          payload: { paymentId: input.paymentId, amountCents, squareRefundId: input.squareRefundId ?? null },
          metadata: { reason: 'payment_row_missing' },
        });
        logAnomaly('refund_payment_missing', anomaly.anomaly, { amountCents });
        return {
          status: 'manual_review',
          recordId: '',
          squareRefundId: input.squareRefundId ?? null,
          amountCents,
          cumulativeCents: 0,
          paymentId: input.paymentId,
          entitlementReversed: false,
          manualReview: true,
          reason: 'payment_not_found',
        };
      }

      const existing = input.squareRefundId
        ? await tx.squareRefund.findUnique({ where: { squareRefundId: input.squareRefundId } })
        : input.idempotencyKey
          ? await tx.squareRefund.findUnique({ where: { idempotencyKey: input.idempotencyKey } })
          : null;

      const sameRefund = Boolean(
        existing &&
          ((input.squareRefundId && existing.squareRefundId === input.squareRefundId) ||
            (input.idempotencyKey && existing.idempotencyKey === input.idempotencyKey)),
      );
      const existingCounted = existing ? COUNTED_STATUSES.has(existing.status) : false;

      const reservedRows = await tx.squareRefund.findMany({
        where: { paymentId: input.paymentId, status: { in: [...RESERVED_STATUSES] } },
        select: { id: true, amountCents: true, status: true },
      });
      const priorReservedCents = reservedRows
        .filter((row) => !(sameRefund && existing && row.id === existing.id))
        .reduce((sum, row) => sum + row.amountCents, 0);
      const completedRows = await tx.squareRefund.findMany({
        where: { paymentId: input.paymentId, status: { in: ['COMPLETED', 'PARTIAL'] } },
        select: { id: true, amountCents: true },
      });
      const priorCompletedCents = completedRows
        .filter((row) => !(sameRefund && existing && row.id === existing.id))
        .reduce((sum, row) => sum + row.amountCents, 0);

      // A duplicate of a recorded refund is a no-op. If it was completed, the
      // entitlement was already reversed; do not reverse twice.
      if (existing && sameRefund && existingCounted) {
        return duplicateResult(
          existing,
          input,
          input.paymentId,
          priorCompletedCents + existing.amountCents,
        );
      }

      const recordSquareRefundId = input.squareRefundId ?? existing?.squareRefundId ?? null;
      const recordIdempotencyKey = input.idempotencyKey ?? existing?.idempotencyKey ?? null;
      const recordTargets = {
        invoiceId: target?.invoiceId ?? existing?.invoiceId ?? null,
        bookingId: target?.bookingId ?? existing?.bookingId ?? null,
        escrowId: target?.escrowId ?? existing?.escrowId ?? null,
        universalEscrowRef: target?.universalEscrowRef ?? existing?.universalEscrowRef ?? null,
      };
      const baseRecord = {
        paymentId: input.paymentId,
        ...recordTargets,
        squareRefundId: recordSquareRefundId,
        idempotencyKey: recordIdempotencyKey,
        amountCents,
        currency,
        reason: input.reason ?? null,
        squareStatus: isSettled ? 'COMPLETED' : squareStatus || 'PENDING',
        updatedAt: new Date(),
      };
      const newRefundId = () => `sqrf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const reservedCents = priorReservedCents + amountCents;
      if (reservedCents > paymentCents) {
        // Do not create a completed/full refund or touch entitlements: Square
        // would not honor the full amount, and a partial entitlement reversal
        // would be wrong. Record the request for manual review and alert.
        const externalId =
          input.squareRefundId ??
          input.idempotencyKey ??
          `${input.paymentId}:${amountCents}:${reservedCents}`;
        const anomaly = await recordSquareAnomalyInTx(tx, {
          type: 'REFUND_OVER_CEILING',
          externalId,
          localEntityId: input.paymentId,
          severity: 'HIGH',
          payload: {
            paymentId: input.paymentId,
            amountCents,
            reservedCents,
            paymentCents,
            squareRefundId: input.squareRefundId ?? null,
            idempotencyKey: input.idempotencyKey ?? null,
          },
          metadata: { reason: 'refund_ceiling_exceeded' },
        });
        logAnomaly('refund_over_ceiling', anomaly.anomaly, { reservedCents, paymentCents });

        const record = existing && sameRefund
          ? await tx.squareRefund.update({
              where: { id: existing.id },
              data: {
                ...baseRecord,
                status: 'MANUAL_REVIEW',
                manualReview: true,
                note: 'over_refund_ceiling',
                updatedAt: new Date(),
              },
            })
          : await tx.squareRefund.create({
              data: {
                id: `sqrf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                paymentId: input.paymentId,
                ...recordTargets,
                squareRefundId: input.squareRefundId ?? null,
                idempotencyKey: input.idempotencyKey ?? null,
                amountCents,
                currency,
                reason: input.reason ?? null,
                status: 'MANUAL_REVIEW',
                squareStatus: squareStatus || 'PENDING',
                manualReview: true,
                note: 'over_refund_ceiling',
                updatedAt: new Date(),
              },
            });
        return {
          status: 'manual_review',
          recordId: record.id,
          squareRefundId: record.squareRefundId,
          amountCents: record.amountCents,
          cumulativeCents: priorCompletedCents,
          paymentId: input.paymentId,
          entitlementReversed: false,
          manualReview: true,
          invoiceId: record.invoiceId ?? null,
          bookingId: record.bookingId ?? null,
          offrampIntentId: record.offrampIntentId ?? null,
          reason: 'over_refund_ceiling',
        };
      }

      if (isFailed) {
        if (existing && sameRefund) {
          const updated = await tx.squareRefund.update({
            where: { id: existing.id },
            data: { ...baseRecord, status: 'FAILED', manualReview: false, note: 'square_refund_failed' },
          });
          return {
            status: 'failed',
            recordId: updated.id,
            squareRefundId: updated.squareRefundId,
            amountCents: updated.amountCents,
            cumulativeCents: priorCompletedCents,
            paymentId: input.paymentId,
            entitlementReversed: false,
            manualReview: false,
            invoiceId: updated.invoiceId ?? null,
            bookingId: updated.bookingId ?? null,
            offrampIntentId: updated.offrampIntentId ?? null,
            reason: 'square_refund_failed',
          };
        }
        const record = await tx.squareRefund.create({
          data: { id: newRefundId(), ...baseRecord, status: 'FAILED', manualReview: false, note: 'square_refund_failed' },
        });
        return {
          status: 'failed',
          recordId: record.id,
          squareRefundId: record.squareRefundId,
          amountCents: record.amountCents,
          cumulativeCents: priorCompletedCents,
          paymentId: input.paymentId,
          entitlementReversed: false,
          manualReview: false,
          invoiceId: record.invoiceId ?? null,
          bookingId: record.bookingId ?? null,
          offrampIntentId: record.offrampIntentId ?? null,
          reason: 'square_refund_failed',
        };
      }

      if (!isSettled) {
        // Request recorded, money not confirmed yet. Do not update the payment
        // balance or entitlements; a later refund.updated/completed event owns
        // the transition.
        if (existing && sameRefund) {
          const updated = await tx.squareRefund.update({
            where: { id: existing.id },
            data: { ...baseRecord, status: 'REQUESTED', manualReview: false, note: null },
          });
          return {
            status: 'pending',
            recordId: updated.id,
            squareRefundId: updated.squareRefundId,
            amountCents: updated.amountCents,
            cumulativeCents: priorCompletedCents,
            paymentId: input.paymentId,
            entitlementReversed: false,
            manualReview: false,
            invoiceId: updated.invoiceId ?? null,
            bookingId: updated.bookingId ?? null,
            offrampIntentId: updated.offrampIntentId ?? null,
            reason: null,
          };
        }
        const record = await tx.squareRefund.create({
          data: { id: newRefundId(), ...baseRecord, status: 'REQUESTED' },
        });
        return {
          status: 'pending',
          recordId: record.id,
          squareRefundId: record.squareRefundId,
          amountCents: record.amountCents,
          cumulativeCents: priorCompletedCents,
          paymentId: input.paymentId,
          entitlementReversed: false,
          manualReview: false,
          invoiceId: record.invoiceId ?? null,
          bookingId: record.bookingId ?? null,
          offrampIntentId: record.offrampIntentId ?? null,
          reason: null,
        };
      }

      if (isSettled && !target) {
        const externalId =
          input.squareRefundId ??
          input.idempotencyKey ??
          `${input.paymentId}:${amountCents}:no_target`;
        const anomaly = await recordSquareAnomalyInTx(tx, {
          type: 'REFUND_NO_ENTITLEMENT_TARGET',
          externalId,
          localEntityId: input.paymentId,
          severity: 'HIGH',
          payload: {
            paymentId: input.paymentId,
            amountCents,
            squareRefundId: input.squareRefundId ?? null,
            idempotencyKey: input.idempotencyKey ?? null,
            targetError,
          },
          metadata: { reason: targetError ?? 'no_entitlement_target' },
        });
        logAnomaly('refund_no_target', anomaly.anomaly, { amountCents });
      }

      const cumulativeCents = priorCompletedCents + amountCents;

      if (cumulativeCents < paymentCents) {
        // Partial refund: update the ledger only. The invoice/booking/escrow
        // remains active because the customer still holds it.
        const record = existing && sameRefund
          ? await tx.squareRefund.update({
              where: { id: existing.id },
              data: { ...baseRecord, status: 'PARTIAL', manualReview: false, note: null },
            })
          : await tx.squareRefund.create({
              data: { id: newRefundId(), ...baseRecord, status: 'PARTIAL' },
            });
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            refunded: false,
            refundAmount: cumulativeCents / 100,
            refundedAt: payment.refundedAt,
            gatewayResponse: {
              ...((payment.gatewayResponse as Record<string, unknown>) ?? {}),
              lastRefund: {
                recordId: record.id,
                squareRefundId: record.squareRefundId,
                amountCents: record.amountCents,
                status: record.status,
                at: new Date().toISOString(),
              },
            },
          },
        });
        return {
          status: 'partial',
          recordId: record.id,
          squareRefundId: record.squareRefundId,
          amountCents: record.amountCents,
          cumulativeCents,
          paymentId: input.paymentId,
          entitlementReversed: false,
          manualReview: false,
          invoiceId: record.invoiceId ?? null,
          bookingId: record.bookingId ?? null,
          offrampIntentId: record.offrampIntentId ?? null,
          reason: null,
        };
      }

      // Full refund: reverse the entitlement that matches the payment note.
      let manualReview = cumulativeCents > paymentCents;
      let applyReason: string | null = cumulativeCents > paymentCents ? 'over_refund' : null;
      let invoiceRefunded = false;
      let bookingRefunded = false;
      let escrowRefunded = false;
      let universalRefunded = false;
      let offrampIntentId: string | null = null;
      let offrampStatus: string | null = null;

      if (!target) {
        manualReview = true;
        applyReason = targetError ?? 'no_entitlement_target';
      } else if (target.invoiceId) {
        const invoiceResult = await applyInvoiceRefund(tx, {
          invoiceId: target.invoiceId,
          paymentId: input.paymentId,
          amountCents,
          reason: input.reason ?? null,
        });
        invoiceRefunded = invoiceResult.invoiceRefunded;
        offrampIntentId = invoiceResult.offrampIntentId ?? null;
        offrampStatus = invoiceResult.offrampStatus ?? null;
        if (invoiceResult.manualReview) {
          manualReview = true;
          applyReason = invoiceResult.reason ?? 'invoice_manual_review';
        }
      } else if (target.bookingId) {
        const bookingResult = await applyBookingRefund(tx, {
          bookingId: target.bookingId,
          paymentId: input.paymentId,
          amountCents,
          reason: input.reason ?? null,
        });
        bookingRefunded = bookingResult.bookingRefunded;
        if (bookingResult.manualReview) {
          manualReview = true;
          applyReason = bookingResult.reason ?? 'booking_manual_review';
        }
      } else if (target.escrowId) {
        const escrowResult = await applyAgentEscrowRefund(tx, {
          escrowId: target.escrowId,
          paymentId: input.paymentId,
          amountCents,
          reason: input.reason ?? null,
        });
        escrowRefunded = escrowResult.escrowRefunded;
        if (escrowResult.manualReview) {
          manualReview = true;
          applyReason = escrowResult.reason ?? 'escrow_manual_review';
        }
      } else if (target.universalEscrowRef) {
        const universalResult = await applyUniversalEscrowRefund(tx, {
          referenceId: target.universalEscrowRef,
          paymentId: input.paymentId,
          amountCents,
          reason: input.reason ?? null,
        });
        universalRefunded = universalResult.universalRefunded;
        if (universalResult.manualReview) {
          manualReview = true;
          applyReason = universalResult.reason ?? 'universal_escrow_manual_review';
        }
      } else {
        manualReview = true;
        applyReason = 'no_entitlement_target';
      }

      const entitlementReversed = invoiceRefunded || bookingRefunded || escrowRefunded || universalRefunded;
      const finalStatus = manualReview ? 'MANUAL_REVIEW' : 'COMPLETED';
      const record = existing && sameRefund
        ? await tx.squareRefund.update({
            where: { id: existing.id },
            data: {
              ...baseRecord,
              status: finalStatus,
              manualReview,
              offrampIntentId: offrampIntentId ?? existing.offrampIntentId ?? null,
              offrampStatus: offrampStatus ?? existing.offrampStatus ?? null,
              note: applyReason,
            },
          })
        : await tx.squareRefund.create({
            data: {
              id: newRefundId(),
              ...baseRecord,
              status: finalStatus,
              manualReview,
              offrampIntentId: offrampIntentId ?? null,
              offrampStatus: offrampStatus ?? null,
              note: applyReason,
            },
          });

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          refunded: true,
          refundAmount: cumulativeCents / 100,
          refundedAt: new Date(),
          gatewayResponse: {
            ...((payment.gatewayResponse as Record<string, unknown>) ?? {}),
            lastRefund: {
              recordId: record.id,
              squareRefundId: record.squareRefundId,
              amountCents: record.amountCents,
              status: record.status,
              manualReview,
              reason: applyReason,
              at: new Date().toISOString(),
            },
          },
        },
      });

      logger.info(
        `[SquareRefund] ${input.paymentId}: ${input.amountCents}c ${squareStatus} -> ${record.status} ` +
          `(cumulative ${cumulativeCents}/${paymentCents}, entitlementReversed=${entitlementReversed})`,
      );

      return {
        status: manualReview ? 'manual_review' : 'processed',
        recordId: record.id,
        squareRefundId: record.squareRefundId,
        amountCents: record.amountCents,
        cumulativeCents,
        paymentId: input.paymentId,
        entitlementReversed,
        manualReview,
        invoiceId: record.invoiceId ?? null,
        bookingId: record.bookingId ?? null,
        offrampIntentId: record.offrampIntentId ?? null,
        reason: applyReason,
      };
    });
  } catch (err: any) {
    logger.error(`[SquareRefund] Failed to process refund ${input.paymentId}: ${err?.message || err}`);
    return {
      status: 'failed',
      recordId: '',
      amountCents,
      cumulativeCents: 0,
      paymentId: input.paymentId,
      entitlementReversed: false,
      manualReview: true,
      reason: err?.message || 'refund_processing_failed',
    };
  }
}