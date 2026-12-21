import crypto from 'crypto';
import { logger } from '../utils/logger';

/**
 * ArDrive Turbo subsidizes all uploads under 105 KiB for $0 forever.
 * Enforce a strict 100 KiB ceiling here so Pabandi never accidentally incurs paid storage fees.
 */
export const MAX_FREE_ARWEAVE_BYTES = 100 * 1024;

export interface PaidProofAnchorInput {
  publicId: string;
  amount: number;
  currency: string;
  rail?: string | null;
  txHash?: string | null;
  status: string;
  issuedAt: string;
}

export interface CanonicalPaidProofDocument {
  schema: 'pabandi.paid-proof.v1';
  publicId: string;
  amount: number;
  currency: string;
  rail: string | null;
  txHash: string | null;
  status: string;
  issuedAt: string;
}

export interface ArweaveAnchorResult {
  arweaveTxId: string | null;
  arweaveUrl: string | null;
  proofHash: string;
  skippedReason?: string;
}

/**
 * Builds a strictly PII-free canonical JSON document for permanent permaweb storage.
 * Worker IDs, names, emails, phone numbers, and bank details are NEVER included.
 */
export function buildCanonicalPaidProofPayload(input: PaidProofAnchorInput): {
  document: CanonicalPaidProofDocument;
  json: string;
  proofHash: string;
} {
  const document: CanonicalPaidProofDocument = {
    schema: 'pabandi.paid-proof.v1',
    publicId: input.publicId,
    amount: Number(input.amount),
    currency: String(input.currency || 'USD').toUpperCase(),
    rail: input.rail ?? null,
    txHash: input.txHash ?? null,
    status: input.status || 'PAID',
    issuedAt: input.issuedAt,
  };

  const json = JSON.stringify(document);
  const proofHash = crypto.createHash('sha256').update(json, 'utf8').digest('hex');
  return { document, json, proofHash };
}

export function formatArweaveUrl(txId?: string | null): string | null {
  return txId ? `https://arweave.net/${txId}` : null;
}

/**
 * Anchors a PII-free PaidProof JSON document permanently onto Arweave via ArDrive Turbo
 * using a dedicated zero-balance Solana signer (`ARWEAVE_SOLANA_PRIVATE_KEY`).
 *
 * Non-blocking and fault-tolerant: returns `{ arweaveTxId: null, proofHash }` if disabled,
 * unconfigured, or temporarily unreachable so escrow settlement never fails.
 */
export interface ArweaveUploadResult {
  arweaveTxId: string | null;
  proofHash: string | null;
  skippedReason?: string;
}

/**
 * Generic JSON upload used by both the paid-proof path and the repair outbox.
 *
 * Same guarantees as anchorPaidProofToArweave: flag-gated, key-free safe,
 * never throws — callers that need a hard failure check skippedReason.
 */
export async function uploadJsonToArweave(args: {
  json: string;
  tags: Array<{ name: string; value: string }>;
}): Promise<ArweaveUploadResult> {
  const proofHash = crypto.createHash('sha256').update(args.json, 'utf8').digest('hex');

  if (process.env.ARWEAVE_ANCHOR_ENABLED !== 'true') {
    return { arweaveTxId: null, proofHash, skippedReason: 'disabled' };
  }

  const privateKey = process.env.ARWEAVE_SOLANA_PRIVATE_KEY?.trim();
  if (!privateKey) {
    logger.warn('[ArweaveAnchor] ARWEAVE_ANCHOR_ENABLED=true but ARWEAVE_SOLANA_PRIVATE_KEY is unset; skipping.');
    return { arweaveTxId: null, proofHash, skippedReason: 'missing_solana_signer_key' };
  }

  try {
    const { TurboFactory } = await import('@ardrive/turbo-sdk');
    const turbo = TurboFactory.authenticated({ privateKey, token: 'solana' });
    const uploadResult = await turbo.upload({
      data: Buffer.from(args.json, 'utf8'),
      dataItemOpts: { tags: args.tags },
    });
    const arweaveTxId = uploadResult?.id ? String(uploadResult.id) : null;
    if (arweaveTxId) logger.info(`[ArweaveAnchor] Anchored payload -> https://arweave.net/${arweaveTxId}`);
    return { arweaveTxId, proofHash };
  } catch (err: any) {
    logger.warn(`[ArweaveAnchor] Upload failed (non-blocking): ${err?.message || err}`);
    return { arweaveTxId: null, proofHash, skippedReason: 'upload_error' };
  }
}

export async function anchorPaidProofToArweave(
  input: PaidProofAnchorInput
): Promise<ArweaveAnchorResult> {
  const { json, proofHash } = buildCanonicalPaidProofPayload(input);
  const dataBuffer = Buffer.from(json, 'utf8');

  if (dataBuffer.byteLength > MAX_FREE_ARWEAVE_BYTES) {
    logger.warn(
      `[ArweaveAnchor] Payload for ${input.publicId} (${dataBuffer.byteLength} bytes) exceeds 100 KiB free-tier guard; skipping.`
    );
    return {
      arweaveTxId: null,
      arweaveUrl: null,
      proofHash,
      skippedReason: 'payload_exceeds_free_tier_limit',
    };
  }

  if (process.env.ARWEAVE_ANCHOR_ENABLED !== 'true') {
    return {
      arweaveTxId: null,
      arweaveUrl: null,
      proofHash,
      skippedReason: 'disabled',
    };
  }

  const privateKey = process.env.ARWEAVE_SOLANA_PRIVATE_KEY?.trim();
  if (!privateKey) {
    logger.warn('[ArweaveAnchor] ARWEAVE_ANCHOR_ENABLED=true but ARWEAVE_SOLANA_PRIVATE_KEY is unset; skipping.');
    return {
      arweaveTxId: null,
      arweaveUrl: null,
      proofHash,
      skippedReason: 'missing_solana_signer_key',
    };
  }

  try {
    const { TurboFactory } = await import('@ardrive/turbo-sdk');
    const turbo = TurboFactory.authenticated({
      privateKey,
      token: 'solana',
    });

    const uploadResult = await turbo.upload({
      data: dataBuffer,
      dataItemOpts: {
        tags: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'App-Name', value: 'Pabandi' },
          { name: 'Type', value: 'PaidProof' },
          { name: 'Proof-Id', value: input.publicId },
          { name: 'Proof-Hash', value: proofHash },
        ],
      },
    });

    const arweaveTxId = uploadResult?.id ? String(uploadResult.id) : null;
    if (arweaveTxId) {
      logger.info(`[ArweaveAnchor] Anchored PaidProof ${input.publicId} -> https://arweave.net/${arweaveTxId}`);
    }
    return {
      arweaveTxId,
      arweaveUrl: formatArweaveUrl(arweaveTxId),
      proofHash,
    };
  } catch (err: any) {
    logger.warn(`[ArweaveAnchor] Failed to anchor PaidProof ${input.publicId} (non-blocking): ${err?.message || err}`);
    return {
      arweaveTxId: null,
      arweaveUrl: null,
      proofHash,
      skippedReason: 'upload_error',
    };
  }
}
