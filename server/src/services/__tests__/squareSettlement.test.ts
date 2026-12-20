import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma, mockTx, mockAssess } = vi.hoisted(() => {
  const mockTx: any = {
    invoice: { updateMany: vi.fn() },
    paymentAnomaly: { create: vi.fn().mockResolvedValue({ id: 'anom1' }) },
    webhookOutboxEvent: { create: vi.fn().mockResolvedValue({ id: 'out1' }) },
    offrampIntent: { create: vi.fn() },
    universalEscrow: { findUnique: vi.fn(), updateMany: vi.fn() },
    booking: { updateMany: vi.fn() },
  };
  const mockPrisma: any = {
    $transaction: vi.fn(),
    invoice: { findUnique: vi.fn() },
    booking: { findUnique: vi.fn() },
    feeSettlementPolicy: { findUnique: vi.fn().mockResolvedValue(null) },
    merchantFeeStatement: { findMany: vi.fn().mockResolvedValue([]) },
    feeAssessment: { findMany: vi.fn().mockResolvedValue([]), aggregate: vi.fn().mockResolvedValue({ _sum: { feeCents: 0 } }) },
  };
  return { mockPrisma, mockTx, mockAssess: vi.fn() };
});

vi.mock('../../utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../fee-assessment.service', () => ({ assessFeeSafe: mockAssess }));
vi.mock('../booking-escrow.service', () => ({ bookingEscrowReference: vi.fn(() => 'ref1') }));
vi.mock('../booking-escrow.rules', () => ({ canTransition: vi.fn(() => true) }));

import { settleSquareBooking, settleSquareInvoice } from '../squareSettlement';

