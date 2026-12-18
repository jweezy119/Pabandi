/**
 * x402Supply.middleware.ts — Machine-payable x402 metered access for
 * /api/v1/supply/* and premium MCP tools.
 *
 * Design rules:
 * - Returns HTTP 402 with structured `code: "X402_PAYMENT_REQUIRED"`, `x402Version: 2`,
 *   `accepts` (Solana USDC mint, amount, payTo), `resource`, `retryInstructions`, and
 *   base64 `PAYMENT-REQUIRED` header.
 * - Verifies Solana USDC transfer (`X-PAYMENT` / `PAYMENT-SIGNATURE`) with replay
 *   protection, then mints a 15-minute `X-X402-Session` token for subsequent calls.
 * - Human CRM JWT bypass is strictly business-scoped via `allowBusinessScopedBypass`
 *   (arbitrary human JWTs cannot bypass external /api/v1/supply/* catalog queries).
 * - Env-gated pilot bypass (`X402_PILOT_BYPASS_KEYS`) lets allowlisted demo agent keys
 *   run end-to-end without real on-chain settlement.
 */

import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { getRedis } from '../lib/redis';
import {
  DEFAULT_TREASURY_WALLET,
  SOLANA_MAINNET_CAIP2,
  SOLANA_USDC_MINT,
  extractX402TxSignature,
  verifySolanaUsdcTransfer,
  type X402Verifier,
} from './x402.middleware';

const SESSION_TTL_SECONDS = 15 * 60; // 15 minutes
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
const REPLAY_TTL_SECONDS = 30 * 24 * 60 * 60;
const REPLAY_TTL_MS = REPLAY_TTL_SECONDS * 1000;

export interface X402SessionRecord {
  sessionId: string;
  txSignature: string;
  payer?: string;
  amountAtomic: string;
  rail: string;
  expiresAt: number;
}

const memorySessions = new Map<string, X402SessionRecord>();
const memoryClaimedTx = new Map<string, number>();

export interface X402SupplyOptions {
  priceAtomic: string;
  priceUsd: string;
  description: string;
  payTo?: string;
  assetMint?: string;
  verifier?: X402Verifier;
  /**
   * Business-scoped human bypass predicate. Only called when an authenticated
   * human user (no `agentKeyId`, no `x-agent-external`) makes a request.
   * Defaults to `false` (fail-closed for external supply catalog queries).
   */
  allowBusinessScopedBypass?: (req: Request) => boolean;
}

export const PREMIUM_MCP_TOOLS: Record<string, { priceAtomic: string; priceUsd: string; description: string }> = {
  pabandi_search_verified_supply: {
    priceAtomic: '10000',
    priceUsd: '0.01',
    description: 'Pabandi Verified Supply — KYB & Trust-Passport Auto Repair Supplier Search ($0.01 USDC)',
  },
  pabandi_get_supply_terms: {
    priceAtomic: '10000',
    priceUsd: '0.01',
    description: 'Pabandi Verified Supply — DRPE Deposit Tiers & Escrow Terms ($0.01 USDC)',
  },
  pabandi_screen_wallet: {
    priceAtomic: '10000',
    priceUsd: '0.01',
    description: 'Pabandi Trust OS — Webacy Solana Wallet Risk Screening ($0.01 USDC)',
  },
};

