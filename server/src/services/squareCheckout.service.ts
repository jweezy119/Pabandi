import { SquareClient, SquareEnvironment } from 'square';
import { logger } from '../utils/logger';
import {
  squareEnvironment,
  squareBaseUrl,
  parseInvoiceNote,
  parseBookingNote,
  parseAgentEscrowNote,
  parseUniversalEscrowNote,
  parseRepairOrderNote,
  parseSalonAppointmentNote,
} from './square-connection.service';

const accessToken = process.env.SQUARE_ACCESS_TOKEN || '';

/**
 * Environment-aware client.
 *
 * This used to be hardcoded to `SquareEnvironment.Production` while
 * square.routes.ts honoured SQUARE_ENV (defaulting to sandbox). The two
 * disagreed, so a sandbox token was pointed at production checkout or vice
 * versa — and a sandbox checkout accepts no real money, so the failure looked
 * like a silent no-op rather than an error.
 */
export const squareClient = new SquareClient({
  token: accessToken,
  environment:
    squareEnvironment() === 'production' ? SquareEnvironment.Production : SquareEnvironment.Sandbox,
});

/** Reconciliation annotation the controller attaches to a processed webhook. */
export interface SquareReconciliationNote {
  status: string;
  duplicate: boolean;
  reasoning: string;
}

export type SquareWebhookResult =
  | {
      type: 'PAYMENT_UPDATED';
      paymentId: string;
      status: string;
      /** Square reports minor units; reconciliation compares against major. */
      amountCents: number | null;
      currency: string | null;
      clientId: string | null;
      /**
       * Set when the payment was created for a Pabandi invoice, read from the
       * `note` we wrote at checkout time. This is what makes reconciliation an
       * exact match instead of a guess on amount alone.
       */
      invoiceId: string | null;
      invoiceNumber: string | null;
      /** Set when the payment was created for a booking deposit. */
      bookingId: string | null;
      /** Set when the payment funded an agent marketplace escrow. */
      escrowId: string | null;
      /** Set when the payment funded a UniversalEscrow (e.g., Project Simulator). */
      universalEscrowRef: string | null;
      /** Set when the payment funded a US Auto Repair order deposit or final balance. */
      repairOrderId?: string | null;
      repairOrderStage?: 'deposit' | 'balance' | null;
      /** Set when the payment funded a US Salon & Beauty protected deposit. */
      salonAppointmentId?: string | null;
      orderId?: string | null;
      receiptUrl?: string | null;
      eventId?: string | null;
      reconciliation?: SquareReconciliationNote;
    }
  | {
      type: 'INVOICE_PAYMENT_MADE';
      /** Square's invoice id, matched against MerchantFeeStatement.squareInvoiceId. */
      invoiceId: string | null;
      /** Informational only — never used to match a statement. */
      amountCents: number | null;
      /** The Square invoice object, used by the statement state machine. */
      squareInvoice: import('./fee-statement.service').SquareInvoiceLike;
    }
  | {
      type: 'INVOICE_PAYMENT_FAILED';
      invoiceId: string | null;
      amountCents: number | null;
      squareInvoice: import('./fee-statement.service').SquareInvoiceLike;
    }
  | {
      type: 'INVOICE_UPDATED';
      invoiceId: string | null;
      amountCents: number | null;
      squareInvoice: import('./fee-statement.service').SquareInvoiceLike;
    }
  | {
      type: 'INVOICE_CANCELED';
      invoiceId: string | null;
      amountCents: number | null;
      squareInvoice: import('./fee-statement.service').SquareInvoiceLike;
    }
  | {
      type: 'INVOICE_REFUNDED';
      invoiceId: string | null;
      amountCents: number | null;
      squareInvoice: import('./fee-statement.service').SquareInvoiceLike;
    }
  | {
      type: 'DISPUTE_UPDATED';
      disputeId: string;
      paymentId: string;
      status: string;
      amountCents: number | null;
      currency: string | null;
      reason: string | null;
      /** Square payment note, used to resolve the invoice/booking/escrow target. */
      note: string | null;
    }
  | { type: 'REFUND_CREATED'; paymentId: string; refundId: string | null; refundStatus: string | null; amountCents: number | null; currency: string | null; reason: string | null }
  | { type: 'REFUND_UPDATED'; paymentId: string; refundId: string | null; refundStatus: string | null; amountCents: number | null; currency: string | null; reason: string | null }
  | { type: 'REFUND_FAILED'; paymentId: string; refundId: string | null; refundStatus: string | null; amountCents: number | null; currency: string | null; reason: string | null }
  | { type: 'UNKNOWN'; eventType: string };

