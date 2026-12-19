import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma, mockSend } = vi.hoisted(() => {
  const mockPrisma: any = {
    offrampIntent: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    invoice: { findUnique: vi.fn(), update: vi.fn() },
  };
  const mockSend = vi.fn();
  return { mockPrisma, mockSend };
});

vi.mock('../../utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../telegram-bot.service', () => ({ sendLivePayoutRequestToOperator: mockSend }));

import { ensureSquarePayoutDispatched } from '../square-payout-alert.service';

function offramp(overrides: Record<string, unknown> = {}) {
  return {
    id: 'off1',
    idempotencyKey: 'square_sp1',
    destinationRef: 'Raast ID / 0301234567890',
    quotePkr: 280000,
    amountUsdc: 97,
    metadata: JSON.stringify({ invoiceId: 'inv1', freelancerName: 'Biz', lpDispatched: false }),
    ...overrides,
  };
}

describe('ensureSquarePayoutDispatched', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.offrampIntent.findUnique.mockResolvedValue(offramp());
    mockPrisma.offrampIntent.findFirst.mockResolvedValue(null);
    mockPrisma.offrampIntent.update.mockResolvedValue({});
    mockPrisma.invoice.findUnique.mockResolvedValue({ id: 'inv1', notes: JSON.stringify({ lpDispatched: false }) });
    mockPrisma.invoice.update.mockResolvedValue({});
    mockSend.mockResolvedValue(undefined);
  });

  it('sends once and marks the off-ramp and invoice before a retry can skip it', async () => {
    const first = await ensureSquarePayoutDispatched({ invoiceId: 'inv1', paymentId: 'sp1' });
    expect(first).toEqual({ status: 'dispatched', offrampId: 'off1' });
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        amountPkr: 280000,
        destination: 'Raast ID / 0301234567890',
        claimId: 'off1',
        amountUsdc: 97,
        freelancerName: 'Biz',
      }),
    );
    expect(mockPrisma.offrampIntent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'off1' },
        data: expect.objectContaining({
          metadata: expect.objectContaining({ lpDispatched: true, dispatchedAt: expect.any(String) }),
        }),
      }),
    );
    expect(mockPrisma.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'inv1' },
        data: expect.objectContaining({ notes: expect.stringContaining('"lpDispatched":true') }),
      }),
    );

    mockPrisma.offrampIntent.findUnique.mockResolvedValue(
      offramp({ metadata: JSON.stringify({ invoiceId: 'inv1', freelancerName: 'Biz', lpDispatched: true }) }),
    );
    const second = await ensureSquarePayoutDispatched({ invoiceId: 'inv1', paymentId: 'sp1' });
    expect(second).toEqual({ status: 'already_dispatched', offrampId: 'off1' });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('does not mark anything when the send fails', async () => {
    mockSend.mockRejectedValue(new Error('telegram down'));

    const result = await ensureSquarePayoutDispatched({ invoiceId: 'inv1', paymentId: 'sp1' });

    expect(result.status).toBe('failed');
    expect(mockPrisma.offrampIntent.update).not.toHaveBeenCalled();
    expect(mockPrisma.invoice.update).not.toHaveBeenCalled();
  });

  it('falls back to the invoice metadata when the payment key is missing', async () => {
    mockPrisma.offrampIntent.findUnique.mockResolvedValue(null);
    mockPrisma.offrampIntent.findFirst.mockResolvedValue(offramp());

    const result = await ensureSquarePayoutDispatched({ invoiceId: 'inv1', paymentId: 'sp1' });

    expect(result).toEqual({ status: 'dispatched', offrampId: 'off1' });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('reports not found when no off-ramp exists', async () => {
    mockPrisma.offrampIntent.findUnique.mockResolvedValue(null);
    mockPrisma.offrampIntent.findFirst.mockResolvedValue(null);

    const result = await ensureSquarePayoutDispatched({ invoiceId: 'inv1', paymentId: 'sp1' });

    expect(result).toEqual({ status: 'not_found', reason: 'offramp_not_found' });
    expect(mockSend).not.toHaveBeenCalled();
  });
});
