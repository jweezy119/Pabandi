/**
 * Square settlement primitives used by both the hosted-checkout webhook and the
 * token-payment endpoint.
 *
 * WHY A SHARED HELPER
 * -------------------
 * The invoice/booking money path previously had two near-identical blocks (one
 * in the webhook, one in the token endpoint). That is how a status check or an
 * idempotency guard lands in one path and not the other. Both now call these
 * helpers, which enforce the same invariants:
 *   - amount/currency come from the Pabandi record, never the request body;
 *   - the invoice/booking transition and its offramp/escrow transition commit
 *     together;
 *   - a terminal/duplicate state is a no-op, not a second payout.
 *
 * The helper does not send the Telegram operator alert: that is an external
 * side effect after commit, so the caller emits it once the transaction has
 * settled.
 */
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { assessFeeSafe } from './fee-assessment.service';
import { createFallbackFeeAssessment } from './fee-assessment.service';
import { applyFeeSettlementPolicy } from './fee-settlement-policy.service';
import { recordSquareAnomalyInTx } from './square-anomaly.service';
import { bookingEscrowReference } from './booking-escrow.service';
import { canTransition, type EscrowStatus } from './booking-escrow.rules';
import { appendRepairAudit } from './repairAuditChain.service';
import {
  enqueueOutbox,
  anchorsEnabled,
  OUTBOX_EVENT_TYPES,
} from './outbox.service';

export type SquareInvoiceSettlement =
  | {
      status: 'settled';
      invoiceId: string;
      offrampIntentId: string;
      amountCents: number;
      currency: 'USD';
      feeCents: number;
      netUsdc: number;
      pkrAmount: number;
      feeRateSource?: string;
      feeSettlementAction?: 'PAY' | 'NET' | 'HOLD' | 'BLOCK';
      outstandingFeeCents?: number;
      payoutStatus?: string;
      payoutBlocked?: boolean;
    }
  | { status: 'duplicate'; invoiceId: string }
  | { status: 'ignored'; invoiceId: string; reason: string };

export type SquareBookingSettlement =
  | { status: 'settled'; bookingId: string; amountCents: number; currency: 'USD' }
  | { status: 'duplicate'; bookingId: string }
  | { status: 'ignored'; bookingId: string; reason: string };

export type SquareRepairOrderSettlement =
  | {
      status: 'settled';
      repairOrderId: string;
      stage: 'deposit' | 'balance';
      amountCents: number;
      currency: 'USD';
      nextStatus: string;
      finalPaid: boolean;
    }
  | { status: 'duplicate'; repairOrderId: string }
  | { status: 'ignored'; repairOrderId: string; reason: string };

