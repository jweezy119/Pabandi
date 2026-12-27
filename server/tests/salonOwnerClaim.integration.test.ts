import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { prisma } from '../src/utils/database';
import {
  createOwnerClaim,
  redeemOwnerClaimAtomic,
  redeemOwnerPhonePinAtomic,
} from '../src/services/salonOwnerClaim.service';

/**
 * DB-backed coverage for owner-claim atomicity and the append-only audit log.
 *
 * The public API's in-process lock is deliberately not used here: these tests
 * call the same DB transactions the route calls, with two concurrent attempts.
 * That is what proves the row lock, not a Promise chain in one Node process.
 *
 * Requires a disposable Postgres whose name contains test/integration/ci.
 * Skipped when DATABASE_URL is absent or not clearly disposable.
 */

const hasDb = (() => {
  const url = process.env.DATABASE_URL ?? '';
  if (!url) return false;
  try {
    return /test|integration|ci/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
})();
const describeDb = hasDb ? describe : describe.skip;

const SCOPE = 'ownerclaim';
const MARKER = '@ownerclaim.pabandi.dev';
const businessId = `biz_${SCOPE}`;
const foreignBusinessId = `biz_${SCOPE}_foreign`;

describeDb('owner claims: DB atomicity and append-only audit', () => {
  let user: { id: string; email: string };

  beforeAll(async () => {
    // Clean up a previous local run. Audit rows are append-only, so they are
    // intentionally left behind in the disposable test database.
    await prisma.businessSettings.deleteMany({ where: { businessId: { in: [businessId, foreignBusinessId] } } });
    await prisma.business.deleteMany({ where: { id: { in: [businessId, foreignBusinessId] } } });
    await prisma.user.deleteMany({ where: { email: `owner${MARKER}` } });
    user = await prisma.user.create({
      data: {
        email: `owner${MARKER}`,
        firstName: 'Owner',
        lastName: 'Test',
        passwordHash: 'x',
      },
    });
    const business = await prisma.business.create({
      data: {
        id: businessId,
        ownerId: user.id,
        name: 'Owner Claim Test',
        category: 'OTHER' as any,
        address: '1 Test Lane',
      },
    });
    const foreign = await prisma.business.create({
      data: {
        id: foreignBusinessId,
        name: 'Owner Claim Foreign Test',
        category: 'OTHER' as any,
        address: '2 Test Lane',
      },
    });
    void business;
    void foreign;
    await prisma.businessSettings.create({
      data: {
        businessId,
        customFields: { SalonProfile: { ownerClaims: [] } },
      },
    });
    await prisma.businessSettings.create({
      data: {
        businessId: foreignBusinessId,
        customFields: { SalonProfile: { ownerClaims: [] } },
      },
    });
  });

  afterAll(async () => {
    await prisma.businessSettings.deleteMany({ where: { businessId: { in: [businessId, foreignBusinessId] } } });
    await prisma.business.deleteMany({ where: { id: { in: [businessId, foreignBusinessId] } } });
    await prisma.user.deleteMany({ where: { email: user.email } });
    await prisma.$disconnect();
  });

  async function resetProfile(businessId: string) {
    const settings = await prisma.businessSettings.findUnique({ where: { businessId } });
    const custom = { ...(settings?.customFields ?? {}) } as any;
    custom.SalonProfile = { ...(custom.SalonProfile ?? {}), ownerClaims: [] };
    await prisma.businessSettings.update({ where: { businessId }, data: { customFields: custom } });
  }

  beforeEach(async () => {
    await resetProfile(businessId);
    await resetProfile(foreignBusinessId);
  });

  it('redeems the same link concurrently with exactly one successful audit row', async () => {
    const created = await createOwnerClaim({ businessId, createdBy: user.id });
    const [first, second] = await Promise.all([
      redeemOwnerClaimAtomic({ token: created.token, businessId }),
      redeemOwnerClaimAtomic({ token: created.token, businessId }),
    ]);

    expect([first.ok, second.ok].sort()).toEqual([false, true]);
    const failed = first.ok ? second : first;
    expect(failed.code).toBe('USED');

    const successes = await prisma.ownerClaimAudit.findMany({
      where: { claimId: created.claim.id, action: 'claim_redeemed' },
    });
    expect(successes).toHaveLength(1);
    const failures = await prisma.ownerClaimAudit.findMany({
      where: { claimId: created.claim.id, action: 'claim_redeem_failed' },
    });
    expect(failures).toHaveLength(1);
    expect(failures[0].resultCode).toBe('USED');
  });

  it('redeems phone + PIN concurrently with exactly one successful audit row', async () => {
    const created = await createOwnerClaim({ businessId, createdBy: user.id, phone: '03001234567' });
    expect(created.pin).toMatch(/^\d{6}$/);

    const [first, second] = await Promise.all([
      redeemOwnerPhonePinAtomic({ businessId, phone: '03001234567', pin: created.pin! }),
      redeemOwnerPhonePinAtomic({ businessId, phone: '03001234567', pin: created.pin! }),
    ]);

    expect([first.ok, second.ok].sort()).toEqual([false, true]);
    const failed = first.ok ? second : first;
    expect(failed.code).toBe('INVALID_PHONE_PIN');

    const successes = await prisma.ownerClaimAudit.findMany({
      where: { claimId: created.claim.id, action: 'claim_phone_redeemed' },
    });
    expect(successes).toHaveLength(1);
    const failures = await prisma.ownerClaimAudit.findMany({
      where: { claimId: created.claim.id, action: 'claim_phone_redeem_failed' },
    });
    expect(failures.length).toBeGreaterThanOrEqual(1);
    expect(failures[0].resultCode).toBe('USED');
  });

  it('audits expired and foreign-tenant link redemptions', async () => {
    const expired = await createOwnerClaim({ businessId, createdBy: user.id });
    const settings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId } });
    const custom = { ...(settings.customFields ?? {}) } as any;
    custom.SalonProfile.ownerClaims.forEach((item: any) => {
      if (item.id === expired.claim.id) {
        item.expiresAt = new Date(Date.now() - 1000).toISOString();
      }
    });
    await prisma.businessSettings.update({ where: { businessId }, data: { customFields: custom } });

    const expiredResult = await redeemOwnerClaimAtomic({ token: expired.token, businessId });
    expect(expiredResult.ok).toBe(false);
    expect(expiredResult.code).toBe('EXPIRED');
    const expiredAudit = await prisma.ownerClaimAudit.findFirst({
      where: { claimId: expired.claim.id, action: 'claim_redeem_failed' },
    });
    expect(expiredAudit?.resultCode).toBe('EXPIRED');

    const foreign = await createOwnerClaim({ businessId, createdBy: user.id });
    const sourceSettings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId } });
    const sourceCustom = { ...(sourceSettings.customFields ?? {}) } as any;
    const stored = (sourceCustom.SalonProfile.ownerClaims ?? []).find((item: any) => item.id === foreign.claim.id);
    expect(stored).toBeDefined();
    const foreignSettings = await prisma.businessSettings.findUniqueOrThrow({ where: { businessId: foreignBusinessId } });
    const foreignCustom = { ...(foreignSettings.customFields ?? {}) } as any;
    foreignCustom.SalonProfile.ownerClaims = [
      ...(foreignCustom.SalonProfile.ownerClaims ?? []),
      { ...stored, businessId },
    ];
    await prisma.businessSettings.update({ where: { businessId: foreignBusinessId }, data: { customFields: foreignCustom } });

    const foreignResult = await redeemOwnerClaimAtomic({ token: foreign.token, businessId: foreignBusinessId });
    expect(foreignResult.ok).toBe(false);
    expect(foreignResult.code).toBe('FOREIGN_TENANT');
    const foreignAudit = await prisma.ownerClaimAudit.findFirst({
      where: { claimId: foreign.claim.id, businessId: foreignBusinessId, action: 'claim_redeem_failed' },
    });
    expect(foreignAudit?.resultCode).toBe('FOREIGN_TENANT');
  });

  it('rejects updates and deletes on OwnerClaimAudit', async () => {
    const created = await createOwnerClaim({ businessId, createdBy: user.id });
    const result = await redeemOwnerClaimAtomic({ token: created.token, businessId });
    expect(result.ok).toBe(true);

    await expect(prisma.ownerClaimAudit.updateMany({ data: { resultCode: 'TAMPERED' } })).rejects.toThrow(/append-only/);
    await expect(prisma.ownerClaimAudit.deleteMany({ where: { claimId: created.claim.id } })).rejects.toThrow(/append-only/);
  });
});