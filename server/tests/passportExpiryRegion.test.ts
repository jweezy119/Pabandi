import { describe, expect, it } from 'vitest';
import { buildPublicSummary } from '../src/services/passport/publicSummary';
import { matchesRegion, regionFor } from '../src/services/verifiedSupply.service';

const now = new Date('2026-12-24T12:00:00Z');

function evidence(overrides: Record<string, unknown>) {
  return {
    id: 'ev1',
    holderType: 'BUSINESS',
    holderId: 'b1',
    type: 'INSURANCE_COI',
    issuer: 'Insurer',
    jurisdiction: 'IL',
    status: 'VERIFIED',
    method: 'DOCUMENT_REVIEW',
    checkedAt: now,
    expiresAt: null,
    ...overrides,
  } as any;
}

const quality = {
  onTimeRate: null,
  completionRate: null,
  disputeRate: null,
  reliabilityScore: null,
  rating: null,
  reviewCount: 0,
};

describe('public passport past expiry', () => {
  it('renders a VERIFIED-but-past-expiry row as EXPIRED and marks the compliance EXPIRED', () => {
    const summary = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Shop',
      vertical: 'auto_repair',
      country: 'US',
      state: 'IL',
      evidence: [evidence({ expiresAt: new Date('2026-12-23T12:00:00Z') })],
      quality,
      now,
    });

    expect(summary.compliance.status).toBe('EXPIRED');
    expect(summary.compliance.items[0].status).toBe('EXPIRED');
    expect(summary.compliance.items[0].expiresAt).toBe('2026-12-23T12:00:00.000Z');
  });

  it('renders future-dated VERIFIED rows as VERIFIED', () => {
    const summary = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Shop',
      vertical: 'auto_repair',
      country: 'US',
      state: 'IL',
      evidence: [evidence({ expiresAt: new Date('2027-01-01T00:00:00Z') })],
      quality,
      now,
    });

    expect(summary.compliance.status).toBe('VERIFIED');
    expect(summary.compliance.items[0].status).toBe('VERIFIED');
  });

  it('does not report VERIFIED when any row is pending', () => {
    const summary = buildPublicSummary({
      holderType: 'BUSINESS',
      holderId: 'b1',
      displayName: 'Shop',
      vertical: 'auto_repair',
      country: 'US',
      state: 'IL',
      evidence: [
        evidence({ expiresAt: new Date('2027-01-01T00:00:00Z') }),
        evidence({ id: 'ev2', type: 'IDENTITY_KYB', status: 'PENDING', expiresAt: null }),
      ],
      quality,
      now,
    });

    expect(summary.compliance.status).toBe('PENDING');
  });

  it('builds US-IL regions from country/state and never defaults to US-IL', () => {
    const base = {
      holderType: 'BUSINESS' as const,
      holderId: 'b1',
      displayName: 'Shop',
      vertical: 'auto_repair' as const,
      evidence: [],
      quality,
      now,
    };

    expect(buildPublicSummary({ ...base, country: 'US', state: 'IL' }).region).toBe('US-IL');
    expect(buildPublicSummary({ ...base, country: 'Pakistan', state: '' }).region).toBe('PAKISTAN');
    expect(buildPublicSummary({ ...base, country: null, state: null }).region).toBeNull();
  });
});

describe('verified supply region filtering', () => {
  it('formats regions from country/state without a US-IL default', () => {
    expect(regionFor('US', 'IL')).toBe('US-IL');
    expect(regionFor('us', 'il')).toBe('US-IL');
    expect(regionFor('Pakistan', '')).toBe('PAKISTAN');
    expect(regionFor(null, 'IL')).toBeNull();
  });

  it('includes/excludes by country and state', () => {
    expect(matchesRegion({ country: 'US', state: 'IL' }, 'US', 'IL')).toBe(true);
    expect(matchesRegion({ country: 'US', state: 'CA' }, 'US', 'IL')).toBe(false);
    expect(matchesRegion({ country: 'Pakistan', state: 'IL' }, 'US', 'IL')).toBe(false);
    expect(matchesRegion({ country: 'US', state: 'IL' }, undefined, undefined)).toBe(true);
  });
});