export function getRepairOrderAmountDueCents(
  order: {
    totalAmount?: number | null;
    depositAmount?: number | null;
    depositPaid?: boolean | null;
    amountPaid?: number | null;
    finalPaid?: boolean | null;
  },
  stage: 'deposit' | 'balance',
): number {
  const total = Math.max(0, Number(order.totalAmount) || 0);
  const configuredDeposit = Number(order.depositAmount) || (total > 0 ? Math.max(25, +(total * 0.25).toFixed(2)) : 25);
  const paidSoFar = Math.max(0, Number(order.amountPaid) || (order.depositPaid ? configuredDeposit : 0));

  if (stage === 'balance') {
    if (order.finalPaid) return 0;
    const remaining = Math.max(0, +(total - paidSoFar).toFixed(2));
    return Math.round(remaining * 100);
  }

  // Deposit (or incremental deposit top-up after a Change Order)
  const deltaDeposit = +(configuredDeposit - paidSoFar).toFixed(2);
  if (deltaDeposit <= 0 && order.depositPaid) return 0;
  const due = deltaDeposit > 0 ? deltaDeposit : configuredDeposit;
  return Math.round(due * 100);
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

export function getInvoiceAmountDueCents(invoice: {
  subtotal: number;
  grandTotal?: number | null;
  taxAmount?: number | null;
  taxPercent?: number | null;
  depositAmount?: number | null;
  depositPercent?: number | null;
  notes?: string | null;
}): number | null {
  const totals = getInvoiceTotals(invoice);
  return totals.status === 'ok' ? totals.amountCents : null;
}

export type InvoiceTotals =
  | {
      status: 'ok';
      amountCents: number;
      source: 'column' | 'notes' | 'subtotal';
      grandTotal: number;
      taxAmount: number;
      taxPercent: number;
      depositAmount: number;
      depositPercent: number;
    }
  | {
      status: 'legacy_taxed_no_grand_total';
      subtotalCents: number;
      taxAmount: number;
      taxPercent: number;
      depositAmount: number;
      depositPercent: number;
    };

/**
 * Resolve the amount an invoice must collect.
 *
 * Dedicated columns are authoritative when present. The notes envelope is the
 * legacy representation and is read only for rows that predate the columns. A
 * legacy invoice that has tax or deposit but no grand total returns
 * `legacy_taxed_no_grand_total` and therefore `null`: the caller must create a
 * manual-review anomaly and must not fall back to the pre-tax subtotal.
 */
export function getInvoiceTotals(invoice: {
  subtotal: number;
  grandTotal?: number | null;
  taxAmount?: number | null;
  taxPercent?: number | null;
  depositAmount?: number | null;
  depositPercent?: number | null;
  notes?: string | null;
}): InvoiceTotals {
  const parsed = parseMetadata(invoice.notes);
  const metadata =
    parsed.metadata && typeof parsed.metadata === 'object'
      ? (parsed.metadata as Record<string, unknown>)
      : (parsed as Record<string, unknown>);

  const numberOrNull = (value: unknown): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };

  const columnGrand = numberOrNull(invoice.grandTotal);
  const notesGrand = numberOrNull(metadata.grandTotal);
  const grand = columnGrand ?? notesGrand;

  const taxAmount = numberOrNull(invoice.taxAmount) ?? numberOrNull(metadata.taxAmount) ?? 0;
  const taxPercent = numberOrNull(invoice.taxPercent) ?? numberOrNull(metadata.taxPercent) ?? 0;
  const depositAmount = numberOrNull(invoice.depositAmount) ?? numberOrNull(metadata.depositAmount) ?? 0;
  const depositPercent = numberOrNull(invoice.depositPercent) ?? numberOrNull(metadata.depositPercent) ?? 0;

  const subtotalCents = Math.round(Number(invoice.subtotal) * 100);
  const isLegacyTaxed = taxAmount > 0 || taxPercent > 0 || depositAmount > 0 || depositPercent > 0;

  if (grand != null) {
    return {
      status: 'ok',
      amountCents: Math.round(grand * 100),
      source: columnGrand != null ? 'column' : 'notes',
      grandTotal: grand,
      taxAmount,
      taxPercent,
      depositAmount,
      depositPercent,
    };
  }

  if (isLegacyTaxed) {
    return { status: 'legacy_taxed_no_grand_total', subtotalCents, taxAmount, taxPercent, depositAmount, depositPercent };
  }

  return {
    status: 'ok',
    amountCents: subtotalCents,
    source: 'subtotal',
    grandTotal: Number(invoice.subtotal),
    taxAmount,
    taxPercent,
    depositAmount,
    depositPercent,
  };
}

interface SettlementFeeResolution {
  feeCents: number;
  feeRateSource: string;
  assessmentId?: string;
  fallback: boolean;
}

/**
 * Resolve the platform fee for a settlement, with the documented 3% fallback.
 *
 * The normal assessment is authoritative and snapshotted. If it cannot be
 * written, we still charge the documented 3% but persist a fallback ledger row
 * and record a high/medium anomaly; the statement engine can true the fallback
 * up once the real rate is available. Never silently use a bare number.
 */
async function resolveSettlementFee(args: {
  businessId: string;
  sourceType: string;
  sourceId: string;
  chargeCents: number;
  currency: string;
}): Promise<SettlementFeeResolution> {
  const fee = await assessFeeSafe({
    businessId: args.businessId,
    sourceType: args.sourceType,
    sourceId: args.sourceId,
    chargeCents: args.chargeCents,
  });
  if (fee) {
    return {
      feeCents: fee.feeCents,
      feeRateSource: fee.feeRateSource,
      assessmentId: fee.assessmentId,
      fallback: false,
    };
  }

  const fallbackId = await createFallbackFeeAssessment({
    businessId: args.businessId,
    sourceType: args.sourceType,
    sourceId: args.sourceId,
    chargeCents: args.chargeCents,
    currency: args.currency,
  });
  return {
    feeCents: Math.round((args.chargeCents / 100) * 0.03 * 100),
    feeRateSource: 'FALLBACK_3PCT',
    assessmentId: fallbackId ?? undefined,
    fallback: true,
  };
}

function destinationForBusiness(business: {
  raastId?: string | null;
  iban?: string | null;
  owner?: { phone?: string | null } | null;
  name?: string | null;
  ownerName?: string | null;
}) {
  const destination = business.raastId || business.iban || business.owner?.phone || null;
  if (!destination) return null;
  const bankName = business.raastId ? 'Raast ID' : business.iban ? 'Bank IBAN' : 'Raast (Mobile)';
  const ownerName = [business.ownerName, business.name].filter(Boolean).join(' ').trim();
  return { destination, bankName, ownerName: ownerName || 'Pabandi Freelancer' };
}

/**
 * Settle an invoice from a completed Square payment.
 *
 * The invoice amount and currency are authoritative. The offramp intent and
 * the PAID transition commit in one transaction; if either fails, neither is
 * visible and Square's retry can run the settlement again safely.
 */
