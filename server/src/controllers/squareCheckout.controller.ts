import { Request, Response, NextFunction } from 'express';
import { Prisma, UserRole } from '@prisma/client';
import { squareService } from '../services/squareCheckout.service';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { reconcileIncomingPayment } from '../services/auto-reconciliation.service';
import { universalEscrowService } from '../services/universal-escrow.service';
import {
  parseInvoiceNote,
  parseBookingNote,
  parseAgentEscrowNote,
  parseUniversalEscrowNote,
  parseRepairOrderNote,
  parseSalonAppointmentNote,
  invoiceNote,
  bookingNote,
  agentEscrowNote,
  universalEscrowNote,
  repairOrderNote,
  salonAppointmentNote,
} from '../services/square-connection.service';
import {
  settleSquareInvoice,
  settleSquareBooking,
  settleSquareRepairOrder,
  settleSquareSalonAppointment,
  getRepairOrderAmountDueCents,
  getInvoiceTotals,
} from '../services/squareSettlement';
import { processSquareRefund } from '../services/squareRefund.service';
import { ensureSquarePayoutDispatched } from '../services/square-payout-alert.service';
import { handleFeeInvoiceEvent } from '../services/fee-statement.service';
import { processSquareDispute } from '../services/square-dispute.service';
import { recordSquareAnomaly } from '../services/square-anomaly.service';

// Merchant fee statements are a separate money direction (the freelancer pays
// the platform), not a customer payment. The statement engine in
// fee-statement.service handles invoice.payment_made/failed/updated/canceled and
// writes the anomaly/outbox rows; this controller only dispatches the webhook.


type SquareCheckoutTarget = {
  kind: 'invoice' | 'booking' | 'agentEscrow' | 'universalEscrow' | 'repairOrder' | 'salonAppointment';
  referenceId: string;
  amountCents: number;
  currency: string;
  note: string;
  hasPayoutMethod: boolean;
  /** Set for persistent business-state rejections (e.g. legacy taxed invoice). */
  error?: string;
};

function businessHasPayoutMethod(business: any): boolean {
  const owner = business?.owner;
  return Boolean(
    business?.raastId ||
      business?.iban ||
      owner?.phone ||
      (owner?.payoutMethod && owner?.payoutAccountRef && owner?.isPayoutVerified),
  );
}

function userHasPayoutMethod(user: any): boolean {
  return Boolean(user?.payoutMethod && user?.payoutAccountRef && user?.isPayoutVerified);
}

/**
 * Resolve the money target from the checkout request. The amount and currency
 * are read from the Pabandi record; a client-supplied amount can never retarget
 * a link to a different charge. The canonical note is used so the webhook can
 * re-identify the target even if the client mutates its copy of the note.
 */
async function resolveSquareCheckoutTarget(args: {
  invoiceId?: string;
  referenceId?: string;
  note?: string;
}): Promise<SquareCheckoutTarget | null> {
  const invoiceRef =
    parseInvoiceNote(args.note) || parseInvoiceNote(args.referenceId) ||
    (args.invoiceId ? parseInvoiceNote(args.invoiceId) : null);
  if (invoiceRef) {
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceRef.invoiceId },
      include: { business: { include: { owner: true } } },
    });
    if (!invoice) return null;
    const biz = invoice.business as any;
    const hasPayoutMethod = businessHasPayoutMethod(biz);
    const totals = getInvoiceTotals(invoice);
    if (totals.status === 'legacy_taxed_no_grand_total') {
      return {
        kind: 'invoice',
        referenceId: invoice.id,
        amountCents: 0,
        currency: invoice.currency || 'USD',
        note: invoiceNote(invoice.id, invoice.number),
        hasPayoutMethod,
        error: 'LEGACY_TAXED_INVOICE_NO_GRAND_TOTAL',
      };
    }
    return {
      kind: 'invoice',
      referenceId: invoice.id,
      amountCents: totals.amountCents,
      currency: invoice.currency || 'USD',
      note: invoiceNote(invoice.id, invoice.number),
      hasPayoutMethod,
    };
  }

  const bookingRef = parseBookingNote(args.note) || parseBookingNote(args.referenceId);
  if (bookingRef) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingRef.bookingId },
      include: { business: { include: { owner: true } } },
    });
    if (!booking) return null;
    if (['cancelled', 'refunded', 'no_show'].includes(booking.status)) return null;
    if (booking.depositStatus === 'funded' || booking.depositStatus === 'refunded') return null;
    return {
      kind: 'booking',
      referenceId: booking.id,
      amountCents: Math.round(((booking.depositAmount || 0) + (booking.travelFee || 0)) * 100),
      currency: 'USD',
      note: bookingNote(booking.id),
      hasPayoutMethod: businessHasPayoutMethod((booking as any).business),
    };
  }

  const agentEscrowRef = parseAgentEscrowNote(args.note) || parseAgentEscrowNote(args.referenceId);
  if (agentEscrowRef) {
    const escrow = await prisma.escrow.findUnique({
      where: { id: agentEscrowRef.escrowId },
      include: { payee: true },
    });
    if (!escrow || escrow.status !== 'PENDING') return null;
    return {
      kind: 'agentEscrow',
      referenceId: escrow.id,
      amountCents: Math.round(Number(escrow.amount) * 100),
      currency: 'USD',
      note: agentEscrowNote(escrow.id),
      hasPayoutMethod: userHasPayoutMethod((escrow as any).payee),
    };
  }

  const universalRef = parseUniversalEscrowNote(args.note) || parseUniversalEscrowNote(args.referenceId);
  if (universalRef) {
    const universal = await prisma.universalEscrow.findUnique({ where: { referenceId: universalRef.referenceId } });
    if (!universal || universal.status !== 'draft') return null;
    const parties = (universal.parties as any[]) ?? [];
    const seller = parties.find((party) => party?.role === 'seller');
    const sellerUser = seller?.partyId
      ? await prisma.user.findUnique({
          where: { id: seller.partyId },
          select: { payoutMethod: true, payoutAccountRef: true, isPayoutVerified: true },
        })
      : null;
    return {
      kind: 'universalEscrow',
      referenceId: universal.referenceId,
      amountCents: Math.round(Number(universal.amount) * 100),
      currency: universal.currency || 'USD',
      note: universalEscrowNote(universal.referenceId),
      hasPayoutMethod: userHasPayoutMethod(sellerUser),
    };
  }

  const repairRef = parseRepairOrderNote(args.note) || parseRepairOrderNote(args.referenceId);
  if (repairRef) {
    const repairOrder = await prisma.repairOrder.findUnique({
      where: { id: repairRef.repairOrderId },
    });
    if (!repairOrder || repairOrder.status === 'PENDING_MANUAL_REVIEW') return null;
    const amountCents = getRepairOrderAmountDueCents(repairOrder, repairRef.stage);
    if (amountCents <= 0) return null;
    return {
      kind: 'repairOrder',
      referenceId: `${repairOrder.id}_${repairRef.stage}`,
      amountCents,
      currency: 'USD',
      note: repairOrderNote(repairOrder.id, repairRef.stage),
      // RepairOrder funds are held in Pabandi UniversalEscrow first and released on pickup.
      hasPayoutMethod: true,
    };
  }

  const salonRef = parseSalonAppointmentNote(args.note) || parseSalonAppointmentNote(args.referenceId);
  if (salonRef) {
    const record = await prisma.crmCustomRecord.findUnique({
      where: { id: salonRef.appointmentId },
      include: { object: true },
    });
    if (!record || record.object?.pluralName !== 'Appointments') return null;
    const data = ((record.data && typeof record.data === 'object' ? record.data : {}) as Record<string, any>);
    if (['Cancelled', 'No-Show', 'Completed'].includes(String(data.status ?? ''))) return null;
    if (data.deposit_status === 'CONFIRMED' && data.deposit_paid === true) return null;
    const amountCents = Math.round(Math.max(0, Number(data.deposit_amount ?? 0)) * 100);
    if (amountCents <= 0) return null;
    return {
      kind: 'salonAppointment',
      referenceId: record.id,
      amountCents,
      currency: 'USD',
      note: salonAppointmentNote(record.id, data.ref_code ? String(data.ref_code) : undefined),
      hasPayoutMethod: true,
    };
  }

  return null;
}

