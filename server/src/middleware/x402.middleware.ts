import { Request, Response, NextFunction } from 'express';
import { Connection } from '@solana/web3.js';
import { getRedis } from '../lib/redis';

export const SOLANA_MAINNET_CAIP2 = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
export const SOLANA_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const DEFAULT_TREASURY_WALLET = '5AR6fsezB8NTYQWwP1DxysuKPZAEY12yeVt22hL6FvdG';

const REPLAY_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const REPLAY_TTL_MS = REPLAY_TTL_SECONDS * 1000;
const MAX_TX_AGE_SECONDS = 24 * 60 * 60; // 24 hours
const seenX402Signatures = new Map<string, number>();
const MAX_SEEN_SIGNATURES = 10_000;

export interface X402PaymentProof {
  txSignature: string;
  payer?: string;
  amountAtomic: string;
}

export type X402Verifier = (params: {
  txSignature: string;
  payTo: string;
  assetMint: string;
  minAmountAtomic: bigint;
}) => Promise<X402PaymentProof>;

export interface X402RouteOptions {
  /** Price in 6-decimal USDC atomic units (e.g. "10000" = $0.01 USDC) */
  priceAtomic: string;
  /** Human-readable USD string (e.g. "0.01") */
  priceUsd: string;
  description: string;
  payTo?: string;
  assetMint?: string;
  verifier?: X402Verifier;
}

export function extractX402TxSignature(rawHeader: string): string | null {
  const trimmed = String(rawHeader || '').trim();
  if (!trimmed) return null;

  const tryObject = (obj: any): string | null => {
    if (!obj || typeof obj !== 'object') return null;
    const candidate =
      obj.txSignature ||
      obj.signature ||
      obj.transactionSignature ||
      obj.payload?.txSignature ||
      obj.payload?.signature;
    return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null;
  };

  if (trimmed.startsWith('{')) {
    try {
      const sig = tryObject(JSON.parse(trimmed));
      if (sig) return sig;
    } catch {
      return null;
    }
  }

  // Try base64 JSON envelope (standard x402 X-PAYMENT / PAYMENT-SIGNATURE header)
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
    if (decoded.trim().startsWith('{')) {
      const sig = tryObject(JSON.parse(decoded));
      if (sig) return sig;
    }
  } catch {
    // Fall through to raw Base58 signature check
  }

  if (/^[1-9A-HJ-NP-Za-km-z]{64,96}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

async function isSignatureClaimed(sig: string): Promise<boolean> {
  const redis = await getRedis();
  if (redis) {
    try {
      const val = await redis.get(`x402:tx:${sig}`);
      if (val) return true;
    } catch {
      // Fall back to memory check
    }
  }
  const exp = seenX402Signatures.get(sig);
  return Boolean(exp && exp > Date.now());
}

async function claimSignature(sig: string): Promise<boolean> {
  const redis = await getRedis();
  if (redis) {
    try {
      const res = await redis.set(`x402:tx:${sig}`, '1', 'EX', REPLAY_TTL_SECONDS, 'NX');
      return res === 'OK';
    } catch {
      // Fall back to memory map
    }
  }
  const now = Date.now();
  const existing = seenX402Signatures.get(sig);
  if (existing && existing > now) return false;
  if (seenX402Signatures.size >= MAX_SEEN_SIGNATURES) {
    for (const [k, exp] of seenX402Signatures) {
      if (exp <= now) seenX402Signatures.delete(k);
    }
  }
  seenX402Signatures.set(sig, now + REPLAY_TTL_MS);
  return true;
}

export const verifySolanaUsdcTransfer: X402Verifier = async ({
  txSignature,
  payTo,
  assetMint,
  minAmountAtomic,
}) => {
  const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
  const connection = new Connection(rpcUrl, 'confirmed');
  const tx = await connection.getParsedTransaction(txSignature, {
    commitment: 'confirmed',
    maxSupportedTransactionVersion: 0,
  });

  if (!tx || tx.meta?.err) {
    throw new Error('Transaction not confirmed or failed on Solana');
  }

  if (tx.blockTime) {
    const ageSeconds = Math.floor(Date.now() / 1000) - tx.blockTime;
    if (ageSeconds > MAX_TX_AGE_SECONDS) {
      throw new Error('Transaction is older than 24 hours and cannot be redeemed for x402');
    }
  }

  const preBalances = tx.meta?.preTokenBalances ?? [];
  const postBalances = tx.meta?.postTokenBalances ?? [];

  let preTotal = 0n;
  for (const b of preBalances) {
    if (b.mint === assetMint && b.owner === payTo) {
      preTotal += BigInt(b.uiTokenAmount?.amount || '0');
    }
  }

  let postTotal = 0n;
  for (const b of postBalances) {
    if (b.mint === assetMint && b.owner === payTo) {
      postTotal += BigInt(b.uiTokenAmount?.amount || '0');
    }
  }

  const received = postTotal - preTotal;
  if (received < minAmountAtomic) {
    throw new Error(
      `Insufficient USDC transfer to ${payTo}: received ${received.toString()} atomic units, required ${minAmountAtomic.toString()}`,
    );
  }

  const feePayer = tx.transaction.message.accountKeys?.[0]?.pubkey?.toBase58?.();
  return {
    txSignature,
    payer: feePayer,
    amountAtomic: received.toString(),
  };
};

function send402Challenge(req: Request, res: Response, options: X402RouteOptions, errorMsg: string) {
  const payTo = options.payTo || process.env.PABANDI_TREASURY_WALLET || DEFAULT_TREASURY_WALLET;
  const asset = options.assetMint || SOLANA_USDC_MINT;
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.get('host') || 'pabandi.fly.dev';
  const resourceUrl = `${proto}://${host}${req.originalUrl || req.url}`;

  const challenge = {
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
        maxAmountRequired: options.priceAtomic,
        amount: options.priceAtomic,
        priceUsd: options.priceUsd,
        asset,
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
  };

  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(challenge)).toString('base64'));
  return res.status(402).json(challenge);
}

