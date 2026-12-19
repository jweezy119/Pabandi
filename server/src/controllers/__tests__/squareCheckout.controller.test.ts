import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma, mockSquare, mockSettleInvoice, mockSettleBooking, mockReconcile, mockSend, mockUniversal, mockProcessRefund } = vi.hoisted(() => {
  const mockPrisma: any = {
    invoice: { findUnique: vi.fn() },
    booking: { findUnique: vi.fn() },
    escrow: { findUnique: vi.fn() },
    universalEscrow: { findUnique: vi.fn() },
    payment: { findUnique: vi.fn(), update: vi.fn() },
    user: { findUnique: vi.fn() },
  };
  const mockSquare: any = {
    createCheckout: vi.fn(),
    getPayment: vi.fn(),
    createRefund: vi.fn(),
    verifyWebhook: vi.fn(),
    processWebhook: vi.fn(),
  };
  return {
    mockPrisma,
    mockSquare,
    mockSettleInvoice: vi.fn(),
    mockSettleBooking: vi.fn(),
    mockReconcile: vi.fn(),
    mockSend: vi.fn(),
    mockUniversal: { updateStatus: vi.fn() },
    mockProcessRefund: vi.fn(),
  };
});

vi.mock('../../utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../../services/squareCheckout.service', () => ({ squareService: mockSquare }));
vi.mock('../../services/squareSettlement', () => ({
  settleSquareInvoice: mockSettleInvoice,
  settleSquareBooking: mockSettleBooking,
  // Mirror the real helper: the invoice notes envelope carries grandTotal.
  getInvoiceAmountDueCents: (invoice: any) => {
    let parsed: any = {};
    try {
      parsed = invoice.notes ? JSON.parse(invoice.notes) : {};
    } catch {
      parsed = {};
    }
    const metadata = parsed.metadata && typeof parsed.metadata === 'object' ? parsed.metadata : parsed;
    return Math.round(Number(metadata.grandTotal ?? invoice.subtotal) * 100);
  },
  // Mirror the real helper: checkout must read grand total from the notes
  // envelope and refuse a taxed invoice that only has a subtotal.
  getInvoiceTotals: (invoice: any) => {
    let parsed: any = {};
    try {
      parsed = invoice.notes ? JSON.parse(invoice.notes) : {};
    } catch {
      parsed = {};
    }
    const metadata = parsed.metadata && typeof parsed.metadata === 'object' ? parsed.metadata : parsed;
    const grand = invoice.grandTotal ?? metadata.grandTotal;
    const taxAmount = Number(invoice.taxAmount ?? metadata.taxAmount ?? 0);
    const taxPercent = Number(invoice.taxPercent ?? metadata.taxPercent ?? 0);
    const depositAmount = Number(invoice.depositAmount ?? metadata.depositAmount ?? 0);
    const depositPercent = Number(invoice.depositPercent ?? metadata.depositPercent ?? 0);
    const base = {
      grandTotal: grand != null ? Number(grand) : Number(invoice.subtotal),
      taxAmount,
      taxPercent,
      depositAmount,
      depositPercent,
    };
    if (grand != null) return { status: 'ok', amountCents: Math.round(Number(grand) * 100), ...base };
    if (taxAmount > 0 || taxPercent > 0 || depositAmount > 0 || depositPercent > 0) {
      return { status: 'legacy_taxed_no_grand_total', subtotalCents: Math.round(Number(invoice.subtotal) * 100), ...base };
    }
    return { status: 'ok', amountCents: Math.round(Number(invoice.subtotal) * 100), ...base };
  },
}));
vi.mock('../../services/auto-reconciliation.service', () => ({ reconcileIncomingPayment: mockReconcile }));
vi.mock('../../services/telegram-bot.service', () => ({ sendLivePayoutRequestToOperator: mockSend }));
vi.mock('../../services/universal-escrow.service', () => ({ universalEscrowService: mockUniversal }));
vi.mock('../../services/squareRefund.service', () => ({ processSquareRefund: mockProcessRefund }));

import { createSquareCheckout, createSquareRefund, handleSquareWebhook } from '../squareCheckout.controller';

function res() {
  const r: any = { statusCode: 200, body: null, status(code: number) { r.statusCode = code; return r; }, json(body: any) { r.body = body; return r; } };
  return r;
}

function req(body: any, user: any = { id: 'u1', role: 'BUSINESS_OWNER' }) {
  return { body, user, header: () => undefined } as any;
}

