import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { prisma } from '../src/utils/database';
import {
  enqueueOutbox,
  runOutboxBatch,
  OUTBOX_EVENT_TYPES,
  AnchorDisabledError,
} from '../src/services/outbox.service';
import { appendRepairAudit, verifyRepairChain } from '../src/services/repairAuditChain.service';
import { buildPublicRepairProof } from '../src/services/repairProof.service';
import { canonicalJson, sha256Hex } from '../src/services/outbox.service';
import { newRepairOrderProofId } from '../src/services/repairProof.service';

/**
 * DB-backed coverage for Sprint 4. Requires a reachable Postgres via
 * DATABASE_URL (CI's verify job provides one). Skipped when it is absent so a
 * local checkout without a database still runs the pure unit tests.
 */

const hasDb = !!process.env.DATABASE_URL;
const describeDb = hasDb ? describe : describe.skip;

async function makeOrder() {
  const business = await prisma.business.create({
    data: {
      name: `Outbox Test ${Date.now()}`,
      category: 'AUTO_REPAIR' as any,
      address: '1 Test Street',
    },
  });
  const vehicle = await prisma.vehicle.create({
    data: { vin: `1HGCM82633A00${Math.floor(Math.random() * 1000)}`, businessId: business.id },
  });
  return prisma.repairOrder.create({
    data: {
      proofId: newRepairOrderProofId(),
      businessId: business.id,
      vehicleId: vehicle.id,
      totalAmount: 500,
      depositAmount: 100,
    },
  });
}

async function lockAndAppend(tx: any, orderId: string, action: string, payload: Record<string, unknown>) {
  // Mirrors the production pattern: hold the row lock so concurrent writers
  // cannot read the same sequence.
  await tx.$queryRaw`SELECT id FROM "RepairOrder" WHERE id = ${orderId} FOR UPDATE`;
  return appendRepairAudit({ tx, repairOrderId: orderId, action, payload, actorType: 'system' });
}