describe('Square settlement helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: any) => cb(mockTx));
    mockTx.invoice.updateMany.mockResolvedValue({ count: 1 });
    mockTx.offrampIntent.create.mockResolvedValue({
      id: 'off1',
      destinationRef: 'Raast ID / 0301234567890',
      metadata: { freelancerName: 'Biz' },
    });
    mockTx.universalEscrow.findUnique.mockResolvedValue({ status: 'draft' });
    mockTx.universalEscrow.updateMany.mockResolvedValue({ count: 1 });
    mockTx.booking.updateMany.mockResolvedValue({ count: 1 });
    mockAssess.mockResolvedValue({ feeCents: 300 });
  });

  const invoice = {
    id: 'inv1',
    subtotal: 100,
    currency: 'USD',
    status: 'PENDING',
    businessId: 'biz1',
    notes: '{"existing":true}',
    business: {
      id: 'biz1',
      name: 'Biz',
      raastId: '0301234567890',
      owner: { phone: '0301234567890', firstName: 'A', lastName: 'B' },
    },
  };

  it('settles an invoice and commits the invoice + offramp atomically', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue(invoice);

    const outcome = await settleSquareInvoice({
      invoiceId: 'inv1',
      paymentId: 'pay1',
      amountCents: 10000,
      currency: 'USD',
      clientId: 'client1',
      source: 'test',
    });

    expect(outcome.status).toBe('settled');
    if (outcome.status !== 'settled') return;
    expect(outcome.offrampIntentId).toBe('off1');
    expect(outcome.feeCents).toBe(300);
    expect(outcome.netUsdc).toBe(97);

    expect(mockTx.invoice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'inv1',
          status: { notIn: ['PAID', 'paid', 'REFUNDED', 'refunded'] },
        },
        data: expect.objectContaining({ status: 'PAID', paidAt: expect.any(Date) }),
      }),
    );

    const offramp = mockTx.offrampIntent.create.mock.calls[0][0].data;
    expect(offramp.lockedTxHash).toBe('square_pay1');
    expect(offramp.idempotencyKey).toBe('square_pay1');
    expect(offramp.amountUsdc).toBe(97);
    expect(offramp.metadata).toMatchObject({ invoiceId: 'inv1', freelancerName: expect.stringContaining('Biz') });
  });

  it('settles the invoice grand total, not the pre-tax subtotal', async () => {
    const taxed = {
      ...invoice,
      subtotal: 100,
      notes: JSON.stringify({ text: '', metadata: { grandTotal: 120 } }),
    };
    mockPrisma.invoice.findUnique.mockResolvedValue(taxed);

    const outcome = await settleSquareInvoice({
      invoiceId: 'inv1',
      paymentId: 'pay1',
      amountCents: 12000,
      currency: 'USD',
      clientId: 'client1',
      source: 'test',
    });

    expect(outcome.status).toBe('settled');
    if (outcome.status !== 'settled') return;
    expect(outcome.amountCents).toBe(12000);
    expect(mockTx.offrampIntent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ amountUsdc: 117 }) }),
    );
  });

  it('does not settle a subtotal-only payment against a taxed invoice', async () => {
    const taxed = {
      ...invoice,
      subtotal: 100,
      notes: JSON.stringify({ text: '', metadata: { grandTotal: 120 } }),
    };
    mockPrisma.invoice.findUnique.mockResolvedValue(taxed);

    const outcome = await settleSquareInvoice({
      invoiceId: 'inv1',
      paymentId: 'pay1',
      amountCents: 10000,
      currency: 'USD',
      clientId: 'client1',
      source: 'test',
    });

    expect(outcome).toEqual({ status: 'ignored', invoiceId: 'inv1', reason: 'amount_mismatch' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not settle an amount mismatch', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue(invoice);

    const outcome = await settleSquareInvoice({
      invoiceId: 'inv1',
      paymentId: 'pay1',
      amountCents: 5000,
      currency: 'USD',
      clientId: 'client1',
      source: 'test',
    });

    expect(outcome).toEqual({ status: 'ignored', invoiceId: 'inv1', reason: 'amount_mismatch' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockAssess).not.toHaveBeenCalled();
  });

  it('does not settle an already paid invoice twice', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue({ ...invoice, status: 'PAID' });

    const outcome = await settleSquareInvoice({
      invoiceId: 'inv1',
      paymentId: 'pay1',
      amountCents: 10000,
      currency: 'USD',
      clientId: 'client1',
      source: 'test',
    });

    expect(outcome).toEqual({ status: 'duplicate', invoiceId: 'inv1' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('settles the invoice but blocks the payout and alerts when no payout method exists', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue({
      ...invoice,
      business: { id: 'biz1', name: 'Biz', raastId: null, iban: null, owner: { phone: null } },
    });

    const outcome = await settleSquareInvoice({
      invoiceId: 'inv1',
      paymentId: 'pay1',
      amountCents: 10000,
      currency: 'USD',
      clientId: 'client1',
      source: 'test',
    });

    expect(outcome.status).toBe('settled');
    if (outcome.status !== 'settled') return;
    expect(outcome.payoutBlocked).toBe(true);
    expect(outcome.payoutStatus).toBe('BLOCKED');
    expect(outcome.offrampIntentId).toBe('');
    expect(mockTx.offrampIntent.create).not.toHaveBeenCalled();
    expect(mockTx.paymentAnomaly.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: 'PAYOUT_METHOD_NOT_READY' }) }),
    );
    expect(mockTx.webhookOutboxEvent.create).toHaveBeenCalled();
  });

  it('funds a booking and its escrow atomically', async () => {
    mockPrisma.booking.findUnique.mockResolvedValue({
      id: 'b1',
      depositAmount: 50,
      travelFee: 10,
      status: 'pending',
      depositStatus: null,
      businessId: 'biz1',
    });

    const outcome = await settleSquareBooking({
      bookingId: 'b1',
      paymentId: 'pay2',
      amountCents: 6000,
      currency: 'USD',
      source: 'test',
    });

    expect(outcome).toEqual({ status: 'settled', bookingId: 'b1', amountCents: 6000, currency: 'USD' });
    expect(mockTx.universalEscrow.updateMany).toHaveBeenCalledWith({
      where: { referenceId: 'ref1', status: 'draft' },
      data: { status: 'funded' },
    });
    expect(mockTx.booking.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'b1',
          depositStatus: { notIn: ['funded', 'refunded'] },
          status: { notIn: ['cancelled', 'refunded', 'no_show'] },
        }),
        data: expect.objectContaining({
          depositStatus: 'funded',
          paidVia: 'square',
          depositPaid: true,
          status: 'confirmed',
        }),
      }),
    );
    expect(mockAssess).toHaveBeenCalledWith(
      expect.objectContaining({ sourceType: 'booking_deposit', sourceId: 'b1', chargeCents: 6000 }),
    );
  });

  it('does not fund a booking for an amount mismatch or cancelled booking', async () => {
    mockPrisma.booking.findUnique.mockResolvedValue({
      id: 'b1',
      depositAmount: 50,
      travelFee: 10,
      status: 'pending',
      depositStatus: null,
      businessId: 'biz1',
    });

    const outcome = await settleSquareBooking({
      bookingId: 'b1',
      paymentId: 'pay2',
      amountCents: 5000,
      currency: 'USD',
      source: 'test',
    });
    expect(outcome).toEqual({ status: 'ignored', bookingId: 'b1', reason: 'amount_mismatch' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    mockPrisma.booking.findUnique.mockResolvedValue({
      id: 'b1',
      depositAmount: 50,
      travelFee: 10,
      status: 'cancelled',
      depositStatus: null,
      businessId: 'biz1',
    });
    const cancelled = await settleSquareBooking({
      bookingId: 'b1',
      paymentId: 'pay2',
      amountCents: 6000,
      currency: 'USD',
      source: 'test',
    });
    expect(cancelled).toEqual({ status: 'ignored', bookingId: 'b1', reason: 'booking_not_active' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});