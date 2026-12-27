import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    businessSettings: { findUnique: vi.fn(), upsert: vi.fn() },
    business: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    ownerClaimAudit: { create: vi.fn() },
    $transaction: vi.fn(async (callback: any) => callback(mockPrisma)),
    $queryRaw: vi.fn(async () => [{ id: 'biz_1' }]),
  },
}));

vi.mock('../src/utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../src/middleware/auth.middleware', () => ({
  authenticate: (_req: any, _res: any, next: any) => next(),
  AuthRequest: class {},
}));
vi.mock('../src/middleware/crmContext.middleware', () => ({
  resolveCrmBusiness: (req: any, _res: any, next: any) => {
    req.crm = { businessId: 'biz_1', userId: 'owner_1', role: 'BUSINESS_OWNER', isOwner: true };
    next();
  },
  requireCrmContext: (req: any) => req.crm,
}));

import salonRouter from '../src/routes/salon.routes';
import claimRouter from '../src/routes/salonClaim.routes';

let customFields: any;

function app() {
  const app = express();
  app.use(express.json());
  app.use('/salon', salonRouter);
  app.use('/salon-claim', claimRouter);
  return app;
}

describe('Salon owner claim / magic login', () => {
  let server: any;
  let baseUrl = '';

  beforeAll(async () => {
    server = app().listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    customFields = { SalonProfile: { ownerClaims: [] } };
    mockPrisma.businessSettings.findUnique.mockImplementation(async () => ({ customFields }));
    mockPrisma.businessSettings.upsert.mockImplementation(async ({ update }: any) => {
      customFields = update.customFields;
      return { customFields };
    });
    mockPrisma.business.findUnique.mockResolvedValue({ id: 'biz_1', ownerId: 'user_owner_1' });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'user_owner_1',
      email: 'owner@example.com',
      firstName: 'Amina',
      lastName: 'Owner',
      phone: '03001234567',
      role: 'BUSINESS_OWNER',
      profileType: 'SERVICE_BUSINESS',
      tokenVersion: 0,
    });
  });

  async function createClaim(phone?: string) {
    const response = await fetch(`${baseUrl}/salon/owner-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: 'biz_1', ...(phone ? { phone } : {}) }),
    });
    expect(response.status).toBe(200);
    const json: any = await response.json();
    expect(json.success).toBe(true);
    const url = new URL(json.data.link);
    return { token: url.pathname.split('/').pop()!, businessId: url.searchParams.get('biz')!, pin: json.data.pin as string | undefined, expiresAt: json.data.claim.expiresAt as string, claim: json.data.claim };
  }

  it('creates a single-use 20-minute owner claim and redeems it as OWNER', async () => {
    const claim = await createClaim();
    expect(claim.businessId).toBe('biz_1');
    expect(claim.token.length).toBeGreaterThan(20);
    const expires = new Date(claim.expiresAt).getTime();
    expect(expires).toBeGreaterThan(Date.now() + 15 * 60 * 1000);
    expect(expires).toBeLessThan(Date.now() + 30 * 60 * 1000);

    const first = await fetch(`${baseUrl}/salon-claim/owner-claim/${claim.token}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: claim.businessId }),
    });
    expect(first.status).toBe(200);
    const json: any = await first.json();
    expect(json.success).toBe(true);
    expect(json.data.user.role).toBe('OWNER');
    expect(json.data.user.businessId).toBe('biz_1');
    expect(json.data.token).toBeTruthy();
    expect(json.data.refreshToken).toBeTruthy();

    const second = await fetch(`${baseUrl}/salon-claim/owner-claim/${claim.token}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: claim.businessId }),
    });
    expect(second.status).toBe(400);
    expect((await second.json()).code).toBe('USED');
  });

  it('redeems a claim only once when two requests arrive together', async () => {
    const claim = await createClaim();
    const redeem = () => fetch(`${baseUrl}/salon-claim/owner-claim/${claim.token}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: claim.businessId }),
    });
    const [first, second] = await Promise.all([redeem(), redeem()]);
    expect([first.status, second.status].sort()).toEqual([200, 400]);
  });

  it('rejects an expired claim with a clear error and audits it', async () => {
    const claim = await createClaim();
    customFields.SalonProfile.ownerClaims.forEach((item: any) => {
      item.expiresAt = new Date(Date.now() - 1000).toISOString();
    });
    const response = await fetch(`${baseUrl}/salon-claim/owner-claim/${claim.token}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: claim.businessId }),
    });
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('EXPIRED');
    const failedAudit = mockPrisma.ownerClaimAudit.create.mock.calls
      .map(([call]: any[]) => call?.data)
      .find((data: any) => data.action === 'claim_redeem_failed' && data.resultCode === 'EXPIRED');
    expect(failedAudit).toBeDefined();
    expect(failedAudit.claimId).toBe(claim.claim.id);
  });

  it('rejects a claim from another business', async () => {
    const claim = await createClaim();
    const response = await fetch(`${baseUrl}/salon-claim/owner-claim/${claim.token}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: 'biz_other' }),
    });
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('FOREIGN_TENANT');
  });

  it('redeems a phone + PIN claim once and rejects a second attempt', async () => {
    const claim = await createClaim('03001234567');
    expect(claim.pin).toMatch(/^\d{6}$/);

    const first = await fetch(`${baseUrl}/salon-claim/owner-claim/phone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: claim.businessId, phone: '03001234567', pin: claim.pin }),
    });
    expect(first.status).toBe(200);
    expect((await first.json()).data.user.role).toBe('OWNER');

    const second = await fetch(`${baseUrl}/salon-claim/owner-claim/phone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: claim.businessId, phone: '03001234567', pin: claim.pin }),
    });
    expect(second.status).toBe(400);
    expect((await second.json()).code).toBe('INVALID_PHONE_PIN');
    const phoneFailed = mockPrisma.ownerClaimAudit.create.mock.calls
      .map(([call]: any[]) => call?.data)
      .find((data: any) => data.action === 'claim_phone_redeem_failed' && data.claimId === claim.claim.id);
    expect(phoneFailed).toBeDefined();
    expect(phoneFailed.resultCode).toBe('USED');
  });
});
