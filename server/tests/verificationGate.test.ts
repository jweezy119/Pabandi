import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VerificationStatus, VerificationType } from '@prisma/client';

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock('../src/utils/database', () => ({
  prisma: { verificationEvidence: { findMany } },
}));

import { evaluateSuppliers } from '../src/services/verifiedSupply.service';

function shop(id: string, state = 'IL', fraudFlag = false, overrides: Record<string, any> = {}) {
  return {
    id,
    name: `Shop ${id}`,
    state,
    isActive: true,
    isVerified: true,
    services: [{ id: 's1', name: 'Brake service', price: 100, duration: 60 }],
    owner: { trustPassport: { fraudFlag, verified: true } },
    ...overrides,
  };
}

function evidence(
  id: string,
  type: VerificationType,
  status: VerificationStatus,
  expiresAt: Date | null = null,
  holderId = 'b1',
) {
  return { id, holderType: 'BUSINESS', holderId, type, status, expiresAt };
}

describe('supplier verification gate', () => {
  beforeEach(() => {
    findMany.mockReset();
  });

  it('accepts a shop with complete, unexpired evidence', async () => {
    findMany.mockResolvedValue([
      evidence('e1', VerificationType.BUSINESS_REGISTRATION, VerificationStatus.VERIFIED),
      evidence('e2', VerificationType.IDENTITY_KYB, VerificationStatus.VERIFIED),
      evidence(
        'e3',
        VerificationType.INSURANCE_COI,
        VerificationStatus.VERIFIED,
        new Date('2027-01-01T00:00:00Z'),
      ),
    ]);

    const result = await evaluateSuppliers([shop('b1')]);
    expect(result.get('b1')?.eligible).toBe(true);
    expect(result.get('b1')?.reasons).toHaveLength(0);
  });

  it('rejects a legacy hash-only supplier that has no evidence rows', async () => {
    findMany.mockResolvedValue([]);

    const result = await evaluateSuppliers([shop('b_legacy')]);
    const eligibility = result.get('b_legacy');

    expect(eligibility?.eligible).toBe(false);
    expect(eligibility?.reasons.map((r) => r.code)).toContain('MISSING_EVIDENCE');
  });

  it('rejects a shop whose insurance certificate is expired', async () => {
    findMany.mockResolvedValue([
      evidence('e1', VerificationType.BUSINESS_REGISTRATION, VerificationStatus.VERIFIED, null, 'b_expired'),
      evidence('e2', VerificationType.IDENTITY_KYB, VerificationStatus.VERIFIED, null, 'b_expired'),
      evidence(
        'e3',
        VerificationType.INSURANCE_COI,
        VerificationStatus.VERIFIED,
        new Date('2026-01-01T00:00:00Z'),
        'b_expired',
      ),
    ]);

    const result = await evaluateSuppliers([shop('b_expired')]);
    expect(result.get('b_expired')?.eligible).toBe(false);
    expect(result.get('b_expired')?.reasons.map((r) => r.code)).toContain('EXPIRED');
  });

  it('rejects an inactive business', async () => {
    findMany.mockResolvedValue([]);
    const result = await evaluateSuppliers([shop('b_inactive', 'IL', false, { isActive: false })]);
    expect(result.get('b_inactive')?.eligible).toBe(false);
    expect(result.get('b_inactive')?.reasons.map((r) => r.code)).toContain('SUPPLIER_NOT_ACTIVE');
  });

  it('does not reject a shop solely for missing KYB verification', async () => {
      findMany.mockResolvedValue([]);
      const result = await evaluateSuppliers([shop('b_unverified', 'IL', false, { isVerified: false })]);
      const codes = result.get('b_unverified')?.reasons.map((r) => r.code) ?? [];
      // Still rejected — but for missing evidence, not the legacy flag.
      expect(result.get('b_unverified')?.eligible).toBe(false);
      expect(codes).toContain('MISSING_EVIDENCE');
      expect(codes).not.toContain('SUPPLIER_NOT_VERIFIED');
    });

    it('does not reject a shop solely for an unverified owner passport', async () => {
      findMany.mockResolvedValue([]);
      const bad = {
        ...shop('b_nopassport'),
        owner: { trustPassport: { fraudFlag: false, verified: false } },
      };
      const out = await evaluateSuppliers([bad]);
      const codes = out.get('b_nopassport')?.reasons.map((r) => r.code) ?? [];
      expect(out.get('b_nopassport')?.eligible).toBe(false);
      expect(codes).toContain('MISSING_EVIDENCE');
      expect(codes).not.toContain('PASSPORT_NOT_VERIFIED');
    });

  it('rejects a shop with an active fraud flag', async () => {
    findMany.mockResolvedValue([
      evidence('e1', VerificationType.BUSINESS_REGISTRATION, VerificationStatus.VERIFIED, null, 'b_fraud'),
      evidence('e2', VerificationType.IDENTITY_KYB, VerificationStatus.VERIFIED, null, 'b_fraud'),
      evidence(
        'e3',
        VerificationType.INSURANCE_COI,
        VerificationStatus.VERIFIED,
        new Date('2027-01-01T00:00:00Z'),
        'b_fraud',
      ),
    ]);

    const result = await evaluateSuppliers([shop('b_fraud', 'IL', true)]);
    expect(result.get('b_fraud')?.eligible).toBe(false);
    expect(result.get('b_fraud')?.reasons.map((r) => r.code)).toContain('FRAUD_FLAG');
  });
});