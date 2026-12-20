import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listPayments: vi.fn(),
  alreadyReconciled: vi.fn(),
  reconcileIncomingPayment: vi.fn(),
  recordSquareAnomaly: vi.fn(),
}));

vi.mock('../squareCheckout.service', () => ({
  squareClient: { payments: { list: mocks.listPayments } },
}));

vi.mock('../auto-reconciliation.service', () => ({
  alreadyReconciled: mocks.alreadyReconciled,
  reconcileIncomingPayment: mocks.reconcileIncomingPayment,
}));

vi.mock('../square-anomaly.service', () => ({
  recordSquareAnomaly: mocks.recordSquareAnomaly,
}));

import { reconcileRecentSquarePayments } from '../reconciliation-sweep.service';

function payment(overrides: Record<string, any> = {}): any {
  return {
    id: 'pay_1',
    status: 'COMPLETED',
    createdAt: '2026-12-19T12:00:00Z',
    amountMoney: { amount: 15000n, currency: 'USD' },
    note: 'pabandi:invoice:inv_1:INV-0042',
    ...overrides,
  };
}

describe('reconciliation sweep', () => {
  const originalAutoMatch = process.env.RECONCILIATION_AUTO_MATCH;

  beforeEach(() => {
    process.env.RECONCILIATION_AUTO_MATCH = 'true';
    mocks.listPayments.mockReset();
    mocks.alreadyReconciled.mockReset();
    mocks.reconcileIncomingPayment.mockReset();
    mocks.recordSquareAnomaly.mockReset();

    mocks.listPayments.mockResolvedValue({ data: [], response: { cursor: undefined } });
    mocks.alreadyReconciled.mockResolvedValue(false);
    mocks.reconcileIncomingPayment.mockResolvedValue({ status: 'matched' });
    mocks.recordSquareAnomaly.mockResolvedValue({ id: 'anom_1' });
  });

  afterEach(() => {
    if (originalAutoMatch === undefined) delete process.env.RECONCILIATION_AUTO_MATCH;
    else process.env.RECONCILIATION_AUTO_MATCH = originalAutoMatch;
  });

  it('reconciles a completed invoice payment with a missed webhook', async () => {
    mocks.listPayments.mockResolvedValue({
      data: [payment()],
      response: { cursor: undefined },
    });

    const result = await reconcileRecentSquarePayments();

    expect(result).toMatchObject({
      scanned: 1,
      skipped: 0,
      matched: 1,
      queued: 0,
      orphan: 0,
      duplicates: 0,
      errors: 0,
      disabled: false,
    });
    expect(mocks.reconcileIncomingPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentRef: 'square:pay_1',
        rail: 'square',
        amount: 150,
        invoiceId: 'inv_1',
        currency: 'USD',
        paidAt: expect.any(Date),
      }),
    );
    expect(mocks.listPayments).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 100, sortField: 'CREATED_AT', sortOrder: 'DESC' }),
    );
    const request = mocks.listPayments.mock.calls[0][0];
    expect(typeof request.beginTime).toBe('string');
    expect(typeof request.endTime).toBe('string');
  });

  it('skips pending payments, booking notes, and already-reconciled invoices', async () => {
    mocks.listPayments.mockResolvedValue({
      data: [
        payment({ id: 'pay_pending', status: 'PENDING' }),
        payment({ id: 'pay_booking', note: 'pabandi:booking:b_1' }),
        payment({ id: 'pay_already', note: 'pabandi:invoice:inv_2:INV-2' }),
      ],
      response: { cursor: undefined },
    });
    mocks.alreadyReconciled.mockImplementation(async (ref: string) => ref === 'square:pay_already');

    const result = await reconcileRecentSquarePayments();

    expect(result).toMatchObject({
      scanned: 3,
      skipped: 2,
      duplicates: 1,
      matched: 0,
      errors: 0,
    });
    expect(mocks.reconcileIncomingPayment).not.toHaveBeenCalled();
  });

  it('follows pagination cursors', async () => {
    mocks.listPayments
      .mockResolvedValueOnce({
        data: [payment({ id: 'pay_1', note: 'pabandi:invoice:inv_1:INV-1' })],
        response: { cursor: 'c1' },
      })
      .mockResolvedValueOnce({
        data: [payment({ id: 'pay_2', note: 'pabandi:invoice:inv_2:INV-2' })],
        response: { cursor: undefined },
      });

    const result = await reconcileRecentSquarePayments();

    expect(result).toMatchObject({ scanned: 2, matched: 2 });
    expect(mocks.listPayments).toHaveBeenCalledTimes(2);
    expect(mocks.listPayments.mock.calls[1][0].cursor).toBe('c1');
  });

  it('records a HIGH anomaly when a payment reconciliation throws and continues', async () => {
    mocks.listPayments.mockResolvedValue({
      data: [
        payment({ id: 'pay_1', note: 'pabandi:invoice:inv_1:INV-1' }),
        payment({ id: 'pay_2', note: 'pabandi:invoice:inv_2:INV-2' }),
      ],
      response: { cursor: undefined },
    });
    mocks.reconcileIncomingPayment
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValueOnce({ status: 'matched' });

    const result = await reconcileRecentSquarePayments();

    expect(result).toMatchObject({ scanned: 2, matched: 1, errors: 1 });
    expect(mocks.recordSquareAnomaly).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RECONCILIATION_SWEEP_ERROR',
        externalId: 'square:pay_1',
        localEntityId: 'inv_1',
        severity: 'HIGH',
      }),
    );
  });

  it('does nothing when automatic reconciliation is disabled', async () => {
    process.env.RECONCILIATION_AUTO_MATCH = 'false';

    const result = await reconcileRecentSquarePayments();

    expect(result.disabled).toBe(true);
    expect(mocks.listPayments).not.toHaveBeenCalled();
  });
});