import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma, mockTx, mockSquare } = vi.hoisted(() => {
  const mockTx: any = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'p1', transactionId: 'sp1' }]),
    squareRefund: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    invoice: { findUnique: vi.fn(), updateMany: vi.fn() },
    offrampIntent: { findUnique: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
    universalEscrow: { findUnique: vi.fn(), updateMany: vi.fn() },
    booking: { findUnique: vi.fn(), updateMany: vi.fn() },
    escrow: { findUnique: vi.fn(), updateMany: vi.fn() },
    payment: { update: vi.fn() },
  };
  const mockPrisma: any = {
    $transaction: vi.fn(),
    payment: { findUnique: vi.fn() },
  };
  const mockSquare: any = { getPayment: vi.fn() };
  return { mockPrisma, mockTx, mockSquare };
});

vi.mock('../../utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../squareCheckout.service', () => ({ squareService: mockSquare }));

import { processSquareRefund } from '../squareRefund.service';

function payment(opts: {
  note: string;
  squareAmountCents: number;
  localAmountCents: number;
  bookingId?: string | null;
}) {
  mockSquare.getPayment.mockResolvedValue({
    id: 'sp1',
    note: opts.note,
    amount_money: { amount: opts.squareAmountCents, currency: 'USD' },
  });
  mockPrisma.payment.findUnique.mockResolvedValue({
    id: 'p1',
    transactionId: 'sp1',
    amount: opts.localAmountCents / 100,
    currency: 'USD',
    bookingId: opts.bookingId ?? null,
    gatewayResponse: {},
  });
}

function refund(overrides: Record<string, unknown> = {}) {
  return {
    paymentId: 'sp1',
    squareRefundId: 'ref1',
    idempotencyKey: 'key1',
    amountCents: 10000,
    currency: 'USD',
    squareStatus: 'COMPLETED',
    reason: 'Customer request',
    source: 'webhook' as const,
    ...overrides,
  };
}

function resetTxDefaults() {
  mockTx.squareRefund.findUnique.mockResolvedValue(null);
  mockTx.squareRefund.findMany.mockResolvedValue([]);
  mockTx.squareRefund.create.mockImplementation(async (args: any) => ({ id: args.data.id, ...args.data }));
  mockTx.squareRefund.update.mockImplementation(async ({ where, data }: any) => ({ id: where.id, ...data }));
  mockTx.payment.update.mockResolvedValue({});
  mockTx.invoice.findUnique.mockResolvedValue(null);
  mockTx.invoice.updateMany.mockResolvedValue({ count: 1 });
  mockTx.offrampIntent.findUnique.mockResolvedValue(null);
  mockTx.offrampIntent.findFirst.mockResolvedValue(null);
  mockTx.offrampIntent.updateMany.mockResolvedValue({ count: 1 });
  mockTx.universalEscrow.findUnique.mockResolvedValue(null);
  mockTx.universalEscrow.updateMany.mockResolvedValue({ count: 1 });
  mockTx.booking.findUnique.mockResolvedValue(null);
  mockTx.booking.updateMany.mockResolvedValue({ count: 1 });
  mockTx.escrow.findUnique.mockResolvedValue(null);
  mockTx.escrow.updateMany.mockResolvedValue({ count: 1 });
}

