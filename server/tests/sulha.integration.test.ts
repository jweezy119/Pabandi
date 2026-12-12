import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';

/**
 * The Sulha workflow against a real database.
 *
 * The value is in the state machine and the authorization edges, which are
 * mostly database reads: who may add evidence, who may vote, what a resolution
 * records, and that an appeal is a linked case rather than a second model.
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
      `Refusing to run integration tests against database "${name || '<unknown>'}". ` +
        'Point DATABASE_URL at a disposable database.',
    );
  }
  return name;
}

const SCOPE = `sulha_test_${Date.now()}`;
const ADMIN = { id: `${SCOPE}_admin`, role: 'ADMIN' };
const OUTSIDER = { id: `${SCOPE}_outsider`, role: 'CUSTOMER' };

let prisma: any;
let sulha: typeof import('../src/services/sulha.service').sulhaService;
let partyA: any;
let partyB: any;

beforeAll(async () => {
  assertIsolatedDatabase();
  process.env.AGENT_RECEIPT_PRIVATE_KEY = crypto.generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  }).privateKey;

  ({ prisma } = await import('../src/utils/database'));
  ({ sulhaService: sulha } = await import('../src/services/sulha.service'));

  partyA = await prisma.user.create({
    data: { email: `${SCOPE}_a@example.com`, passwordHash: 'x', firstName: 'A', lastName: 'Party' },
  });
  partyB = await prisma.user.create({
    data: { email: `${SCOPE}_b@example.com`, passwordHash: 'x', firstName: 'B', lastName: 'Party' },
  });
});

afterAll(async () => {
  const ids = [partyA?.id, partyB?.id].filter(Boolean);
  if (ids.length) {
    await prisma.dispute.deleteMany({
      where: { OR: [{ reportedById: { in: ids } }, { userId: { in: ids } }] },
    });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.$disconnect();
});

describe('Sulha workflow', () => {
  it('runs evidence -> vote -> resolution -> appeal', async () => {
    const dispute = await sulha.openCase({
      contextType: 'ESCROW',
      contextId: `${SCOPE}_escrow`,
      filedById: partyA.id,
      againstId: partyB.id,
      reason: 'Work was not delivered',
    });
    expect(dispute.sulhaState).toBe('EVIDENCE');

    // A stranger cannot touch the evidence.
    await expect(
      sulha.addEvidence(dispute.id, OUTSIDER, ['https://evidence.example/0.png']),
    ).rejects.toThrow(/parties or an arbiter/);

    const withEvidence = await sulha.addEvidence(
      dispute.id,
      { id: partyA.id, role: 'CUSTOMER' },
      ['https://evidence.example/1.png'],
    );
    expect(withEvidence.evidenceUrls).toContain('https://evidence.example/1.png');

    // A non-arbiter cannot vote.
    await expect(
      sulha.castVote({ disputeId: dispute.id, arbiter: OUTSIDER, voteForId: partyB.id }),
    ).rejects.toThrow(/arbiter/i);

    // The first vote moves the case to REVIEW.
    await sulha.castVote({
      disputeId: dispute.id,
      arbiter: ADMIN,
      voteForId: partyA.id,
      businessBps: 3000,
      reason: 'partial delivery',
    });
    const midState = await prisma.dispute.findUnique({ where: { id: dispute.id } });
    expect(midState.sulhaState).toBe('REVIEW');

    const resolved = await sulha.resolveCase({ disputeId: dispute.id, resolver: ADMIN });
    expect(resolved.sulhaState).toBe('RESOLVED');
    expect(resolved.resolutionBps).toBe(3000);
    expect(resolved.outcome).toBe('SPLIT');
    expect(resolved.resolutionHash).toMatch(/^sha256:/);
    expect((resolved.resolutionReceipt as any).sig?.alg).toBe('EdDSA');

    const appeal = await sulha.appealCase({
      disputeId: dispute.id,
      filedById: partyB.id,
      reason: 'new evidence',
    });
    expect(appeal.appealedFromId).toBe(dispute.id);
    expect(appeal.sulhaState).toBe('EVIDENCE');

    const original = await prisma.dispute.findUnique({ where: { id: dispute.id } });
    expect(original.sulhaState).toBe('APPEALED');

    await expect(
      sulha.appealCase({ disputeId: dispute.id, filedById: partyA.id, reason: 'again' }),
    ).rejects.toThrow(/already been appealed|not allowed/i);
  }, 30_000);

  it('onboards an arbiter, lets them vote, then revokes access', async () => {
    await expect(
      sulha.registerArbiter({ actor: { id: partyA.id, role: 'CUSTOMER' }, userId: partyB.id }),
    ).rejects.toThrow(/admin/i);

    const arbiter = await sulha.registerArbiter({
      actor: ADMIN,
      userId: partyB.id,
      expertise: ['escrow'],
      stakePab: 10,
    });
    expect(arbiter.active).toBe(true);

    const dispute = await sulha.openCase({
      contextType: 'ESCROW',
      contextId: `${SCOPE}_onboard`,
      filedById: partyA.id,
      againstId: partyB.id,
      reason: 'late delivery',
    });

    const queue = await sulha.listOpenCases(50);
    expect(queue.map((row: any) => row.id)).toContain(dispute.id);

    // partyB is a CUSTOMER by role; only the SulhaArbiter row lets them vote.
    const vote = await sulha.castVote({
      disputeId: dispute.id,
      arbiter: { id: partyB.id, role: 'CUSTOMER' },
      voteForId: partyA.id,
      businessBps: 4000,
    });
    expect(vote.businessBps).toBe(4000);

    await sulha.deactivateArbiter({ actor: ADMIN, userId: partyB.id });
    await expect(
      sulha.castVote({
        disputeId: dispute.id,
        arbiter: { id: partyB.id, role: 'CUSTOMER' },
        voteForId: partyA.id,
        businessBps: 1000,
      }),
    ).rejects.toThrow(/arbiter/i);
  }, 30_000);

  it('rejects a vote for someone who is not a party', async () => {
    const dispute = await sulha.openCase({
      contextType: 'BOOKING',
      contextId: `${SCOPE}_booking`,
      filedById: partyA.id,
      againstId: partyB.id,
      reason: 'no-show',
    });
    await expect(
      sulha.castVote({ disputeId: dispute.id, arbiter: ADMIN, voteForId: ADMIN.id }),
    ).rejects.toThrow(/one of the parties/);
  }, 30_000);

  it('requires a reason to appeal and a party to file it', async () => {
    const dispute = await sulha.openCase({
      contextType: 'BOOKING',
      contextId: `${SCOPE}_booking_2`,
      filedById: partyA.id,
      againstId: partyB.id,
      reason: 'damage',
    });
    await sulha.castVote({ disputeId: dispute.id, arbiter: ADMIN, voteForId: partyB.id });
    await sulha.resolveCase({ disputeId: dispute.id, resolver: ADMIN });

    await expect(
      sulha.appealCase({ disputeId: dispute.id, filedById: OUTSIDER.id, reason: 'x' }),
    ).rejects.toThrow(/party to the case/);
    await expect(
      sulha.appealCase({ disputeId: dispute.id, filedById: partyA.id, reason: '  ' }),
    ).rejects.toThrow(/reason is required/);
  }, 30_000);
});