const SQUARE_BASE = squareBaseUrl();
const SQUARE_VERSION = '2026-09-16';
const SQUARE_LOCATION_ID = process.env.SQUARE_LOCATION_ID || '';

function authHeaders(): Record<string, string> {
  return {
    Authorization: 'Bearer ' + accessToken,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'Square-Version': SQUARE_VERSION,
  };
}

export class SquareService {
  /**
   * Create a Square Checkout (hosted payment page)
   * Customer is redirected to Square's hosted page
   */
  async createCheckout(params: {
    referenceId: string;
    amount: number;             // in cents
    currency: string;           // USD
    redirectUrl: string;
    cancelUrl: string;
    note?: string;
    label?: string;
    customerEmail?: string;
  }) {
    const cents = Math.round(params.amount);
    if (!Number.isFinite(cents) || cents <= 0) throw new Error('Invalid amount');

    let locationId = SQUARE_LOCATION_ID || process.env.SQUARE_LOCATION_ID || '';
    if (!locationId) {
      const loc = await this.getDefaultLocation();
      if (!loc) throw new Error('No Square location found. Set SQUARE_LOCATION_ID.');
      locationId = loc;
    }

    const resp = await fetch(SQUARE_BASE + '/v2/online-checkout/payment-links', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        idempotency_key: params.referenceId,
        order: {
          location_id: locationId,
          line_items: [
            {
              name: params.label || ('Pabandi #' + params.referenceId.slice(-8)),
              quantity: '1',
              base_price_money: { amount: cents, currency: params.currency },
            },
          ],
          metadata: { pabandiRef: params.referenceId },
        },
        checkout_options: {
          redirect_url: params.redirectUrl,
          ask_for_shipping_address: false,
        },
        pre_populated_data: params.customerEmail
          ? { buyer_email: params.customerEmail }
          : undefined,
        payment_note: params.note || 'Pabandi booking deposit',
      }),
    });

    const data: any = await resp.json();
    if (!resp.ok || !data?.payment_link?.url) {
      throw new Error(data?.errors?.[0]?.detail || 'Square checkout creation failed');
    }
    return {
      id: data.payment_link.id,
      url: data.payment_link.url,
      orderId: data.payment_link.order_id,
      referenceId: params.referenceId,
    };
  }

  async getDefaultLocation(): Promise<string | null> {
    try {
      const resp = await fetch(SQUARE_BASE + '/v2/locations', {
        headers: authHeaders(),
      });
      const data: any = await resp.json();
      if (!resp.ok || !data?.locations?.length) return null;
      const active = data.locations.find((l: any) => l.status === 'ACTIVE');
      return (active || data.locations[0])?.id || null;
    } catch {
      return null;
    }
  }

  /**
   * Get payment details from Square
   */
  async getPayment(paymentId: string) {
    const response = await squareClient.payments.get({ paymentId });
    if (response.payment) {
      return response.payment;
    }
    throw new Error('Payment not found');
  }

  /**
   * Server-to-server lookup of a COMPLETED Square payment for a hosted checkout
   * order or canonical note (e.g. `pabandi:salon_appointment:<id>`).
   *
   * Used on hosted-checkout return (`?square_return=1`) so the UI confirms
   * instantly without waiting for webhook delivery lag, while still trusting
   * only Square's authenticated server-to-server API.
   */
  async findCompletedPaymentForNote(params: {
    notePrefix: string;
    orderId?: string | null;
  }): Promise<{
    id: string;
    status: string;
    amountCents: number;
    currency: string;
    orderId: string | null;
    receiptUrl: string | null;
    note: string | null;
  } | null> {
    // 1. Direct Order -> Tender -> Payment lookup when orderId was persisted
    if (params.orderId) {
      try {
        const orderResp = await fetch(`${SQUARE_BASE}/v2/orders/${encodeURIComponent(params.orderId)}`, {
          headers: authHeaders(),
        });
        const orderData: any = await orderResp.json().catch(() => null);
        const tenders: any[] = Array.isArray(orderData?.order?.tenders) ? orderData.order.tenders : [];
        for (const tender of tenders) {
          const payId = tender?.payment_id || tender?.id;
          if (!payId) continue;
          const payResp = await fetch(`${SQUARE_BASE}/v2/payments/${encodeURIComponent(payId)}`, {
            headers: authHeaders(),
          });
          const payData: any = await payResp.json().catch(() => null);
          const p = payData?.payment;
          if (p && p.status === 'COMPLETED') {
            return {
              id: String(p.id),
              status: String(p.status),
              amountCents: Number(p.amount_money?.amount ?? 0),
              currency: String(p.amount_money?.currency || 'USD'),
              orderId: p.order_id ? String(p.order_id) : params.orderId,
              receiptUrl: p.receipt_url ? String(p.receipt_url) : null,
              note: p.note ? String(p.note) : null,
            };
          }
        }
      } catch (err) {
        logger.warn(`[SquareLookup] Order lookup failed for ${params.orderId}: ${err instanceof Error ? err.message : err}`);
      }
    }

    // 2. Fallback: scan recent payments at our location matching the canonical note prefix
    try {
      const locationId = SQUARE_LOCATION_ID || process.env.SQUARE_LOCATION_ID || '';
      const qs = new URLSearchParams({ limit: '25', sort_order: 'DESC' });
      if (locationId) qs.set('location_id', locationId);
      const listResp = await fetch(`${SQUARE_BASE}/v2/payments?${qs.toString()}`, {
        headers: authHeaders(),
      });
      const listData: any = await listResp.json().catch(() => null);
      const payments: any[] = Array.isArray(listData?.payments) ? listData.payments : [];
      const matched = payments.find(
        (p) =>
          p?.status === 'COMPLETED' &&
          ((typeof p?.note === 'string' && p.note.startsWith(params.notePrefix)) ||
            (params.orderId && p?.order_id === params.orderId)),
      );
      if (matched) {
        return {
          id: String(matched.id),
          status: String(matched.status),
          amountCents: Number(matched.amount_money?.amount ?? 0),
          currency: String(matched.amount_money?.currency || 'USD'),
          orderId: matched.order_id ? String(matched.order_id) : null,
          receiptUrl: matched.receipt_url ? String(matched.receipt_url) : null,
          note: matched.note ? String(matched.note) : null,
        };
      }
    } catch (err) {
      logger.warn(`[SquareLookup] Payments list fallback failed: ${err instanceof Error ? err.message : err}`);
    }

    return null;
  }

  /**
   * Verify a Square webhook signature
   */
  async verifyWebhook(body: string, signature: string | undefined, url: string) {
    const crypto = await import('crypto');
    const webhookSecret = process.env.SQUARE_WEBHOOK_SECRET || '';

    // Fail closed once the secret is configured to be required. An unset
    // SQUARE_WEBHOOK_SECRET used to mean "accept everything", which turns this
    // endpoint into an unauthenticated way to mark any invoice as paid.
    if (!webhookSecret) {
      logger.error(
        '[SquareWebhook] SQUARE_WEBHOOK_SECRET is unset. Rejecting webhook rather than accepting an unverifiable request.',
      );
      return false;
    }

    if (!signature) return false;

    // Candidates for the notification URL: incoming URL, forced HTTPS URL, and configured URL
    const candidateUrls = new Set<string>();
    candidateUrls.add(url);
    candidateUrls.add(`https://${url.replace(/^https?:\/\//, '')}`);
    if (process.env.SQUARE_WEBHOOK_URL) {
      candidateUrls.add(process.env.SQUARE_WEBHOOK_URL);
    }

    const b = Buffer.from(signature);
    for (const candidateUrl of candidateUrls) {
      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(candidateUrl + body)
        .digest('base64');

      const a = Buffer.from(expected);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Process Square webhook event
   *
   * The result is echoed straight back in the webhook HTTP response, and the
   * controller annotates it with a reconciliation outcome. That annotation is
   * part of the shape, so it is declared here rather than added ad hoc.
   */
  async processWebhook(event: any): Promise<SquareWebhookResult> {
    const eventType = event.type;
    const data = event.data?.object;

    switch (eventType) {
      case 'payment.completed':
      case 'payment.updated': {
        const payment = data?.payment;
        // Square sends snake_case in webhooks; accept both for safety.
        const amountMoney = payment?.amount_money ?? payment?.amountMoney;
        const note = payment?.note ?? null;
        const ours = parseInvoiceNote(note);
        const booking = parseBookingNote(note);
        const agentEscrow = parseAgentEscrowNote(note);
        const universalEscrow = parseUniversalEscrowNote(note);
        const repairOrder = parseRepairOrderNote(note);
        const salonAppointment = parseSalonAppointmentNote(note);

        return {
          type: 'PAYMENT_UPDATED',
          paymentId: payment?.id,
          eventId: event?.event_id ?? event?.eventId ?? null,
          orderId: payment?.order_id ?? payment?.orderId ?? null,
          receiptUrl: payment?.receipt_url ?? payment?.receiptUrl ?? null,
          status: payment?.status,
          // Square reports money in minor units; reconciliation compares
          // against Invoice.subtotal, which is stored in major units.
          amountCents: amountMoney?.amount != null ? Number(amountMoney.amount) : null,
          currency: amountMoney?.currency ?? null,
          // Only trust reference_id when we put a Pabandi client id there.
          // order_id is opaque to us, so it is no longer read as a client id —
          // doing so handed reconciliation a Square identifier it could not use.
          clientId: payment?.reference_id ?? null,
          invoiceId: ours?.invoiceId ?? null,
          invoiceNumber: ours?.invoiceNumber ?? null,
          bookingId: booking?.bookingId ?? null,
          /** Set when the payment funded an agent marketplace escrow. */
          escrowId: agentEscrow?.escrowId ?? null,
          /** Set when the payment funded a UniversalEscrow. */
          universalEscrowRef: universalEscrow?.referenceId ?? null,
          repairOrderId: repairOrder?.repairOrderId ?? null,
          repairOrderStage: repairOrder?.stage ?? null,
          salonAppointmentId: salonAppointment?.appointmentId ?? null,
        };
      }
      case 'invoice.payment_made':
      case 'invoice.payment_failed':
      case 'invoice.updated':
      case 'invoice.canceled':
      case 'invoice.refunded': {
        const invoice = data?.invoice ?? data?.object ?? data;
        const id = invoice?.id ?? invoice?.invoice_id ?? invoice?.invoiceId ?? data?.invoice_id ?? null;
        if (!id) return { type: 'UNKNOWN', eventType };
        const amountMoney = invoice?.amount_money ?? invoice?.amountMoney ?? data?.amount_money ?? data?.amountMoney ?? null;
        const status = invoice?.status ?? data?.status ?? null;
        const squareInvoice = {
          id: String(id),
          status: status != null ? String(status) : null,
          amount_money: amountMoney ?? null,
        };
        const amountCents = amountMoney?.amount != null ? Number(amountMoney.amount) : null;
        const type =
          eventType === 'invoice.payment_failed'
            ? 'INVOICE_PAYMENT_FAILED'
            : eventType === 'invoice.canceled'
              ? 'INVOICE_CANCELED'
              : eventType === 'invoice.refunded'
                ? 'INVOICE_REFUNDED'
                : eventType === 'invoice.updated'
                  ? 'INVOICE_UPDATED'
                  : 'INVOICE_PAYMENT_MADE';
        return { type, invoiceId: String(id), amountCents, squareInvoice };
      }
      case 'dispute.created':
      case 'dispute.updated':
      case 'dispute.closed':
      case 'dispute.canceled': {
        const dispute = data?.dispute ?? data;
        const paymentId = dispute?.payment_id ?? dispute?.paymentId ?? null;
        if (!dispute?.id || !paymentId) return { type: 'UNKNOWN', eventType };
        const amount = dispute?.amount ?? dispute?.amount_money ?? dispute?.amountMoney ?? null;
        const amountCents =
          amount && typeof amount === 'object'
            ? Number(amount.amount ?? amount.amount?.amount)
            : Number(amount);
        const currency = dispute?.currency ?? (amount && typeof amount === 'object' ? amount.currency : null) ?? null;
        // Square dispute objects may carry the payment note; when they do, use
        // it and avoid a round trip. The API fallback covers events that omit it.
        let note: string | null = dispute?.note ?? null;
        if (!note) {
          try {
            const squarePayment = await squareService.getPayment(String(paymentId));
            note = squarePayment?.note ?? null;
          } catch {
            note = null;
          }
        }
        return {
          type: 'DISPUTE_UPDATED',
          disputeId: String(dispute.id),
          paymentId: String(paymentId),
          status: dispute?.status ? String(dispute.status) : 'UNKNOWN',
          amountCents: Number.isFinite(amountCents) && Number.isFinite(Number(amountCents)) ? Math.round(Number(amountCents)) : null,
          currency: currency ? String(currency) : null,
          reason: dispute?.reason ?? null,
          note,
        };
      }
      case 'refund.created':
      case 'refund.updated':
      case 'refund.failed':
      case 'refund.canceled': {
        const refund = data?.refund ?? data;
        const paymentId = refund?.payment_id ?? refund?.paymentId ?? '';
        const refundId = refund?.id ?? refund?.refund_id ?? null;
        const refundStatus = refund?.status ?? refund?.refund_status ?? null;
        const amountMoney = refund?.amount_money ?? refund?.amountMoney ?? null;
        const amountCents = amountMoney?.amount != null ? Number(amountMoney.amount) : null;
        const currency = amountMoney?.currency ?? null;
        const reason = refund?.reason ?? null;
        const type =
          eventType === 'refund.updated'
            ? 'REFUND_UPDATED'
            : eventType === 'refund.failed' || eventType === 'refund.canceled'
              ? 'REFUND_FAILED'
              : 'REFUND_CREATED';
        return { type, paymentId, refundId, refundStatus, amountCents, currency, reason };
      }
      default:
        return { type: 'UNKNOWN', eventType };
    }
  }

  /**
   * Create a refund for a payment
   */
  async createRefund(
    paymentId: string,
    amountCents: number,
    reason: string,
    idempotencyKey?: string,
  ) {
    const response = await squareClient.refunds.refundPayment({
      idempotencyKey: idempotencyKey || 'refund-' + paymentId + '-' + Date.now(),
      paymentId,
      amountMoney: {
        amount: BigInt(amountCents),
        currency: 'USD',
      },
      reason,
    });
    return response.refund;
  }

  /**
   * Process a payment token from Square Web Payments SDK (Card, Apple Pay, Google Pay, Cash App)
   */
  async processPaymentToken(params: {
    sourceId: string;
    amountCents: number;
    currency?: string;
    referenceId?: string;
    note?: string;
    customerEmail?: string;
    idempotencyKey?: string;
  }) {
    const cents = Math.round(params.amountCents);
    let locationId = SQUARE_LOCATION_ID || process.env.SQUARE_LOCATION_ID || '';
    if (!locationId) {
      const loc = await this.getDefaultLocation();
      locationId = loc || 'main';
    }

    const idempotencyKey =
      params.idempotencyKey || `pbn_${params.referenceId || 'tok'}_${Date.now()}`;
    const resp = await fetch(`${SQUARE_BASE}/v2/payments`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        source_id: params.sourceId,
        idempotency_key: idempotencyKey,
        amount_money: {
          amount: cents,
          currency: params.currency || 'USD',
        },
        location_id: locationId,
        reference_id: params.referenceId,
        note: params.note || 'Pabandi Card Escrow Payment',
        buyer_email_address: params.customerEmail,
      }),
    });

    const data: any = await resp.json();
    if (!resp.ok || !data?.payment) {
      throw new Error(data?.errors?.[0]?.detail || 'Square card token payment failed');
    }
    return data.payment;
  }
}

export const squareService = new SquareService();
