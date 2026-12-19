import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma, mockSquare, mockSettleInvoice, mockSettleBooking, mockReconcile, mockSend, mockUniversal } = vi.hoisted(() => {
  const mockPrisma: any = {
    invoice: { findUnique: vi.fn() },
    booking: { findUnique: vi.fn() },
    escrow: { findUnique: vi.fn() },
    universalEscrow: { findUnique: vi.fn() },
    payment: { findUnique: vi.fn(), update: vi.fn() },
  };
  const mockSquare: any = {
    createCheckout: vi.fn(),
    getPayment: vi.fn(),
    createRefund: vi.fn(),
  };
  return {
    mockPrisma,
    mockSquare,
    mockSettleInvoice: vi.fn(),
    mockSettleBooking: vi.fn(),
    mockReconcile: vi.fn(),
    mockSend: vi.fn(),
    mockUniversal: { updateStatus: vi.fn() },
  };
});

vi.mock('../../utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../../services/squareCheckout.service', () => ({ squareService: mockSquare }));
vi.mock('../../services/squareSettlement', () => ({
  settleSquareInvoice: mockSettleInvoice,
  settleSquareBooking: mockSettleBooking,
}));
vi.mock('../../services/auto-reconciliation.service', () => ({ reconcileIncomingPayment: mockReconcile }));
vi.mock('../../services/telegram-bot.service', () => ({ sendLivePayoutRequestToOperator: mockSend }));
vi.mock('../../services/universal-escrow.service', () => ({ universalEscrowService: mockUniversal }));

import { createSquareCheckout, createSquareRefund } from '../squareCheckout.controller';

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

  it('uses the database booking amount, not the client amount', async () => {
    mockPrisma.booking.findUnique.mockResolvedValue({
      id: 'b1',
      depositAmount: 50,
      travelFee: 10,
      status: 'pending',
      depositStatus: null,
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

    const ok = res();
    await createSquareRefund(
      req({ paymentId: 'sp1', amount: 10, reason: 'test', idempotencyKey: 'k1' }, { id: 'owner1', role: 'BUSINESS_OWNER' }),
      ok,
      vi.fn(),
    );
    expect(ok.statusCode).toBe(200);
    expect(mockSquare.createRefund).toHaveBeenCalledWith('sp1', 1000, 'test', 'k1');
    expect(mockPrisma.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1' },
        data: expect.objectContaining({ refunded: true, refundAmount: 10 }),
      }),
    );
  });
});