export async function settleSquareInvoice(args: {
  invoiceId: string;
  paymentId: string;
  amountCents: number | null;
  currency: string | null;
  clientId: string | null;
  source: string;
}): Promise<SquareInvoiceSettlement> {
  const invoice = await prisma.invoice.findUnique({
    where: { id: args.invoiceId },
    include: { business: { include: { owner: true } } },
  });
  if (!invoice) return { status: 'ignored', invoiceId: args.invoiceId, reason: 'invoice_not_found' };
  if (['PAID', 'paid', 'REFUNDED', 'refunded'].includes(invoice.status)) {
    return { status: 'duplicate', invoiceId: invoice.id };
  }
  if ((args.currency || 'USD').toUpperCase() !== 'USD') {
    return { status: 'ignored', invoiceId: invoice.id, reason: 'currency_not_supported' };
  }
  const totals = getInvoiceTotals(invoice);
  if (totals.status === 'legacy_taxed_no_grand_total') {
    return {
      status: 'ignored',
      invoiceId: invoice.id,
      reason: 'legacy_taxed_invoice_no_grand_total',
    };
  }
  const expectedCents = totals.amountCents;
  if (args.amountCents == null || args.amountCents !== expectedCents) {
    return { status: 'ignored', invoiceId: invoice.id, reason: 'amount_mismatch' };
  }

  const grossUsd = args.amountCents / 100;
  const feeResolution = await resolveSettlementFee({
    businessId: invoice.businessId,
    sourceType: 'invoice',
    sourceId: invoice.id,
    chargeCents: args.amountCents,
    currency: 'USD',
  });
  const feeCents = feeResolution.feeCents;
  const feeRateSource = feeResolution.feeRateSource;
  const feeUsd = feeCents / 100;
  const netUsdc = +(grossUsd - feeUsd).toFixed(2);
  const rate = Number(process.env.PLATFORM_FX_RATE_USD_PKR) || 280.0;

  const metadata = parseMetadata(invoice.notes);
  const updatedMetadata = {
    ...metadata,
    paidVia: 'SQUARE_CARD',
    squarePaymentId: args.paymentId,
    grossUsd,
    platformFeeUsd: feeUsd,
    feeRateSource,
    netUsdc,
    rate,
    pkrAmount: 0,
    feeSettlementAction: 'PENDING',
    outstandingFeeCents: 0,
    feeSettlementPolicyId: null,
    // The operator alert is an external side effect after this transaction
    // commits. Keep the flag false until the caller has actually delivered it,
    // otherwise a failed send leaves the invoice marked dispatched and the
    // retry treats it as already alerted.
    lpDispatched: false,
    dispatchedAt: null,
  };

  // Re-verify the payout destination at settlement time, not just when the
  // checkout link was created. A missing/removed payout method is a persistent
  // business state: the customer's money is collected, so the invoice is paid,
  // but the payout is blocked and a high-severity anomaly/manual-review outbox
  // row is committed. Never throw/500 here: Square would retry forever and the
  // operator would never see the actionable state.
  const destination = destinationForBusiness({
    raastId: (invoice.business as any).raastId,
    iban: (invoice.business as any).iban,
    owner: invoice.business.owner,
    name: invoice.business.name,
    ownerName: [invoice.business.owner?.firstName, invoice.business.owner?.lastName].filter(Boolean).join(' '),
  });
  if (!destination) {
    return await prisma.$transaction(async (tx) => {
      await recordSquareAnomalyInTx(tx, {
        type: 'PAYOUT_METHOD_NOT_READY',
        externalId: `payout:${invoice.id}`,
        localEntityId: invoice.id,
        severity: 'HIGH',
        payload: {
          invoiceId: invoice.id,
          businessId: invoice.businessId,
          chargeCents: args.amountCents,
          feeCents,
          reason: 'no_payout_method_at_settlement',
        },
        metadata: { feeRateSource, source: 'square-webhook' },
      });
      const claimed = await tx.invoice.updateMany({
        where: { id: invoice.id, status: { notIn: ['PAID', 'paid', 'REFUNDED', 'refunded'] } },
        data: {
          status: 'PAID',
          paidAt: new Date(),
          notes: JSON.stringify({
            ...updatedMetadata,
            payoutBlocked: true,
            payoutBlockReason: 'NO_PAYOUT_METHOD',
            pkrAmount: 0,
            feeSettlementAction: 'BLOCK',
            payoutStatus: 'BLOCKED',
          }),
        },
      });
      if (claimed.count !== 1) return { status: 'duplicate', invoiceId: invoice.id } as const;
      return {
        status: 'settled',
        invoiceId: invoice.id,
        offrampIntentId: '',
        amountCents: args.amountCents!,
        currency: 'USD',
        feeCents,
        netUsdc,
        pkrAmount: 0,
        feeSettlementAction: 'BLOCK',
        outstandingFeeCents: 0,
        payoutStatus: 'BLOCKED',
        payoutBlocked: true,
      } as const;
    });
  }

  try {
    return await prisma.$transaction(async (tx) => {
      if (feeResolution.fallback) {
        await recordSquareAnomalyInTx(tx, {
          type: 'FEE_RATE_FALLBACK',
          externalId: `fee:invoice:${invoice.id}`,
          localEntityId: invoice.id,
          severity: 'MEDIUM',
          payload: {
            invoiceId: invoice.id,
            businessId: invoice.businessId,
            chargeCents: args.amountCents,
            feeCents,
            fallbackAssessmentId: feeResolution.assessmentId ?? null,
          },
          metadata: { feeRateSource: 'FALLBACK_3PCT', reason: 'assessment_unavailable' },
        });
      }

      const policy = await applyFeeSettlementPolicy({
        businessId: invoice.businessId,
        currency: 'USD',
        candidateAmountCents: Math.round(netUsdc * 100),
        excludeFeeAssessmentId: feeResolution.assessmentId,
      });
      const payoutUsdc = policy.action === 'NET' ? +(policy.netAmountCents / 100).toFixed(2) : netUsdc;
      const payoutStatus =
        policy.action === 'HOLD' ? 'HELD' : policy.action === 'BLOCK' ? 'BLOCKED' : 'PENDING_OFFRAMP';
      const pkrAmount = Math.round(payoutUsdc * rate);

      if (!policy.allowed) {
        // The invoice is still paid: the customer's money is collected. What
        // the policy gates is the payout, so the off-ramp is created in HELD
        // (outstanding fees will be released when the bill clears) or BLOCKED
        // (no dispatch until an operator clears it). Never leave the invoice
        // unpaid and the customer's money stuck without a paid invoice record.
        await recordSquareAnomalyInTx(tx, {
          type: policy.action === 'BLOCK' ? 'FEE_SETTLEMENT_BLOCK' : 'FEE_SETTLEMENT_HOLD',
          externalId: `fee:${invoice.businessId}:${invoice.id}`,
          localEntityId: invoice.id,
          severity: 'HIGH',
          payload: {
            invoiceId: invoice.id,
            businessId: invoice.businessId,
            candidateCents: Math.round(netUsdc * 100),
            outstandingCents: policy.outstandingCents,
            thresholdCents: policy.thresholdCents,
            action: policy.action,
            policyId: policy.policyId,
          },
          metadata: { reason: policy.reason ?? 'fee_settlement_held', feeRateSource, payoutStatus },
        });
      }
      const finalMetadata = {
        ...updatedMetadata,
        netUsdc: payoutUsdc,
        pkrAmount,
        feeSettlementAction: policy.action,
        outstandingFeeCents: policy.outstandingCents,
        feeSettlementPolicyId: policy.policyId,
      };

      const claimed = await tx.invoice.updateMany({
        where: {
          id: invoice.id,
          status: { notIn: ['PAID', 'paid', 'REFUNDED', 'refunded'] },
        },
        data: {
          status: 'PAID',
          paidAt: new Date(),
          notes: JSON.stringify(finalMetadata),
        },
      });
      if (claimed.count !== 1) return { status: 'duplicate', invoiceId: invoice.id } as const;

      const offramp = await tx.offrampIntent.create({
        data: {
          customerWallet: args.clientId || 'square_international_payer',
          businessId: invoice.businessId,
          amountUsdc: payoutUsdc,
          minRatePkr: rate,
          quotePkr: pkrAmount,
          destinationType: destination.destination.length === 11 ? 'Raast' : 'bank',
          destinationRef: `${destination.bankName} / ${destination.destination}`,
          lockedTxHash: `square_${args.paymentId}`,
          idempotencyKey: `square_${args.paymentId}`,
          status: payoutStatus,
          metadata: {
            invoiceId: invoice.id,
            freelancerName: destination.ownerName,
            grossUsd,
            platformFeeUsd: feeUsd,
            feeRateSource,
            netUsdc: payoutUsdc,
            feeSettlementAction: policy.action,
            payoutStatus,
            outstandingFeeCents: policy.outstandingCents,
            feeSettlementPolicyId: policy.policyId,
            paidVia: 'SQUARE_CARD',
            source: args.source,
            lpDispatched: false,
            dispatchedAt: null,
          },
        },
      });

      return {
        status: 'settled',
        invoiceId: invoice.id,
        offrampIntentId: offramp.id,
        amountCents: args.amountCents!,
        currency: 'USD',
        feeCents,
        netUsdc: payoutUsdc,
        pkrAmount,
        feeRateSource,
        feeSettlementAction: policy.action,
        outstandingFeeCents: policy.outstandingCents,
        payoutStatus,
      } as const;
    });
  } catch (err: any) {
    // A unique violation on the offramp means another request already settled
    // this payment; treat it as a duplicate rather than a 500 retry loop.
    if (err?.code === 'P2002') return { status: 'duplicate', invoiceId: invoice.id };
    throw err;
  }
}

