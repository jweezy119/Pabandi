import { describe, expect, it } from 'vitest';
import { VerificationStatus, VerificationType } from '@prisma/client';
import { evaluateEligibility, EligibilityReason } from '../src/services/passport/eligibility';
import { getRequirements } from '../src/services/passport/requirements';

function evidence(over: Record<string, any>): any {
  return {
    id: 'ev_1',
    holderType: 'BUSINESS',
    holderId: 'b1',
    issuer: null,
    jurisdiction: null,
    identifierNumber: null,
    issuedAt: null,
    expiresAt: null,
    status: VerificationStatus.UNVERIFIED,
    method: null,
    sourceUrl: null,
    sourceSnapshotHash: null,
    sourceStorageKey: null,
    checkedBy: null,
    checkedAt: null,
    notes: null,
    metadataJson: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  };
}

const baseEvidence = () => [
  evidence({ id: 'e_reg', type: VerificationType.BUSINESS_REGISTRATION, status: VerificationStatus.VERIFIED }),
  evidence({ id: 'e_kyb', type: VerificationType.IDENTITY_KYB, status: VerificationStatus.VERIFIED }),
];

const codes = (reasons: EligibilityReason[]) => reasons.map((r) => r.code);

describe('passport eligibility', () => {
  it('blocks eligibility when a required certificate of insurance is expired', () => {
    const requirements = getRequirements('auto_repair', 'IL');
    const result = evaluateEligibility({
      requirements,
      now: new Date('2026-06-01T00:00:00Z'),
      evidence: [
        ...baseEvidence(),
        evidence({
          id: 'e_ins',
          type: VerificationType.INSURANCE_COI,
          status: VerificationStatus.VERIFIED,
          expiresAt: new Date('2026-05-01T00:00:00Z'),
        }),
      ],
    });

    expect(result.eligible).toBe(false);
    expect(codes(result.reasons)).toContain('EXPIRED');
    expect(result.reasons.find((r) => r.type === VerificationType.INSURANCE_COI)?.message).toMatch(/expired/i);
  });

  it('blocks eligibility when evidence is revoked', () => {
    const result = evaluateEligibility({
      requirements: getRequirements('auto_repair', 'IL'),
      now: new Date('2026-06-01T00:00:00Z'),
      evidence: [
        ...baseEvidence(),
        evidence({
          id: 'e_ins',
          type: VerificationType.INSURANCE_COI,
          status: VerificationStatus.REVOKED,
          expiresAt: new Date('2027-01-01T00:00:00Z'),
        }),
      ],
    });

    expect(result.eligible).toBe(false);
    expect(codes(result.reasons)).toContain('REVOKED');
  });

  it('blocks eligibility when evidence is pending review', () => {
    const result = evaluateEligibility({
      requirements: getRequirements('auto_repair', 'IL'),
      now: new Date('2026-06-01T00:00:00Z'),
      evidence: [
        ...baseEvidence(),
        evidence({ id: 'e_ins', type: VerificationType.INSURANCE_COI, status: VerificationStatus.PENDING }),
      ],
    });

    expect(result.eligible).toBe(false);
    expect(codes(result.reasons)).toContain('PENDING');
  });

  it('does not block auto_repair on a state that does not require a repair licence', () => {
    const requirements = getRequirements('auto_repair', 'ZZ');
    expect(requirements.map((r) => r.type)).not.toContain(VerificationType.STATE_LICENSE);

    const result = evaluateEligibility({
      requirements,
      now: new Date('2026-06-01T00:00:00Z'),
      evidence: [
        ...baseEvidence(),
        evidence({
          id: 'e_ins',
          type: VerificationType.INSURANCE_COI,
          status: VerificationStatus.VERIFIED,
          expiresAt: new Date('2027-01-01T00:00:00Z'),
        }),
      ],
    });

    expect(result.eligible).toBe(true);
  });

  it('enforces home-services contractor and trade requirements', () => {
    const requirements = getRequirements('home_services', 'TX', { services: ['electrical repair'] });
    const types = requirements.map((r) => r.type);
    expect(types).toContain(VerificationType.STATE_LICENSE);
    expect(types).toContain(VerificationType.TRADE_LICENSE);

    const result = evaluateEligibility({
      requirements,
      now: new Date('2026-06-01T00:00:00Z'),
      evidence: baseEvidence(),
    });

    expect(result.eligible).toBe(false);
    const missing = result.reasons.filter((r) => r.code === 'MISSING_EVIDENCE').map((r) => r.type);
    expect(missing).toEqual(
      expect.arrayContaining([VerificationType.STATE_LICENSE, VerificationType.TRADE_LICENSE]),
    );
  });

  it('blocks eligibility on an active fraud flag', () => {
    const result = evaluateEligibility({
      requirements: getRequirements('auto_repair', 'IL'),
      now: new Date('2026-06-01T00:00:00Z'),
      evidence: [
        ...baseEvidence(),
        evidence({
          id: 'e_ins',
          type: VerificationType.INSURANCE_COI,
          status: VerificationStatus.VERIFIED,
          expiresAt: new Date('2027-01-01T00:00:00Z'),
        }),
      ],
      fraudFlag: true,
    });

    expect(result.eligible).toBe(false);
    expect(codes(result.reasons)).toContain('FRAUD_FLAG');
  });

  it('fails closed when no requirements are configured', () => {
    const result = evaluateEligibility({
      requirements: [],
      now: new Date('2026-06-01T00:00:00Z'),
      evidence: baseEvidence(),
      rulesMissing: true,
    });

    expect(result.eligible).toBe(false);
    expect(codes(result.reasons)).toContain('RULES_MISSING');
  });
});