function getPilotBypassKeys(): Set<string> {
  const raw = process.env.X402_PILOT_BYPASS_KEYS || '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

function isPilotBypassAllowed(req: Request): boolean {
  const allowlist = getPilotBypassKeys();
  if (allowlist.size === 0) return false;
  const user: any = (req as any).user;
  const candidates = [
    user?.agentKeyId,
    user?.agentId,
    req.header('x-api-key')?.trim(),
    req.header('x-x402-pilot-key')?.trim(),
  ].filter((v): v is string => typeof v === 'string' && v.length > 0);
  return candidates.some((c) => allowlist.has(c));
}

async function getActiveSession(sessionId: string): Promise<X402SessionRecord | null> {
  const clean = String(sessionId || '').trim();
  if (!clean) return null;

  const redis = await getRedis();
  if (redis) {
    try {
      const raw = await redis.get(`x402:session:${clean}`);
      if (raw) {
        const parsed = JSON.parse(raw) as X402SessionRecord;
        if (parsed.expiresAt > Date.now()) return parsed;
      }
    } catch {
      // Fallback to memory store
    }
  }

  const mem = memorySessions.get(clean);
  if (!mem) return null;
  if (mem.expiresAt <= Date.now()) {
    memorySessions.delete(clean);
    return null;
  }
  return mem;
}

async function saveActiveSession(record: X402SessionRecord): Promise<void> {
  memorySessions.set(record.sessionId, record);
  const redis = await getRedis();
  if (redis) {
    try {
      await redis.set(`x402:session:${record.sessionId}`, JSON.stringify(record), 'EX', SESSION_TTL_SECONDS);
    } catch {
      // Memory fallback already populated
    }
  }
}

async function isTxClaimed(txSignature: string): Promise<boolean> {
  const redis = await getRedis();
  if (redis) {
    try {
      const val = await redis.get(`x402:supply:tx:${txSignature}`);
      if (val) return true;
    } catch {
      // Fallback to memory
    }
  }
  const exp = memoryClaimedTx.get(txSignature);
  return Boolean(exp && exp > Date.now());
}

async function claimTx(txSignature: string): Promise<boolean> {
  const redis = await getRedis();
  if (redis) {
    try {
      const res = await redis.set(`x402:supply:tx:${txSignature}`, '1', 'EX', REPLAY_TTL_SECONDS, 'NX');
      return res === 'OK';
    } catch {
      // Fallback to memory
    }
  }
  const now = Date.now();
  const exp = memoryClaimedTx.get(txSignature);
  if (exp && exp > now) return false;
  memoryClaimedTx.set(txSignature, now + REPLAY_TTL_MS);
  return true;
}

export function buildX402Challenge(req: Request, options: X402SupplyOptions, errorMsg: string) {
  const payTo = options.payTo || process.env.PABANDI_TREASURY_WALLET || DEFAULT_TREASURY_WALLET;
  const asset = options.assetMint || SOLANA_USDC_MINT;
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.get('host') || 'pabandi.fly.dev';
  const resourceUrl = `${proto}://${host}${req.originalUrl || req.url}`;

  return {
    code: 'X402_PAYMENT_REQUIRED' as const,
    x402Version: 2,
    error: errorMsg,
    resource: {
      url: resourceUrl,
      description: options.description,
      mimeType: 'application/json',
    },
    accepts: [
      {
        scheme: 'exact',
        network: SOLANA_MAINNET_CAIP2,
        asset,
        amount: options.priceAtomic,
        maxAmountRequired: options.priceAtomic,
        priceUsd: options.priceUsd,
        payTo,
        maxTimeoutSeconds: 120,
        description: options.description,
        extra: {
          name: 'USD Coin',
          symbol: 'USDC',
          decimals: 6,
        },
      },
    ],
    retryInstructions:
      'Transfer the required USDC amount on Solana to `accepts[0].payTo`, then retry this request with header `X-PAYMENT: <base64({"txSignature":"<sig>"})>` (or `PAYMENT-SIGNATURE`). Subsequent requests within 15 minutes may reuse the returned `X-X402-Session` header.',
  };
}

function send402(req: Request, res: Response, options: X402SupplyOptions, errorMsg: string, rpcId?: unknown) {
  const challenge = buildX402Challenge(req, options, errorMsg);
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(challenge)).toString('base64'));
  if (rpcId !== undefined) {
    return res.status(402).json({
      jsonrpc: '2.0',
      id: rpcId,
      ...challenge,
      result: {
        content: [{ type: 'text', text: JSON.stringify(challenge) }],
        isError: true,
      },
    });
  }
  return res.status(402).json(challenge);
}

let testVerifierOverride: X402Verifier | null = null;

/** Test-only hook to inject a deterministic Solana USDC verifier without live RPC. */
export function setX402SupplyVerifier(verifier: X402Verifier | null) {
  testVerifierOverride = verifier;
}

/** Test-only hook to clear in-memory x402 sessions and claimed signatures. */
export function resetX402SupplyState() {
  memorySessions.clear();
  memoryClaimedTx.clear();
}

