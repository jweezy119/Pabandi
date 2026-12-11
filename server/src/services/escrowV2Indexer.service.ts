import { Connection, PublicKey } from '@solana/web3.js';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { getCacheRedis } from '../lib/redis';
import { decodeEscrowV2Logs } from './escrowV2Events';
import { ESCROW_V2_PROGRAM_ID } from './escrowV2.service';

/**
 * Escrow v2 event indexer.
 *
 * Pulls confirmed transactions for the escrow program, decodes the v2 events
 * from their logs, and stores them under the deterministic id
 * `<txSignature>:<index>`. Re-indexing the same transaction therefore inserts
 * nothing, which is what makes the cursor safe to advance after a crash.
 *
 * The Solana reader and the repository are injected so the logic is testable
 * without an RPC endpoint or a database.
 */

export interface EscrowV2EventRow {
  id: string;
  signature: string;
  name: string;
  escrow: string;
  data: Record<string, unknown>;
  slot: bigint | null;
  blockTime: Date | null;
}

export interface EscrowV2EventRepo {
  /** Insert rows, ignoring ids that already exist. Returns the inserted count. */
  insertMany(rows: EscrowV2EventRow[]): Promise<number>;
  getCursor(): Promise<string | null>;
  setCursor(signature: string): Promise<void>;
}

export interface SignatureInfo {
  signature: string;
  slot: number;
  blockTime?: number | null;
  err?: unknown;
}

export interface SolanaReader {
  getSignaturesForAddress(
    address: PublicKey,
    options: { limit?: number; until?: string },
  ): Promise<SignatureInfo[]>;
  getTransaction(
    signature: string,
    config: { maxSupportedTransactionVersion: number },
  ): Promise<{ slot: number; blockTime?: number | null; meta?: { logMessages?: string[] | null } | null } | null>;
}

/** JSON cannot carry bigint; keep the exact value as a string. */
export function jsonSafe(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, jsonSafe(v)]),
    );
  }
  return value;
}

export function eventsToRows(
  events: Array<{ id: string; name: string; data: Record<string, unknown> }>,
  meta: { signature: string; slot: number | null; blockTime: number | null },
): EscrowV2EventRow[] {
  return events.map((event) => ({
    id: event.id,
    signature: meta.signature,
    name: event.name,
    escrow: String(event.data.escrow ?? ''),
    data: jsonSafe(event.data) as Record<string, unknown>,
    slot: meta.slot === null ? null : BigInt(meta.slot),
    blockTime: meta.blockTime === null ? null : new Date(meta.blockTime * 1000),
  }));
}

const CURSOR_KEY = 'pabandi:escrow:v2:indexer:cursor';

export class EscrowV2Indexer {
  constructor(
    private readonly deps: {
      reader: SolanaReader;
      repo: EscrowV2EventRepo;
      programId?: PublicKey;
    },
  ) {}

  private get programId(): PublicKey {
    return this.deps.programId ?? ESCROW_V2_PROGRAM_ID;
  }

  /** Decode and persist one transaction. Returns the number of new rows. */
  async indexSignature(signature: string): Promise<number> {
    const transaction = await this.deps.reader.getTransaction(signature, {
      maxSupportedTransactionVersion: 0,
    });
    const logs = transaction?.meta?.logMessages;
    if (!transaction || !logs || logs.length === 0) return 0;

    const events = decodeEscrowV2Logs(logs, signature);
    if (events.length === 0) return 0;

    const rows = eventsToRows(events, {
      signature,
      slot: transaction.slot,
      blockTime: transaction.blockTime ?? null,
    });
    return this.deps.repo.insertMany(rows);
  }

  /**
   * Index up to `limit` new signatures since the stored cursor.
   *
   * Signatures come back newest first, so they are processed oldest first and
   * the cursor is advanced only after each one is stored. A failed transaction
   * has no events but still advances the cursor, otherwise it would block the
   * poll forever.
   */
  async poll(limit = 25): Promise<{ scanned: number; inserted: number }> {
    const cursor = await this.deps.repo.getCursor();
    const signatures = await this.deps.reader.getSignaturesForAddress(this.programId, {
      limit,
      ...(cursor ? { until: cursor } : {}),
    });

    let inserted = 0;
    for (const item of [...signatures].reverse()) {
      if (!item.err) {
        inserted += await this.indexSignature(item.signature);
      }
      await this.deps.repo.setCursor(item.signature);
    }
    return { scanned: signatures.length, inserted };
  }
}

export function createPrismaEventRepo(): EscrowV2EventRepo {
  return {
    async insertMany(rows) {
      const result = await prisma.escrowV2Event.createMany({
        data: rows as never,
        skipDuplicates: true,
      });
      return result.count;
    },
    async getCursor() {
      const redis = await getCacheRedis();
      return redis ? redis.get(CURSOR_KEY) : null;
    },
    async setCursor(signature) {
      const redis = await getCacheRedis();
      if (redis) await redis.set(CURSOR_KEY, signature);
    },
  };
}

export function createSolanaReader(): SolanaReader {
  const connection = new Connection(
    process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
    'confirmed',
  );
  logger.info('[EscrowV2Indexer] reader initialized');
  return connection as unknown as SolanaReader;
}
