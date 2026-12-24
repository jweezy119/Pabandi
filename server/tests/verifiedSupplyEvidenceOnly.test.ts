import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ evidenceFindMany: vi.fn() }));

vi.mock('../src/utils/database', () => ({
  prisma: { verificationEvidence: { findMany: h.evidenceFindMany } },
}));

import { evaluateSuppliers } from '../src/services/verifiedSupply.service';

const future = new Date(Date.now() + 365 * 86400000);
const past = new Date(Date.now() - 86400000);

function evidence(holderId: string, type: string, expiresAt: Date, status = 'VERIFIED') {
  return {
    id: `${holderId}-${type}`,
    holderType: 'BUSINESS',
    holderId,
    type,
    status,
    method: 'DOCUMENT_REVIEW',
    checkedAt: new Date(),
    expiresAt,
    issuer: 'Fixture',
    jurisdiction: 'IL',
  } as any;
}

const shop = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'b_nolegacy',
    name: 'No Legacy Flags Auto',
    state: 'IL',
    country: 'US',
    isActive: true,
    isVerified: false,
    owner: { trustPassport: { verified: false, fraudFlag: false } },
    services: [],
    ...overrides,
  }) as any;

describe('evaluateSuppliers evidence-only gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('accepts a shop with valid evidence even without isVerified or a verified passport', async () => {
    h.evidenceFindMany.mockResolvedValue([
      evidence('b_nolegacy', 'BUSINESS_REGISTRATION', future),
      evidence('b_nolegacy', 'INSURANCE_COI', future),
      evidence('b_nolegacy', 'IDENTITY_KYB', future),
    ]);

    const result = await evaluateSuppliers([shop()]);
    const evaluation = result.get('b_nolegacy');

    expect(evaluation?.eligible).toBe(true);
    expect(evaluation?.reasons).toEqual([]);
  });

  it('rejects when identity evidence is missing despite license+COI', async () => {
    h.evidenceFindMany.mockResolvedValue([
      evidence('b_nolegacy', 'BUSINESS_REGISTRATION', future),
      evidence('b_nolegacy', 'INSURANCE_COI', future),
    ]);

    const result = await evaluateSuppliers([shop()]);
    const evaluation = result.get('b_nolegacy');

    expect(evaluation?.eligible).toBe(false);
    expect(
      evaluation?.reasons.some((r) => r.code === 'MISSING_EVIDENCE' && r.type === 'IDENTITY_KYB'),
    ).toBe(true);
  });

  it('accepts IDENTITY_DOCUMENT as the identity evidence', async () => {
    h.evidenceFindMany.mockResolvedValue([
      evidence('b_nolegacy', 'BUSINESS_REGISTRATION', future),
      evidence('b_nolegacy', 'INSURANCE_COI', future),
      evidence('b_nolegacy', 'IDENTITY_DOCUMENT', future),
    ]);

    const result = await evaluateSuppliers([shop()]);
    expect(result.get('b_nolegacy')?.eligible).toBe(true);
  });

  it('still rejects an expired required insurance', async () => {
    h.evidenceFindMany.mockResolvedValue([
      evidence('b_nolegacy', 'BUSINESS_REGISTRATION', future),
      evidence('b_nolegacy', 'INSURANCE_COI', past),
      evidence('b_nolegacy', 'IDENTITY_KYB', future),
    ]);

    const result = await evaluateSuppliers([shop()]);
    const evaluation = result.get('b_nolegacy');

    expect(evaluation?.eligible).toBe(false);
    expect(evaluation?.reasons.some((r) => r.code === 'EXPIRED')).toBe(true);
  });

  it('still rejects a revoked required insurance', async () => {
    h.evidenceFindMany.mockResolvedValue([
      evidence('b_nolegacy', 'BUSINESS_REGISTRATION', future),
      evidence('b_nolegacy', 'INSURANCE_COI', future, 'REVOKED'),
      evidence('b_nolegacy', 'IDENTITY_KYB', future),
    ]);

    const result = await evaluateSuppliers([shop()]);
    const evaluation = result.get('b_nolegacy');

    expect(evaluation?.eligible).toBe(false);
    expect(evaluation?.reasons.some((r) => r.code === 'REVOKED')).toBe(true);
  });
});