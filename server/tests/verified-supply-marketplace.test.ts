import crypto from 'crypto';
import http from 'http';
import express from 'express';
import jwt from 'jsonwebtoken';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import wellknownRouter from '../src/routes/wellknown.routes';
import supplyRouter from '../src/routes/supply.routes';
import trustRouter from '../src/routes/trust.routes';
import mcpRouter from '../src/routes/mcp.routes';
import autoRepairRouter from '../src/routes/autoRepair.routes';
import { handleRpc, callTool } from '../src/mcp/pabandiMcpServer';
import { verifiedSupplyService } from '../src/services/verifiedSupply.service';
import {
  MandateError,
  reserveMandateSpend,
  verifyAgentKya,
} from '../src/services/agentMandate.service';
import {
  resetX402SupplyState,
  setX402SupplyVerifier,
} from '../src/middleware/x402Supply.middleware';
import {
  receiptDigest,
  verifyReceiptChain,
  type AgentReceipt,
} from '../src/services/agentReceipts.service';
import { prisma } from '../src/utils/database';

function makeTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/.well-known', wellknownRouter);
  app.use('/api/v1/supply', supplyRouter);
  app.use('/api/v1/trust', trustRouter);
  app.use('/api/v1/auto-repair', autoRepairRouter);
  app.use('/mcp', mcpRouter);
  return app;
}

