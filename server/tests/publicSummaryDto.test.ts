import { describe, expect, it } from 'vitest';

import { buildPublicSummary, type QualitySignals } from '../src/services/passport/publicSummary';
import { VerificationStatus } from '@prisma/client';

const quality = { trustScore: 0, fairPriceScore: 0, communicationScore: 0 } as QualitySignals;

const item = (type: string, status: VerificationStatus, expiresAt: Date | null) =>
  ({
    id: type,
    holderType: 'BUSINESS',
    holderId: 'b1',
    type,
    status,
    method: 'DOCUMENT_REVIEW',
    checkedAt: new Date(),
    expiresAt,
    issuer: 'Issuer',
    jurisdiction: 'IL',
    notes: 'must not leak',
    sourceUrl: 'must not leak',
    snapshot: 'must not leak',
    reviewerId: 'must not leak',
  }) as any;

const future = new Date(Date.now() + 365 * 86400000);
const past = new Date(Date.now() - 86400000);

describe('public summary DTO', () => {
  it('renders PENDING, EXPIRED, REVOKED and VERIFIED statuses', () => {
    const pending = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Shop',
      vertical: null,
      country: 'US',
      state: 'IL',
      evidence: [item('BUSINESS_REGISTRATION', VerificationStatus.PENDING, future)],
      quality,
    });
    expect(pending.compliance.status).toBe('PENDING');

    const expired = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Shop',
      vertical: null,
      country: 'US',
      state: 'IL',
      evidence: [item('BUSINESS_REGISTRATION', VerificationStatus.VERIFIED, past)],
      quality,
    });
    expect(expired.compliance.status).toBe('EXPIRED');

    const revoked = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Shop',
      vertical: null,
      country: 'US',
      state: 'IL',
      evidence: [item('BUSINESS_REGISTRATION', VerificationStatus.REVOKED, future)],
      quality,
    });
    expect(revoked.compliance.status).toBe('REVOKED');

    const verified = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Shop',
      vertical: null,
      country: 'US',
      state: 'IL',
      evidence: [item('BUSINESS_REGISTRATION', VerificationStatus.VERIFIED, future)],
      quality,
    });
    expect(verified.compliance.status).toBe('VERIFIED');
  });

  it('excludes identifierNumber, sourceUrl, snapshot, notes and reviewer fields', () => {
    const summary = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Test Shop',
      vertical: null,
      country: 'US',
      state: 'IL',
      evidence: [item('BUSINESS_REGISTRATION', VerificationStatus.VERIFIED, future)],
      quality,
    });
    const json = JSON.stringify(summary.compliance.items[0]);
    for (const forbidden of ['identifierNumber', 'sourceUrl', 'snapshot', 'notes', 'reviewer']) {
      expect(json).not.toContain(forbidden);
    }
  });
});