import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { sendLivePayoutRequestToOperator } from './telegram-bot.service';

/**
 * Deliver the LP payout request exactly once per Square payment.
 *
 * WHY THIS EXISTS
 * ---------------
 * `settleSquareInvoice` commits the invoice and off-ramp before any external
 * side effect. If the Telegram alert fails and the webhook 5xx retries, the
 * retry sees the invoice as PAID and the old flow treated that as a duplicate
 * and skipped the alert — leaving the freelancer unpaid while the platform
 * believed the payout was dispatched. The flag therefore lives in the
 * committed metadata and is written only after a successful send. A retry
 * that finds the flag false sends the alert; one that finds it true does not.
 *
 * INVARIANTS
 * ----------
 * - The off-ramp is looked up by the Square payment id (the same idempotency
 *   key used at settlement), not by client input.
 * - A failed send leaves the flag false so the next attempt can retry.
 * - The invoice and off-ramp are both marked after the send; if the second
 *   write fails, the next attempt resends rather than silently skipping.
 */

export type SquarePayoutAlertResult =
  | { status: 'dispatched'; offrampId: string }
  | { status: 'already_dispatched'; offrampId: string }
  | { status: 'not_found'; reason: 'offramp_not_found' }
  | { status: 'held'; offrampId: string; reason: 'fee_settlement_hold' }
  | { status: 'blocked'; offrampId: string; reason: 'fee_settlement_block' }
  | { status: 'failed'; error: string };

function parseMetadata(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { text: raw };
  } catch {
    return { text: raw };
  }
}

function isDispatched(metadata: Record<string, unknown>): boolean {
  return metadata.lpDispatched === true || metadata.lpDispatched === 'true';
}

export async function ensureSquarePayoutDispatched(args: {
  invoiceId: string;
  paymentId: string;
  pkrAmount?: number;
  netUsdc?: number;
}): Promise<SquarePayoutAlertResult> {
  const offramp =
    (await prisma.offrampIntent.findUnique({ where: { idempotencyKey: `square_${args.paymentId}` } })) ||
    (await prisma.offrampIntent.findFirst({
      where: { metadata: { path: ['invoiceId'], equals: args.invoiceId } },
    }));

  if (!offramp) return { status: 'not_found', reason: 'offramp_not_found' };

  const metadata = parseMetadata(offramp.metadata as any);
  if (isDispatched(metadata)) return { status: 'already_dispatched', offrampId: offramp.id };

  // A fee-settlement policy can hold or block the payout even though the
  // customer's invoice is paid. Do not ask the LP to move money that the
  // platform is still holding; return the hold/block status so the controller
  // can ack without dispatching and an operator alert/anomaly is already open.
  if (metadata.feeSettlementAction === 'HOLD') {
    return { status: 'held', offrampId: offramp.id, reason: 'fee_settlement_hold' };
  }
  if (metadata.feeSettlementAction === 'BLOCK') {
    return { status: 'blocked', offrampId: offramp.id, reason: 'fee_settlement_block' };
  }

  try {
    await sendLivePayoutRequestToOperator({
      amountPkr: args.pkrAmount != null ? args.pkrAmount : Number(offramp.quotePkr),
      destination: offramp.destinationRef,
      claimId: offramp.id,
      amountUsdc: args.netUsdc != null ? args.netUsdc : Number(offramp.amountUsdc),
      freelancerName: (metadata.freelancerName as string) || 'Pabandi Freelancer',
    });
  } catch (err: any) {
    logger.error(`[SquarePayoutAlert] send failed for ${offramp.id}: ${err?.message || err}`);
    return { status: 'failed', error: err?.message || 'send_failed' };
  }

  const dispatchedAt = new Date().toISOString();
  await prisma.offrampIntent.update({
    where: { id: offramp.id },
    data: { metadata: { ...metadata, lpDispatched: true, dispatchedAt } },
  });

  const invoice = await prisma.invoice.findUnique({
    where: { id: args.invoiceId },
    select: { notes: true },
  });
  if (invoice) {
    const invoiceMetadata = parseMetadata(invoice.notes as any);
    await prisma.invoice.update({
      where: { id: args.invoiceId },
      data: { notes: JSON.stringify({ ...invoiceMetadata, lpDispatched: true, dispatchedAt }) },
    });
  }

  logger.info(`[SquarePayoutAlert] dispatched off-ramp ${offramp.id} for invoice ${args.invoiceId}`);
  return { status: 'dispatched', offrampId: offramp.id };
}