export function requireX402Usdc(options: X402RouteOptions) {
  const minAmountAtomic = BigInt(options.priceAtomic);
  const verifier = options.verifier || verifySolanaUsdcTransfer;

  return async (req: Request, res: Response, next: NextFunction) => {
    const rawHeader =
      (req.headers['payment-signature'] as string | undefined) ||
      (req.headers['x-payment'] as string | undefined) ||
      '';

    if (!rawHeader) {
      return send402Challenge(
        req,
        res,
        options,
        `Payment required ($${options.priceUsd} USDC on Solana Mainnet). Supply X-PAYMENT or PAYMENT-SIGNATURE header.`,
      );
    }

    const txSignature = extractX402TxSignature(rawHeader);
    if (!txSignature) {
      return send402Challenge(
        req,
        res,
        options,
        'Malformed X-PAYMENT header. Expected Base58 Solana tx signature or base64 JSON { "txSignature": "..." }.',
      );
    }

    if (await isSignatureClaimed(txSignature)) {
      return send402Challenge(req, res, options, 'Payment transaction signature has already been redeemed.');
    }

    const payTo = options.payTo || process.env.PABANDI_TREASURY_WALLET || DEFAULT_TREASURY_WALLET;
    const assetMint = options.assetMint || SOLANA_USDC_MINT;

    try {
      const proof = await verifier({
        txSignature,
        payTo,
        assetMint,
        minAmountAtomic,
      });

      const claimed = await claimSignature(txSignature);
      if (!claimed) {
        return send402Challenge(req, res, options, 'Payment transaction signature has already been redeemed.');
      }

      (req as any).x402Payment = proof;
      res.setHeader(
        'PAYMENT-RESPONSE',
        Buffer.from(
          JSON.stringify({
            settled: true,
            network: SOLANA_MAINNET_CAIP2,
            transaction: proof.txSignature,
            amountAtomic: proof.amountAtomic,
          }),
        ).toString('base64'),
      );
      return next();
    } catch (err: any) {
      return send402Challenge(
        req,
        res,
        options,
        err?.message || 'Unable to verify Solana USDC payment transaction.',
      );
    }
  };
}
