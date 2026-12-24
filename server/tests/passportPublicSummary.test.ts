import { describe, expect, it } from 'vitest';
import { VerificationStatus, VerificationType } from '@prisma/client';
import { buildPublicSummary } from '../src/services/passport/publicSummary';

function evidence(over: Record<string, any>): any {
  return {
    id: 'ev_1',
    holderType: 'BUSINESS',
    holderId: 'b1',
    issuer: 'Illinois Secretary of State',
    jurisdiction: 'IL',
    identifierNumber: 'LIC-998877',
    issuedAt: new Date('2025-01-01T00:00:00Z'),
    expiresAt: new Date('2027-01-01T00:00:00Z'),
    status: VerificationStatus.VERIFIED,
    method: 'MANUAL_REGISTRY_LOOKUP',
    sourceUrl: 'https://example.invalid/lookup',
    sourceSnapshotHash: 'sha256:deadbeef',
    sourceStorageKey: 'private/snapshot.png',
    checkedBy: 'user_reviewer_1',
    checkedAt: new Date('2026-02-01T00:00:00Z'),
    notes: 'Internal reviewer note: do not publish',
    metadataJson: { result: 'match' },
    createdAt: new Date('2026-02-01T00:00:00Z'),
    updatedAt: new Date('2026-02-01T00:00:00Z'),
    ...over,
  };
}

describe('public passport summary', () => {
  it('excludes identifiers, snapshots, reviewer identity, and internal notes', () => {
    const summary = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Auto Shop',
      vertical: 'auto_repair',
      state: 'IL',
      evidence: [
        evidence({ id: 'e1', type: VerificationType.BUSINESS_REGISTRATION }),
        evidence({ id: 'e2', type: VerificationType.INSURANCE_COI }),
      ],
      quality: { disputeRate: 0.02, rating: 4.8, reviewCount: 30 },
      now: new Date('2026-06-01T00:00:00Z'),
    });

    const json = JSON.stringify(summary);
    expect(json).not.toContain('LIC-998877');
    expect(json).not.toContain('sha256:deadbeef');
    expect(json).not.toContain('private/snapshot.png');
    expect(json).not.toContain('user_reviewer_1');
    expect(json).not.toContain('Internal reviewer note');
    expect(json).not.toMatch(/background clear|clean background/i);
    expect(json).not.toMatch(/\bclean\b/i);
  });

  it('keeps quality signals in a separate section from compliance', () => {
    const summary = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Auto Shop',
      vertical: 'auto_repair',
      state: 'IL',
      evidence: [evidence({ id: 'e1', type: VerificationType.BUSINESS_REGISTRATION })],
      quality: { disputeRate: 0.02, rating: 4.8, reviewCount: 30 },
    });

    expect(summary.compliance.items).toHaveLength(1);
    expect(summary.quality.rating).toBe(4.8);
    expect(summary.compliance.items.some((i) => i.label === 'Quality signals')).toBe(false);
  });

  it('uses sources and date in the no-record statement, never a clearance claim', () => {
    const summary = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Auto Shop',
      vertical: 'auto_repair',
      state: 'IL',
      evidence: [],
      quality: { reviewCount: 0 },
      noRecord: { sources: ['CourtListener', 'SAM.gov'], onDate: '2026-06-01' },
    });

    expect(summary.noRecordStatement).toBe(
      'No public record found in CourtListener, SAM.gov on 2026-06-01.',
    );
    expect(summary.noRecordStatement).toMatch(/No public record found in .* on 2026-06-01\./);
    expect(summary.noRecordStatement).not.toMatch(/clear/i);
  });

  it('reflects revoked and expired status in the compliance section', () => {
    const revoked = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Auto Shop',
      vertical: 'auto_repair',
      state: 'IL',
      evidence: [evidence({ id: 'e1', type: VerificationType.INSURANCE_COI, status: VerificationStatus.REVOKED })],
      quality: { reviewCount: 0 },
    });
    expect(revoked.compliance.status).toBe('REVOKED');

    const expired = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Auto Shop',
      vertical: 'auto_repair',
      state: 'IL',
      evidence: [
        evidence({
          id: 'e1',
          type: VerificationType.INSURANCE_COI,
          status: VerificationStatus.EXPIRED,
        }),
      ],
      quality: { reviewCount: 0 },
    });
    expect(expired.compliance.status).toBe('EXPIRED');
  });
});