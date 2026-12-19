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
import { bookingEscrowReference } from './booking-escrow.service';
import { canTransition, type EscrowStatus } from './booking-escrow.rules';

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
    }
  | { status: 'duplicate'; invoiceId: string }
  | { status: 'ignored'; invoiceId: string; reason: string };

export type SquareBookingSettlement =
  | { status: 'settled'; bookingId: string; amountCents: number; currency: 'USD' }
  | { status: 'duplicate'; bookingId: string }
  | { status: 'ignored'; bookingId: string; reason: string };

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
  notes?: string | null;
}): number {
  // The invoice create path stores tax/deposit totals in the notes metadata
  // envelope (`{ text, metadata: { grandTotal, ... } }`). Settlement must use
  // that grand total, not the pre-tax subtotal, or a taxed invoice is
  // undercharged and the off-ramp is short.
  const parsed = parseMetadata(invoice.notes);
  const metadata =
    parsed.metadata && typeof parsed.metadata === 'object'
      ? (parsed.metadata as Record<string, unknown>)
      : (parsed as Record<string, unknown>);
  const raw = metadata.grandTotal ?? invoice.subtotal;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.round(value * 100) : Math.round(Number(invoice.subtotal) * 100);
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
  const expectedCents = getInvoiceAmountDueCents(invoice);
  if (args.amountCents == null || args.amountCents !== expectedCents) {
    return { status: 'ignored', invoiceId: invoice.id, reason: 'amount_mismatch' };
  }

  const destination = destinationForBusiness({
    raastId: (invoice.business as any).raastId,
    iban: (invoice.business as any).iban,
    owner: invoice.business.owner,
    name: invoice.business.name,
    ownerName: [invoice.business.owner?.firstName, invoice.business.owner?.lastName].filter(Boolean).join(' '),
  });
  if (!destination) throw new Error(`No payout method found for invoice ${invoice.id}`);

  const grossUsd = args.amountCents / 100;
  const fee = await assessFeeSafe({
    businessId: invoice.businessId,
    sourceType: 'invoice',
    sourceId: invoice.id,
    chargeCents: args.amountCents,
  });
  const feeCents = fee?.feeCents ?? Math.round(grossUsd * 0.03 * 100);
  const feeUsd = feeCents / 100;
  const netUsdc = +(grossUsd - feeUsd).toFixed(2);
  const rate = Number(process.env.PLATFORM_FX_RATE_USD_PKR) || 280.0;
  const pkrAmount = Math.round(netUsdc * rate);

  const metadata = parseMetadata(invoice.notes);
  const updatedMetadata = {
    ...metadata,
    paidVia: 'SQUARE_CARD',
    squarePaymentId: args.paymentId,
    grossUsd,
    platformFeeUsd: feeUsd,
    netUsdc,
    rate,
    pkrAmount,
    // The operator alert is an external side effect after this transaction
    // commits. Keep the flag false until the caller has actually delivered it,
    // otherwise a failed send leaves the invoice marked dispatched and the
    // retry treats it as already alerted.
    lpDispatched: false,
    dispatchedAt: null,
  };

  try {
    return await prisma.$transaction(async (tx) => {
      const claimed = await tx.invoice.updateMany({
        where: {
          id: invoice.id,
          status: { notIn: ['PAID', 'paid', 'REFUNDED', 'refunded'] },
        },
        data: {
          status: 'PAID',
          paidAt: new Date(),
          notes: JSON.stringify(updatedMetadata),
        },
      });
      if (claimed.count !== 1) return { status: 'duplicate', invoiceId: invoice.id } as const;

      const offramp = await tx.offrampIntent.create({
        data: {
          customerWallet: args.clientId || 'square_international_payer',
          businessId: invoice.businessId,
          amountUsdc: netUsdc,
          minRatePkr: rate,
          quotePkr: pkrAmount,
          destinationType: destination.destination.length === 11 ? 'Raast' : 'bank',
          destinationRef: `${destination.bankName} / ${destination.destination}`,
          lockedTxHash: `square_${args.paymentId}`,
          idempotencyKey: `square_${args.paymentId}`,
          status: 'PENDING_OFFRAMP',
          metadata: {
            invoiceId: invoice.id,
            freelancerName: destination.ownerName,
            grossUsd,
            platformFeeUsd: feeUsd,
            netUsdc,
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
        netUsdc,
        pkrAmount,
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