export function requireX402SupplyAccess(options: X402SupplyOptions) {
  const minAmountAtomic = BigInt(options.priceAtomic);

  return async (req: Request, res: Response, next: NextFunction) => {
    const user: any = (req as any).user;

    // 1. Business-scoped human CRM bypass ONLY (never arbitrary human JWT on external catalog)
    const isHumanJwt = Boolean(user && !user.agentKeyId && !req.header('x-agent-external'));
    if (isHumanJwt && options.allowBusinessScopedBypass?.(req)) {
      return next();
    }

    // 2. Env-gated pilot bypass for allowlisted demo keys
    if (isPilotBypassAllowed(req)) {
      (req as any).x402Payment = {
        scheme: 'x402',
        rail: 'pilot-bypass',
        asset: 'USDC',
        amountAtomic: '0',
        txSignature: null,
        sessionId: 'pilot_bypass',
        settled: true,
      };
      return next();
    }

    // 3. Active x402 session check
    const sessionHeader =
      (req.headers['x-x402-session'] as string | undefined) ||
      (req.headers['x-pabandi-x402-session'] as string | undefined) ||
      '';
    if (sessionHeader) {
      const session = await getActiveSession(sessionHeader);
      if (session) {
        (req as any).x402Payment = {
          scheme: 'x402',
          rail: session.rail,
          asset: 'USDC',
          amountAtomic: session.amountAtomic,
          txSignature: session.txSignature,
          sessionId: session.sessionId,
          settled: true,
        };
        if (user) {
          user.x402Payment = (req as any).x402Payment;
        }
        res.setHeader('X-X402-Session', session.sessionId);
        return next();
      }
    }

    // 4. Verify fresh x402 payment header
    const rawHeader =
      (req.headers['payment-signature'] as string | undefined) ||
      (req.headers['x-payment'] as string | undefined) ||
      '';

    if (!rawHeader) {
      return send402(
        req,
        res,
        options,
        `Payment required ($${options.priceUsd} USDC on Solana Mainnet). Supply X-PAYMENT, PAYMENT-SIGNATURE, or an active X-X402-Session header.`,
      );
    }

    const txSignature = extractX402TxSignature(rawHeader);
    if (!txSignature) {
      return send402(
        req,
        res,
        options,
        'Malformed X-PAYMENT header. Expected Base58 Solana tx signature or base64 JSON { "txSignature": "..." }.',
      );
    }

    if (await isTxClaimed(txSignature)) {
      return send402(req, res, options, 'Payment transaction signature has already been redeemed.');
    }

    const payTo = options.payTo || process.env.PABANDI_TREASURY_WALLET || DEFAULT_TREASURY_WALLET;
    const assetMint = options.assetMint || SOLANA_USDC_MINT;
    const verifier = options.verifier || testVerifierOverride || verifySolanaUsdcTransfer;

    try {
      const proof = await verifier({ txSignature, payTo, assetMint, minAmountAtomic });
      const claimed = await claimTx(txSignature);
      if (!claimed) {
        return send402(req, res, options, 'Payment transaction signature has already been redeemed.');
      }

      const sessionId = `x402s_${crypto.randomBytes(16).toString('hex')}`;
      const record: X402SessionRecord = {
        sessionId,
        txSignature: proof.txSignature,
        payer: proof.payer,
        amountAtomic: proof.amountAtomic,
        rail: 'solana-mainnet',
        expiresAt: Date.now() + SESSION_TTL_MS,
      };
      await saveActiveSession(record);

      const paymentMeta = {
        scheme: 'x402' as const,
        rail: 'solana-mainnet',
        asset: 'USDC',
        amountAtomic: proof.amountAtomic,
        txSignature: proof.txSignature,
        sessionId,
        settled: true,
      };
      (req as any).x402Payment = paymentMeta;
      if (user) {
        user.x402Payment = paymentMeta;
      }

      res.setHeader('X-X402-Session', sessionId);
      res.setHeader(
        'PAYMENT-RESPONSE',
        Buffer.from(
          JSON.stringify({
            success: true,
            network: SOLANA_MAINNET_CAIP2,
            transaction: proof.txSignature,
            payer: proof.payer,
            amountAtomic: proof.amountAtomic,
            sessionId,
          }),
        ).toString('base64'),
      );
      return next();
    } catch (err: any) {
      return send402(req, res, options, err?.message || 'Unable to verify Solana USDC payment');
    }
  };
}

/**
 * Express middleware for /mcp and /mcp/messages that gates premium MCP tools
 * behind x402 metered access while keeping discovery (tools/list, resources/read
 * on pabandi://supply/auto-repair, prompts/get) free and unauthenticated.
 */
export function enforceMcpX402(req: Request, res: Response, next: NextFunction) {
  const rpcMethod = req.body?.method;
  const toolName = req.body?.params?.name;
  if (rpcMethod !== 'tools/call' || typeof toolName !== 'string') {
    return next();
  }
  const pricing = PREMIUM_MCP_TOOLS[toolName];
  if (!pricing) {
    return next();
  }

  const rpcId = req.body?.id ?? null;
  const options: X402SupplyOptions = {
    priceAtomic: pricing.priceAtomic,
    priceUsd: pricing.priceUsd,
    description: pricing.description,
    // Human CRM users with a linked businessId may bypass x402 ONLY when querying
    // their own shop's terms (business-scoped internal dashboard context).
    allowBusinessScopedBypass: (r) => {
      const u: any = (r as any).user;
      if (!u || u.agentKeyId || !u.businessId) return false;
      if (toolName === 'pabandi_get_supply_terms') {
        const targetShopId = r.body?.params?.arguments?.shopId;
        return Boolean(targetShopId && targetShopId === u.businessId);
      }
      return false;
    },
  };

  // Delegate to requireX402SupplyAccess, wrapping 402 responses with JSON-RPC id
  const origStatus = res.status.bind(res);
  const origJson = res.json.bind(res);
  let intercepted402 = false;
  (res as any).status = (code: number) => {
    if (code === 402) {
      intercepted402 = true;
    }
    return origStatus(code);
  };
  (res as any).json = (body: any) => {
    if (intercepted402 && body && body.code === 'X402_PAYMENT_REQUIRED') {
      return origJson({
        jsonrpc: '2.0',
        id: rpcId,
        ...body,
        result: {
          content: [{ type: 'text', text: JSON.stringify(body) }],
          isError: true,
        },
      });
    }
    return origJson(body);
  };

  return requireX402SupplyAccess(options)(req, res, next);
}