export const createSquareCheckout = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { referenceId, redirectUrl, cancelUrl, note, label, customerEmail, invoiceId } = req.body;

    const target = await resolveSquareCheckoutTarget({ invoiceId, referenceId, note });
    if (!target) {
      return res.status(400).json({
        success: false,
        error: 'Provide a valid, open invoice, booking, agent escrow, or universal escrow reference.',
      });
    }
    if (target.error) {
      // A legacy taxed invoice without a grand total must not be silently
      // charged at the subtotal. Commit a high-severity manual-review anomaly
      // with the 409 so the operator sees it even if the client dismisses the
      // error. The unique (type, externalId, localEntityId) key makes retries
      // idempotent.
      if (target.error === 'LEGACY_TAXED_INVOICE_NO_GRAND_TOTAL') {
        await recordSquareAnomaly({
          type: 'LEGACY_TAXED_INVOICE_NO_GRAND_TOTAL',
          externalId: target.referenceId,
          localEntityId: target.referenceId,
          severity: 'HIGH',
          payload: { invoiceId: target.referenceId, reason: target.error },
          metadata: { source: 'square-checkout', reason: target.error },
        });
      }
      return res.status(409).json({
        success: false,
        code: target.error,
        error: 'This invoice has tax/deposit but no grand total; manual review is required before a checkout link can be created.',
      });
    }
    if (!target.hasPayoutMethod) {
      return res.status(409).json({
        success: false,
        code: 'PAYOUT_METHOD_NOT_READY',
        error: 'No verified payout method found for this recipient; re-verify the payout method before creating a link.',
      });
    }

    if (target.kind === 'salonAppointment') {
      const existingRec = await prisma.crmCustomRecord.findUnique({ where: { id: target.referenceId } });
      const existingData = ((existingRec?.data && typeof existingRec.data === 'object' ? existingRec.data : {}) as Record<string, any>);
      if (existingData.square_checkout_url && existingData.square_order_id) {
        return res.json({
          success: true,
          checkout: {
            id: existingData.square_payment_link_id || existingData.square_order_id,
            url: existingData.square_checkout_url,
            orderId: existingData.square_order_id,
            referenceId: target.referenceId,
          },
          target: { kind: target.kind, referenceId: target.referenceId, amountCents: target.amountCents, currency: target.currency },
        });
      }
    }

    const effectiveRedirectUrl =
      target.kind === 'salonAppointment' && redirectUrl
        ? (redirectUrl.includes('square_return=') ? redirectUrl : `${redirectUrl}${redirectUrl.includes('?') ? '&' : '?'}square_return=1`)
        : redirectUrl;

    const checkout = await squareService.createCheckout({
      referenceId: target.referenceId,
      amount: target.amountCents,
      currency: target.currency,
      redirectUrl: effectiveRedirectUrl,
      cancelUrl,
      note: target.note,
      label,
      customerEmail,
    });

    if (target.kind === 'salonAppointment' && checkout?.url) {
      const rec = await prisma.crmCustomRecord.findUnique({ where: { id: target.referenceId } });
      if (rec) {
        const prevData = ((rec.data && typeof rec.data === 'object' ? rec.data : {}) as Record<string, any>);
        await prisma.crmCustomRecord
          .update({
            where: { id: rec.id },
            data: {
              data: {
                ...prevData,
                square_order_id: checkout.orderId ?? null,
                square_payment_link_id: checkout.id ?? null,
                square_checkout_url: checkout.url,
              },
            },
          })
          .catch(() => undefined);
      }
    }

    res.json({
      success: true,
      checkout,
      target: { kind: target.kind, referenceId: target.referenceId, amountCents: target.amountCents, currency: target.currency },
    });
  } catch (err) {
    next(err);
  }
};

