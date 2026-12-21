import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import bs58 from 'bs58';
import { Keypair } from '@solana/web3.js';

const mockState = {
  businesses: [] as any[],
  passports: [] as any[],
  bookings: [] as any[],
  customObjects: [] as any[],
  invoices: [] as any[],
  subscription: null as { tier: string; status: string } | null,
  clientCount: 0,
  monthlyInvoiceCount: 0,
  receiptRows: [] as any[],
  receiptBatches: [] as any[],
  userUpdates: [] as any[],
};

vi.mock('../src/utils/database', () => ({
  prisma: {
    business: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.ownerId) {
          return mockState.businesses.find((b) => b.ownerId === where.ownerId) ?? null;
        }
        return mockState.businesses[0] ?? null;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return mockState.businesses.find((b) => b.id === where.id) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: `biz_${mockState.businesses.length + 1}`, isActive: true, createdAt: new Date(), ...data };
        mockState.businesses.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const idx = mockState.businesses.findIndex((b) => b.id === where.id);
        mockState.businesses[idx] = { ...mockState.businesses[idx], ...data };
        return mockState.businesses[idx];
      }),
    },
    user: {
      updateMany: vi.fn(async (args: any) => {
        mockState.userUpdates.push(args);
        return { count: 1 };
      }),
    },
    trustPassport: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.userId) return mockState.passports.find((p) => p.userId === where.userId) ?? null;
        if (where?.handle) return mockState.passports.find((p) => p.handle === where.handle) ?? null;
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: `tp_${mockState.passports.length + 1}`, createdAt: new Date(), ...data };
        mockState.passports.push(created);
        return created;
      }),
    },
    crmObjectDefinition: {
      findMany: vi.fn(async () =>
        mockState.customObjects.map((o) => ({ ...o, fields: o.fields || [], _count: { records: 0 } })),
      ),
      count: vi.fn(async () => mockState.customObjects.length),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: `obj_${mockState.customObjects.length + 1}`,
          name: data.name,
          pluralName: data.pluralName,
          icon: data.icon,
          color: data.color,
          fields: data.fields?.create ?? [],
        };
        mockState.customObjects.push(created);
        return created;
      }),
    },
    crmBlueprintTemplate: {
      findMany: vi.fn(async () => []),
    },
    crmClient: {
      findMany: vi.fn(async () => []),
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.id === 'cli_1') return { id: 'cli_1', name: 'Nadia Khan' };
        return null;
      }),
      count: vi.fn(async () => mockState.clientCount),
      create: vi.fn(async ({ data }: any) => ({ id: 'cli_new', ...data })),
    },
    agentPassport: {
      findUnique: vi.fn(async ({ where }: any) =>
        where?.passportId === 'ap_test'
          ? {
              passportId: 'ap_test',
              agentId: 'agent_oauth_fresh',
              ownerUserId: 'u1',
              capabilities: ['crm_write', 'booking_write', 'booking'],
              riskBand: 'low',
              expiresAt: null,
              revokedAt: null,
              credential: { subject: { id: 'agent_oauth_fresh' } },
            }
          : null,
      ),
    },
    crmDeal: { findMany: vi.fn(async () => []) },
    crmTask: { findMany: vi.fn(async () => []) },
    crmActivity: { findMany: vi.fn(async () => []) },
    invoice: {
      findMany: vi.fn(async () => mockState.invoices),
      count: vi.fn(async () => mockState.monthlyInvoiceCount),
      create: vi.fn(async ({ data }: any) => {
        mockState.invoices.push(data);
        return data;
      }),
    },
    booking: {
      findMany: vi.fn(async () => mockState.bookings),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: `bkg_${mockState.bookings.length + 1}`, ...data };
        mockState.bookings.push(created);
        return created;
      }),
    },
    merchantSubscription: {
      findUnique: vi.fn(async () => mockState.subscription),
    },
    agentReceipt: {
      findUnique: vi.fn(async ({ where }: any) => mockState.receiptRows.find((r) => r.id === where.id) ?? null),
      findMany: vi.fn(async ({ where }: any) =>
        mockState.receiptRows.filter((r) => !where?.merkleRoot || r.merkleRoot === where.merkleRoot),
      ),
    },
    agentReceiptBatch: {
      findUnique: vi.fn(async ({ where }: any) => mockState.receiptBatches.find((b) => b.root === where.root) ?? null),
    },
  },
}));