async function httpRequest(
  app: express.Express,
  method: 'GET' | 'POST',
  path: string,
  options: { headers?: Record<string, string>; body?: unknown } = {},
) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: {
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let body: any = text;
    try {
      body = JSON.parse(text);
    } catch {
      // keep raw text
    }
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    return { status: res.status, headers, body };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const VERIFIED_SHOP = {
  id: 'shop_il_01',
  name: 'Windy City Certified Auto',
  address: '123 W Madison St',
  city: 'Chicago',
    state: 'IL',
      country: 'US',
      postalCode: '60601',
  category: 'AUTO_REPAIR',
  isActive: true,
  isVerified: true,
  trustScore: 94,
  fairPriceScore: 95,
  communicationScore: 92,
  licenseOrRegHash: 'sha256:il_reg_9a8b7c',
  insuranceProofHash: 'sha256:il_ins_1d2e3f',
  bayCapacity: 6,
  fairPricePolicy: 'FAIR_PRICE_GUARDRAIL_V1',
  settledEscrowCount: 42,
  disputeRate: 0.01,
  cancellationHours: 24,
  owner: {
    trustPassport: {
      id: 'tp_il_01',
      handle: 'windy-city-auto',
      verified: true,
      fraudFlag: false,
      riskBand: 'A',
      score: 94,
    },
  },
  services: [
    { id: 'svc_brakes', name: 'Front Brake Pad Replacement', price: 295, duration: 90 },
  ],
  squareConnection: { id: 'sq_conn_01' },
  paymentMethods: [{ type: 'SQUARE', isActive: true }],
};

const UNVERIFIED_SHOP = {
  ...VERIFIED_SHOP,
  id: 'shop_il_unverified',
  name: 'Unverified Backalley Garage',
  licenseOrRegHash: null,
  insuranceProofHash: null,
  owner: {
    trustPassport: {
      id: 'tp_unverified',
      handle: 'unverified-garage',
      verified: false,
      fraudFlag: false,
      riskBand: 'D',
      score: 45,
    },
  },
};

const originalReceiptKey = process.env.AGENT_RECEIPT_PRIVATE_KEY;
const originalPilotKeys = process.env.X402_PILOT_BYPASS_KEYS;
const originalJwtSecret = process.env.JWT_SECRET;

beforeEach(() => {
  vi.restoreAllMocks();
  resetX402SupplyState();
  setX402SupplyVerifier(null);
  delete process.env.X402_PILOT_BYPASS_KEYS;
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-pabandi';
  (prisma as any).verificationEvidence = {
    findMany: vi.fn().mockResolvedValue([
      { id: 'ev_reg', holderType: 'BUSINESS', holderId: 'shop_il_01', type: 'BUSINESS_REGISTRATION', status: 'VERIFIED', expiresAt: null },
      { id: 'ev_kyb', holderType: 'BUSINESS', holderId: 'shop_il_01', type: 'IDENTITY_KYB', status: 'VERIFIED', expiresAt: null },
      { id: 'ev_ins', holderType: 'BUSINESS', holderId: 'shop_il_01', type: 'INSURANCE_COI', status: 'VERIFIED', expiresAt: '2027-12-31T00:00:00.000Z' },
    ]),
  };
});

afterEach(() => {
  setX402SupplyVerifier(null);
  if (originalReceiptKey === undefined) delete process.env.AGENT_RECEIPT_PRIVATE_KEY;
  else process.env.AGENT_RECEIPT_PRIVATE_KEY = originalReceiptKey;
  if (originalPilotKeys === undefined) delete process.env.X402_PILOT_BYPASS_KEYS;
  else process.env.X402_PILOT_BYPASS_KEYS = originalPilotKeys;
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
});

describe('1. Discovery & Manifests', () => {
  it('GET /.well-known/pabandi-supply.json returns exact supply manifest unauthenticated', async () => {
    const app = makeTestApp();
    const res = await httpRequest(app, 'GET', '/.well-known/pabandi-supply.json');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      protocol: 'pabandi-supply/1',
      verticals: ['auto_repair'],
      region: 'US-IL',
      rails: ['square', 'solana-usdc', 'x402'],
      mcp_endpoint: '/mcp',
      trust_verify_url: '/api/v1/trust/verify',
    });
  });

  it('MCP resource pabandi://supply/auto-repair is free & unauthenticated and returns only KYB+TrustPassport verified shops', async () => {
    (prisma as any).business = {
      findMany: vi.fn().mockResolvedValue([VERIFIED_SHOP, UNVERIFIED_SHOP]),
    };

    const listRes: any = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'resources/list' });
    expect(listRes.result.resources.map((r: any) => r.uri)).toContain('pabandi://supply/auto-repair');

    const readRes: any = await handleRpc({
      jsonrpc: '2.0',
      id: 2,
      method: 'resources/read',
      params: { uri: 'pabandi://supply/auto-repair' },
    });
    expect(readRes.error).toBeUndefined();
    const payload = JSON.parse(readRes.result.contents[0].text);
    expect(payload.count).toBe(1);
    expect(payload.shops[0].shopId).toBe('shop_il_01');
    expect(payload.shops[0].trustBand).toBe('A');
    expect(payload.shops[0].pricingPolicy.fairPricePolicy).toBe('FAIR_PRICE_GUARDRAIL_V1');
    expect(payload.shops[0].capabilities).toHaveLength(1);
  });

  it('MCP prompt book_verified_auto_repair returns the 5-step tool chain', async () => {
    const listRes: any = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'prompts/list' });
    expect(listRes.result.prompts.map((p: any) => p.name)).toContain('book_verified_auto_repair');

    const getRes: any = await handleRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'prompts/get',
      params: {
        name: 'book_verified_auto_repair',
        arguments: { zip: '60601', serviceType: 'brakes' },
      },
    });
    const text = getRes.result.messages[0].content.text;
    expect(text).toContain('pabandi_search_verified_supply');
    expect(text).toContain('pabandi_trust_resolve_profile');
    expect(text).toContain('pabandi_get_supply_terms');
    expect(text).toContain('pabandi_book_auto_repair');
    expect(text).toContain('Magic Link');
  });

  it('POST /api/v1/trust/verify returns live verification status for active and revoked AgentPassports', async () => {
    const app = makeTestApp();
    (prisma as any).agentPassport = {
      findUnique: vi
        .fn()
        .mockResolvedValueOnce({
          passportId: 'pass_active_1',
          agentId: 'agt_1',
          riskBand: 'A',
          capabilities: ['act:book'],
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
        })
        .mockResolvedValueOnce({
          passportId: 'pass_revoked_1',
          agentId: 'agt_1',
          riskBand: 'A',
          capabilities: ['act:book'],
          revokedAt: new Date(Date.now() - 10_000),
          expiresAt: new Date(Date.now() + 60_000),
        }),
    };

    const okRes = await httpRequest(app, 'POST', '/api/v1/trust/verify', {
      body: { passportId: 'pass_active_1', agentId: 'agt_1' },
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.valid).toBe(true);
    expect(okRes.body.status).toBe('ACTIVE');

    const revokedRes = await httpRequest(app, 'POST', '/api/v1/trust/verify', {
      body: { passportId: 'pass_revoked_1', agentId: 'agt_1' },
    });
    expect(revokedRes.status).toBe(403);
    expect(revokedRes.body.valid).toBe(false);
    expect(revokedRes.body.status).toBe('REVOKED');
  });
});

