import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  updateMany: vi.fn(),
  update: vi.fn(),
  findMany: vi.fn(),
  anomalyFindUnique: vi.fn(),
  sendOperatorAlert: vi.fn(),
}));

vi.mock('../../utils/database', () => ({
  prisma: {
    webhookOutboxEvent: {
      updateMany: mocks.updateMany,
      update: mocks.update,
      findMany: mocks.findMany,
    },
    paymentAnomaly: { findUnique: mocks.anomalyFindUnique },
  },
}));

vi.mock('../telegram-notification.service', () => ({
  telegramNotificationService: { sendOperatorAlert: mocks.sendOperatorAlert },
}));

import { dispatchDueWebhookOutbox } from '../outbox-dispatcher.service';

function outboxRow(overrides: Record<string, any> = {}): any {
  return {
    id: 'out_1',
    eventType: 'payment_anomaly',
    severity: 'HIGH',
    subjectType: 'PaymentAnomaly',
    subjectId: 'anom_1',
    payload: {
      anomalyId: 'anom_1',
      type: 'PAYOUT_METHOD_NOT_READY',
      externalId: 'ext_1',
      localEntityId: 'inv_1',
    },
    attempts: 0,
    status: 'PENDING',
    nextAttemptAt: null,
    ...overrides,
  };
}

function anomaly(overrides: Record<string, any> = {}): any {
  return {
    id: 'anom_1',
    type: 'PAYOUT_METHOD_NOT_READY',
    externalId: 'ext_1',
    localEntityId: 'inv_1',
    severity: 'HIGH',
    status: 'OPEN',
    payload: { invoiceId: 'inv_1', reason: 'no_payout_method_at_settlement' },
    metadata: { source: 'square-webhook' },
    createdAt: new Date('2026-12-19T12:00:00Z'),
    lastSeenAt: new Date('2026-12-19T12:00:00Z'),
    resolvedAt: null,
    resolution: null,
    ...overrides,
  };
}

describe('outbox dispatcher', () => {
  beforeEach(() => {
    mocks.updateMany.mockReset();
    mocks.update.mockReset();
    mocks.findMany.mockReset();
    mocks.anomalyFindUnique.mockReset();
    mocks.sendOperatorAlert.mockReset();

    // First call is the stale PROCESSING reaper (no rows); second is the claim.
    mocks.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValue({ count: 1 });
    mocks.update.mockResolvedValue({ id: 'out_1', status: 'SENT' });
    mocks.findMany.mockResolvedValue([outboxRow()]);
    mocks.anomalyFindUnique.mockResolvedValue(anomaly());
    mocks.sendOperatorAlert.mockResolvedValue(true);
  });

  it('claims a due anomaly, delivers it, and marks it SENT', async () => {
    const result = await dispatchDueWebhookOutbox(10);

    expect(result).toEqual({ processed: 1, sent: 1, failed: 0, skipped: 0 });

    // Reaper first, then the conditional PENDING -> PROCESSING claim.
    expect(mocks.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({ status: 'PROCESSING' }),
        data: expect.objectContaining({ status: 'PENDING' }),
      }),
    );
    expect(mocks.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({ id: 'out_1', status: 'PENDING' }),
        data: expect.objectContaining({ status: 'PROCESSING', attempts: { increment: 1 } }),
      }),
    );

    expect(mocks.sendOperatorAlert).toHaveBeenCalledTimes(1);
    const message = mocks.sendOperatorAlert.mock.calls[0][0] as string;
    expect(message).toContain('PAYMENT ANOMALY');
    expect(message).toContain('PAYOUT_METHOD_NOT_READY');
    expect(message).toContain('inv_1');
    expect(message).toContain('Outbox: out_1');

    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'out_1' },
        data: expect.objectContaining({ status: 'SENT', sentAt: expect.any(Date), lastError: null }),
      }),
    );
  });

  it('requeues a failed delivery with backoff and leaves it retryable', async () => {
    mocks.sendOperatorAlert.mockResolvedValue(false);

    const result = await dispatchDueWebhookOutbox(10);

    expect(result).toEqual({ processed: 1, sent: 0, failed: 1, skipped: 0 });
    const update = mocks.update.mock.calls[0][0];
    expect(update.data.status).toBe('PENDING');
    expect(update.data.lastError).toContain('Operator Telegram delivery failed');
    expect(update.data.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect(update.data.nextAttemptAt.getTime()).toBeLessThanOrEqual(Date.now() + 60_000);
  });

  it('marks an unsupported event type failed without retrying forever', async () => {
    mocks.findMany.mockResolvedValue([outboxRow({ eventType: 'test.unsupported' })]);

    const result = await dispatchDueWebhookOutbox(10);

    expect(result).toEqual({ processed: 1, sent: 0, failed: 1, skipped: 0 });
    expect(mocks.sendOperatorAlert).not.toHaveBeenCalled();
    const update = mocks.update.mock.calls[0][0];
    expect(update.data.status).toBe('PENDING');
    expect(update.data.lastError).toContain('Unsupported outbox event type');
  });

  it('marks a row FAILED once max attempts are exhausted', async () => {
    mocks.findMany.mockResolvedValue([outboxRow({ attempts: 7 })]);
    mocks.sendOperatorAlert.mockResolvedValue(false);

    const result = await dispatchDueWebhookOutbox(10);

    expect(result.failed).toBe(1);
    const update = mocks.update.mock.calls[0][0];
    expect(update.data.status).toBe('FAILED');
    expect(update.data.nextAttemptAt).toBeNull();
    expect(update.data.lastError).toContain('Operator Telegram delivery failed');
  });

  it('skips a row another instance claimed between the read and the claim', async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });

    const result = await dispatchDueWebhookOutbox(10);

    expect(result).toEqual({ processed: 1, sent: 0, failed: 0, skipped: 1 });
    expect(mocks.sendOperatorAlert).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
});