describe('processSquareRefund entitlement reversal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: any) => cb(mockTx));
    resetTxDefaults();
  });

  it('reverses an invoice and its pending off-ramp on a full completed refund', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 10000 });
    mockTx.invoice.findUnique.mockResolvedValue({ id: 'inv1', status: 'PAID', notes: '{}' });

    const result = await processSquareRefund(refund());

    expect(result.status).toBe('processed');
    expect(result.entitlementReversed).toBe(true);
    expect(mockTx.invoice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'inv1', status: { in: ['PAID', 'paid'] } }),
        data: expect.objectContaining({ status: 'REFUNDED' }),
      }),
    );
    expect(mockTx.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ refunded: true, refundAmount: 100 }),
      }),
    );
    expect(mockTx.squareRefund.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'COMPLETED', manualReview: false }) }),
    );
  });

  it('leaves the invoice active on a partial refund and records the paid balance', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 10000 });
    mockTx.invoice.findUnique.mockResolvedValue({ id: 'inv1', status: 'PAID', notes: '{}' });

    const result = await processSquareRefund(refund({ amountCents: 6000 }));

    expect(result.status).toBe('partial');
    expect(result.entitlementReversed).toBe(false);
    expect(mockTx.invoice.updateMany).not.toHaveBeenCalled();
    expect(mockTx.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ refunded: false, refundAmount: 60 }),
      }),
    );
    expect(mockTx.squareRefund.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PARTIAL' }) }),
    );
  });

  it('uses the Square payment total, not the stale local row, to decide completion', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 9000 });
    mockTx.invoice.findUnique.mockResolvedValue({ id: 'inv1', status: 'PAID', notes: '{}' });

    const result = await processSquareRefund(refund({ amountCents: 9000 }));

    expect(result.status).toBe('partial');
    expect(result.entitlementReversed).toBe(false);
    expect(mockTx.invoice.updateMany).not.toHaveBeenCalled();
  });

  it('treats a refund as complete when Square says the payment is 10000 and the local row is lower', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 9000 });
    mockTx.invoice.findUnique.mockResolvedValue({ id: 'inv1', status: 'PAID', notes: '{}' });

    const result = await processSquareRefund(refund({ amountCents: 10000 }));

    expect(result.status).toBe('processed');
    expect(result.entitlementReversed).toBe(true);
    expect(mockTx.invoice.updateMany).toHaveBeenCalled();
  });

  it('does not reverse an invoice whose off-ramp is already matched with an LP', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 10000 });
    mockTx.offrampIntent.findUnique.mockResolvedValue({ id: 'off1', status: 'MATCHED' });
    mockTx.invoice.findUnique.mockResolvedValue({ id: 'inv1', status: 'PAID', notes: '{}' });

    const result = await processSquareRefund(refund());

    expect(result.status).toBe('manual_review');
    expect(result.entitlementReversed).toBe(false);
    expect(result.reason).toBe('offramp_MATCHED');
    expect(mockTx.invoice.updateMany).not.toHaveBeenCalled();
  });

  it('does not reverse an invoice whose off-ramp already settled', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 10000 });
    mockTx.offrampIntent.findUnique.mockResolvedValue({ id: 'off1', status: 'SETTLED' });
    mockTx.invoice.findUnique.mockResolvedValue({ id: 'inv1', status: 'PAID', notes: '{}' });

    const result = await processSquareRefund(refund());

    expect(result.status).toBe('manual_review');
    expect(result.entitlementReversed).toBe(false);
    expect(result.reason).toBe('offramp_settled');
    expect(mockTx.invoice.updateMany).not.toHaveBeenCalled();
    expect(mockTx.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ refunded: true, refundAmount: 100 }),
      }),
    );
  });

  it('records a pending Square refund without touching the payment or entitlement', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 10000 });
    mockTx.invoice.findUnique.mockResolvedValue({ id: 'inv1', status: 'PAID', notes: '{}' });

    const result = await processSquareRefund(refund({ squareStatus: 'PENDING' }));

    expect(result.status).toBe('pending');
    expect(result.entitlementReversed).toBe(false);
    expect(mockTx.invoice.updateMany).not.toHaveBeenCalled();
    expect(mockTx.payment.update).not.toHaveBeenCalled();
    expect(mockTx.squareRefund.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'REQUESTED' }) }),
    );
  });

  it('records a failed Square refund without touching the payment or entitlement', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 10000 });
    mockTx.invoice.findUnique.mockResolvedValue({ id: 'inv1', status: 'PAID', notes: '{}' });

    const result = await processSquareRefund(refund({ squareStatus: 'FAILED' }));

    expect(result.status).toBe('failed');
    expect(result.reason).toBe('square_refund_failed');
    expect(mockTx.invoice.updateMany).not.toHaveBeenCalled();
    expect(mockTx.payment.update).not.toHaveBeenCalled();
    expect(mockTx.squareRefund.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('is a no-op when the same Square refund is redelivered', async () => {
    payment({ note: 'pabandi:invoice:inv1:INV-1', squareAmountCents: 10000, localAmountCents: 10000 });
    mockTx.squareRefund.findUnique.mockResolvedValue({
      id: 'sqrf1',
      squareRefundId: 'ref1',
      amountCents: 10000,
      status: 'COMPLETED',
      invoiceId: 'inv1',
      bookingId: null,
      offrampIntentId: null,
      offrampStatus: null,
    });
    mockTx.squareRefund.findMany.mockResolvedValue([{ id: 'sqrf1', amountCents: 10000 }]);

    const result = await processSquareRefund(refund());

    expect(result.status).toBe('duplicate');
    expect(result.entitlementReversed).toBe(true);
    expect(result.cumulativeCents).toBe(10000);
    expect(mockTx.invoice.updateMany).not.toHaveBeenCalled();
    expect(mockTx.payment.update).not.toHaveBeenCalled();
  });

  it('reverses a booking deposit through its universal escrow', async () => {
    payment({
      note: 'pabandi:booking:b1',
      squareAmountCents: 10000,
      localAmountCents: 10000,
      bookingId: 'b1',
    });
    mockTx.universalEscrow.findUnique.mockResolvedValue({ status: 'funded' });
    mockTx.booking.findUnique.mockResolvedValue({ id: 'b1', depositStatus: 'funded' });

    const result = await processSquareRefund(refund());

    expect(result.status).toBe('processed');
    expect(result.entitlementReversed).toBe(true);
    expect(mockTx.universalEscrow.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ referenceId: 'booking:b1', status: 'funded' }),
        data: expect.objectContaining({ status: 'refunded' }),
      }),
    );
    expect(mockTx.booking.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'b1', depositStatus: { not: 'refunded' } }),
        data: expect.objectContaining({ depositStatus: 'refunded' }),
      }),
    );
  });

  it('reverses a pending agent marketplace escrow', async () => {
    payment({ note: 'pabandi:agentescrow:e1', squareAmountCents: 5000, localAmountCents: 5000 });
    mockTx.escrow.findUnique.mockResolvedValue({ status: 'PENDING' });

    const result = await processSquareRefund(refund({ amountCents: 5000 }));

    expect(result.status).toBe('processed');
    expect(result.entitlementReversed).toBe(true);
    expect(mockTx.escrow.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'e1', status: { in: ['PENDING', 'HELD'] } }),
        data: expect.objectContaining({ status: 'REFUNDED' }),
      }),
    );
  });
});
