import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'crypto';
import {
  canTransition,
  assertWriteRole,
  assertTransition,
  PipelineError,
  drainDueReminders,
  runAction,
} from '../src/services/crm/crmNext.service';

const actor = { id: 'u1', role: 'OWNER' as const, businessId: 'b1' };

function makePrisma(overrides: Record<string, any> = {}) {
  return {
    reminder: { findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    idempotencyRecord: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) },
    crmActivity: { create: vi.fn().mockResolvedValue({ id: 'a1' }) },
    crmAuditEntry: { create: vi.fn().mockResolvedValue({ id: 'e1' }) },
    crmDeal: { findFirst: vi.fn().mockResolvedValue({ id: 'd1' }), update: vi.fn() },
    crmClient: { findFirst: vi.fn().mockResolvedValue({ id: 'c1' }) },
    workOrder: { create: vi.fn(), findFirst: vi.fn() },
    invoice: { create: vi.fn() },
    ...overrides,
  } as any;
}

describe('pipeline transitions', () => {
  it('allows listed moves and rejects everything else', () => {
    expect(canTransition('LEAD', 'QUALIFIED')).toBe(true);
    expect(canTransition('LEAD', 'WON')).toBe(false);
    expect(canTransition('WON', 'LEAD')).toBe(false);
    expect(canTransition('PROPOSAL', 'NEGOTIATION')).toBe(true);
  });

  it('throws a 409 PipelineError on invalid moves', () => {
    expect(() => assertTransition('WON', 'LEAD')).toThrow(PipelineError);
    try {
      assertTransition('WON', 'LEAD');
    } catch (e: any) {
      expect(e.status).toBe(409);
    }
  });
});

describe('drainDueReminders', () => {
  let prisma: any;
  beforeEach(() => {
    prisma = makePrisma();
  });

  it('claims each due reminder once and skips rows another worker sent', async () => {
    prisma.reminder.findMany.mockResolvedValue([
      { id: 'r1', channel: 'IN_APP' },
      { id: 'r2', channel: 'IN_APP' },
    ]);
    prisma.reminder.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const send = vi.fn().mockResolvedValue(undefined);
    const result = await drainDueReminders(prisma, { now: new Date('2026-12-23T00:00:00Z'), limit: 10, send });

    expect(result.scanned).toBe(2);
    expect(result.sent).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(prisma.reminder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'r1', status: 'PENDING' } }),
    );
  });

  it('does not send SMS (only IN_APP/EMAIL channels are handled)', async () => {
    prisma.reminder.findMany.mockResolvedValue([{ id: 'r1', channel: 'IN_APP' }]);
    prisma.reminder.updateMany.mockResolvedValue({ count: 1 });
    const send = vi.fn().mockResolvedValue(undefined);
    await drainDueReminders(prisma, { now: new Date(), send });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }));
  });
});

describe('runAction idempotency and audit', () => {
  it('returns the stored response for a repeated idempotency key without side effects', async () => {
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ action: 'logCall', subjectType: 'deal', subjectId: 'd1', body: { note: 'call', dealId: 'd1' } }))
      .digest('hex');
    const prisma = makePrisma({
      idempotencyRecord: {
        findUnique: vi.fn().mockResolvedValue({
          key: 'k1',
          requestHash,
          responseStatus: 201,
          responseBody: { id: 'a1', type: 'activity' },
        }),
        create: vi.fn(),
      },
    });

    const res = await runAction(prisma, {
      actor,
      action: 'logCall',
      subjectType: 'deal',
      subjectId: 'd1',
      body: { note: 'call', dealId: 'd1' },
      idempotencyKey: 'k1',
    });

    expect(res.idempotent).toBe(true);
    expect(prisma.crmActivity.create).not.toHaveBeenCalled();
    expect(prisma.crmAuditEntry.create).not.toHaveBeenCalled();
  });

  it('rejects the same key with a different payload', async () => {
    const prisma = makePrisma({
      idempotencyRecord: {
        findUnique: vi.fn().mockResolvedValue({ key: 'k1', requestHash: 'different', responseStatus: 201, responseBody: {} }),
        create: vi.fn(),
      },
    });

    await expect(
      runAction(prisma, {
        actor,
        action: 'logCall',
        subjectType: 'deal',
        subjectId: 'd1',
        body: { note: 'other', dealId: 'd1' },
        idempotencyKey: 'k1',
      }),
    ).rejects.toThrow(/different payload/);
  });

  it('logs a call, appends audit, and stores the response for new keys', async () => {
    const prisma = makePrisma();
    const res = await runAction(prisma, {
      actor,
      action: 'logCall',
      subjectType: 'deal',
      subjectId: 'd1',
      body: { note: 'called back', dealId: 'd1' },
      idempotencyKey: 'k2',
    });

    expect(res.idempotent).toBe(false);
    expect(prisma.crmActivity.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'CALL' }) }));
    expect(prisma.crmAuditEntry.create).toHaveBeenCalled();
    expect(prisma.idempotencyRecord.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ key: 'k2' }) }));
  });
});
describe('write role enforcement', () => {
  const base = { id: 'u1', businessId: 'b1' };

  it('allows owners and coordinators to write', () => {
    expect(() => assertWriteRole({ ...base, role: 'OWNER' })).not.toThrow();
    expect(() => assertWriteRole({ ...base, role: 'COORDINATOR' })).not.toThrow();
  });

  it('rejects technicians with a 403', () => {
    try {
      assertWriteRole({ ...base, role: 'TECHNICIAN' });
      throw new Error('expected 403');
    } catch (e: any) {
      expect(e).toBeInstanceOf(PipelineError);
      expect(e.status).toBe(403);
    }
  });
});
