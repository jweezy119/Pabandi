import crypto from 'crypto';
import { PublicKey } from '@solana/web3.js';
import { Reader } from './escrowV2.service';

/**
 * Decoder for the escrow v2 Anchor events.
 *
 * Anchor emits events as `Program data: <base64>` log lines: an 8-byte
 * discriminator (sha256("event:<Name>")[0..8]) followed by Borsh-encoded
 * fields. Decoding here keeps the indexer independent of the RPC provider and
 * of the IDL at runtime, and gives every event a deterministic id
 * (`<txSignature>:<index>`) so replaying the same transaction is a no-op.
 *
 * Field order MUST match the `#[event]` structs in the Anchor program.
 */

export type EscrowEventData = Record<string, unknown>;

export interface DecodedEscrowEvent {
  /** Idempotency key: stable for the same transaction and event position. */
  id: string;
  name: string;
  data: EscrowEventData;
}

export function eventDiscriminator(name: string): Buffer {
  return crypto.createHash('sha256').update(`event:${name}`).digest().subarray(0, 8);
}

type Decoder = (r: Reader) => EscrowEventData;

function pubkey(r: Reader): string {
  return new PublicKey(r.bytes(32)).toBase58();
}

const DECODERS: Record<string, Decoder> = {
  EscrowV2Initialized: (r) => ({
    escrow: pubkey(r),
    customer: pubkey(r),
    business: pubkey(r),
    totalAmount: r.u64(),
    challengeWindow: r.i64(),
    deadline: r.i64(),
  }),
  MilestoneAdded: (r) => ({
    escrow: pubkey(r),
    index: r.u8(),
    amount: r.u64(),
  }),
  EscrowV2Funded: (r) => ({
    escrow: pubkey(r),
    amount: r.u64(),
    fundedAmount: r.u64(),
  }),
  MilestoneEvidenceSubmitted: (r) => ({
    escrow: pubkey(r),
    index: r.u8(),
    evidenceHash: r.bytes(32).toString('hex'),
  }),
  MilestoneReleaseRequested: (r) => ({
    escrow: pubkey(r),
    index: r.u8(),
    amount: r.u64(),
    releaseAfter: r.i64(),
  }),
  MilestoneChallenged: (r) => ({
    escrow: pubkey(r),
    index: r.u8(),
    bondAmount: r.u64(),
    reasonHash: r.bytes(32).toString('hex'),
  }),
  MilestoneReleasedV2: (r) => ({
    escrow: pubkey(r),
    index: r.u8(),
    payout: r.u64(),
    feeCollected: r.u64(),
  }),
  ChallengeResolved: (r) => ({
    escrow: pubkey(r),
    index: r.u8(),
    businessBps: r.u16(),
    businessPayout: r.u64(),
    customerRefund: r.u64(),
    feeCollected: r.u64(),
    resolutionHash: r.bytes(32).toString('hex'),
  }),
  EscrowV2Refunded: (r) => ({
    escrow: pubkey(r),
    refundAmount: r.u64(),
  }),
  EscrowV2Closed: (r) => ({
    escrow: pubkey(r),
  }),
};

const BY_DISCRIMINATOR = new Map<string, { name: string; decode: Decoder }>(
  Object.entries(DECODERS).map(([name, decode]) => [eventDiscriminator(name).toString('hex'), { name, decode }]),
);

const PROGRAM_DATA_PREFIX = 'Program data: ';

/**
 * Decode every escrow v2 event in a transaction's log messages.
 *
 * Unknown `Program data:` payloads (another program's events, or a newer event
 * this build does not know) are skipped rather than throwing: an indexer that
 * stops on the first unknown event stops indexing forever.
 */
export function decodeEscrowV2Logs(logs: string[], txSignature: string): DecodedEscrowEvent[] {
  const events: DecodedEscrowEvent[] = [];
  for (const line of logs) {
    const at = line.indexOf(PROGRAM_DATA_PREFIX);
    if (at === -1) continue;

    let payload: Buffer;
    try {
      payload = Buffer.from(line.slice(at + PROGRAM_DATA_PREFIX.length).trim(), 'base64');
    } catch {
      continue;
    }
    if (payload.length < 8) continue;

    const entry = BY_DISCRIMINATOR.get(payload.subarray(0, 8).toString('hex'));
    if (!entry) continue;

    try {
      const data = entry.decode(new Reader(payload.subarray(8)));
      events.push({ id: `${txSignature}:${events.length}`, name: entry.name, data });
    } catch {
      // Malformed payload for a known discriminator: skip, do not abort the batch.
    }
  }
  return events;
}