describeDb('Sprint 4 outbox and audit chain', () => {
  let counter = 0;

  beforeAll(() => {
    counter = 0;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany({});
    await prisma.repairOrderAuditEntry.deleteMany({});
    await prisma.repairOrder.deleteMany({});
  });

  it('rolls back the OutboxEvent when the transaction fails', async () => {
    const order = await makeOrder();

    await expect(
      prisma.$transaction(async (tx) => {
        await lockAndAppend(tx, order.id, 'REPAIR_DEPOSIT_FUNDED', { stage: 'deposit' });
        await enqueueOutbox({
          tx,
          eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
          aggregateType: 'RepairOrder',
          aggregateId: order.id,
          payload: { repairOrderId: order.id, stage: 'deposit' },
          anchorEnabled: false,
        });
        throw new Error('simulated rollback');
      }),
    ).rejects.toThrow('simulated rollback');

    const events = await prisma.outboxEvent.count({ where: { aggregateId: order.id } });
    const entries = await prisma.repairOrderAuditEntry.count({ where: { repairOrderId: order.id } });
    expect(events).toBe(0);
    expect(entries).toBe(0);
  });

  it('keeps a single valid chain under concurrent appends', async () => {
    const order = await makeOrder();
    const workers = 6;

    const results = await Promise.all(
      Array.from({ length: workers }, (_, i) =>
        prisma.$transaction((tx: any) => lockAndAppend(tx, order.id, `CONCURRENT_WRITE_${i}`, { i })),
      ),
    );

    expect(results).toHaveLength(workers);
    const sequences = results.map((r) => r.sequence).sort((a, b) => a - b);
    expect(sequences).toEqual(Array.from({ length: workers }, (_, i) => i + 1));

    const chain = await verifyRepairChain(prisma, order.id);
    expect(chain.valid).toBe(true);
    const head = results.reduce((a, b) => (b.sequence > a.sequence ? b : a));
    expect(chain.head).toBe(head.entryHash);
  });

  it('enqueues once and dedupes on the same intent', async () => {
    const order = await makeOrder();
    const payload = { repairOrderId: order.id, stage: 'deposit' };

    const first = await prisma.$transaction((tx) =>
      enqueueOutbox({
        tx,
        eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
        aggregateType: 'RepairOrder',
        aggregateId: order.id,
        payload,
        anchorEnabled: false,
      }),
    );
    const second = await prisma.$transaction((tx) =>
      enqueueOutbox({
        tx,
        eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
        aggregateType: 'RepairOrder',
        aggregateId: order.id,
        payload,
        anchorEnabled: false,
      }),
    );

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.event.id).toBe(first.event.id);
    expect(await prisma.outboxEvent.count({ where: { aggregateId: order.id } })).toBe(1);
  });

  it('marks events SKIPPED_DISABLED when anchors are off, and the batch claims nothing', async () => {
    const order = await makeOrder();
    process.env.ARWEAVE_ANCHOR_ENABLED = 'false';

    await prisma.$transaction((tx) =>
      enqueueOutbox({
        tx,
        eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
        aggregateType: 'RepairOrder',
        aggregateId: order.id,
        payload: { repairOrderId: order.id },
        anchorEnabled: false,
      }),
    );

    const event = await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: order.id } });
    expect(event.status).toBe('SKIPPED_DISABLED');

    const result = await runOutboxBatch({
      workerId: 'test-worker',
      limit: 10,
      handlers: { 'repair.anchor.arweave': async () => ({ arweaveTxId: 'should-not-run' }) },
    });
    expect(result.claimed).toBe(0);
    expect(result.completed).toBe(0);

    delete process.env.ARWEAVE_ANCHOR_ENABLED;
  });

  it('retries with backoff and never double-marks on success', async () => {
    const order = await makeOrder();
    let calls = 0;

    await prisma.$transaction((tx) =>
      enqueueOutbox({
        tx,
        eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
        aggregateType: 'RepairOrder',
        aggregateId: order.id,
        payload: { repairOrderId: order.id },
        anchorEnabled: true,
        maxAttempts: 3,
      }),
    );

    // Force the event due immediately.
    await prisma.outboxEvent.updateMany({ data: { nextAttemptAt: new Date(0) } });

    const handler = async () => {
      calls += 1;
      if (calls === 1) throw new Error('transient arweave failure');
      return { arweaveTxId: 'tx-first-successful' };
    };

    const first = await runOutboxBatch({ workerId: 'w1', limit: 10, handlers: { 'repair.anchor.arweave': handler } });
    expect(first.retried).toBe(1);
    expect(calls).toBe(1);

    const afterFail = await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: order.id } });
    expect(afterFail.status).toBe('PENDING');
    expect(afterFail.attempts).toBe(1);
    expect(afterFail.lastError).toContain('transient');
    expect(afterFail.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

    // Second batch: backoff would normally delay it, so force it due to prove the
    // retry path, then let it complete.
    await prisma.outboxEvent.updateMany({ data: { nextAttemptAt: new Date(0) } });
    const second = await runOutboxBatch({ workerId: 'w1', limit: 10, handlers: { 'repair.anchor.arweave': handler } });
    expect(second.completed).toBe(1);
    expect(calls).toBe(2);

    const done = await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: order.id } });
    expect(done.status).toBe('COMPLETED');
    expect(done.arweaveTxId).toBe('tx-first-successful');
  });

  it('fails after maxAttempts and stops retrying', async () => {
    const order = await makeOrder();
    await prisma.$transaction((tx) =>
      enqueueOutbox({
        tx,
        eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
        aggregateType: 'RepairOrder',
        aggregateId: order.id,
        payload: { repairOrderId: order.id },
        anchorEnabled: true,
        maxAttempts: 2,
      }),
    );
    await prisma.outboxEvent.updateMany({ data: { nextAttemptAt: new Date(0) } });

    const alwaysFails = async () => {
      throw new Error('permanent arweave failure');
    };

    await runOutboxBatch({ workerId: 'w1', limit: 10, handlers: { 'repair.anchor.arweave': alwaysFails } });
    await prisma.outboxEvent.updateMany({ data: { nextAttemptAt: new Date(0) } });
    await runOutboxBatch({ workerId: 'w1', limit: 10, handlers: { 'repair.anchor.arweave': alwaysFails } });

    const final = await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: order.id } });
    expect(final.status).toBe('FAILED');
    expect(final.attempts).toBe(2);
  });

  it('surfaces AnchorDisabledError from a handler as SKIPPED_DISABLED', async () => {
    const order = await makeOrder();
    await prisma.$transaction((tx) =>
      enqueueOutbox({
        tx,
        eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
        aggregateType: 'RepairOrder',
        aggregateId: order.id,
        payload: { repairOrderId: order.id },
        anchorEnabled: true,
      }),
    );
    await prisma.outboxEvent.updateMany({ data: { nextAttemptAt: new Date(0) } });

    const result = await runOutboxBatch({
      workerId: 'w1',
      limit: 10,
      handlers: {
        'repair.anchor.arweave': async () => {
          throw new AnchorDisabledError('disabled');
        },
      },
    });

    expect(result.skipped).toBe(1);
    const event = await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: order.id } });
    expect(event.status).toBe('SKIPPED_DISABLED');
    expect(event.attempts).toBe(1);
  });

  it('gives materially different payloads distinct rows (same logical event dedupes)', async () => {
    const order = await makeOrder();

    const enqueue = (payload: Record<string, unknown>) =>
      prisma.$transaction((tx) =>
        enqueueOutbox({
          tx,
          eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
          aggregateType: 'RepairOrder',
          aggregateId: order.id,
          payload,
          anchorEnabled: false,
        }),
      );

    await enqueue({ repairOrderId: order.id, stage: 'deposit', amountUsd: 100 });
    await enqueue({ repairOrderId: order.id, stage: 'deposit', amountUsd: 100 }); // identical
    await enqueue({ repairOrderId: order.id, stage: 'deposit', amountUsd: 150 }); // different amount

    const rows = await prisma.outboxEvent.findMany({ where: { aggregateId: order.id } });
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
  });

  it('stores no free-text or IP fields on audit entries, and proof excludes internalNote', async () => {
    const order = await makeOrder();
    const note = 'Customer said the squeal is only at idle';

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "RepairOrder" WHERE id = ${order.id} FOR UPDATE`;
      await tx.repairOrder.update({ where: { id: order.id }, data: { internalNote: note } });
      await appendRepairAudit({
        tx,
        repairOrderId: order.id,
        action: 'PICKUP_CONFIRMED',
        payload: { escrowReleased: true, finalPaid: true },
        actorType: 'customer',
      });
    });

    const entry = await prisma.repairOrderAuditEntry.findFirstOrThrow({ where: { repairOrderId: order.id } });

    // Structural: the table has no column that could hold a note, IP or free text.
    expect(Object.keys(entry)).not.toContain('payload');
    expect(Object.keys(entry)).not.toContain('note');
    expect(Object.keys(entry)).not.toContain('ip');
    expect(Object.keys(entry)).not.toContain('actorNote');

    // The stored hash is exactly the hash of the PII-free payload.
    expect(entry.payloadHash).toBe(sha256Hex(canonicalJson({ escrowReleased: true, finalPaid: true })));

    // And the public proof does not leak the private note.
    const withProof = await prisma.repairOrder.findUniqueOrThrow({ where: { id: order.id } });
    const proof = await buildPublicRepairProof(withProof.proofId!);
    expect(proof).not.toBeNull();
    expect(JSON.stringify(proof)).not.toContain(note);
    expect(JSON.stringify(proof)).not.toContain('Customer said');
  });

  it('generates a unique proofId per new order', async () => {
    const a = newRepairOrderProofId();
    const b = newRepairOrderProofId();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^prf_[A-Za-z0-9_-]{24}$/);
  });

  it('serves a PII-free proof by proofId and rejects everything else', async () => {
    const order = await makeOrder();
    await prisma.repairOrder.update({
      where: { id: order.id },
      data: {
        clientName: 'Jane Doe',
        clientPhone: '+13125550199',
        proofId: `proof_test_${Date.now()}`,
        customerConsent: { agreed: true, ip: '203.0.113.9', note: 'customer private note' },
        itemizedEstimate: { lineItems: [{ description: 'Oil change', amount: 50 }] },
        dviPhotos: [{ url: 'https://cdn.example.com/secret.jpg', sha256: 'a'.repeat(64) }],
      },
    });

    const withProof = await prisma.repairOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(withProof.proofId).toBeTruthy();
    const fetched = await buildPublicRepairProof(withProof.proofId!);

    expect(fetched).not.toBeNull();
    const serialised = JSON.stringify(fetched);

    // PII must be absent.
    expect(serialised).not.toContain('Jane Doe');
    expect(serialised).not.toContain('+13125550199');
    expect(serialised).not.toContain('203.0.113.9');
    expect(serialised).not.toContain('customer private note');
    expect(serialised).not.toContain('cdn.example.com');

    // Only hashes and totals are exposed, plus the one real photo digest.
    expect(fetched!.hashes.consentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(fetched!.hashes.visionProofHash).toBeNull();
    expect(fetched!.hashes.photoHashes).toEqual(['a'.repeat(64)]);
    expect(fetched!.totals.paidUsd).toBe(0);

    // No raw VIN or order-id lookup.
    expect(await buildPublicRepairProof('1HGCM82633A004352')).toBeNull();
    expect(await buildPublicRepairProof(order.id)).toBeNull();
    expect(await buildPublicRepairProof('')).toBeNull();
  });
});