describe('2. Verified Supplier Registry', () => {
  it('pabandi_search_verified_supply filters out shops without KYB hashes or verified TrustPassport', async () => {
    (prisma as any).business = {
      findMany: vi.fn().mockResolvedValue([VERIFIED_SHOP, UNVERIFIED_SHOP]),
    };

    const res = await verifiedSupplyService.searchVerifiedSupply({
      vertical: 'auto_repair',
      zip: '60601',
      serviceType: 'brake',
    });
    expect(res.count).toBe(1);
    expect(res.shops[0].shopId).toBe('shop_il_01');
    expect(res.shops[0].kybVerified).toBe(true);
    expect(res.shops[0].settledEscrowCount).toBe(42);
    expect(res.shops[0].disputeRate).toBe(0.01);
  });

  it('pabandi_get_supply_terms returns DRPE deposit tiers, accepted rails, and escrow terms', async () => {
    (prisma as any).business = {
      findUnique: vi.fn().mockResolvedValue(VERIFIED_SHOP),
    };

    const terms = await verifiedSupplyService.getSupplyTerms('shop_il_01');
    expect(terms.shopId).toBe('shop_il_01');
    expect(terms.kybVerified).toBe(true);
    expect(terms.acceptedRails).toEqual(['square', 'solana-usdc', 'x402']);
    expect(terms.drpeDepositTiers).toHaveLength(3);
    expect(terms.drpeDepositTiers[0].depositPercent).toBe(0);
    expect(terms.drpeDepositTiers[1].depositPercent).toBe(20);
    expect(terms.escrowTerms.nonCustodial).toBe(true);
  });
});