/**
 * Mark a booking deposit funded. The booking and its UniversalEscrow transition
 * commit together; a refund/terminal escrow is never overwritten by a late or
 * duplicate payment event.
 */
export async function settleSquareBooking(args: {
  bookingId: string;
  paymentId: string;
  amountCents: number | null;
  currency: string | null;
  source: string;
}): Promise<SquareBookingSettlement> {
  const booking = await prisma.booking.findUnique({ where: { id: args.bookingId } });
  if (!booking) return { status: 'ignored', bookingId: args.bookingId, reason: 'booking_not_found' };
  if ((args.currency || 'USD').toUpperCase() !== 'USD') {
    return { status: 'ignored', bookingId: booking.id, reason: 'currency_not_supported' };
  }
  const expectedCents = Math.round(((booking.depositAmount || 0) + (booking.travelFee || 0)) * 100);
  if (args.amountCents == null || args.amountCents !== expectedCents) {
    return { status: 'ignored', bookingId: booking.id, reason: 'amount_mismatch' };
  }
  if (['cancelled', 'refunded', 'no_show'].includes(booking.status)) {
    return { status: 'ignored', bookingId: booking.id, reason: 'booking_not_active' };
  }

  const referenceId = bookingEscrowReference(booking.id);
  const result = await prisma.$transaction(async (tx) => {
    const escrow = await tx.universalEscrow.findUnique({
      where: { referenceId },
      select: { status: true },
    });
    if (!escrow) throw new Error(`Booking escrow missing for ${booking.id}`);

    if (escrow.status === 'refunded') return { status: 'ignored', bookingId: booking.id, reason: 'escrow_refunded' } as const;
    if (escrow.status === 'conditions_met' || escrow.status === 'released') {
      return { status: 'ignored', bookingId: booking.id, reason: `escrow_${escrow.status}` } as const;
    }

    const bookingAlreadyFunded = booking.depositStatus === 'funded';
    if (escrow.status === 'funded') {
      if (bookingAlreadyFunded) return { status: 'duplicate', bookingId: booking.id } as const;
      // Escrow was funded by a concurrent delivery; just finish the booking row.
      const bk = await tx.booking.updateMany({
        where: {
          id: booking.id,
          depositStatus: { notIn: ['funded', 'refunded'] },
          status: { notIn: ['cancelled', 'refunded', 'no_show'] },
        },
        data: {
          depositStatus: 'funded',
          paidVia: 'square',
          depositPaid: true,
          ...(booking.status === 'pending' ? { status: 'confirmed' } : {}),
        },
      });
      if (bk.count !== 1) throw new Error(`Concurrent booking deposit transition for ${booking.id}`);
      return { status: 'settled', bookingId: booking.id, amountCents: args.amountCents!, currency: 'USD' } as const;
    }

    if (escrow.status !== 'draft') return { status: 'ignored', bookingId: booking.id, reason: `escrow_${escrow.status}` } as const;
    if (!canTransition('draft' as EscrowStatus, 'funded' as EscrowStatus)) {
      throw new Error(`Invalid booking escrow transition for ${booking.id}`);
    }

    const esc = await tx.universalEscrow.updateMany({
      where: { referenceId, status: 'draft' },
      data: { status: 'funded' },
    });
    if (esc.count !== 1) throw new Error(`Concurrent booking escrow transition for ${booking.id}`);

    const bk = await tx.booking.updateMany({
      where: {
        id: booking.id,
        depositStatus: { notIn: ['funded', 'refunded'] },
        status: { notIn: ['cancelled', 'refunded', 'no_show'] },
      },
      data: {
        depositStatus: 'funded',
        paidVia: 'square',
        depositPaid: true,
        ...(booking.status === 'pending' ? { status: 'confirmed' } : {}),
      },
    });
    if (bk.count !== 1) throw new Error(`Concurrent booking deposit transition for ${booking.id}`);

    return { status: 'settled', bookingId: booking.id, amountCents: args.amountCents!, currency: 'USD' } as const;
  });

  if (result.status === 'settled') {
    try {
      await assessFeeSafe({
        businessId: booking.businessId,
        sourceType: 'booking_deposit',
        sourceId: booking.id,
        chargeCents: expectedCents,
      });
    } catch (feeErr) {
      // The deposit is settled; the fee is an accrual and can be retried. Do
      // not fail a funded booking because a fee row failed.
      logger.error(`[SquareSettlement] Booking fee assessment failed for ${booking.id}:`, feeErr);
    }
  }

  return result;
}