export const getSquarePayment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { paymentId } = req.params;
    const payment = await prisma.payment.findUnique({
      where: { transactionId: paymentId },
      include: { business: { include: { owner: true } } },
    });
    if (!payment) {
      return res.status(404).json({ success: false, error: 'Payment not found' });
    }
    const user = (req as any).user;
    const isOwner =
      payment.userId === user?.id ||
      (payment.businessId && payment.business?.ownerId === user?.id);
    if (user?.role !== UserRole.ADMIN && !isOwner) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    // Return the local record, not Square's raw object: the webhook payload
    // and Square can carry extra fields (and the local record is the reconciled
    // source of truth for refunds/entitlements).
    res.json({
      success: true,
      payment: {
        id: payment.id,
        transactionId: payment.transactionId,
        status: payment.status,
        amount: payment.amount,
        currency: payment.currency,
        paymentMethod: payment.paymentMethod,
        refunded: payment.refunded,
        refundAmount: payment.refundAmount,
        createdAt: payment.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
};

const finalizePayment = async (result: any, res: Response) => {
    const payment = await prisma.payment.findUnique({
      where: { transactionId: result.paymentId },
    });
    if (payment) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'COMPLETED' },
      });
    }

    // A checkout-linked Payment is already bound to its reservation, but
    // money that arrives outside the checkout flow has no such link. Feed
    // every completed Square payment through reconciliation, which matches
    // on { amount, clientId, within 7 days }. This is idempotent on the
    // Square payment id, so redelivery is a no-op and an already-bound
    // payment just records a 'queued' row a reviewer can dismiss.
    if (process.env.RECONCILIATION_AUTO_MATCH !== 'false') {
      try {
        const amountMajor = result.amountCents != null ? result.amountCents / 100 : null;
        if (amountMajor != null) {
          const outcome = await reconcileIncomingPayment({
            paymentRef: `square:${result.paymentId}`,
            rail: 'square',
            amount: amountMajor,
            paidAt: new Date(),
            clientId: result.clientId ?? undefined,
            // The invoice this checkout was created for, read from the note
            // we wrote at checkout time. Exact, where the amount scan is a
            // guess that can tie with another invoice of the same value.
            invoiceId: result.invoiceId ?? undefined,
            businessId: payment?.businessId ?? undefined,
            currency: result.currency ?? 'USD',
          });
          result.reconciliation = { status: outcome.status, duplicate: outcome.duplicate, reasoning: outcome.reasoning };
        }
      } catch (reconErr) {
        // Reconciliation failure must not fail the webhook: Square retries
        // non-2xx for days, and a retry cannot help if the cause is ours.
        logger.error(`[SquareWebhook] reconciliation failed for ${result.paymentId}: ${reconErr}`);
      }
    }
    return res.json({ received: true, result });
  };

  export const handleSquareWebhook = async (req: Request, res: Response, next: NextFunction) => {
  try {
    /**
     * Square signs the RAW request bytes and sends the digest in
     * `x-square-hmacsha256-signature`.
     *
     * Two things were wrong here, and either one alone made every webhook
     * fail with 401 no matter how correct the signing key was:
     *
     *  1. The header read was `x-square-signature`, which Square never sends.
     *     The real name is `x-square-hmacsha256-signature` — as
     *     reconciliation.routes.ts already used. So the signature was always
     *     undefined and every delivery was rejected as unsigned.
     *
     *  2. `JSON.stringify(req.body)` re-serialises the parsed body, which is
     *     not guaranteed to be byte-identical to what Square signed — key
     *     order and whitespace come from the parser, not the sender. Square
     *     signs the exact bytes it transmitted, so the digest must be computed
     *     over `req.rawBody`, which index.ts captures via the json verify hook.
     *     Same fix already applied in offramp.controller.ts.
     */
    const signature =
      (req.headers['x-square-hmacsha256-signature'] as string | undefined) ??
      (req.headers['x-square-signature'] as string | undefined);
    const webhookUrl = `${req.protocol}://${req.get('host')}${req.originalUrl}`;

    let rawBody = '';
    if (Buffer.isBuffer(req.body)) {
      rawBody = req.body.toString('utf8');
      try {
        req.body = JSON.parse(rawBody);
      } catch {}
    } else if (Buffer.isBuffer((req as any).rawBody)) {
      rawBody = (req as any).rawBody.toString('utf8');
    } else if (typeof (req as any).rawBody === 'string') {
      rawBody = (req as any).rawBody;
    } else if (typeof req.body === 'string') {
      rawBody = req.body;
      try {
        req.body = JSON.parse(rawBody);
      } catch {}
    } else {
      logger.warn(`[SquareWebhook] Missing raw request body for ${webhookUrl}; rejecting.`);
      return res.status(400).json({ error: 'Raw request body required for webhook signature verification' });
    }

    const isValid = await squareService.verifyWebhook(rawBody, signature, webhookUrl);
    if (!isValid) {
      logger.warn(
        `[SquareWebhook] Rejected delivery for ${webhookUrl}: signature mismatch or missing (${signature ? 'signature present but did not match' : 'no signature header'}).`,
      );
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    const result = await squareService.processWebhook(req.body);

    // Square refunds are money leaving the platform and, for an invoice,
    // booking, escrow, or universal escrow, an entitlement decision. The old
    // path only echoed the event; this routes it through the same ledger and
    // reversal logic as the manual endpoint.
    if (
      result.type === 'REFUND_CREATED' ||
      result.type === 'REFUND_UPDATED' ||
      result.type === 'REFUND_FAILED'
    ) {
      try {
        const outcome = await processSquareRefund({
          paymentId: result.paymentId,
          squareRefundId: result.refundId,
          amountCents: result.amountCents ?? 0,
          currency: result.currency,
          squareStatus: result.refundStatus,
          reason: result.reason,
          source: 'webhook',
        });
        if (
          outcome.status === 'failed' &&
          (outcome.reason === 'payment_not_found' || outcome.reason === 'refund_processing_failed')
        ) {
          // Retryable on our side; Square will redeliver.
          return res.status(500).json({ received: false, error: outcome.reason });
        }
        return res.json({ received: true, refund: outcome });
      } catch (refundErr: any) {
        logger.error(`[SquareWebhook] Refund processing failed for ${result.paymentId}: ${refundErr}`);
        return res.status(500).json({ received: false, error: 'Refund processing failed; Square will retry' });
      }
    }

    // A merchant paying their own platform fee is an invoice.payment_made event,
    // not a payment. It settles a MerchantFeeStatement, and it must never fall
    // through to the customer-payment branch below — a fee invoice and a customer
    // deposit of the same amount are different money in opposite directions, and
    // reconciling one as the other would mark a deposit paid because a fee was.
    // Merchant fee invoices are settled by the statement engine, not by the
    // customer-payment branch. Valid signature + unpaid/overdue/mismatch ->
    // anomaly + 200; only a transient failure is retried by Square with 5xx.
    if (
      result.type === 'INVOICE_PAYMENT_MADE' ||
      result.type === 'INVOICE_PAYMENT_FAILED' ||
      result.type === 'INVOICE_UPDATED' ||
      result.type === 'INVOICE_CANCELED' ||
      result.type === 'INVOICE_REFUNDED'
    ) {
      if (!result.invoiceId) {
        logger.warn('[SquareWebhook] invoice event carried no invoice id; ignoring.');
        return res.json({ received: true, settled: false, reason: 'missing invoice id' });
      }
      const event =
        result.type === 'INVOICE_PAYMENT_FAILED'
          ? 'failed'
          : result.type === 'INVOICE_CANCELED'
            ? 'canceled'
            : result.type === 'INVOICE_REFUNDED'
              ? 'refunded'
              : result.type === 'INVOICE_UPDATED'
                ? 'updated'
                : 'paid';
      try {
        const outcome = await handleFeeInvoiceEvent({
          squareInvoice: result.squareInvoice,
          event: event as 'paid' | 'failed' | 'canceled' | 'updated' | 'refunded',
        });
        return res.json({ received: true, statement: outcome });
      } catch (invoiceErr) {
        logger.error(`[SquareWebhook] fee statement event for ${result.invoiceId} failed: ${invoiceErr}`);
        return res.status(500).json({
          received: false,
          error: 'Merchant fee statement processing failed; Square will retry',
        });
      }
    }

    if (result.type === 'DISPUTE_UPDATED') {
      try {
        const outcome = await processSquareDispute(result);
        return res.json({ received: true, dispute: outcome });
      } catch (disputeErr) {
        logger.error(`[SquareWebhook] dispute processing failed: ${disputeErr}`);
        return res.status(500).json({ received: false, error: 'Dispute processing failed; Square will retry' });
      }
    }

    // Update payment status in DB based on webhook
    if (result.type === 'PAYMENT_UPDATED' && result.status === 'COMPLETED') {
      // ── Cross-Border Invoice Payment via Square -> LP Off-Ramp Flow ──
      if (result.invoiceId) {
        try {
          const outcome = await settleSquareInvoice({
            invoiceId: result.invoiceId,
            paymentId: result.paymentId,
            amountCents: result.amountCents ?? null,
            currency: result.currency ?? null,
            clientId: result.clientId ?? null,
            source: 'square-webhook',
          });

          if (outcome.status === 'settled' || outcome.status === 'duplicate') {
            // The invoice is committed, but the operator alert is not. A
            // duplicate still owes an alert if the previous attempt died
            // before writing lpDispatched; a settled one owes the first one.
            const alert = await ensureSquarePayoutDispatched({
              invoiceId: outcome.invoiceId,
              paymentId: result.paymentId,
              pkrAmount: 'pkrAmount' in outcome ? outcome.pkrAmount : undefined,
              netUsdc: 'netUsdc' in outcome ? outcome.netUsdc : undefined,
            });
            if (alert.status === 'failed') {
              logger.error(
                `[SquareWebhook] Payout alert for invoice ${outcome.invoiceId} failed: ${alert.error}`,
              );
              return res.status(500).json({
                received: false,
                error: 'Payout alert failed; Square will retry',
              });
            }
            if (outcome.status === 'settled') {
              const offrampLabel = 'offrampId' in alert ? alert.offrampId : 'none';
              logger.info(
                `[SquareWebhook] Cross-border invoice ${outcome.invoiceId} settled. LP Off-Ramp ${offrampLabel} ${alert.status}.`,
              );
            } else if (alert.status === 'not_found') {
              logger.warn(
                `[SquareWebhook] Invoice ${outcome.invoiceId} is PAID but no off-ramp exists; no payout alert sent.`,
              );
            } else {
              logger.info(`[SquareWebhook] Invoice ${outcome.invoiceId} already alerted (${alert.status}).`);
            }
          } else {
            logger.warn(`[SquareWebhook] Invoice ${outcome.invoiceId} not settled: ${outcome.reason}.`);
          }
          return await finalizePayment(result, res);
        } catch (invoiceErr: any) {
          logger.error(`[SquareWebhook] Cross-border invoice settlement failed for ${result.invoiceId}: ${invoiceErr.message}`);
          // A 5xx makes Square retry. The helper is idempotent on the invoice
          // and the offramp idempotency key, so the retry cannot double-payout.
          return res.status(500).json({ received: false, error: 'Invoice settlement failed; Square will retry' });
        }
      }

      // Agent marketplace escrow funding. Escrows fund only through this
      // branch: the payment's note carries the escrow id we wrote at checkout,
      // the amount must equal the escrow total (a typed amount, but defense in
      // depth against any future dynamic-link reuse), and the escrow must
      // still be AWAITING_PAYMENT — the webhook is the trust boundary, so
      // nothing the browser said earlier can have pre-funded it.
      if (result.escrowId) {
        try {
          const escrow = await prisma.escrow.findUnique({
            where: { id: result.escrowId },
            select: { id: true, status: true, amount: true },
          });
          if (!escrow || escrow.status !== 'PENDING') {
            logger.info(`[SquareWebhook] escrow ${result.escrowId} not awaiting funding (${escrow?.status ?? 'missing'}); acking.`);
            return await finalizePayment(result, res);
          }
          const expectedCents = Math.round(escrow.amount * 100);
          if (result.amountCents != null && result.amountCents !== expectedCents) {
            logger.warn(
              `[SquareWebhook] Escrow ${escrow.id} collected $${(result.amountCents / 100).toFixed(2)} but $${(expectedCents / 100).toFixed(2)} was due. Leaving unfunded.`,
            );
            return await finalizePayment(result, res);
          }
          await prisma.escrow.update({
            where: { id: escrow.id },
            data: { status: 'HELD', lockedAt: new Date() },
          });
          logger.info(`[SquareWebhook] Escrow ${escrow.id} funded via Square.`);
          return await finalizePayment(result, res);
        } catch (escrowErr) {
          logger.error(`[SquareWebhook] escrow funding update failed for ${result.escrowId}: ${escrowErr}`);
          return res.status(500).json({ received: false, error: 'Escrow funding failed; Square will retry' });
        }
      }

      if (result.universalEscrowRef) {
        try {
          const uEscrow = await prisma.universalEscrow.findUnique({
            where: { referenceId: result.universalEscrowRef },
          });
          if (!uEscrow) {
            logger.info(`[SquareWebhook] UniversalEscrow ${result.universalEscrowRef} not found; acking.`);
            return await finalizePayment(result, res);
          }
          if (uEscrow.status === 'funded') {
            logger.info(`[SquareWebhook] UniversalEscrow ${uEscrow.referenceId} already funded; duplicate ack.`);
            return await finalizePayment(result, res);
          }
          if (uEscrow.status !== 'draft') {
            logger.info(`[SquareWebhook] UniversalEscrow ${uEscrow.referenceId} in state ${uEscrow.status}; acking.`);
            return await finalizePayment(result, res);
          }
          const expectedCents = Math.round(uEscrow.amount * 100);
          if (result.amountCents != null && result.amountCents !== expectedCents) {
            logger.warn(
              `[SquareWebhook] UniversalEscrow ${uEscrow.referenceId} collected $${(result.amountCents / 100).toFixed(2)} but $${(expectedCents / 100).toFixed(2)} was due. Leaving unfunded.`,
            );
            return await finalizePayment(result, res);
          }

          await universalEscrowService.updateStatus(uEscrow.referenceId, 'funded');

          const existingMeta = (uEscrow.metadata as Record<string, unknown>) || {};
          const fundedAtIso = new Date().toISOString();
          await prisma.universalEscrow.update({
            where: { referenceId: uEscrow.referenceId },
            data: {
              metadata: {
                ...existingMeta,
                squarePaymentId: result.paymentId,
                fundedAt: fundedAtIso,
                amountPaidUsd: uEscrow.amount,
                paidVia: 'square',
              } as unknown as Prisma.InputJsonValue,
            },
          });

          logger.info(`[SquareWebhook] UniversalEscrow ${uEscrow.referenceId} funded via Square.`);
          return await finalizePayment(result, res);
        } catch (uEscrowErr) {
          logger.error(`[SquareWebhook] UniversalEscrow funding update failed for ${result.universalEscrowRef}: ${uEscrowErr}`);
          return res.status(500).json({ received: false, error: 'Universal escrow funding failed; Square will retry' });
        }
      }

      if (result.bookingId) {
        try {
          const outcome = await settleSquareBooking({
            bookingId: result.bookingId,
            paymentId: result.paymentId,
            amountCents: result.amountCents ?? null,
            currency: result.currency ?? null,
            source: 'square-webhook',
          });
          if (outcome.status === 'settled') {
            logger.info(`[SquareWebhook] Booking deposit funded for ${outcome.bookingId}.`);
          } else if (outcome.status === 'duplicate') {
            logger.info(`[SquareWebhook] Booking ${outcome.bookingId} already funded; duplicate ack.`);
          } else {
            logger.warn(`[SquareWebhook] Booking ${outcome.bookingId} not funded: ${outcome.reason}.`);
          }
          return await finalizePayment(result, res);
        } catch (bookingErr: any) {
          logger.error(`[SquareWebhook] booking deposit update failed for ${result.bookingId}: ${bookingErr}`);
          return res.status(500).json({ received: false, error: 'Booking settlement failed; Square will retry' });
        }
      }

      if (result.repairOrderId) {
        try {
          const outcome = await settleSquareRepairOrder({
            repairOrderId: result.repairOrderId,
            stage: result.repairOrderStage === 'balance' ? 'balance' : 'deposit',
            paymentId: result.paymentId,
            amountCents: result.amountCents ?? null,
            currency: result.currency ?? null,
            source: 'square-webhook',
          });
          if (outcome.status === 'settled') {
            logger.info(
              `[SquareWebhook] RepairOrder ${outcome.repairOrderId} (${outcome.stage}) settled -> ${outcome.nextStatus}.`,
            );
          } else if (outcome.status === 'duplicate') {
            logger.info(`[SquareWebhook] RepairOrder ${outcome.repairOrderId} already settled; duplicate ack.`);
          } else {
            logger.warn(`[SquareWebhook] RepairOrder ${outcome.repairOrderId} ignored: ${outcome.reason}.`);
          }
          return await finalizePayment(result, res);
        } catch (repairErr: any) {
          logger.error(`[SquareWebhook] repair order settlement failed for ${result.repairOrderId}: ${repairErr}`);
          return res.status(500).json({ received: false, error: 'Repair order settlement failed; Square will retry' });
        }
      }

      if (result.salonAppointmentId) {
        try {
          const outcome = await settleSquareSalonAppointment({
            appointmentId: result.salonAppointmentId,
            paymentId: result.paymentId,
            eventId: result.eventId ?? null,
            orderId: result.orderId ?? null,
            receiptUrl: result.receiptUrl ?? null,
            amountCents: result.amountCents ?? null,
            currency: result.currency ?? null,
            source: 'square-webhook',
          });
          if (outcome.status === 'settled') {
            logger.info(`[SquareWebhook] Salon appointment ${outcome.appointmentId} settled -> ${outcome.nextStatus}.`);
          } else if (outcome.status === 'duplicate') {
            logger.info(`[SquareWebhook] Salon appointment ${outcome.appointmentId} already settled; duplicate ack.`);
          } else {
            logger.warn(`[SquareWebhook] Salon appointment ${outcome.appointmentId} ignored: ${outcome.reason}.`);
          }
          return await finalizePayment(result, res);
        } catch (salonErr: any) {
          logger.error(`[SquareWebhook] salon appointment settlement failed for ${result.salonAppointmentId}: ${salonErr}`);
          return res.status(500).json({ received: false, error: 'Salon deposit settlement failed; Square will retry' });
        }
      }
      // Find payment by Square payment ID and update status
      const payment = await prisma.payment.findUnique({
        where: { transactionId: result.paymentId },
      });
      if (payment) {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'COMPLETED' },
        });
      }

      // A checkout-linked Payment is already bound to its reservation, but
      // money that arrives outside the checkout flow has no such link. Feed
      // every completed Square payment through reconciliation, which matches
      // on { amount, clientId, within 7 days }. This is idempotent on the
      // Square payment id, so redelivery is a no-op and an already-bound
      // payment just records a 'queued' row a reviewer can dismiss.
      if (process.env.RECONCILIATION_AUTO_MATCH !== 'false') {
        try {
          const amountMajor = result.amountCents != null ? result.amountCents / 100 : null;
          if (amountMajor != null) {
            const outcome = await reconcileIncomingPayment({
              paymentRef: `square:${result.paymentId}`,
              rail: 'square',
              amount: amountMajor,
              paidAt: new Date(),
              clientId: result.clientId ?? undefined,
              // The invoice this checkout was created for, read from the note
              // we wrote at checkout time. Exact, where the amount scan is a
              // guess that can tie with another invoice of the same value.
              invoiceId: result.invoiceId ?? undefined,
              businessId: payment?.businessId ?? undefined,
              currency: result.currency ?? 'USD',
            });
            result.reconciliation = { status: outcome.status, duplicate: outcome.duplicate, reasoning: outcome.reasoning };
          }
        } catch (reconErr) {
          // Reconciliation failure must not fail the webhook: Square retries
          // non-2xx for days, and a retry cannot help if the cause is ours.
          logger.error(`[SquareWebhook] reconciliation failed for ${result.paymentId}: ${reconErr}`);
        }
      }
    }

    if (
      result.type === 'PAYMENT_UPDATED' &&
      result.salonAppointmentId &&
      ['FAILED', 'CANCELED'].includes(String(result.status ?? '').toUpperCase())
    ) {
      await recordSquareAnomaly({
        type: 'SALON_DEPOSIT_PAYMENT_FAILED',
        externalId: result.paymentId || `evt_${Date.now()}`,
        localEntityId: result.salonAppointmentId,
        severity: 'MEDIUM',
        payload: {
          appointmentId: result.salonAppointmentId,
          status: result.status,
          paymentId: result.paymentId,
          amountCents: result.amountCents,
        },
        metadata: { source: 'square-webhook' },
      }).catch(() => undefined);
    }

    res.json({ received: true, result });
  } catch (err) {
    next(err);
  }
};

