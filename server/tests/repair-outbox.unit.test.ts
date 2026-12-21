import { describe, expect, it } from 'vitest';
import { newRepairOrderProofId } from '../src/services/repairProof.service';
import {
  canonicalJson,
  idempotencyKeyFor,
  payloadHash,
  GENESIS_HASH,
} from '../src/services/outbox.service';
import { computeRepairEntryHash } from '../src/services/repairAuditChain.service';

/**
 * Pure-logic tests that need no database.
 *
 * The DB-backed behaviours (rollback, SKIP LOCKED claiming, retry/backoff, the
 * public PII surface) live in repair-outbox.integration.test.ts and require a
 * live Postgres, which this machine does not have — they run in CI's verify job.
 */

describe('canonicalJson / payloadHash', () => {
  it('is stable under key reordering', () => {
    expect(canonicalJson({ b: 2, a: 1 })).toBe(canonicalJson({ a: 1, b: 2 }));
    expect(payloadHash({ b: 2, a: 1 })).toBe(payloadHash({ a: 1, b: 2 }));
  });

  it('is stable under array order changes only when the array is the same', () => {
    // Arrays are ordered: a real semantic difference, not a serialization artefact.
    expect(payloadHash({ list: [1, 2] })).not.toBe(payloadHash({ list: [2, 1] }));
  });

  it('produces 64-char lowercase hex digests', () => {
    expect(payloadHash({ any: 'thing' })).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe('idempotencyKeyFor', () => {
  it('is deterministic and order-independent of the payload key order', () => {
    const a = idempotencyKeyFor('ro_1', 'repair.anchor.arweave', payloadHash({ x: 1, y: 2 }));
    const b = idempotencyKeyFor('ro_1', 'repair.anchor.arweave', payloadHash({ y: 2, x: 1 }));
    expect(a).toBe(b);
  });

  it('changes when any input changes', () => {
    const base = idempotencyKeyFor('ro_1', 'repair.anchor.arweave', 'hash-a');
    expect(idempotencyKeyFor('ro_2', 'repair.anchor.arweave', 'hash-a')).not.toBe(base);
    expect(idempotencyKeyFor('ro_1', 'repair.anchor.solana', 'hash-a')).not.toBe(base);
    expect(idempotencyKeyFor('ro_1', 'repair.anchor.arweave', 'hash-b')).not.toBe(base);
  });
});

describe('newRepairOrderProofId', () => {
  it('is a random 144-bit base64url token, not a digest of predictable fields', () => {
    const id = newRepairOrderProofId();
    expect(id.startsWith('prf_')).toBe(true);
    const body = id.slice(4);
    expect(body).toMatch(/^[A-Za-z0-9_-]{24}$/);
    // 24 base64url chars == 144 bits, not an md5 (32 hex chars).
    expect(body).not.toMatch(/^[a-f0-9]{32}$/);
  });

  it('does not repeat across many draws', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(newRepairOrderProofId());
    expect(seen.size).toBe(200);
  });

  it('does not embed the VIN, phone or order id', () => {
    const id = newRepairOrderProofId();
    expect(id).not.toContain('1HGCM82633A004352');
    expect(id).not.toContain('+13125550199');
  });
});

describe('computeRepairEntryHash', () => {
  const base = {
    prevHash: GENESIS_HASH,
    sequence: 1,
    action: 'REPAIR_DEPOSIT_FUNDED',
    createdAtIso: '2026-12-22T00:00:00.000Z',
    payloadHash: 'a'.repeat(64),
  };

  it('is deterministic', () => {
    expect(computeRepairEntryHash(base)).toBe(computeRepairEntryHash({ ...base }));
  });

  it('changes when any field changes, so tampering is detectable', () => {
    const head = computeRepairEntryHash(base);
    expect(computeRepairEntryHash({ ...base, action: 'REPAIR_FINAL_BALANCE_SETTLED' })).not.toBe(head);
    expect(computeRepairEntryHash({ ...base, sequence: 2 })).not.toBe(head);
    expect(computeRepairEntryHash({ ...base, prevHash: 'b'.repeat(64) })).not.toBe(head);
    expect(computeRepairEntryHash({ ...base, payloadHash: 'c'.repeat(64) })).not.toBe(head);
    expect(computeRepairEntryHash({ ...base, createdAtIso: '2026-12-22T00:00:01.000Z' })).not.toBe(head);
  });

  it('produces a sha256-shaped digest', () => {
    expect(computeRepairEntryHash(base)).toMatch(/^[a-f0-9]{64}$/);
  });
});