/**
 * Settle a US Auto Repair Order deposit or final pickup balance via Square.
 * Locks the upfront deposit into UniversalEscrow (`repair_order_<id>`) and moves
 * NEEDS_APPROVAL -> IN_PROGRESS; on final pickup balance (`stage === 'balance'`),
 * releases the UniversalEscrow and records `finalPaid = true`.
 */
export async function settleSquareRepairOrder(args: {
  repairOrderId: string;
  stage: 'deposit' | 'balance';
  paymentId: string;
  amountCents: number | null;
  currency: string | null;
  source: string;
}): Promise<SquareRepairOrderSettlement> {
  const order = await prisma.repairOrder.findUnique({ where: { id: args.repairOrderId } });
  if (!order) {
    return { status: 'ignored', repairOrderId: args.repairOrderId, reason: 'repair_order_not_found' };
  }
  if ((args.currency || 'USD').toUpperCase() !== 'USD') {
    return { status: 'ignored', repairOrderId: order.id, reason: 'currency_not_supported' };
  }
  if (order.status === 'PENDING_MANUAL_REVIEW') {
    return { status: 'ignored', repairOrderId: order.id, reason: 'pending_manual_review' };
  }

  const existingLog = Array.isArray(order.auditLog) ? (order.auditLog as Array<Record<string, unknown>>) : [];
  if (existingLog.some((entry) => entry && entry.paymentId === args.paymentId)) {
    return { status: 'duplicate', repairOrderId: order.id };
  }

  const expectedCents = getRepairOrderAmountDueCents(order, args.stage);
  if (expectedCents <= 0) {
    return { status: 'duplicate', repairOrderId: order.id };
  }
  if (args.amountCents == null || args.amountCents !== expectedCents) {
    return { status: 'ignored', repairOrderId: order.id, reason: 'amount_mismatch' };
  }

  const escrowRef = `repair_order_${order.id}`;
  const paidUsd = +(expectedCents / 100).toFixed(2);

  const outcome = await prisma.$transaction(async (tx) => {
    // Serialize per repair order. Without this, two concurrent settlements
    // could both read sequence N and fork the audit chain. The unique
    // (repairOrderId, sequence) constraint is the backstop, not the mechanism.
    await tx.$queryRaw`SELECT id FROM "RepairOrder" WHERE id = ${order.id} FOR UPDATE`;

    const fresh = await tx.repairOrder.findUnique({ where: { id: order.id } });
    if (!fresh) {
      return { status: 'ignored', repairOrderId: order.id, reason: 'repair_order_not_found' } as const;
    }
    const freshLog = Array.isArray(fresh.auditLog) ? (fresh.auditLog as Array<Record<string, unknown>>) : [];
    if (freshLog.some((entry) => entry && entry.paymentId === args.paymentId)) {
      return { status: 'duplicate', repairOrderId: order.id } as const;
    }

    const prevPaid = Math.max(
      0,
      Number(fresh.amountPaid) || (fresh.depositPaid ? Number(fresh.depositAmount) || 0 : 0),
    );
    const nextAmountPaid = +(prevPaid + paidUsd).toFixed(2);
    const totalUsd = Math.max(0, Number(fresh.totalAmount) || nextAmountPaid);
    const isFinalSettled = args.stage === 'balance' || (fresh.status === 'READY' && nextAmountPaid >= totalUsd - 0.01);
    const nextStatus =
      args.stage === 'deposit' && ['CHECKED_IN', 'INSPECTING', 'NEEDS_APPROVAL'].includes(fresh.status)
        ? 'IN_PROGRESS'
        : fresh.status;

    const now = new Date();
    await tx.universalEscrow.upsert({
      where: { referenceId: escrowRef },
      create: {
        referenceId: escrowRef,
        template: 'auto_repair',
        parties: [
          { role: 'buyer', name: fresh.clientName || 'Vehicle Owner', phone: fresh.clientPhone || null },
          { role: 'seller', partyId: fresh.businessId },
        ] as any,
        amount: totalUsd > 0 ? totalUsd : paidUsd,
        currency: 'USD',
        conditions: {
          repairOrderId: fresh.id,
          fairPriceVerified: fresh.fairPriceVerified,
          requiresVisionProof: true,
        } as any,
        status: isFinalSettled ? 'released' : 'funded',
        rail: 'square',
        receiptRef: args.paymentId,
        settledAt: isFinalSettled ? now : null,
        metadata: {
          repairOrderId: fresh.id,
          businessId: fresh.businessId,
          amountPaidUsd: nextAmountPaid,
          lastSquarePaymentId: args.paymentId,
          lastStage: args.stage,
          source: args.source,
        } as any,
      },
      update: {
        amount: totalUsd > 0 ? totalUsd : nextAmountPaid,
        status: isFinalSettled ? 'released' : 'funded',
        rail: 'square',
        receiptRef: args.paymentId,
        ...(isFinalSettled ? { settledAt: now } : {}),
        metadata: {
          repairOrderId: fresh.id,
          businessId: fresh.businessId,
          amountPaidUsd: nextAmountPaid,
          lastSquarePaymentId: args.paymentId,
          lastStage: args.stage,
          source: args.source,
        } as any,
      },
    });

    const nextLog = [
      ...freshLog,
      {
        action: isFinalSettled ? 'REPAIR_FINAL_BALANCE_SETTLED' : 'REPAIR_DEPOSIT_FUNDED',
        at: now.toISOString(),
        stage: args.stage,
        paymentId: args.paymentId,
        amountUsd: paidUsd,
        cumulativePaidUsd: nextAmountPaid,
        escrowReference: escrowRef,
        escrowStatus: isFinalSettled ? 'released' : 'funded',
        source: args.source,
      },
    ];

    await tx.repairOrder.update({
      where: { id: fresh.id },
      data: {
        depositPaid: true,
        amountPaid: nextAmountPaid,
        finalPaid: isFinalSettled,
        ...(isFinalSettled ? { pickedUpAt: now } : {}),
        status: nextStatus as any,
        auditLog: nextLog as any,
      },
    });

    // Audit chain and outbox commit with the state change. If this transaction
    // rolls back, neither the entry nor the anchor intent survives — there is
    // never an anchor for a settlement that did not happen.
    const audit = await appendRepairAudit({
      tx,
      repairOrderId: fresh.id,
      action: isFinalSettled ? 'REPAIR_FINAL_BALANCE_SETTLED' : 'REPAIR_DEPOSIT_FUNDED',
      payload: {
        stage: args.stage,
        paymentId: args.paymentId,
        amountUsd: paidUsd,
        cumulativePaidUsd: nextAmountPaid,
        escrowReference: escrowRef,
        escrowStatus: isFinalSettled ? 'released' : 'funded',
        source: args.source,
        orderStatus: nextStatus,
      },
      actorType: 'system',
    });

    // Square money is fiat. Anchor a proof hash on Arweave only: this order must
    // never be represented as a Solana USDC escrow deposit.
    await enqueueOutbox({
      tx,
      eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
      aggregateType: 'RepairOrder',
      aggregateId: fresh.id,
      payload: {
        repairOrderId: fresh.id,
        stage: args.stage,
        paymentId: args.paymentId,
        amountUsd: paidUsd,
        finalPaid: isFinalSettled,
        orderStatus: nextStatus,
        auditSequence: audit.sequence,
        auditEntryHash: audit.entryHash,
        rail: 'square_fiat',
        escrowPda: null,
      },
      anchorEnabled: anchorsEnabled().arweave,
    });

    return {
      status: 'settled' as const,
      repairOrderId: fresh.id,
      stage: args.stage,
      amountCents: expectedCents,
      currency: 'USD' as const,
      nextStatus,
      finalPaid: isFinalSettled,
    };
  });

  if (outcome.status === 'settled') {
    try {
      await assessFeeSafe({
        businessId: order.businessId,
        sourceType: 'booking_deposit',
        sourceId: `${order.id}:${args.stage}`,
        chargeCents: expectedCents,
      });
    } catch (feeErr) {
      logger.error(`[SquareSettlement] RepairOrder fee assessment failed for ${order.id}:`, feeErr);
    }
  }

  return outcome;
}