describe('3. Identity-Bound KYA Rejection', () => {
  it('rejects when AgentApiKey.agentId is null/missing', async () => {
    const res = await callTool(
      'pabandi_book_auto_repair',
      { shopId: 'shop_il_01', vehicleVin: '1HGCV1F30MA000001', serviceType: 'brakes', clientPhone: '+13125550199' },
      {
        id: 'usr_1',
        email: 'a@b.com',
        role: 'USER',
        agentKeyId: 'key_unbound',
        agentId: undefined,
        scopes: ['booking'],
      },
    );
    expect(res.isError).toBe(true);
    const body = JSON.parse((res.content[0] as any).text);
    expect(body.code).toBe('KYA_REQUIRED');
    expect(body.status).toBe(403);
    expect(body.verify_url).toBe('/api/v1/trust/verify');
    expect(body.reason).toBe('agent_id_missing_on_key');
  });

  it('rejects revoked and identity-mismatched AgentPassports with 403 KYA_REQUIRED', async () => {
    (prisma as any).agentPassport = {
      findUnique: vi.fn().mockResolvedValueOnce({
        passportId: 'pass_revoked',
        agentId: 'agt_1',
        capabilities: ['act:book'],
        riskBand: 'A',
        revokedAt: new Date(Date.now() - 5000),
        expiresAt: new Date(Date.now() + 60_000),
      }).mockResolvedValueOnce({
        passportId: 'pass_other_agent',
        agentId: 'agt_OTHER',
        capabilities: ['act:book'],
        riskBand: 'A',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    };

    const revoked = await verifyAgentKya(
      { id: 'u1', email: 'a@b.com', role: 'USER', agentKeyId: 'k1', agentId: 'agt_1', agentPassportId: 'pass_revoked' },
      {},
    );
    expect(revoked.valid).toBe(false);
    if (!revoked.valid) {
      expect(revoked.code).toBe('KYA_REQUIRED');
      expect(revoked.reason).toBe('passport_revoked');
    }

    const mismatched = await verifyAgentKya(
      { id: 'u1', email: 'a@b.com', role: 'USER', agentKeyId: 'k1', agentId: 'agt_1', agentPassportId: 'pass_other_agent' },
      {},
    );
    expect(mismatched.valid).toBe(false);
    if (!mismatched.valid) {
      expect(mismatched.code).toBe('KYA_REQUIRED');
      expect(mismatched.reason).toBe('passport_identity_mismatch');
    }
  });

  it('returns HTTP 403 { code: "KYA_REQUIRED", verify_url } over POST /mcp when KYA is missing', async () => {
    const app = makeTestApp();
    (prisma as any).agentApiKey = {
      findUnique: vi.fn().mockResolvedValue({
        id: 'key_no_agent',
        ownerUserId: 'usr_1',
        agentId: null,
        scopes: ['booking'],
        spendLimitUsd: 500,
        spendUsedUsd: 0,
        revokedAt: null,
      }),
      update: vi.fn().mockResolvedValue({}),
    };
    (prisma as any).user = {
      findUnique: vi.fn().mockResolvedValue({
        id: 'usr_1',
        email: 'agent@example.com',
        role: 'USER',
        firstName: 'Test',
        lastName: 'Agent',
        phone: null,
        business: null,
      }),
    };

    const res = await httpRequest(app, 'POST', '/mcp', {
      headers: { 'x-api-key': 'pab_live_test_unbound_key' },
      body: {
        jsonrpc: '2.0',
        id: 77,
        method: 'tools/call',
        params: {
          name: 'pabandi_prepare_escrow_link',
          arguments: { businessId: 'shop_il_01', amountUsd: 50 },
        },
      },
    });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('KYA_REQUIRED');
    expect(res.body.verify_url).toBe('/api/v1/trust/verify');
  });
});

describe('4. AgentMandate Spend Cap Concurrency (Atomic Prisma Transaction)', () => {
  it('enforces maxTotalUsd atomically under 5 concurrent $40 reservations against a $100 cap', async () => {
    const state = {
      id: 'mnd_concurrent_1',
      agentKeyId: 'key_1',
      userId: 'usr_1',
      maxTotalUsd: 100,
      spentUsd: 0,
      allowedShopIds: ['shop_il_01'],
      expiresAt: new Date(Date.now() + 3600_000),
      nonce: 'nonce_1',
      revoked: false,
    };

    // Simulate atomic Postgres row-level updateMany inside prisma.$transaction
    (prisma as any).$transaction = vi.fn().mockImplementation(async (fn: any) => {
      const tx = {
        agentMandate: {
          findUnique: vi.fn().mockImplementation(async () => ({ ...state })),
          findFirst: vi.fn().mockImplementation(async () => ({ ...state })),
          updateMany: vi.fn().mockImplementation(async ({ where, data }: any) => {
            if (
              where.id === state.id &&
              where.revoked === false &&
              !state.revoked &&
              state.spentUsd <= where.spentUsd.lte
            ) {
              state.spentUsd = Number((state.spentUsd + data.spentUsd.increment).toFixed(2));
              return { count: 1 };
            }
            return { count: 0 };
          }),
        },
      };
      return fn(tx);
    });

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        reserveMandateSpend({
          mandateId: 'mnd_concurrent_1',
          agentKeyId: 'key_1',
          userId: 'usr_1',
          shopId: 'shop_il_01',
          amountUsd: 40,
        }),
      ),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(succeeded).toHaveLength(2);
    expect(rejected).toHaveLength(3);
    expect(state.spentUsd).toBe(80);
    expect(state.spentUsd).toBeLessThanOrEqual(state.maxTotalUsd);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(MandateError);
      expect(r.reason.code).toBe('MANDATE_LIMIT_EXCEEDED');
    }
  });

  it('rejects disallowed shopId, expired mandate, and revoked mandate', async () => {
    const makeTx = (mandate: any) => {
      (prisma as any).$transaction = vi.fn().mockImplementation(async (fn: any) =>
        fn({
          agentMandate: {
            findUnique: vi.fn().mockResolvedValue(mandate),
            findFirst: vi.fn().mockResolvedValue(mandate),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
        }),
      );
    };

    makeTx({
      id: 'm1',
      agentKeyId: 'k1',
      userId: 'u1',
      maxTotalUsd: 200,
      spentUsd: 0,
      allowedShopIds: ['shop_il_01'],
      expiresAt: new Date(Date.now() + 60_000),
      revoked: false,
    });
    await expect(
      reserveMandateSpend({ mandateId: 'm1', agentKeyId: 'k1', userId: 'u1', shopId: 'shop_other', amountUsd: 25 }),
    ).rejects.toMatchObject({ code: 'MANDATE_SHOP_NOT_ALLOWED' });

    makeTx({
      id: 'm2',
      agentKeyId: 'k1',
      userId: 'u1',
      maxTotalUsd: 200,
      spentUsd: 0,
      allowedShopIds: [],
      expiresAt: new Date(Date.now() - 1000),
      revoked: false,
    });
    await expect(
      reserveMandateSpend({ mandateId: 'm2', agentKeyId: 'k1', userId: 'u1', amountUsd: 25 }),
    ).rejects.toMatchObject({ code: 'MANDATE_EXPIRED' });

    makeTx({
      id: 'm3',
      agentKeyId: 'k1',
      userId: 'u1',
      maxTotalUsd: 200,
      spentUsd: 0,
      allowedShopIds: [],
      expiresAt: new Date(Date.now() + 60_000),
      revoked: true,
    });
    await expect(
      reserveMandateSpend({ mandateId: 'm3', agentKeyId: 'k1', userId: 'u1', amountUsd: 25 }),
    ).rejects.toMatchObject({ code: 'MANDATE_REVOKED' });
  });
});

describe('5. x402 Metered Access (402 -> pay -> 200 + session + scoped human bypass + pilot bypass)', () => {
  it('enforces 402 -> pay -> 200 -> session reuse -> replay rejection on GET /api/v1/supply/search', async () => {
    const app = makeTestApp();
    (prisma as any).business = {
      findMany: vi.fn().mockResolvedValue([VERIFIED_SHOP]),
    };

    setX402SupplyVerifier(async ({ txSignature, minAmountAtomic }) => ({
      txSignature,
      payer: 'AgentWallet11111111111111111111111111111111',
      amountAtomic: minAmountAtomic.toString(),
    }));

    // 1. Unpaid request -> 402 with structured X402_PAYMENT_REQUIRED challenge
    const challengeRes = await httpRequest(app, 'GET', '/api/v1/supply/search?vertical=auto_repair&zip=60601');
    expect(challengeRes.status).toBe(402);
    expect(challengeRes.body.code).toBe('X402_PAYMENT_REQUIRED');
    expect(challengeRes.body.x402Version).toBe(2);
    expect(challengeRes.body.accepts[0].asset).toBe('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
    expect(challengeRes.body.retryInstructions).toBeTruthy();
    expect(challengeRes.headers['payment-required']).toBeTruthy();

    // 2. Paid retry with X-PAYMENT -> 200 + X-X402-Session
    const txSig = '5xMockSolanaUsdcTxSignature11111111111111111111111111111111111111111111111';
    const paymentHeader = Buffer.from(JSON.stringify({ txSignature: txSig })).toString('base64');
    const paidRes = await httpRequest(app, 'GET', '/api/v1/supply/search?vertical=auto_repair&zip=60601', {
      headers: { 'X-PAYMENT': paymentHeader },
    });
    expect(paidRes.status).toBe(200);
    expect(paidRes.body.success).toBe(true);
    expect(paidRes.body.data.count).toBe(1);
    const sessionId = paidRes.headers['x-x402-session'];
    expect(sessionId).toMatch(/^x402s_/);

    // 3. Subsequent request with X-X402-Session -> 200 without paying again
    const sessionRes = await httpRequest(app, 'GET', '/api/v1/supply/search?vertical=auto_repair&zip=60601', {
      headers: { 'X-X402-Session': sessionId },
    });
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.data.shops[0].shopId).toBe('shop_il_01');

    // 4. Replaying the same tx signature without session -> 402
    const replayRes = await httpRequest(app, 'GET', '/api/v1/supply/search?vertical=auto_repair&zip=60601', {
      headers: { 'X-PAYMENT': paymentHeader },
    });
    expect(replayRes.status).toBe(402);
    expect(replayRes.body.error).toMatch(/already been redeemed/i);
  });

  it('rejects arbitrary human JWT on /api/v1/supply/search, but allows business-scoped human bypass on own /:shopId/terms', async () => {
    const app = makeTestApp();
    (prisma as any).business = {
      findMany: vi.fn().mockResolvedValue([VERIFIED_SHOP]),
      findUnique: vi.fn().mockResolvedValue(VERIFIED_SHOP),
    };
    (prisma as any).user = {
      findUnique: vi.fn().mockResolvedValue({
        id: 'human_owner_1',
        email: 'owner@windycity.com',
        role: 'BUSINESS_OWNER',
        firstName: 'Alex',
        lastName: 'Owner',
        phone: null,
        business: { id: 'shop_il_01' },
      }),
    };

    const humanJwt = jwt.sign(
      {
        id: 'human_owner_1',
        email: 'owner@windycity.com',
        role: 'BUSINESS_OWNER',
        businessId: 'shop_il_01',
      },
      process.env.JWT_SECRET!,
    );

    // External catalog query MUST NOT bypass for human JWT
    const searchRes = await httpRequest(app, 'GET', '/api/v1/supply/search?vertical=auto_repair&zip=60601', {
      headers: { Authorization: `Bearer ${humanJwt}` },
    });
    expect(searchRes.status).toBe(402);
    expect(searchRes.body.code).toBe('X402_PAYMENT_REQUIRED');

    // Own shop's internal terms route MAY bypass for human JWT
    const ownTermsRes = await httpRequest(app, 'GET', '/api/v1/supply/shop_il_01/terms', {
      headers: { Authorization: `Bearer ${humanJwt}` },
    });
    expect(ownTermsRes.status).toBe(200);
    expect(ownTermsRes.body.data.shopId).toBe('shop_il_01');

    // Another shop's terms route MUST NOT bypass
    const otherTermsRes = await httpRequest(app, 'GET', '/api/v1/supply/shop_other_99/terms', {
      headers: { Authorization: `Bearer ${humanJwt}` },
    });
    expect(otherTermsRes.status).toBe(402);
  });

  it('enforces machine-payable x402 on premium MCP tools and supports X402_PILOT_BYPASS_KEYS', async () => {
    const app = makeTestApp();
    (prisma as any).business = {
      findUnique: vi.fn().mockResolvedValue(VERIFIED_SHOP),
    };

    // Unpaid call to premium MCP tool -> 402 with structured challenge
    const res402 = await httpRequest(app, 'POST', '/mcp', {
      body: {
        jsonrpc: '2.0',
        id: 101,
        method: 'tools/call',
        params: { name: 'pabandi_get_supply_terms', arguments: { shopId: 'shop_il_01' } },
      },
    });
    expect(res402.status).toBe(402);
    expect(res402.body.code).toBe('X402_PAYMENT_REQUIRED');
    expect(res402.body.accepts[0].amount).toBe('10000');

    // Pilot bypass via env-gated allowlist -> 200
    process.env.X402_PILOT_BYPASS_KEYS = 'pilot_demo_key_il';
    const resPilot = await httpRequest(app, 'POST', '/mcp', {
      headers: { 'x-x402-pilot-key': 'pilot_demo_key_il' },
      body: {
        jsonrpc: '2.0',
        id: 102,
        method: 'tools/call',
        params: { name: 'pabandi_get_supply_terms', arguments: { shopId: 'shop_il_01' } },
      },
    });
    expect(resPilot.status).toBe(200);
    const payload = JSON.parse(resPilot.body.result.content[0].text);
    expect(payload.shopId).toBe('shop_il_01');
    expect(payload.acceptedRails).toContain('x402');
  });
});

describe('6. Ed25519 Receipt Hash Chaining + passportJti + payment', () => {
  it('signs and hash-chains sequential MCP tool receipts with passportJti and x402 payment metadata', async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
    process.env.AGENT_RECEIPT_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();

    const storedRows: Array<{ digest: string; seq: bigint; receipt: AgentReceipt }> = [];
    (prisma as any).$transaction = vi.fn().mockImplementation(async (fn: any) =>
      fn({
        $queryRaw: vi.fn().mockResolvedValue([{ locked: 1 }]),
        agentReceipt: {
          findFirst: vi.fn().mockImplementation(async () =>
            storedRows.length > 0 ? { digest: storedRows[storedRows.length - 1].digest } : null,
          ),
          create: vi.fn().mockImplementation(async ({ data }: any) => {
            storedRows.push({
              digest: data.digest,
              seq: BigInt(storedRows.length + 1),
              receipt: data.receipt,
            });
            return data;
          }),
        },
      }),
    );

    (prisma as any).business = {
      findUnique: vi.fn().mockResolvedValue(VERIFIED_SHOP),
    };
    (prisma as any).agentPassport = {
      findFirst: vi.fn().mockResolvedValue({
        passportId: 'pass_chain_01',
        agentId: 'agt_chain_01',
        capabilities: ['act:book'],
        riskBand: 'A',
        expiresAt: new Date(Date.now() + 3600_000),
        revokedAt: null,
        credential: { subject: { id: 'agt_chain_01' } },
      }),
    };

    const agentUser = {
      id: 'usr_chain',
      email: 'chain@agent.test',
      role: 'USER',
      agentKeyId: 'key_chain_01',
      agentId: 'agt_chain_01',
      scopes: ['directory', 'trust', 'booking'],
      x402Payment: {
        txSignature: '5xPaidTxForReceiptChain',
        amountAtomic: '10000',
        rail: 'solana-mainnet',
        settled: true,
      },
    };

    // Call 1: x402-paid supply terms lookup
    const r1: any = await callTool('pabandi_get_supply_terms', { shopId: 'shop_il_01' }, agentUser);
    expect(r1.isError).toBe(false);
    expect(r1._meta?.receiptHash).toMatch(/^sha256:/);

    // Call 2: KYA-gated tool (will record passportJti even if handler throws due to missing vehicle/booking)
    const r2: any = await callTool(
      'pabandi_book_auto_repair',
      { shopId: '', vehicleVin: '', serviceType: '', clientPhone: '' },
      agentUser,
    );
    expect(r2._meta?.receiptHash).toMatch(/^sha256:/);

    expect(storedRows).toHaveLength(2);
    const receipts = storedRows.map((r) => r.receipt);

    // Verify chain integrity and Ed25519 signatures
    expect(receipts[0].prev).toBeNull();
    expect(receipts[0].payment?.txSignature).toBe('5xPaidTxForReceiptChain');
    expect(receipts[1].prev).toBe(receiptDigest(receipts[0]));
    expect(receipts[1].agent.passportJti).toBe('pass_chain_01');
    expect(verifyReceiptChain(receipts, publicKeyPem)).toEqual({ valid: true });

    // Tamper detection
    const tampered = [{ ...receipts[0] }, { ...receipts[1], prev: 'sha256:0000' }];
    expect(verifyReceiptChain(tampered, publicKeyPem).valid).toBe(false);
  });
});

describe('7. Regression: Existing Human CRM / Auto-Repair REST Routes Unaffected', () => {
  it('GET /api/v1/auto-repair/shops continues to work without x402 or KYA', async () => {
    const app = makeTestApp();
    (prisma as any).business = {
      findMany: vi.fn().mockResolvedValue([VERIFIED_SHOP]),
    };

    const res = await httpRequest(app, 'GET', '/api/v1/auto-repair/shops?location=60601&serviceType=brakes');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.shops).toHaveLength(1);
    expect(res.body.data.shops[0].shopId).toBe('shop_il_01');
  });
});
