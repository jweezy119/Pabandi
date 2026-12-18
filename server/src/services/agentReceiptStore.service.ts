import crypto from 'crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import {
  buildReceipt,
  hashPayload,
  merkleProof,
  receiptDigest,
  receiptPublicKeyPem,
  requireReceiptPrivateKey,
  signReceipt,
  verifyMerkleProof,
  verifyReceipt,
  type AgentReceipt,
  type MerkleProof,
  type ReceiptDecision,
  type ReceiptPayment,
} from './agentReceipts.service';
import { AGENT_API_BASE } from '../mcp/agentEndpoint';

function receiptIssuerDid(): string {
  try {
    return `did:web:${new URL(AGENT_API_BASE).host}`;
  } catch {
    return 'did:web:pabandi.fly.dev';
  }
}

/**
 * Persistence and verification for agent receipts.
 *
 * Recording a receipt must never break the tool call that produced it: the
 * write is best-effort and failures are logged, not thrown. An agent that
 * cannot get its receipt is a degraded audit trail, not a failed booking.
 */

export interface ReceiptActor {
  agentId?: string | null;
  agentKeyId?: string | null;
  userId?: string | null;
}

export interface ReceiptRow {
  id: string;
  agentId: string | null;
  agentKeyId: string | null;
  userId: string | null;
  tool: string;
  decision: string;
  prev: string | null;
  digest: string;
  receipt: unknown;
  merkleRoot?: string | null;
  createdAt: Date;
}

export function receiptSigningConfigured(): boolean {
  try {
    requireReceiptPrivateKey();
    return true;
  } catch {
    return false;
  }
}

/**
 * Digest of this actor's most recent receipt, for chaining.
 *
 * Ordered by `seq`, not `createdAt`: createdAt is the transaction start time,
 * which can go backwards when a transaction waits on the advisory lock.
 */
async function previousDigest(tx: Prisma.TransactionClient, actor: ReceiptActor): Promise<string | null> {
  if (!actor.agentKeyId) return null;
  const last = await tx.agentReceipt.findFirst({
    where: { agentKeyId: actor.agentKeyId },
    orderBy: { seq: 'desc' },
    select: { digest: true },
  });
  return last?.digest ?? null;
}

export interface RecordReceiptInput {
  actor: ReceiptActor;
  tool: string;
  args: unknown;
  policy: {
    policyId: string;
    decision: ReceiptDecision;
    spendLimitUsd?: number | null;
    spendUsedUsd?: number | null;
  };
  result?: unknown;
  errorCode?: string | null;
  protocol?: 'mcp' | 'a2a' | 'http';
  passportJti?: string | null;
  payment?: ReceiptPayment | null;
}

/**
 * Sign and store one receipt. Returns null when no signing key is configured
 * or the write failed; callers ignore the return value.
 */
