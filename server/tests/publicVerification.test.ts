import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ businessFindUnique: vi.fn(), evidenceFindMany: vi.fn() }));

vi.mock('../src/utils/database', () => ({
  prisma: {
    business: { findUnique: h.businessFindUnique },
    verificationEvidence: { findMany: h.evidenceFindMany },
  },
}));

import { getPublicComplianceStatus } from '../src/services/passport/publicVerification';

const business = { id: 'b1', name: 'Test Shop', vertical: 'auto_repair', country: 'US', state: 'IL' };

const evidence = (type: string, status: string, expiresAt: Date) =>
  ({
    id: `${type}`,
    holderType: 'BUSINESS',
    holderId: 'b1',
    type,
    status,
    method: 'DOCUMENT_REVIEW',
    checkedAt: new Date(),
    expiresAt,
    issuer: 'X',
    jurisdiction: 'IL',
  }) as any;

const future = new Date(Date.now() + 365 * 86400000);
const past = new Date(Date.now() - 86400000);

describe('getPublicComplianceStatus', () => {
  beforeEach(() => vi.clearAllMocks());

  it('is not VERIFIED when isVerified is true but there is no evidence', async () => {
    h.businessFindUnique.mockResolvedValue(business);
    h.evidenceFindMany.mockResolvedValue([]);
    const r = await getPublicComplianceStatus('b1');
    expect(r.status).not.toBe('VERIFIED');
  });

  it('is not VERIFIED when evidence is revoked', async () => {
    h.businessFindUnique.mockResolvedValue(business);
    h.evidenceFindMany.mockResolvedValue([
      evidence('BUSINESS_REGISTRATION', 'VERIFIED', future),
      evidence('INSURANCE_COI', 'REVOKED', future),
    ]);
    expect((await getPublicComplianceStatus('b1')).status).toBe('REVOKED');
  });

  it('is not VERIFIED when evidence is expired', async () => {
    h.businessFindUnique.mockResolvedValue(business);
    h.evidenceFindMany.mockResolvedValue([
      evidence('BUSINESS_REGISTRATION', 'VERIFIED', future),
      evidence('INSURANCE_COI', 'VERIFIED', past),
    ]);
    expect((await getPublicComplianceStatus('b1')).status).toBe('EXPIRED');
  });

  it('is VERIFIED only when all evidence is verified and unexpired', async () => {
    h.businessFindUnique.mockResolvedValue(business);
    h.evidenceFindMany.mockResolvedValue([
      evidence('BUSINESS_REGISTRATION', 'VERIFIED', future),
      evidence('INSURANCE_COI', 'VERIFIED', future),
    ]);
    expect((await getPublicComplianceStatus('b1')).status).toBe('VERIFIED');
  });
});