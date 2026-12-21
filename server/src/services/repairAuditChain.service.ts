import type { Prisma } from '@prisma/client';
import { sha256Hex, canonicalJson, GENESIS_HASH } from './outbox.service';

/**
 * Hash-chained audit ledger for repair orders.
 *
 * WHY A SEPARATE TABLE
 * --------------------
 * RepairOrder.auditLog is a mutable JSON blob: any write can rewrite history.
 * RepairOrderAuditEntry is append-only and chained, so deleting or editing one
 * row breaks every hash after it, verifiable without trusting the database.
 *
 * CONCURRENCY
 * ----------
 * The caller MUST hold a row lock on the RepairOrder (SELECT ... FOR UPDATE)
 * for the duration of the transaction. Without that, two concurrent writers can
 * both read sequence N and fork the chain. The unique
 * (repairOrderId, sequence) constraint is the backstop, not the mechanism.
 *
 * PRIVACY
 * -------
 * Only the hash of the payload is stored, never the payload. Anything
 * identifying (phone, name, IP, shop notes) must be hashed by the caller before
 * it reaches this function, or left out entirely.
 */

export interface AuditEntryArgs {
  tx: Prisma.TransactionClient;
  repairOrderId: string;
  action: string;
  /** Opaque, PII-free payload. Only its hash is persisted. */
  payload?: Record<string, unknown>;
  actorType: 'system' | 'customer' | 'shop' | 'agent';
  actorId?: string | null;
}

export interface EntryHashInput {
  prevHash: string;
  sequence: number;
  action: string;
  /** ISO-8601 timestamp, exactly as stored. */
  createdAtIso: string;
  payloadHash: string;
}

/**
 * Single definition of the entry hash, used by both appending and verification
 * so the two can never drift.
 */
export function computeRepairEntryHash(input: EntryHashInput): string {
  return sha256Hex(
    `pabandi.repair-audit.v1|${input.prevHash}|${input.sequence}|${input.action}|${input.createdAtIso}|${input.payloadHash}`,
  );
}

export interface AppendResult {
  sequence: number;
  entryHash: string;
  prevHash: string;
  payloadHash: string;
}

const GENESIS = GENESIS_HASH;

export async function appendRepairAudit(
  args: AuditEntryArgs,
  opts: { dualWriteJson?: boolean } = {},
): Promise<AppendResult> {
  const { tx, repairOrderId, action, actorType, actorId } = args;

  const last = await tx.repairOrderAuditEntry.findFirst({
    where: { repairOrderId },
    orderBy: { sequence: 'desc' },
    select: { sequence: true, entryHash: true },
  });

  const sequence = (last?.sequence ?? 0) + 1;
  const prevHash = last?.entryHash ?? GENESIS;
  const createdAt = new Date();
  const ph = sha256Hex(canonicalJson(args.payload ?? {}));

  const entryHash = computeRepairEntryHash({
    prevHash,
    sequence,
    action,
    createdAtIso: createdAt.toISOString(),
    payloadHash: ph,
  });

  await tx.repairOrderAuditEntry.create({
    data: {
      repairOrderId,
      sequence,
      action,
      payloadHash: ph,
      prevHash,
      entryHash,
      actorType,
      actorId: actorId ?? null,
      // Send the exact value that went into the hash. Relying on the column
      // default lets Postgres substitute CURRENT_TIMESTAMP, which differs from
      // the app clock by whatever the transaction did in between - and that
      // difference silently breaks the chain on every row.
      createdAt,
    },
  });

  if (opts.dualWriteJson !== false) {
    // UI compatibility: append a PII-free summary, never the raw payload.
    const existingLog = await tx.repairOrder.findUnique({
      where: { id: repairOrderId },
      select: { auditLog: true },
    });
    const current = Array.isArray(existingLog?.auditLog)
      ? (existingLog.auditLog as Array<Record<string, unknown>>)
      : [];
    await tx.repairOrder.update({
      where: { id: repairOrderId },
      data: {
        auditLog: [
          ...current,
          {
            at: createdAt.toISOString(),
            createdAt: createdAt.toISOString(),
            action,
            sequence,
            entryHash,
            actorType,
            actorId: actorId ?? null,
          },
        ] as any,
      },
    });
  }

  return { sequence, entryHash, prevHash, payloadHash: ph };
}

/** Recompute the chain from scratch. Returns the head hash, or null if empty. */
export async function verifyRepairChain(
  tx: Prisma.TransactionClient,
  repairOrderId: string,
): Promise<{ valid: boolean; head: string | null; brokenAt?: number }> {
  const entries = await tx.repairOrderAuditEntry.findMany({
    where: { repairOrderId },
    orderBy: { sequence: 'asc' },
    select: { sequence: true, action: true, payloadHash: true, prevHash: true, entryHash: true, createdAt: true },
  });

  let prev = GENESIS;
  entries.forEach((entry, index) => {
    if (entry.sequence !== index + 1) throw new ChainBrokenError(entry.sequence, 'sequence_gap');
    if (entry.prevHash !== prev) throw new ChainBrokenError(entry.sequence, 'prev_hash_mismatch');
    const expected = computeRepairEntryHash({
      prevHash: entry.prevHash,
      sequence: entry.sequence,
      action: entry.action,
      createdAtIso: entry.createdAt.toISOString(),
      payloadHash: entry.payloadHash,
    });
    if (expected !== entry.entryHash) throw new ChainBrokenError(entry.sequence, 'hash_mismatch');
    prev = entry.entryHash;
  });
  return { valid: true, head: entries.length ? entries[entries.length - 1].entryHash : GENESIS };
}

export class ChainBrokenError extends Error {
  constructor(
    public readonly sequence: number,
    public readonly reason: 'sequence_gap' | 'prev_hash_mismatch' | 'hash_mismatch',
  ) {
    super(`Repair audit chain broken at sequence ${sequence}: ${reason}`);
    this.name = 'ChainBrokenError';
  }
}