export async function recordToolReceipt(
  input: RecordReceiptInput,
): Promise<{ id: string; digest: string } | null> {
  if (!receiptSigningConfigured()) return null;

  try {
    return await prisma.$transaction(async (tx) => {
      // Extend the chain under a per-agent lock. Without it, two concurrent
      // calls both read the same `prev` and fork the chain into two branches.
      if (input.actor.agentKeyId) {
        // count(*) wraps the void-returning lock so Prisma has a column it can
        // deserialize; the subquery still evaluates the lock.
        await tx.$queryRaw`SELECT count(*)::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${input.actor.agentKeyId})::bigint)) AS lock`;
      }
      const prev = await previousDigest(tx, input.actor);
      const receipt = buildReceipt({
        issuer: { id: receiptIssuerDid(), kid: 'pabandi-harness-1' },
        agent: {
          id: input.actor.agentId ?? 'anonymous',
          owner: input.actor.userId ?? 'anonymous',
          passportJti: input.passportJti ?? null,
        },
        request: {
          protocol: input.protocol ?? 'mcp',
          method: 'tools/call',
          tool: input.tool,
          argsHash: hashPayload(input.args ?? {}),
          nonce: crypto.randomUUID(),
          idempotencyKey: null,
        },
        policy: {
          policyId: input.policy.policyId,
          decision: input.policy.decision,
          spendLimitUsd: input.policy.spendLimitUsd ?? null,
          spendUsedUsd: input.policy.spendUsedUsd ?? null,
          requiresHuman: input.policy.decision === 'require_human',
        },
        result: {
          status: input.errorCode ? 'error' : 'ok',
          outputHash: input.errorCode ? null : hashPayload(input.result ?? null),
          errorCode: input.errorCode ?? null,
        },
        payment: input.payment ?? null,
        attestations: [],
        prev,
      });

      const signed = signReceipt(receipt);
      const digest = receiptDigest(signed);
      await tx.agentReceipt.create({
        data: {
          id: signed.id,
          agentId: input.actor.agentId ?? null,
          agentKeyId: input.actor.agentKeyId ?? null,
          userId: input.actor.userId ?? null,
          tool: input.tool,
          decision: input.policy.decision,
          prev,
          digest,
          receipt: signed as never,
        },
      });
      return { id: signed.id, digest };
    }, { timeout: 20_000 });
  } catch (error) {
    logger.warn(
      `[AgentReceipts] could not record receipt for ${input.tool}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return null;
  }
}

/**
 * Fetch a receipt, scoped to the caller.
 *
 * An agent key sees only receipts it created; a user JWT sees only its own.
 * Returns null for someone else's receipt rather than a 403, so ids are not
 * an existence oracle.
 */
export async function getReceiptForActor(id: string, actor: ReceiptActor): Promise<ReceiptRow | null> {
  const row = await prisma.agentReceipt.findUnique({ where: { id } });
  if (!row) return null;
  if (actor.agentKeyId) {
    return row.agentKeyId === actor.agentKeyId ? (row as ReceiptRow) : null;
  }
  if (actor.userId) {
    return row.userId === actor.userId ? (row as ReceiptRow) : null;
  }
  return null;
}

/** Recent receipts for this actor, newest first. */
export async function listReceiptsForActor(actor: ReceiptActor, limit = 20) {
  const where = actor.agentKeyId
    ? { agentKeyId: actor.agentKeyId }
    : actor.userId
      ? { userId: actor.userId }
      : { id: '__none__' };
  const take = Math.min(Math.max(Math.trunc(limit) || 20, 1), 100);
  return prisma.agentReceipt.findMany({
    where,
    orderBy: { seq: 'desc' },
    take,
    select: {
      id: true,
      tool: true,
      decision: true,
      digest: true,
      prev: true,
      merkleRoot: true,
      createdAt: true,
    },
  });
}

export interface ReceiptVerification {
  found: boolean;
  valid: boolean;
  signatureValid: boolean;
  chainValid: boolean | null;
  digest?: string;
  reason?: string;
}

/** Verify the signature, and that `prev` names a stored, valid receipt. */
export async function verifyStoredReceipt(
  id: string,
  actor: ReceiptActor,
): Promise<ReceiptVerification> {
  const row = await getReceiptForActor(id, actor);
  if (!row) {
    return { found: false, valid: false, signatureValid: false, chainValid: null, reason: 'not_found' };
  }

  const receipt = row.receipt as unknown as AgentReceipt;
  if (!receipt?.sig) {
    return { found: true, valid: false, signatureValid: false, chainValid: null, digest: row.digest, reason: 'unsigned' };
  }

  let publicKey: string;
  try {
    publicKey = receiptPublicKeyPem();
  } catch {
    return { found: true, valid: false, signatureValid: false, chainValid: null, digest: row.digest, reason: 'no_verification_key' };
  }

  const signatureValid = verifyReceipt(receipt, publicKey);
  let chainValid: boolean | null = null;
  if (receipt.prev) {
    const previous = await prisma.agentReceipt.findFirst({
      where: { digest: receipt.prev },
      select: { receipt: true },
    });
    chainValid = Boolean(previous && verifyReceipt(previous.receipt as unknown as AgentReceipt, publicKey));
  }

  return {
    found: true,
    valid: signatureValid && (chainValid ?? true),
    signatureValid,
    chainValid,
    digest: row.digest,
    reason: signatureValid ? undefined : 'invalid_signature',
  };
}

export interface ReceiptInclusionProofResult {
  found: boolean;
  anchored: boolean;
  receiptId?: string;
  digest?: string;
  leafIndex?: number;
  leafCount?: number;
  merkleRoot?: string | null;
  proof?: MerkleProof | null;
  verified: boolean;
  batch?: {
    id: string;
    root: string;
    leafCount: number;
    txSignature: string | null;
    cluster: string | null;
    anchoredAt: Date | null;
  } | null;
  reason?: string;
}

/**
 * Compute and verify the Merkle inclusion proof linking an actor's stored receipt
 * to its anchored `AgentReceiptBatch` Solana Memo transaction.
 */
export async function getReceiptProofForActor(
  id: string,
  actor: ReceiptActor,
): Promise<ReceiptInclusionProofResult> {
  const row = await getReceiptForActor(id, actor);
  if (!row) {
    return { found: false, anchored: false, verified: false, reason: 'not_found' };
  }
  if (!row.merkleRoot) {
    return {
      found: true,
      anchored: false,
      receiptId: row.id,
      digest: row.digest,
      merkleRoot: null,
      proof: null,
      verified: false,
      batch: null,
      reason: 'unbatched_pending_anchor',
    };
  }

  const [batchLeaves, batch] = await Promise.all([
    prisma.agentReceipt.findMany({
      where: { merkleRoot: row.merkleRoot },
      orderBy: { seq: 'asc' },
      select: { id: true, digest: true },
    }),
    prisma.agentReceiptBatch.findUnique({
      where: { root: row.merkleRoot },
    }),
  ]);

  const leafIndex = batchLeaves.findIndex((leaf) => leaf.id === row.id);
  if (leafIndex < 0) {
    return {
      found: true,
      anchored: Boolean(batch?.txSignature),
      receiptId: row.id,
      digest: row.digest,
      merkleRoot: row.merkleRoot,
      proof: null,
      verified: false,
      reason: 'leaf_not_found_in_batch',
    };
  }

  const proof = merkleProof(
    batchLeaves.map((leaf) => leaf.digest),
    leafIndex,
  );
  const verified = proof.root === row.merkleRoot && verifyMerkleProof(row.digest, proof);

  return {
    found: true,
    anchored: Boolean(batch?.txSignature),
    receiptId: row.id,
    digest: row.digest,
    leafIndex,
    leafCount: batchLeaves.length,
    merkleRoot: row.merkleRoot,
    proof,
    verified,
    batch: batch
      ? {
          id: batch.id,
          root: batch.root,
          leafCount: batch.leafCount,
          txSignature: batch.txSignature,
          cluster: batch.cluster,
          anchoredAt: batch.anchoredAt,
        }
      : null,
  };
}