export const createSquareRefund = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { paymentId, amount, reason, idempotencyKey } = req.body;
    const user = (req as any).user;

    const payment = await prisma.payment.findUnique({
      where: { transactionId: paymentId },
      include: { business: { include: { owner: true } } },
    });
    if (!payment) {
      return res.status(404).json({ success: false, error: 'Payment not found' });
    }
    // Only the business that received the money (or an admin) can refund it.
    // The payer is allowed to read their own payment, not reverse it.
    if (user?.role !== UserRole.ADMIN && (!payment.businessId || payment.business?.ownerId !== user?.id)) {
      return res.status(403).json({ success: false, error: 'Not authorized to refund this payment' });
    }

    const amountCents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      return res.status(400).json({ success: false, error: 'Refund amount must be greater than zero' });
    }
    const key = idempotencyKey || req.header('idempotency-key');
    if (!key) {
      return res.status(400).json({ success: false, error: 'idempotencyKey (or Idempotency-Key header) is required' });
    }

    // Re-read Square so the remaining amount is never based on a stale local
    // balance. The helper's ledger is still the source of truth for the
    // entitlement reversal; this check just prevents creating a refund Square
    // would reject anyway.
    const squarePayment = await squareService.getPayment(paymentId);
    const squareAmountCents = Number(
      (squarePayment as any).amount_money?.amount ?? (squarePayment as any).amountMoney?.amount ?? 0,
    );
    const squareAlreadyRefunded =
      (squarePayment as any).refunded_amount?.amount ??
      (squarePayment as any).refundedMoney?.amount ??
      (squarePayment as any).refundedAmount?.amount;
    const alreadyRefundedCents =
      squareAlreadyRefunded != null ? Math.round(Number(squareAlreadyRefunded)) : Math.round((payment.refundAmount ?? 0) * 100);
    const remainingCents = squareAmountCents - alreadyRefundedCents;
    if (amountCents > remainingCents) {
      return res.status(400).json({
        success: false,
        error: `Refund exceeds remaining amount (remaining: ${(remainingCents / 100).toFixed(2)})`,
      });
    }

    // Create the Square refund first, then record it. If the process dies in
    // between, the caller's idempotency key makes the retry return the same
    // Square refund instead of issuing a second one; the helper then writes
    // the ledger entry it missed.
    const squareRefund = await squareService.createRefund(paymentId, amountCents, reason ?? 'Customer refund', key);
    if (!squareRefund) {
      return res.status(502).json({ success: false, error: 'Square refund creation returned no refund' });
    }
    // Prefer Square's own refund amount/currency over the request. The API is
    // the authority for what was actually refunded, and the helper uses it to
    // decide whether this refund completes the payment.
    const squareRefundAmountCents = Number(
      squareRefund.amountMoney?.amount ??
        (squareRefund as any).amount_money?.amount ??
        amountCents,
    );
    const outcome = await processSquareRefund({
      paymentId,
      squareRefundId: squareRefund.id,
      idempotencyKey: key,
      amountCents: squareRefundAmountCents,
      currency:
        squareRefund.amountMoney?.currency ??
        (squareRefund as any).amount_money?.currency ??
        payment.currency ??
        'USD',
      squareStatus: squareRefund.status ?? null,
      reason: reason ?? null,
      source: 'manual',
    });

    if (outcome.status === 'failed') {
      // The Square refund exists; the local ledger did not commit. A retry
      // with the same key returns the same Square refund and can complete the
      // ledger, so surface both rather than pretending the refund failed.
      return res.status(500).json({
        success: false,
        error: outcome.reason,
        squareRefund,
        refund: outcome,
      });
    }

    return res.status(outcome.status === 'pending' ? 202 : 200).json({
      success: true,
      refund: outcome,
      squareRefund,
    });
  } catch (err) {
    next(err);
  }
};

