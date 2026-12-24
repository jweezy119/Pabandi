import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VerificationStatus, VerificationType } from '@prisma/client';

const h = vi.hoisted(() => ({
  evidenceFindMany: vi.fn(),
  evidenceCreate: vi.fn(),
  auditCreate: vi.fn(),
  businessFindMany: vi.fn(),
  userFindMany: vi.fn(),
}));

vi.mock('../src/utils/database', () => ({
  prisma: {
    verificationEvidence: {
      findMany: h.evidenceFindMany,
      create: h.evidenceCreate,
    },
    verificationAudit: { create: h.auditCreate },
    business: { findMany: h.businessFindMany },
    user: { findMany: h.userFindMany },
  },
}));

import { createEvidence, getQueue } from '../src/services/passport/verification.service';

describe('verification queue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('flags hash-only businesses as LEGACY_HASH_ONLY even with no evidence rows', async () => {
    h.evidenceFindMany.mockResolvedValue([]);
    h.userFindMany.mockResolvedValue([]);
    h.businessFindMany.mockImplementation(async (args: any) => {
      if (args?.where?.OR) {
        return [
          {
            id: 'b_legacy',
            name: 'Legacy Auto Shop',
            state: 'IL',
            licenseOrRegHash: 'sha256:legacy',
            insuranceProofHash: null,
          },
        ];
      }
      return [];
    });

    const queue = await getQueue({});
    const legacy = queue.find((row) => (row as any).legacyHashOnly);

    expect(legacy).toBeTruthy();
    expect(legacy).toMatchObject({
      type: 'LEGACY_HASH_ONLY',
      status: 'LEGACY_HASH_ONLY',
      holderId: 'b_legacy',
      holder: { name: 'Legacy Auto Shop', state: 'IL' },
    });
  });

  it('creates holder submissions as UNVERIFIED, never VERIFIED', async () => {
    h.evidenceCreate.mockImplementation(async ({ data }: any) => ({ id: 'ev_new', ...data }));
    h.auditCreate.mockResolvedValue({});

    const evidence = await createEvidence(
      {
        holderType: 'BUSINESS',
        holderId: 'b_owner',
        type: VerificationType.INSURANCE_COI,
        expiresAt: new Date('2027-01-01T00:00:00Z'),
      },
      'user_owner',
    );

    expect(evidence.status).toBe(VerificationStatus.UNVERIFIED);
    const createArgs = h.evidenceCreate.mock.calls[0][0].data;
    expect(createArgs.status).toBe(VerificationStatus.UNVERIFIED);
    expect(createArgs.method).toBeNull();
    expect(h.auditCreate.mock.calls[0][0].data.action).toBe('CREATED');
  });
});