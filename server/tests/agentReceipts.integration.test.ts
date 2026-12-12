import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';

/**
 * Receipt chaining and Merkle anchoring against a real database.
 *
 * The pure parts (canonicalisation, signatures, Merkle proofs) are covered by
 * agentReceipts.test.ts. This file covers what only a database can show: that
 * concurrent receipt writes extend ONE chain rather than forking it, and that
 * anchoring marks exactly the receipts it committed to.
 */

function assertIsolatedDatabase() {
  const url = process.env.DATABASE_URL || '';
  let name = '';
  try {
    name = new URL(url).pathname.replace(/^\//, '');
  } catch {
    /* handled below */
  }
  if (!/test|integration|ci/i.test(name)) {
    throw new Error(
      `Refusing to run integration tests against database "${name || '<unknown>'}"\n` +
        'These tests write and delete real rows. Point DATABASE_URL at a disposable database.',
    );
  }
  return name;
}

const { privateKey } = crypto.generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const SCOPE = `receipt_test_${Date.now()}`;

let prisma: any;
let recordToolReceipt: typeof import('../src/services/agentReceiptStore.service').recordToolReceipt;
let verifyStoredReceipt: typeof import('../src/services/agentReceiptStore.service').verifyStoredReceipt;
let anchorReceiptBatch: typeof import('../src/services/agentReceiptAnchor.service').anchorReceiptBatch;

beforeAll(async () => {
  assertIsolatedDatabase();
  process.env.AGENT_RECEIPT_PRIVATE_KEY = privateKey;
  ({ prisma } = await import('../src/utils/database'));
  ({ recordToolReceipt, verifyStoredReceipt } = await import('../src/services/agentReceiptStore.service'));
  ({ anchorReceiptBatch } = await import('../src/services/agentReceiptAnchor.service'));
});

afterAll(async () => {
  await prisma.agentReceipt.deleteMany({ where: { agentKeyId: { startsWith: SCOPE } } });
  await prisma.agentReceiptBatch.deleteMany({ where: { agentKeyId: { startsWith: SCOPE } } });
  await prisma.$disconnect();
});

function actorFor(suffix: string) {
  return { agentKeyId: `${SCOPE}_${suffix}`, agentId: `agt_${suffix}`, userId: 'usr_receipt_test' };
}

async function write(actor: ReturnType<typeof actorFor>, n: number) {
  const stored = await recordToolReceipt({
    actor,
    tool: 'pabandi_policy_check',
    args: { n },
    policy: { policyId: 'test', decision: 'allow' },
    result: { n },
  });
  expect(stored).not.toBeNull();
  return stored!;
}

describe('agent receipts against a real database', () => {
  it('serializes concurrent receipts into a single chain', async () => {
    const actor = actorFor('concurrent');
    await Promise.all([1, 2, 3].map((n) => write(actor, n)));

    const rows = await prisma.agentReceipt.findMany({
      where: { agentKeyId: actor.agentKeyId },
      orderBy: { seq: 'asc' },
    });

    expect(rows).toHaveLength(3);
    expect(rows[0].prev).toBeNull();
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i].prev).toBe(rows[i - 1].digest);
    }
    for (const row of rows) {
      const verification = await verifyStoredReceipt(row.id, actor);
      expect(verification.valid).toBe(true);
    }
  }, 30_000);

  it('anchors a batch, marks its receipts, and anchors nothing twice', async () => {
    const actor = actorFor('anchor');
    for (const n of [1, 2]) await write(actor, n);

    const memos: string[] = [];
    const result = await anchorReceiptBatch({
      agentKeyId: actor.agentKeyId,
      sendMemo: async (memo) => {
        memos.push(memo);
        return 'fake_signature';
      },
    });

    expect(result.anchored).toBe(true);
    if (!result.anchored) return;
    expect(memos).toEqual([`pabandi:receipts:v1:${result.root}:2`]);

    const rows = await prisma.agentReceipt.findMany({ where: { agentKeyId: actor.agentKeyId } });
    expect(rows.every((row: any) => row.merkleRoot === result.root)).toBe(true);

    const again = await anchorReceiptBatch({
      agentKeyId: actor.agentKeyId,
      sendMemo: async () => {
        throw new Error('must not send when there is nothing to anchor');
      },
    });
    expect(again).toEqual({ anchored: false, reason: 'no_unbatched_receipts' });
  }, 30_000);
});