vi.mock('../src/lib/redis', () => ({
  getRedis: vi.fn(async () => null),
}));

vi.mock('../src/services/agentAudit.service', () => ({
  logAgentAction: vi.fn(async () => ({})),
}));

import { TOOLS, callTool } from '../src/mcp/pabandiMcpServer';
import { assertCrmQuota, FREE_TIER_LIMITS } from '../src/services/crmQuota.service';
import { requireX402Usdc, extractX402TxSignature } from '../src/middleware/x402.middleware';
import {
  merkleRoot,
  merkleProof,
  verifyMerkleProof,
  receiptPublicJwk,
  receiptPublicKeyPem,
  hashPayload,
} from '../src/services/agentReceipts.service';
import { getReceiptProofForActor } from '../src/services/agentReceiptStore.service';
import { parseSolanaKeypair } from '../src/services/agentReceiptAnchor.service';

describe('Tracks 1–4 Release Verification', () => {
  beforeEach(() => {
    mockState.businesses = [];
    mockState.passports = [];
    mockState.bookings = [];
    mockState.customObjects = [];
    mockState.invoices = [];
    mockState.subscription = null;
    mockState.clientCount = 0;
    mockState.monthlyInvoiceCount = 0;
    mockState.receiptRows = [];
    mockState.receiptBatches = [];
    mockState.userUpdates = [];
  });

  it('Track 1: bootstraps Business + TrustPassport + CRM templates mid-chat and creates 1-tap escrow links & /pay/:id invoices', async () => {
    // Two supply/mandate tools were added with the verified-supply release.
  expect(TOOLS.length).toBe(76);
  expect(TOOLS.map((t) => t.name)).toEqual(
    expect.arrayContaining([
      'pabandi_search_verified_supply',
      'pabandi_get_supply_terms',
      'pabandi_get_repair_status',
    ]),
  );

    const freshOAuthUser: any = {
      id: 'usr_fresh_1',
      email: 'newfounder@example.com',
      role: 'CUSTOMER',
      businessId: null, // Brand-new user with no pre-existing Business!
      agentKeyId: 'key_oauth_fresh',
      scopes: ['identity', 'crm_read', 'crm_write', 'trust'],
    };

    const ctxBefore: any = await callTool('pabandi_agent_context', {}, freshOAuthUser);
    expect(ctxBefore.isError).toBe(false);
    expect(JSON.parse(ctxBefore.content[0].text).needsWorkspaceSetup).toBe(true);

    const setupRes: any = await callTool(
      'pabandi_crm_setup_workspace',
      {
        businessName: 'Crescent Property Group',
        category: 'property management',
        city: 'Dallas',
        installTemplates: ['builtin:property'],
      },
      freshOAuthUser,
    );
    expect(setupRes.isError).toBe(false);
    const setupData = JSON.parse(setupRes.content[0].text);
    expect(setupData.created).toBe(true);
    expect(setupData.business.category).toBe('PROPERTY_RENTAL');
    expect(setupData.trustPassport.handle).toBe('crescent-property-group');
    expect(setupData.installedObjects).toHaveLength(1);
    expect(mockState.userUpdates.length).toBeGreaterThan(0);

    // Follow-up tool call with a fresh user object (businessId still null on token) resolves dynamically from DB!
    const nextTurnUser: any = { ...freshOAuthUser, businessId: null };
    // The 1-tap escrow link is the OAuth personal-assistant flow: the delegated
    // OAuth key is not bound to an AgentPassport, and the KYA gate applies to
    // standalone agent keys rather than this assistant. Keep the key on calls
    // that need it; use the unbound identity for the assistant money-links.
    const escrowUser: any = {
      ...nextTurnUser,
      agentId: 'agent_oauth_fresh',
      agentPassportId: 'ap_test',
    };
    const dashRes: any = await callTool('pabandi_crm_dashboard', {}, nextTurnUser);
    expect(dashRes.isError).toBe(false);
    expect(JSON.parse(dashRes.content[0].text).business.name).toBe('Crescent Property Group');

    // 1-tap unfunded escrow booking approval link (works for OAuth personal assistants without raw HMAC)
    const escrowRes: any = await callTool(
      'pabandi_prepare_escrow_link',
      {
        serviceType: 'Lease Move-In Inspection & Deposit',
        slotStart: '2026-12-20T15:00:00.000Z',
        depositAmountUsd: 250,
        clientId: 'cli_1',
        notes: 'Refundable upon inspection sign-off',
      },
      escrowUser,
    );
    expect(escrowRes.isError, JSON.stringify(escrowRes.content?.[0]?.text ?? '')).toBe(false);
    const escrowData = JSON.parse(escrowRes.content[0].text);
    const expectedBase = (process.env.FRONTEND_URL || 'https://pabandi.com').replace(/\/+$/, '');
    expect(escrowData.depositPaid).toBe(false);
    expect(escrowData.status).toBe('pending_approval');
    expect(escrowData.approvalUrl).toBe(`${expectedBase}/b/bkg_1`);

    // Invoice paymentLink points to /pay/<invoice.id> (matching magicLink.routes.ts)
    const invRes: any = await callTool(
      'pabandi_crm_create_invoice',
      {
        clientId: 'cli_1',
        items: [{ description: 'December Retainer', quantity: 1, unitPrice: 400 }],
      },
      escrowUser,
    );
    expect(invRes.isError).toBe(false);
    const invData = JSON.parse(invRes.content[0].text);
    expect(invData.paymentLink).toBe(`${expectedBase}/pay/${invData.id}`);
  });

  it('Track 2: removes $0 Square fee stub and enforces HTTP 402 Free-tier quotas while allowing PRO unlimited', async () => {
    const squareSrc = readFileSync(
      resolve(__dirname, '../src/controllers/squareCheckout.controller.ts'),
      'utf8',
    );
    const helperSrc = readFileSync(
      resolve(__dirname, '../src/services/squareSettlement.ts'),
      'utf8',
    );
    expect(squareSrc).toContain("from '../services/squareSettlement'");
    expect(helperSrc).toContain("import { assessFeeSafe } from './fee-assessment.service';");
    expect(squareSrc).not.toContain('feeCents: 0, quote:');

    mockState.clientCount = FREE_TIER_LIMITS.clients;
    await expect(assertCrmQuota('biz_free', 'clients')).rejects.toMatchObject({ statusCode: 402 });

    mockState.monthlyInvoiceCount = FREE_TIER_LIMITS.invoicesPerMonth;
    await expect(assertCrmQuota('biz_free', 'invoices')).rejects.toMatchObject({ statusCode: 402 });

    mockState.customObjects = [{ id: '1' }, { id: '2' }, { id: '3' }];
    await expect(assertCrmQuota('biz_free', 'custom_objects')).rejects.toMatchObject({ statusCode: 402 });

    // Paid PRO subscription bypasses all Free-tier quotas
    mockState.subscription = { tier: 'pro', status: 'active' };
    await expect(assertCrmQuota('biz_pro', 'clients')).resolves.toBeUndefined();
    await expect(assertCrmQuota('biz_pro', 'invoices')).resolves.toBeUndefined();
    await expect(assertCrmQuota('biz_pro', 'custom_objects')).resolves.toBeUndefined();
  });

  it('Track 2 (x402): issues HTTP 402 Solana USDC challenges, accepts valid payments, and blocks tx replays', async () => {
    const validSig = '5'.repeat(88);
    expect(
      extractX402TxSignature(Buffer.from(JSON.stringify({ txSignature: validSig })).toString('base64')),
    ).toBe(validSig);

    const mw = requireX402Usdc({
      priceAtomic: '10000',
      priceUsd: '0.01',
      description: 'Test x402 Solana USDC gate',
      payTo: '5AR6fsezB8NTYQWwP1DxysuKPZAEY12yeVt22hL6FvdG',
      verifier: async ({ txSignature }) => ({
        txSignature,
        payer: 'BuyerWallet111111111111111111111111111111111',
        amountAtomic: '10000',
      }),
    });

    const runMw = async (headers: Record<string, string>) => {
      let statusCode = 200;
      let jsonBody: any = null;
      const respHeaders: Record<string, string> = {};
      let nextCalled = false;
      const req: any = {
        headers,
        protocol: 'https',
        originalUrl: '/api/v1/agents/x402/screen-wallet',
        get: () => 'pabandi.fly.dev',
      };
      const res: any = {
        setHeader: (k: string, v: string) => {
          respHeaders[k] = v;
        },
        status: (code: number) => {
          statusCode = code;
          return res;
        },
        json: (body: any) => {
          jsonBody = body;
          return res;
        },
      };
      await mw(req, res, () => {
        nextCalled = true;
      });
      return { statusCode, jsonBody, respHeaders, nextCalled };
    };

    // 1. Missing X-PAYMENT -> 402 challenge with PAYMENT-REQUIRED header
    const unauth = await runMw({});
    expect(unauth.statusCode).toBe(402);
    expect(unauth.nextCalled).toBe(false);
    expect(unauth.respHeaders['PAYMENT-REQUIRED']).toBeDefined();
    expect(unauth.jsonBody.accepts[0].asset).toBe('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');

    // 2. Valid X-PAYMENT -> settles and calls next()
    const paid = await runMw({ 'x-payment': validSig });
    expect(paid.nextCalled).toBe(true);
    expect(paid.respHeaders['PAYMENT-RESPONSE']).toBeDefined();

    // 3. Replaying the exact same tx signature -> rejected with 402
    const replay = await runMw({ 'x-payment': validSig });
    expect(replay.statusCode).toBe(402);
    expect(replay.nextCalled).toBe(false);
    expect(replay.jsonBody.error).toMatch(/already been redeemed/i);
  });

  it('Track 4: exports Ed25519 receipt JWK/PEM, parses JSON & Base58 Solana keys, and verifies Merkle proofs', async () => {
    const { privateKey } = crypto.generateKeyPairSync('ed25519');
    const prevEnv = process.env.AGENT_RECEIPT_PRIVATE_KEY;
    process.env.AGENT_RECEIPT_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

    try {
      const jwk = receiptPublicJwk();
      expect(jwk.kty).toBe('OKP');
      expect(jwk.crv).toBe('Ed25519');
      expect(jwk.kid).toBe('pabandi-harness-1');
      expect(receiptPublicKeyPem()).toContain('BEGIN PUBLIC KEY');
    } finally {
      if (prevEnv === undefined) delete process.env.AGENT_RECEIPT_PRIVATE_KEY;
      else process.env.AGENT_RECEIPT_PRIVATE_KEY = prevEnv;
    }

    // Solana oracle key parser accepts both JSON byte array and Base58 secret key
    const kp = Keypair.generate();
    const fromJson = parseSolanaKeypair(JSON.stringify(Array.from(kp.secretKey)));
    const fromBase58 = parseSolanaKeypair(bs58.encode(kp.secretKey));
    expect(fromJson.publicKey.toBase58()).toBe(kp.publicKey.toBase58());
    expect(fromBase58.publicKey.toBase58()).toBe(kp.publicKey.toBase58());

    // Merkle inclusion proof verification across 1, 3, and 5 leaves + stored actor proof lookup
    for (const count of [1, 3, 5]) {
      const leaves = Array.from({ length: count }, (_, i) => hashPayload({ idx: i, count }));
      const root = merkleRoot(leaves);
      for (let i = 0; i < count; i++) {
        const proof = merkleProof(leaves, i);
        expect(proof.root).toBe(root);
        expect(verifyMerkleProof(leaves[i], proof)).toBe(true);
      }
    }

    const digests = [hashPayload('a'), hashPayload('b'), hashPayload('c')];
    const batchRoot = merkleRoot(digests);
    mockState.receiptRows = digests.map((digest, idx) => ({
      id: `rcpt_${idx + 1}`,
      seq: BigInt(idx + 1),
      agentKeyId: 'key_1',
      userId: 'usr_1',
      tool: 'pabandi_crm_dashboard',
      decision: 'allow',
      prev: idx === 0 ? null : digests[idx - 1],
      digest,
      merkleRoot: batchRoot,
      receipt: {},
      createdAt: new Date(),
    }));
    mockState.receiptBatches = [
      {
        id: 'batch_1',
        root: batchRoot,
        leafCount: 3,
        txSignature: '5SolanaMemoTxSig111111111111111111111111111111',
        cluster: 'mainnet-beta',
        anchoredAt: new Date(),
      },
    ];

    const proofResult = await getReceiptProofForActor('rcpt_2', { agentKeyId: 'key_1', userId: 'usr_1' });
    expect(proofResult.found).toBe(true);
    expect(proofResult.anchored).toBe(true);
    expect(proofResult.verified).toBe(true);
    expect(proofResult.leafIndex).toBe(1);
    expect(proofResult.batch?.txSignature).toBe('5SolanaMemoTxSig111111111111111111111111111111');
  });
});
