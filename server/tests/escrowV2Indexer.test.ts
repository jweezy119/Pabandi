import { describe, it, expect } from 'vitest';
import { PublicKey } from '@solana/web3.js';
import { eventDiscriminator } from '../src/services/escrowV2Events';
import {
  EscrowV2Indexer,
  jsonSafe,
  type EscrowV2EventRepo,
  type EscrowV2EventRow,
  type SignatureInfo,
  type SolanaReader,
} from '../src/services/escrowV2Indexer.service';

const escrow = new PublicKey(Buffer.alloc(32, 1));

function u8(n: number) {
  return Buffer.from([n]);
}
function u16(n: number) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
}
function u64(n: bigint) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
}

function challengeResolvedLog(): string {
  const payload = Buffer.concat([
    eventDiscriminator('ChallengeResolved'),
    escrow.toBuffer(),
    u8(2),
    u16(3000),
    u64(29_550_000n),
    u64(70_000_000n),
    u64(450_000n),
    Buffer.alloc(32, 5),
  ]);
  return `Program data: ${payload.toString('base64')}`;
}

class FakeRepo implements EscrowV2EventRepo {
  rows = new Map<string, EscrowV2EventRow>();
  cursor: string | null = null;
  async insertMany(rows: EscrowV2EventRow[]): Promise<number> {
    let inserted = 0;
    for (const row of rows) {
      if (this.rows.has(row.id)) continue;
      this.rows.set(row.id, row);
      inserted += 1;
    }
    return inserted;
  }
  async getCursor(): Promise<string | null> {
    return this.cursor;
  }
  async setCursor(signature: string): Promise<void> {
    this.cursor = signature;
  }
}

class FakeReader implements SolanaReader {
  signatures: SignatureInfo[] = [];
  transactions = new Map<
    string,
    { slot: number; blockTime?: number | null; meta?: { logMessages?: string[] | null } | null }
  >();

  async getSignaturesForAddress(
    _address: PublicKey,
    options: { limit?: number; until?: string },
  ): Promise<SignatureInfo[]> {
    return this.signatures.slice(0, options.limit ?? 100);
  }

  async getTransaction(signature: string) {
    return this.transactions.get(signature) ?? null;
  }
}

describe('escrow v2 indexer', () => {
  it('persists decoded events and is idempotent per transaction', async () => {
    const reader = new FakeReader();
    reader.transactions.set('sigA', {
      slot: 100,
      blockTime: 1_700_000_000,
      meta: { logMessages: ['Program log: x', challengeResolvedLog()] },
    });
    const repo = new FakeRepo();
    const indexer = new EscrowV2Indexer({ reader, repo });

    expect(await indexer.indexSignature('sigA')).toBe(1);
    expect(await indexer.indexSignature('sigA')).toBe(0);
    expect(repo.rows.size).toBe(1);

    const row = repo.rows.get('sigA:0')!;
    expect(row.name).toBe('ChallengeResolved');
    expect(row.escrow).toBe(escrow.toBase58());
    expect(row.slot).toBe(100n);
    expect(row.blockTime?.getTime()).toBe(1_700_000_000 * 1000);
    // bigint fields survive as exact strings in JSON
    expect(row.data.businessPayout).toBe('29550000');
  });

  it('ignores transactions without v2 events', async () => {
    const reader = new FakeReader();
    reader.transactions.set('sigEmpty', { slot: 1, meta: { logMessages: ['Program log: nothing'] } });
    reader.transactions.set('sigMissing', undefined as never);
    const repo = new FakeRepo();
    const indexer = new EscrowV2Indexer({ reader, repo });

    expect(await indexer.indexSignature('sigEmpty')).toBe(0);
    expect(await indexer.indexSignature('sigMissing')).toBe(0);
  });

  it('polls oldest-first, skips failed transactions and advances the cursor', async () => {
    const reader = new FakeReader();
    // RPC returns newest first.
    reader.signatures = [
      { signature: 'sigFailed', slot: 3, err: { InstructionError: [0, 'Custom'] } },
      { signature: 'sigB', slot: 2 },
      { signature: 'sigA', slot: 1 },
    ];
    reader.transactions.set('sigA', { slot: 1, meta: { logMessages: [challengeResolvedLog()] } });
    reader.transactions.set('sigB', { slot: 2, meta: { logMessages: [challengeResolvedLog()] } });
    const repo = new FakeRepo();
    const indexer = new EscrowV2Indexer({ reader, repo });

    const result = await indexer.poll(10);
    expect(result).toEqual({ scanned: 3, inserted: 2 });
    expect([...repo.rows.keys()]).toEqual(['sigA:0', 'sigB:0']);
    expect(repo.cursor).toBe('sigFailed');
  });

  it('converts nested bigints without losing precision', () => {
    const input = { a: 10n, nested: { b: [20n, 'x'] } };
    expect(jsonSafe(input)).toEqual({ a: '10', nested: { b: ['20', 'x'] } });
  });
});