export const verifySalonSquareReturn = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const appointmentId = String(req.params.id ?? '').trim();
    if (!appointmentId) {
      return res.status(400).json({ success: false, error: 'Appointment ID is required' });
    }
    const record = await prisma.crmCustomRecord.findUnique({
      where: { id: appointmentId },
      include: { object: true },
    });
    if (!record || record.object?.pluralName !== 'Appointments') {
      return res.status(404).json({ success: false, error: 'Salon appointment not found' });
    }
    const data = ((record.data && typeof record.data === 'object' ? record.data : {}) as Record<string, any>);
    if (data.deposit_status === 'CONFIRMED' && data.deposit_paid === true) {
      return res.json({
        success: true,
        settled: true,
        duplicate: true,
        paymentId: data.square_payment_id ?? null,
        receiptUrl: data.square_receipt_url ?? null,
      });
    }

    const notePrefix = salonAppointmentNote(record.id);
    const payment = await squareService.findCompletedPaymentForNote({
      notePrefix,
      orderId: data.square_order_id ?? null,
    });

    if (!payment) {
      return res.json({
        success: true,
        settled: false,
        status: 'pending',
        message: 'No completed Square payment found yet. If you just paid, try again in a few seconds.',
      });
    }

    const outcome = await settleSquareSalonAppointment({
      appointmentId: record.id,
      paymentId: payment.id,
      orderId: payment.orderId,
      receiptUrl: payment.receiptUrl,
      amountCents: payment.amountCents,
      currency: payment.currency,
      source: 'square-webhook',
    });

    if (outcome.status === 'settled' || outcome.status === 'duplicate') {
      return res.json({
        success: true,
        settled: true,
        duplicate: outcome.status === 'duplicate',
        paymentId: payment.id,
        receiptUrl: payment.receiptUrl,
      });
    }

    return res.status(409).json({
      success: false,
      settled: false,
      error: `Payment found (${payment.id}) but could not settle: ${outcome.reason}`,
    });
  } catch (err) {
    next(err);
  }
};