export type SquareSalonAppointmentSettlement =
  | {
      status: 'settled';
      appointmentId: string;
      amountCents: number;
      currency: 'USD';
      nextStatus: string;
      paymentId: string;
    }
  | { status: 'duplicate'; appointmentId: string }
  | { status: 'ignored'; appointmentId: string; reason: string };

/**
 * Atomically settle a US Salon & Beauty Protected Deposit paid via Square
 * (Web Payments SDK token or Square hosted checkout webhook).
 *
 * Invariants:
 *  - Idempotent on paymentId / eventId / already-confirmed deposit.
 *  - Never double-confirms, double-locks, or double-audits on webhook retries.
 *  - Verifies USD amount in cents against the appointment's deposit_amount;
 *    mismatches are logged as Square anomalies for manual review without auto-confirming.
 *  - Never blocks on or invokes Solana/Arweave anchors.
 */
export async function settleSquareSalonAppointment(args: {
  appointmentId: string;
  paymentId: string;
  eventId?: string | null;
  orderId?: string | null;
  receiptUrl?: string | null;
  amountCents: number | null;
  currency: string | null;
  source: 'square-webhook' | 'square-token';
}): Promise<SquareSalonAppointmentSettlement> {
  if (args.currency && args.currency.toUpperCase() !== 'USD') {
    return { status: 'ignored', appointmentId: args.appointmentId, reason: `unsupported currency ${args.currency}` };
  }

  const record = await prisma.crmCustomRecord.findUnique({
    where: { id: args.appointmentId },
    include: { object: true },
  });
  if (!record || record.object?.pluralName !== 'Appointments') {
    return { status: 'ignored', appointmentId: args.appointmentId, reason: 'appointment_not_found' };
  }

  const outcome = await prisma.$transaction(async (tx) => {
    const fresh = await tx.crmCustomRecord.findUnique({ where: { id: record.id } });
    if (!fresh) return { status: 'ignored' as const, appointmentId: record.id, reason: 'appointment_not_found' };

    const data = ((fresh.data && typeof fresh.data === 'object' ? fresh.data : {}) as Record<string, any>);

    // Idempotency guard: replay of same Square paymentId/eventId or already confirmed
    if (
      (data.square_payment_id && data.square_payment_id === args.paymentId) ||
      (args.eventId && data.square_event_id && data.square_event_id === args.eventId) ||
      (data.deposit_status === 'CONFIRMED' && data.deposit_paid === true && data.square_payment_id)
    ) {
      return { status: 'duplicate' as const, appointmentId: fresh.id };
    }

    const currentStatus = String(data.status ?? '');
    if (['Cancelled', 'No-Show', 'Completed'].includes(currentStatus)) {
      await recordSquareAnomalyInTx(tx, {
        type: 'SALON_DEPOSIT_TERMINAL_APPOINTMENT',
        externalId: args.paymentId,
        localEntityId: fresh.id,
        severity: 'HIGH',
        payload: { appointmentId: fresh.id, currentStatus, paymentId: args.paymentId, amountCents: args.amountCents },
        metadata: { source: args.source },
      });
      return { status: 'ignored' as const, appointmentId: fresh.id, reason: `terminal_status:${currentStatus}` };
    }

    const expectedCents = Math.round(Math.max(0, Number(data.deposit_amount ?? 0)) * 100);
    if (expectedCents <= 0) {
      return { status: 'ignored' as const, appointmentId: fresh.id, reason: 'no_deposit_configured' };
    }

    if (args.amountCents !== null && Math.abs(args.amountCents - expectedCents) > 1) {
      await recordSquareAnomalyInTx(tx, {
        type: 'SALON_DEPOSIT_AMOUNT_MISMATCH',
        externalId: args.paymentId,
        localEntityId: fresh.id,
        severity: 'HIGH',
        payload: { expectedCents, receivedCents: args.amountCents, paymentId: args.paymentId },
        metadata: { source: args.source },
      });
      return {
        status: 'ignored' as const,
        appointmentId: fresh.id,
        reason: `amount_mismatch:expected_${expectedCents}_got_${args.amountCents}`,
      };
    }

    const nowIso = new Date().toISOString();
    const nextStatus = ['Deposit Pending', 'Inquiry', ''].includes(currentStatus) ? 'Confirmed' : currentStatus;
    const prevLog = Array.isArray(data.audit_log) ? data.audit_log : [];

    const nextData: Record<string, any> = {
      ...data,
      status: nextStatus,
      currency: 'USD',
      deposit_status: 'CONFIRMED',
      deposit_paid: true,
      deposit_confirmed_at: nowIso,
      deposit_source: 'square_card',
      payment_mode: 'Square',
      slot_locked: true,
      square_payment_id: args.paymentId,
      square_order_id: args.orderId ?? data.square_order_id ?? null,
      square_event_id: args.eventId ?? data.square_event_id ?? null,
      square_receipt_url: args.receiptUrl ?? data.square_receipt_url ?? null,
      audit_log: [
        ...prevLog,
        {
          at: nowIso,
          action: 'square_deposit_settled',
          source: args.source,
          paymentId: args.paymentId,
          eventId: args.eventId ?? null,
          amountCents: args.amountCents ?? expectedCents,
          currency: 'USD',
          previousStatus: currentStatus,
          nextStatus,
        },
      ],
    };

    await tx.crmCustomRecord.update({
      where: { id: fresh.id },
      data: { data: nextData },
    });

    return {
      status: 'settled' as const,
      appointmentId: fresh.id,
      amountCents: expectedCents,
      currency: 'USD' as const,
      nextStatus,
      paymentId: args.paymentId,
    };
  });

  // Fail-open off-chain TrustEvent write (never blocks Square settlement)
  if (outcome.status === 'settled' && prisma.trustEvent?.upsert) {
    try {
      const businessId = record.businessId || record.serviceBusinessId;
      let passportId: string | null = null;
      if (businessId && prisma.business?.findUnique && prisma.trustPassport?.findUnique) {
        const biz = await prisma.business.findUnique({ where: { id: businessId }, select: { ownerId: true } }).catch(() => null);
        if (biz?.ownerId) {
          const tp = await prisma.trustPassport.findUnique({ where: { userId: biz.ownerId }, select: { id: true } }).catch(() => null);
          passportId = tp?.id ?? null;
        }
      }
      await prisma.trustEvent.upsert({
        where: { eventType_referenceId: { eventType: 'SALON_DEPOSIT_CONFIRMED', referenceId: `salon_deposit_${record.id}` } },
        create: {
          eventType: 'SALON_DEPOSIT_CONFIRMED',
          referenceId: `salon_deposit_${record.id}`,
          passportId,
          amount: outcome.amountCents / 100,
          metadata: { businessId, appointmentId: record.id, paymentId: args.paymentId, rail: 'square_usd' },
        },
        update: {},
      });
    } catch {
      // Fail open
    }
  }

  return outcome;
}