describe('Square checkout/refund authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSquare.createCheckout.mockResolvedValue({ checkout: { url: 'https://square.example/pay' } });
    mockSquare.getPayment.mockResolvedValue({ amountMoney: { amount: 1000 } });
    mockSquare.createRefund.mockResolvedValue({ id: 'refund1' });
    mockSquare.verifyWebhook.mockResolvedValue(true);
    mockSquare.processWebhook.mockResolvedValue({ type: 'UNKNOWN', eventType: 'test' });
    mockPrisma.payment.update.mockResolvedValue({});
  });

  it('uses the database amount and canonical note for an invoice, ignoring the client amount', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue({
      id: 'inv1',
      number: 'INV-1',
      subtotal: 100,
      currency: 'USD',
      business: { raastId: '0301234567890', owner: { phone: '0301234567890' } },
    });

    const r = res();
    await createSquareCheckout(
      req({ referenceId: 'inv1', note: 'pabandi:invoice:inv1:INV-1', amount: 1, currency: 'USD' }),
      r,
      vi.fn(),
    );

    expect(mockSquare.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        referenceId: 'inv1',
        amount: 10000,
        currency: 'USD',
        note: 'pabandi:invoice:inv1:INV-1',
      }),
    );
    expect(r.body.target).toMatchObject({ kind: 'invoice', referenceId: 'inv1', amountCents: 10000 });
  });

  it('uses the invoice grand total when tax is stored in the notes envelope', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue({
      id: 'inv2',
      number: 'INV-2',
      subtotal: 100,
      currency: 'USD',
      notes: JSON.stringify({ text: '', metadata: { grandTotal: 120 } }),
      business: { raastId: '0301234567890', owner: { phone: '0301234567890' } },
    });

    const r = res();
    await createSquareCheckout(
      req({ referenceId: 'inv2', note: 'pabandi:invoice:inv2:INV-2', amount: 1 }),
      r,
      vi.fn(),
    );

    expect(mockSquare.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 12000 }),
    );
    expect(r.body.target).toMatchObject({ kind: 'invoice', amountCents: 12000 });
  });

  it('uses the database booking amount, not the client amount', async () => {
    mockPrisma.booking.findUnique.mockResolvedValue({
      id: 'b1',
      depositAmount: 50,
      travelFee: 10,
      status: 'pending',
      depositStatus: null,
      business: { raastId: '0301234567890', iban: null, owner: { phone: '0301234567890' } },
    });

    const r = res();
    await createSquareCheckout(
      req({ referenceId: 'b1', note: 'pabandi:booking:b1', amount: 1 }),
      r,
      vi.fn(),
    );

    expect(mockSquare.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ referenceId: 'b1', amount: 6000, note: 'pabandi:booking:b1' }),
    );
    expect(r.body.target).toMatchObject({ kind: 'booking', amountCents: 6000 });
  });

  it('rejects a booking whose business has no payout method', async () => {
    mockPrisma.booking.findUnique.mockResolvedValue({
      id: 'b1',
      depositAmount: 50,
      travelFee: 10,
      status: 'pending',
      depositStatus: null,
      business: { raastId: null, iban: null, owner: { phone: null, payoutMethod: null, payoutAccountRef: null, isPayoutVerified: false } },
    });

    const r = res();
    await createSquareCheckout(req({ referenceId: 'b1', note: 'pabandi:booking:b1' }), r, vi.fn());

    expect(r.statusCode).toBe(409);
    expect(r.body.success).toBe(false);
    expect(r.body.code).toBe('PAYOUT_METHOD_NOT_READY');
    expect(mockSquare.createCheckout).not.toHaveBeenCalled();
  });

  it('rejects an agent escrow whose payee has no verified payout method', async () => {
    mockPrisma.escrow.findUnique.mockResolvedValue({
      id: 'e1',
      status: 'PENDING',
      amount: 100,
      payee: { payoutMethod: null, payoutAccountRef: null, isPayoutVerified: false },
    });

    const r = res();
    await createSquareCheckout(req({ note: 'pabandi:agentescrow:e1' }), r, vi.fn());

    expect(r.statusCode).toBe(409);
    expect(r.body.success).toBe(false);
    expect(r.body.code).toBe('PAYOUT_METHOD_NOT_READY');
    expect(mockSquare.createCheckout).not.toHaveBeenCalled();
  });

  it('rejects a universal escrow whose seller has no verified payout method', async () => {
    mockPrisma.universalEscrow.findUnique.mockResolvedValue({
      referenceId: 'u1',
      status: 'draft',
      amount: 100,
      currency: 'USD',
      parties: [{ partyId: 'u2', role: 'seller' }],
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      payoutMethod: null,
      payoutAccountRef: null,
      isPayoutVerified: false,
    });

    const r = res();
    await createSquareCheckout(req({ note: 'pabandi:universalescrow:u1' }), r, vi.fn());

    expect(r.statusCode).toBe(409);
    expect(r.body.success).toBe(false);
    expect(r.body.code).toBe('PAYOUT_METHOD_NOT_READY');
    expect(mockSquare.createCheckout).not.toHaveBeenCalled();
  });

  it('rejects a non-owner from refunding a payment', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'p1',
      transactionId: 'sp1',
      amount: 100,
      currency: 'USD',
      refunded: false,
      refundAmount: 0,
      businessId: 'b1',
      business: { ownerId: 'owner1' },
    });

    const r = res();
    await createSquareRefund(
      req({ paymentId: 'sp1', amount: 10, reason: 'test', idempotencyKey: 'k1' }, { id: 'owner2', role: 'BUSINESS_OWNER' }),
      r,
      vi.fn(),
    );

    expect(r.statusCode).toBe(403);
    expect(r.body.success).toBe(false);
    expect(mockSquare.getPayment).not.toHaveBeenCalled();
  });

  it('caps a refund at the remaining Square amount', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'p1',
      transactionId: 'sp1',
      amount: 100,
      currency: 'USD',
      refunded: false,
      refundAmount: 6,
      businessId: 'b1',
      business: { ownerId: 'owner1' },
    });

    const r = res();
    await createSquareRefund(
      req({ paymentId: 'sp1', amount: 5, reason: 'test', idempotencyKey: 'k1' }, { id: 'owner1', role: 'BUSINESS_OWNER' }),
      r,
      vi.fn(),
    );

    expect(r.statusCode).toBe(400);
    expect(r.body.success).toBe(false);
    expect(mockSquare.createRefund).not.toHaveBeenCalled();
  });

  it('requires an idempotency key and records a successful refund', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'p1',
      transactionId: 'sp1',
      amount: 100,
      currency: 'USD',
      refunded: false,
      refundAmount: 0,
      businessId: 'b1',
      business: { ownerId: 'owner1' },
    });

    const noKey = res();
    await createSquareRefund(
      req({ paymentId: 'sp1', amount: 10, reason: 'test' }, { id: 'owner1', role: 'BUSINESS_OWNER' }),
      noKey,
      vi.fn(),
    );
    expect(noKey.statusCode).toBe(400);
    expect(mockSquare.getPayment).not.toHaveBeenCalled();

    mockProcessRefund.mockResolvedValue({
      status: 'processed',
      recordId: 'sqrf1',
      squareRefundId: 'refund1',
      amountCents: 1000,
      cumulativeCents: 1000,
      paymentId: 'sp1',
      entitlementReversed: true,
      manualReview: false,
      invoiceId: null,
      bookingId: null,
      offrampIntentId: null,
      reason: null,
    });

    const ok = res();
    await createSquareRefund(
      req({ paymentId: 'sp1', amount: 10, reason: 'test', idempotencyKey: 'k1' }, { id: 'owner1', role: 'BUSINESS_OWNER' }),
      ok,
      vi.fn(),
    );
    expect(ok.statusCode).toBe(200);
    expect(mockSquare.createRefund).toHaveBeenCalledWith('sp1', 1000, 'test', 'k1');
    expect(mockProcessRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: 'sp1',
        squareRefundId: 'refund1',
        idempotencyKey: 'k1',
        amountCents: 1000,
        source: 'manual',
      }),
    );
    expect(mockPrisma.payment.update).not.toHaveBeenCalled();
  });
  it('routes a Square refund webhook through the entitlement reversal', async () => {
    mockSquare.processWebhook.mockResolvedValue({
      type: 'REFUND_CREATED',
      paymentId: 'sp1',
      refundId: 'ref1',
      refundStatus: 'COMPLETED',
      amountCents: 1000,
      currency: 'USD',
      reason: 'Customer request',
    });
    mockProcessRefund.mockResolvedValue({
      status: 'processed',
      recordId: 'sqrf1',
      squareRefundId: 'ref1',
      amountCents: 1000,
      cumulativeCents: 1000,
      paymentId: 'sp1',
      entitlementReversed: true,
      manualReview: false,
      invoiceId: 'inv1',
      bookingId: null,
      offrampIntentId: null,
      reason: null,
    });

    const r = res();
    await handleSquareWebhook(
      {
        body: {},
        rawBody: '{"type":"refund.created"}',
        headers: { 'x-square-hmacsha256-signature': 'sig' },
        protocol: 'https',
        get: () => 'api.pabandi.com',
        originalUrl: '/webhooks/square',
      } as any,
      r,
      vi.fn(),
    );

    expect(mockProcessRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: 'sp1',
        squareRefundId: 'ref1',
        amountCents: 1000,
        currency: 'USD',
        squareStatus: 'COMPLETED',
        source: 'webhook',
      }),
    );
    expect(r.body).toMatchObject({ received: true, refund: expect.objectContaining({ status: 'processed' }) });
  });

});