export const processSquarePayment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { sourceId, amount, currency = 'USD', referenceId, note, customerEmail, idempotencyKey } = req.body;
    if (!sourceId) {
      return res.status(400).json({ success: false, error: 'Payment source token (sourceId) is required' });
    }

    // Zero-Login Auto Repair Magic Link in-modal Card / Apple Pay / Google Pay token settlement
    const repairRef = parseRepairOrderNote(note || referenceId);
    if (repairRef) {
      const repairOrder = await prisma.repairOrder.findUnique({
        where: { id: repairRef.repairOrderId },
      });
      if (!repairOrder) {
        return res.status(404).json({ success: false, error: 'Referenced repair order not found' });
      }
      if (repairOrder.status === 'PENDING_MANUAL_REVIEW') {
        return res.status(409).json({
          success: false,
          error: 'Estimate is pending Coordinator Fair-Price manual review before payment.',
        });
      }
      const expectedCents = getRepairOrderAmountDueCents(repairOrder, repairRef.stage);
      if (expectedCents <= 0) {
        return res.status(409).json({ success: false, error: 'This repair order installment is already paid.' });
      }
      const amountCents = Math.round((Number(amount) || 0) * 100);
      if (amountCents !== expectedCents) {
        return res.status(400).json({
          success: false,
          code: 'AMOUNT_MISMATCH',
          error: `Payment amount (${amountCents} cents) does not match amount due (${expectedCents} cents)`,
        });
      }
      const canonicalNote = repairOrderNote(repairOrder.id, repairRef.stage);
      const key =
        idempotencyKey ||
        req.header('idempotency-key') ||
        `pbn_ro_${repairOrder.id}_${repairRef.stage}_${expectedCents}_${String(sourceId).slice(0, 12)}`;

      const payment: any = await squareService.processPaymentToken({
        sourceId,
        amountCents: expectedCents,
        currency: 'USD',
        referenceId: repairOrder.id,
        note: canonicalNote,
        customerEmail,
        idempotencyKey: key,
      });

      const paidCents = Number(payment.amount_money?.amount ?? 0);
      const paidCurrency = payment.amount_money?.currency || 'USD';
      if (payment.status !== 'COMPLETED') {
        return res.status(202).json({
          success: true,
          status: 'pending',
          payment,
          note: 'The Square webhook will settle this repair order payment.',
        });
      }
      const outcome = await settleSquareRepairOrder({
        repairOrderId: repairOrder.id,
        stage: repairRef.stage,
        paymentId: payment.id,
        amountCents: paidCents,
        currency: paidCurrency,
        source: 'square-token',
      });
      if (outcome.status === 'settled' || outcome.status === 'duplicate') {
        return res.json({ success: true, payment, settlement: outcome });
      }
      return res.status(409).json({
        success: false,
        error: `Payment received but repair order not settled: ${outcome.reason}`,
        payment,
      });
    }

    // Zero-Login US Salon Protected Deposit in-modal Card / Apple Pay / Google Pay token settlement
    const salonRef = parseSalonAppointmentNote(note || referenceId);
    if (salonRef) {
      const record = await prisma.crmCustomRecord.findUnique({
        where: { id: salonRef.appointmentId },
        include: { object: true },
      });
      if (!record || record.object?.pluralName !== 'Appointments') {
        return res.status(404).json({ success: false, error: 'Referenced salon appointment not found' });
      }
      const data = ((record.data && typeof record.data === 'object' ? record.data : {}) as Record<string, any>);
      if (['Cancelled', 'No-Show', 'Completed'].includes(String(data.status ?? ''))) {
        return res.status(409).json({ success: false, error: 'This appointment is no longer open for deposit payment.' });
      }
      if (data.deposit_status === 'CONFIRMED' && data.deposit_paid === true) {
        return res.status(409).json({ success: false, error: 'This appointment deposit is already confirmed.' });
      }
      const expectedCents = Math.round(Math.max(0, Number(data.deposit_amount ?? 0)) * 100);
      if (expectedCents <= 0) {
        return res.status(400).json({ success: false, error: 'No online deposit amount is configured for this appointment.' });
      }
      const amountCents = Math.round((Number(amount) || 0) * 100);
      if (amountCents !== expectedCents) {
        return res.status(400).json({
          success: false,
          code: 'AMOUNT_MISMATCH',
          error: `Payment amount (${amountCents} cents) does not match deposit due (${expectedCents} cents)`,
        });
      }
      const canonicalNote = salonAppointmentNote(record.id, data.ref_code ? String(data.ref_code) : undefined);
      const key =
        idempotencyKey ||
        req.header('idempotency-key') ||
        `pbn_salon_${record.id}_${expectedCents}_${String(sourceId).slice(0, 12)}`;

      const payment: any = await squareService.processPaymentToken({
        sourceId,
        amountCents: expectedCents,
        currency: 'USD',
        referenceId: record.id,
        note: canonicalNote,
        customerEmail,
        idempotencyKey: key,
      });

      const paidCents = Number(payment.amount_money?.amount ?? 0);
      const paidCurrency = payment.amount_money?.currency || 'USD';
      if (payment.status !== 'COMPLETED') {
        return res.status(202).json({
          success: true,
          status: 'pending',
          payment,
          note: 'The Square webhook will settle this salon deposit.',
        });
      }
      const outcome = await settleSquareSalonAppointment({
        appointmentId: record.id,
        paymentId: payment.id,
        orderId: payment.order_id ?? null,
        receiptUrl: payment.receipt_url ?? null,
        amountCents: paidCents,
        currency: paidCurrency,
        source: 'square-token',
      });
      if (outcome.status === 'settled' || outcome.status === 'duplicate') {
        return res.json({ success: true, payment, settlement: outcome });
      }
      return res.status(409).json({
        success: false,
        error: `Payment received but salon deposit not settled: ${outcome.reason}`,
        payment,
      });
    }

    // The token endpoint settles invoices (and repair orders above). Booking/escrow/universal targets go
    // through the hosted checkout so the target is resolved and the payment
    // note is canonical before Square is called.
    const ours = parseInvoiceNote(note || referenceId);
    if (!ours?.invoiceId) {
      return res.status(400).json({
        success: false,
        code: 'INVOICE_ONLY_TOKEN_ENDPOINT',
        error: 'An invoice reference is required for card payments. Use the hosted checkout for booking/escrow targets.',
      });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: ours.invoiceId },
      include: { business: { include: { owner: true } } },
    });
    if (!invoice) return res.status(404).json({ success: false, error: 'Referenced invoice not found' });
    if (['PAID', 'paid', 'REFUNDED', 'refunded'].includes(invoice.status)) {
      return res.status(409).json({ success: false, error: 'Invoice is already paid or refunded' });
    }
    if ((invoice.currency || 'USD').toUpperCase() !== 'USD') {
      return res.status(400).json({ success: false, error: 'Only USD invoices can be paid with this card endpoint.' });
    }
    const totals = getInvoiceTotals(invoice);
    if (totals.status === 'legacy_taxed_no_grand_total') {
      await recordSquareAnomaly({
        type: 'LEGACY_TAXED_INVOICE_NO_GRAND_TOTAL',
        externalId: ours.invoiceId,
        localEntityId: ours.invoiceId,
        severity: 'HIGH',
        payload: { invoiceId: ours.invoiceId, subtotal: invoice.subtotal },
        metadata: { source: 'square-token', reason: 'legacy_taxed_no_grand_total' },
      }).catch(() => undefined);
      return res.status(409).json({
        success: false,
        code: 'LEGACY_TAXED_INVOICE_NO_GRAND_TOTAL',
        error: 'This taxed invoice has no grand total; manual review is required before payment.',
      });
    }
    const expectedCents = totals.amountCents;
    const amountCents = Math.round((Number(amount) || 0) * 100);
    if (amountCents !== expectedCents) {
      return res.status(400).json({
        success: false,
        code: 'AMOUNT_MISMATCH',
        error: `Payment amount (${amountCents} cents) does not match invoice total (${expectedCents} cents)`,
      });
    }
    const biz = invoice.business as any;
    if (!biz?.raastId && !biz?.iban && !biz?.owner?.phone) {
      return res.status(400).json({ success: false, error: 'No payout method found.' });
    }

    const key =
      idempotencyKey ||
      req.header('idempotency-key') ||
      `pbn_invoice_${ours.invoiceId}_${expectedCents}_${String(sourceId).slice(0, 12)}`;

    const payment: any = await squareService.processPaymentToken({
      sourceId,
      amountCents,
      currency: 'USD',
      referenceId,
      note,
      customerEmail,
      idempotencyKey: key,
    });

    const paidCents = Number(payment.amount_money?.amount ?? 0);
    const paidCurrency = payment.amount_money?.currency || 'USD';
    if (payment.status !== 'COMPLETED') {
      return res.status(202).json({
        success: true,
        status: 'pending',
        payment,
        note: 'The Square webhook will settle this payment.',
      });
    }
    if (paidCents !== expectedCents || paidCurrency.toUpperCase() !== 'USD') {
      return res.status(402).json({
        success: false,
        error: 'Payment amount/currency did not match the invoice',
        payment,
      });
    }

    const outcome = await settleSquareInvoice({
      invoiceId: ours.invoiceId,
      paymentId: payment.id,
      amountCents: paidCents,
      currency: paidCurrency,
      clientId: payment.reference_id ?? null,
      source: 'square-token',
    });

    if (outcome.status === 'settled' || outcome.status === 'duplicate') {
      const alert = await ensureSquarePayoutDispatched({
        invoiceId: outcome.invoiceId,
        paymentId: payment.id,
        pkrAmount: 'pkrAmount' in outcome ? outcome.pkrAmount : undefined,
        netUsdc: 'netUsdc' in outcome ? outcome.netUsdc : undefined,
      });
      if (alert.status === 'failed') {
        logger.error(`[SquareProcess] Payout alert for invoice ${outcome.invoiceId} failed: ${alert.error}`);
        return res.status(500).json({
          success: false,
          error: 'Payout alert failed; the Square webhook will retry',
        });
      }
      if (outcome.status === 'settled') {
        return res.json({ success: true, payment, settlement: outcome });
      }
      return res.json({ success: true, duplicate: true, payment });
    }
    return res.status(409).json({
      success: false,
      error: `Payment received but invoice not settled: ${(outcome as { reason?: string }).reason}`,
      payment,
    });
  } catch (err: any) {
    logger.error(`[SquareProcess] Token processing error: ${err.message}`);
    return res.status(500).json({ success: false, error: err.message || 'Payment processing failed' });
  }
};
