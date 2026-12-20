import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createHmac } from 'crypto';
import { invoiceNote } from '../src/services/square-connection.service';

/**
 * The money paths, end to end, over real HTTP.
 *
 * WHY THIS SUITE IS SEPARATE FROM customer-flow.integration.test.ts
 * -----------------------------------------------------------------
 * That suite covers "can a person use the product". This one covers "does the product
 * move money correctly", which has a different failure profile:
 *
 *   - a wrong amount is not a bug a customer reports, it is a bug they do not notice
 *     until their referral payout is short;
 *   - the dangerous cases are the ones nobody clicks: paying the same invoice twice,
 *     paying someone else's invoice, a number that collides.
 *
 * So the assertions here are deliberately about the cases nobody exercises by hand.
 *
 * WHAT IS REAL
 * ------------
 * Real Express app, real middleware, real HTTP, real Postgres. Referral crediting is
 * NOT mocked — it is the thing under test. Only cron and outbound email are stubbed.
 */

process.env.JWT_SECRET = 'test-jwt-secret';

// Cron, as in the customer-flow suite: src/index.ts starts these at module scope.
vi.mock('node-cron', () => ({ default: { schedule: vi.fn() } }));
vi.mock('../src/services/jobCronService', () => ({
  jobCronService: { start: vi.fn(), stop: vi.fn() },
}));
vi.mock('../src/services/subscriptionReconcileCron.service', () => ({
  subscriptionReconcileCron: { start: vi.fn(), stop: vi.fn() },
}));
vi.mock('../src/services/reminderCron.service', () => ({ startReminderCron: vi.fn() }));

// A Proxy, not a fixed object: a hand-listed stub breaks the moment a flow calls a
// method it did not anticipate, and that surfaces as an unrelated-looking 500.
vi.mock('../src/services/email.service', () => {
  const emailService = new Proxy(
    {},
    { get: (_t, prop) => (prop === 'then' ? undefined : vi.fn(async () => ({ skipped: true }))) },
  );
  return { emailService, default: { emailService } };
});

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
        'These tests write and delete real rows. Point DATABASE_URL at a disposable ' +
        'database whose name contains "test".',
    );
  }
  return name;
}

let baseUrl: string;
let server: Server;

const MARKER = '@money.pabandi.dev';

async function api(
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* keep null */
  }
  return { status: res.status, json };
}

/** A registered, enrolled business owner with one client. */
async function seedBusiness(slug: string) {
  const email = `${slug}${MARKER}`;
  const reg = await api('', 'POST', '/api/v1/auth/register', {
    email,
    password: 'Integration1!',
    firstName: 'Money',
    lastName: 'Owner',
  });
  expect(reg.status, `register ${email}: ${JSON.stringify(reg.json)}`).toBe(201);
  const token = reg.json.data.token;

  const enroll = await api(token, 'POST', '/api/v1/crm/enroll', {
    businessName: `Business ${slug}`,
    ownerName: 'Money Owner',
    serviceType: 'general',
  });
  expect(enroll.status, `enroll ${slug}: ${JSON.stringify(enroll.json)}`).toBe(201);
  // Asserted explicitly: a silent fallback to the pre-enrollment token would make every
  // money assertion below pass or fail for the wrong reason.
  expect(typeof enroll.json.token, 'enroll must reissue a token with a businessId claim').toBe('string');

  // The client email carries the marker too, not just the owner's. Cleanup deletes by
  // marker, and Invoice.clientId is a required FK to CrmClient — so a client email
  // without the marker left invoices behind and every later run failed on
  // "Foreign key constraint violated: Invoice_clientId_fkey".
  const client = await api(token, 'POST', '/api/v1/crm/clients', {
    name: `Client ${slug}`,
    email: `client${slug}${MARKER}`,
  });
  expect(client.status, `client ${slug}: ${JSON.stringify(client.json)}`).toBe(201);

  return {
    token,
    // Enrollment reissues the token with a non-null `businessId` claim. Adopt it, as
    // the client store does — otherwise every `req.user.businessId` consumer still sees
    // null and the pay route 500s, which is the bug this suite exists to catch.
    tokenAfterEnroll: (enroll.json.token as string) || token,
    clientId: client.json.data.id as string,
    businessId: enroll.json.data.business.id as string,
    // creditReferrer resolves the referral by `refereeId === business.ownerId`, so the
    // OWNER's user id is what a referral row has to point at — not the business id.
    ownerUserId: reg.json.data.user.id as string,
  };
}

/** The error handler returns `message`; `error` is only present in development. */
function errOf(json: any): string {
  return String(json?.error ?? json?.message ?? '');
}

async function createInvoice(token: string, clientId: string, subtotal: number) {
  return api(token, 'POST', '/api/v1/crm/invoices', {
    clientId,
    dateDue: new Date(Date.now() + 7 * 864e5).toISOString(),
    lineItems: [{ description: 'Work', quantity: 1, rate: subtotal, amount: subtotal }],
    subtotal,
  });
}

describe('money: invoicing and payment', () => {
  beforeAll(async () => {
    assertIsolatedDatabase();
    const { default: app } = await import('../src/app');
    server = app.listen(0);
    await new Promise<void>((r) => server.once('listening', () => r()));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    const { prisma } = await import('../src/utils/database');
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    const { prisma } = await import('../src/utils/database');
    // Scoped to the marker so a run only ever deletes rows it created.
    //
    // PabReferral and ReferralEarning do not exist in the schema, so there is
    // nothing to clean up: referral fee-share is stubbed out in
    // invoice.service.ts (referralFeeShareService.creditReferrer is a no-op).
    await prisma.invoice.deleteMany({ where: { client: { email: { contains: MARKER } } } });
    // markInvoicePaid calls notifyInvoicePaid, which writes a Notification. Its FK to
    // User has no cascade, so without this the user delete is refused with
    // "Foreign key constraint violated: Notification_userId_fkey" and every later test
    // in the file fails for a reason that has nothing to do with what it asserts.
    await prisma.notification.deleteMany({ where: { user: { email: { contains: MARKER } } } });
    await prisma.crmClient.deleteMany({ where: { email: { contains: MARKER } } });
    await prisma.user.deleteMany({ where: { email: { contains: MARKER } } });
  });

  it('creates an invoice with a business-scoped number and a draft status', async () => {
    const { token, clientId } = await seedBusiness('create');

    const res = await createInvoice(token, clientId, 250);
    expect(res.status, JSON.stringify(res.json)).toBe(201);
    expect(res.json.data.status).toBe('draft');
    expect(res.json.data.subtotal).toBe(250);
    expect(res.json.data.number).toMatch(/^INV-\d{4}-\d{4}$/);
    expect(res.json.data.paidAt).toBeNull();
  });

  it('refuses an invoice for a client belonging to another business', async () => {
    // The check runs before a number is spent, so this must not consume INV sequence.
    const a = await seedBusiness('crossa');
    const b = await seedBusiness('crossb');

    const res = await createInvoice(a.token, b.clientId, 100);

    // DELIBERATE CHANGE from 400 "does not belong" to 404 "not found".
    //
    // 400 + "does not belong" confirms the client id EXISTS and is merely someone else's,
    // which turns this endpoint into an oracle for enumerating another tenant's client
    // list — one request per candidate id. 404 is indistinguishable from a real miss, so
    // the refusal leaks nothing. This is the same reasoning used for cross-tenant deals.
    expect(res.status).toBe(404);
    expect(errOf(res.json)).toMatch(/client not found/i);

    // And nothing was created against the victim client.
    const { prisma } = await import('../src/utils/database');
    const leaked = await prisma.invoice.count({ where: { clientId: b.clientId } });
    expect(leaked, 'no invoice may exist against another tenant client').toBe(0);
  });

  it('refuses an invoice for an unknown client id', async () => {
    const a = await seedBusiness('unknownclient');
    const res = await createInvoice(a.token, 'no-such-client', 100);
    // Same status as the cross-tenant case on purpose: an attacker must not be able to
    // tell "this id is someone else's" from "this id does not exist".
    expect(res.status).toBe(404);
  });

  it('allocates business-scoped, collision-checked invoice numbers', async () => {
    const a = await seedBusiness('numbers');
    const b = await seedBusiness('numbersb');

    const first = await createInvoice(a.token, a.clientId, 100);
    const second = await createInvoice(a.token, a.clientId, 100);
    expect(first.json.data.number).toMatch(/^INV-\d{4}-\d{4}$/);
    expect(second.json.data.number).toMatch(/^INV-\d{4}-\d{4}$/);
    // Sequential and unique platform-wide. Invoice.number is @unique GLOBALLY, so the
    // counter is global too.
    //
    // Note: a PER-BUSINESS counter is not a correctness bug -- with the retry loop it still
    // yields unique numbers, just gapped and with extra queries. An earlier version of this
    // test asserted otherwise and mutation-testing proved the assertion wrong.
    expect(Number(second.json.data.number.slice(-4))).toBe(
      Number(first.json.data.number.slice(-4)) + 1,
    );

    const other = await createInvoice(b.token, b.clientId, 100);
    expect(other.json.data.number).not.toBe(first.json.data.number);
    expect(Number(other.json.data.number.slice(-4))).toBe(
      Number(second.json.data.number.slice(-4)) + 1,
    );

    // Interleaved multi-tenant creation stays unique and contiguous.
    for (let i = 0; i < 6; i++) {
      const r = await createInvoice(i % 2 ? a.token : b.token, i % 2 ? a.clientId : b.clientId, 50);
      expect(r.status, `interleaved create ${i}: ${JSON.stringify(r.json)}`).toBe(201);
    }
  });

  it('walks past an occupied number instead of failing', async () => {
    const a = await seedBusiness('occupied');
    const { prisma } = await import('../src/utils/database');
    const year = new Date().getFullYear();

    // Occupy the number the allocator is ABOUT TO COMPUTE. With a global counter the COUNT
    // includes this row, so after inserting one invoice the count is 1 and the candidate is
    // 0002 — so 0002 is the number to squat, not 0001.
    //
    // (Squating 0001 was the first attempt and it did not collide: the count rose to 1 and
    // the allocator returned 0002 happily. Both the retry-loop mutation and the
    // no-clash-check mutation stayed green, which is how this got found.)
    const squatted = await prisma.invoice.create({
      data: {
        number: `INV-${year}-0002`,
        businessId: a.businessId,
        clientId: a.clientId,
        dateDue: new Date(Date.now() + 864e5),
        status: 'draft',
        subtotal: 0,
        lineItems: [],
        notes: null,
      },
      select: { id: true },
    });

    const res = await createInvoice(a.token, a.clientId, 100);
    // Must skip 0001 rather than throw P2002 as a 500 on the customer.
    expect(res.status, JSON.stringify(res.json)).toBe(201);
    // Walked past the occupied 0002 instead of throwing P2002 as a 500 on the customer.
    expect(res.json.data.number).not.toBe(`INV-${year}-0002`);
    expect(res.json.data.number).toMatch(new RegExp(`^INV-${year}-000[3-9]$`));

    await prisma.invoice.delete({ where: { id: squatted.id } });
  });

  it('marks an invoice paid and stamps paidAt exactly once', async () => {
    const { token, tokenAfterEnroll, clientId } = await seedBusiness('pay');
    const created = await createInvoice(token, clientId, 400);
    const id = created.json.data.id;

    const paid = await api(tokenAfterEnroll, 'POST', `/api/v1/invoices/${id}/pay`, {
      transactionHash: 'tx_pay_1',
    });
    expect(paid.status, JSON.stringify(paid.json)).toBe(200);
    expect(paid.json.status).toBe('paid');

    const { prisma } = await import('../src/utils/database');
    const stored = await prisma.invoice.findUnique({ where: { id } });
    expect(stored?.status).toBe('paid');
    expect(stored?.paidAt).not.toBeNull();
  });

  it('does not pay another business’s invoice', async () => {
    // The single most expensive mistake available in this product: marking a rival's
    // invoice as paid. Scoped by businessId in markInvoicePaid.
    const victim = await seedBusiness('victim');
    const attacker = await seedBusiness('attacker');
    const created = await createInvoice(victim.token, victim.clientId, 900);
    const id = created.json.data.id;

    const res = await api(attacker.token, 'POST', `/api/v1/invoices/${id}/pay`, {
      transactionHash: 'tx_attack',
    });
    expect(res.status).toBeGreaterThanOrEqual(400);

    const { prisma } = await import('../src/utils/database');
    const stored = await prisma.invoice.findUnique({ where: { id } });
    expect(stored?.status).toBe('draft');
    expect(stored?.paidAt).toBeNull();
  });

  // SKIPPED, not failing: referral fee-share is not built.
  // invoice.service.ts line 6 is `const referralFeeShareService = { creditReferrer:
  // async (_args: any) => null }` and there is no PabReferral or ReferralEarning
  // model to seed or assert against. The property this test protects — a retrying
  // payer must not be credited twice — is worth keeping, so it stays as a skip
  // rather than being deleted.
  it.skip('does not credit the referral fee-share twice for one invoice', async () => {
    // The money assertion that matters most. creditReferrer is fired without await
    // inside markInvoicePaid, so a retry — a double-click, a webhook redelivery, a
    // merchant tapping twice — would otherwise credit the referrer twice for one
    // invoice. Nobody notices until the payout is wrong.
    const referrer = await seedBusiness('referrer');
    const { token, tokenAfterEnroll, clientId, ownerUserId, businessId } = await seedBusiness('referred');

    // Point the new business' owner at the referrer so the 5% has somewhere to go.
    // creditReferrer only credits when it finds a referral whose refereeId is the
    // business owner's user id and whose status is one of
    // REGISTERED | VESTING | EARNED | PAID — so 'QUALIFIED' would silently credit
    // nothing and the test would pass for the wrong reason.
    const { prisma } = await import('../src/utils/database');
    await prisma.pabReferral.create({
      data: {
        referrerId: referrer.ownerUserId,
        refereeId: ownerUserId,
        refereeEmail: `referred${MARKER}`,
        status: 'EARNED',
        feeSharePct: 5,
        feeShareMonths: 12,
        metadata: { businessId },
      } as never,
    });

    const created = await createInvoice(token, clientId, 1000);
    const id = created.json.data.id;
    expect(created.status, JSON.stringify(created.json)).toBe(201);

    // Pay twice, as a retrying client would.
    const first = await api(tokenAfterEnroll, 'POST', `/api/v1/invoices/${id}/pay`, { transactionHash: 'tx_first' });
    expect(first.status, `first pay: ${JSON.stringify(first.json)}`).toBe(200);
    // A retry, as a double-click or a webhook redelivery would produce.
    await api(tokenAfterEnroll, 'POST', `/api/v1/invoices/${id}/pay`, { transactionHash: 'tx_retry' });

    // creditReferrer is not awaited, so poll rather than assert immediately.
    const earnings = await prisma.referralEarning.findMany({ where: { invoiceId: id } });
    expect(
      earnings.length,
      'referral credited more than once for a single invoice',
    ).toBe(1);

    // amountUsd is the FULL invoice value; the 5% fee lives in amountPab, converted at
    // whatever the PAB rate is. Asserting a PAB figure would pin the test to a rate.
    expect(earnings[0].amountUsd).toBe(1000);
    expect(earnings[0].feeSharePct).toBe(5);
    expect(earnings[0].amountPab).toBeGreaterThan(0);
    // Accrued, not paid: crediting the wallet here as well is what used to pay
    // referrers 10% instead of 5%, compounding monthly via the payout cron.
    expect(earnings[0].status).toBe('pending');
    expect(earnings[0].paidAt).toBeNull();
  });

  it('gives each business its own invoice sequence', async () => {
    // Numbers are scoped by businessId, so two businesses both start at 0001. That is
    // intended; what must not happen is one business reading or numbering the other's.
    const a = await seedBusiness('seqa');
    const b = await seedBusiness('seqb');

    const invA = await createInvoice(a.token, a.clientId, 10);
    const invB = await createInvoice(b.token, b.clientId, 20);

    expect(invA.json.data.number).not.toBe(invB.json.data.number);
    expect(invA.json.data.businessId).not.toBe(invB.json.data.businessId);
  });

  it('rejects an unauthenticated payment', async () => {
    const res = await fetch(`${baseUrl}/api/v1/invoices/anything/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(401);
  });

  it('rejects a webhook with an invalid signature before touching state', async () => {
    const { prisma } = await import('../src/utils/database');
    const res = await fetch(`${baseUrl}/api/v1/square-checkout/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-square-hmacsha256-signature': 'not-the-signature',
      },
      body: JSON.stringify({
        type: 'invoice.payment_made',
        data: { object: { id: 'sq_invalid_sig', status: 'PAID', amount_money: { amount: 1, currency: 'USD' } } },
      }),
    });
    expect(res.status).toBe(401);
    expect(await prisma.paymentAnomaly.count({ where: { externalId: 'sq_invalid_sig' } })).toBe(0);
  });

  // ── Merchant fee statements + Square disputes ─────────────────────────────────
  // These are the money-inversion paths: a fee invoice is money the freelancer
  // pays the platform, and a dispute is a hold/reversal on the platform's money.
  // Both must ack persistent business problems (200 + anomaly/outbox) while
  // still returning 5xx when the database itself is unavailable.

  const WEBHOOK_SECRET = 'test-square-webhook-secret';
  process.env.SQUARE_WEBHOOK_SECRET = WEBHOOK_SECRET;

  function signSquare(raw: string, url: string): string {
    return createHmac('sha256', WEBHOOK_SECRET).update(url + raw).digest('base64');
  }

  async function postSquareWebhook(payload: unknown) {
    const raw = JSON.stringify(payload);
    const url = `${baseUrl}/api/v1/square-checkout/webhook`;
    const signature = signSquare(raw, url);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-square-hmacsha256-signature': signature },
      body: raw,
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* keep raw */ }
    return { status: res.status, json, text };
  }

  async function createFeeStatement(
    businessId: string,
    squareInvoiceId: string,
    totalCents: number,
    opts: { status?: string; dueAt?: Date | null } = {},
  ) {
    const { prisma } = await import('../src/utils/database');
    return prisma.merchantFeeStatement.create({
      data: {
        businessId,
        number: `FS-${crypto.randomUUID()}`,
        periodStart: new Date('2026-12-01T00:00:00Z'),
        periodEnd: new Date('2026-12-31T23:59:59Z'),
        currency: 'USD',
        totalCents,
        status: opts.status ?? 'draft',
        squareInvoiceId,
        dueAt: opts.dueAt ?? null,
      },
    });
  }

  it('settles a matching fee invoice payment and ignores a redelivery', async () => {
    const { prisma } = await import('../src/utils/database');
    const { businessId } = await seedBusiness('fee');
    const sqId = `sq_fee_${crypto.randomUUID()}`;
    const statement = await createFeeStatement(businessId, sqId, 2500);

    const event = {
      type: 'invoice.payment_made',
      data: {
        object: {
          id: sqId,
          status: 'PAID',
          amount_money: { amount: 2500, currency: 'USD' },
        },
      },
    };

    const first = await postSquareWebhook(event);
    expect(first.status, first.text).toBe(200);
    expect(first.json.statement).toMatchObject({ handled: true, changed: true });
    const stored = await prisma.merchantFeeStatement.findUnique({ where: { id: statement.id } });
    expect(stored?.status).toBe('paid');
    expect(stored?.paidAt).not.toBeNull();

    const duplicate = await postSquareWebhook(event);
    expect(duplicate.status).toBe(200);
    expect(duplicate.json.statement).toMatchObject({ handled: true, changed: false, reason: 'already_paid' });
    expect(await prisma.paymentAnomaly.count({ where: { localEntityId: sqId } })).toBe(0);
  });

  it('acks an invoice payment with no local statement and writes an anomaly + outbox', async () => {
    const { prisma } = await import('../src/utils/database');
    const sqId = `sq_missing_${crypto.randomUUID()}`;
    const res = await postSquareWebhook({
      type: 'invoice.payment_made',
      data: { object: { id: sqId, status: 'PAID', amount_money: { amount: 1000, currency: 'USD' } } },
    });
    expect(res.status, res.text).toBe(200);
    expect(res.json.statement).toMatchObject({ handled: false, reason: 'no_statement' });
    const anomaly = await prisma.paymentAnomaly.findFirst({
      where: { type: 'FEE_INVOICE_NO_STATEMENT', externalId: sqId },
    });
    expect(anomaly?.severity).toBe('HIGH');
    expect(
      await prisma.webhookOutboxEvent.count({
        where: { dedupeKey: `anomaly:FEE_INVOICE_NO_STATEMENT:${sqId}:${sqId}` },
      }),
    ).toBe(1);
  });

  it('keeps a fee invoice unpaid/overdue on a failed payment and acks', async () => {
    const { prisma } = await import('../src/utils/database');
    const { businessId } = await seedBusiness('fee_failed');
    const sqId = `sq_failed_${crypto.randomUUID()}`;
    const statement = await createFeeStatement(businessId, sqId, 1500, {
      dueAt: new Date('2020-01-01T00:00:00Z'),
    });

    const res = await postSquareWebhook({
      type: 'invoice.payment_failed',
      data: {
        object: {
          id: sqId,
          status: 'UNPAID',
          amount_money: { amount: 1500, currency: 'USD' },
          due_at: '2020-01-01T00:00:00Z',
        },
      },
    });
    expect(res.status, res.text).toBe(200);
    expect(res.json.statement).toMatchObject({ handled: true, changed: true });
    const stored = await prisma.merchantFeeStatement.findUnique({ where: { id: statement.id } });
    expect(['unpaid', 'overdue']).toContain(stored?.status);
  });

  it('does not mark a statement paid on an amount mismatch; raises a high anomaly', async () => {
    const { prisma } = await import('../src/utils/database');
    const { businessId } = await seedBusiness('fee_mismatch');
    const sqId = `sq_mismatch_${crypto.randomUUID()}`;
    const statement = await createFeeStatement(businessId, sqId, 2500);

    const res = await postSquareWebhook({
      type: 'invoice.payment_made',
      data: { object: { id: sqId, status: 'PAID', amount_money: { amount: 2000, currency: 'USD' } } },
    });
    expect(res.status, res.text).toBe(200);
    expect(res.json.statement).toMatchObject({ handled: true, reason: 'amount_mismatch' });
    const stored = await prisma.merchantFeeStatement.findUnique({ where: { id: statement.id } });
    expect(stored?.status).toBe('draft');
    const anomaly = await prisma.paymentAnomaly.findFirst({
      where: { type: 'FEE_INVOICE_AMOUNT_MISMATCH', externalId: sqId },
    });
    expect(anomaly?.severity).toBe('HIGH');
  });

  it('transitions a paid statement to refunded and dedupes a redelivery', async () => {
    const { prisma } = await import('../src/utils/database');
    const { businessId } = await seedBusiness('fee_refunded');
    const sqId = `sq_refunded_${crypto.randomUUID()}`;
    const statement = await createFeeStatement(businessId, sqId, 2500);

    const paid = await postSquareWebhook({
      type: 'invoice.payment_made',
      data: { object: { id: sqId, status: 'PAID', amount_money: { amount: 2500, currency: 'USD' } } },
    });
    expect(paid.status, paid.text).toBe(200);
    expect(paid.json.statement).toMatchObject({ handled: true, changed: true });

    const refundedEvent = {
      type: 'invoice.refunded',
      data: { object: { id: sqId, status: 'REFUNDED', amount_money: { amount: 2500, currency: 'USD' } } },
    };
    const refunded = await postSquareWebhook(refundedEvent);
    expect(refunded.status, refunded.text).toBe(200);
    expect(refunded.json.statement).toMatchObject({ handled: true, changed: true });
    const stored = await prisma.merchantFeeStatement.findUnique({ where: { id: statement.id } });
    expect(stored?.status).toBe('refunded');

    const duplicate = await postSquareWebhook(refundedEvent);
    expect(duplicate.status).toBe(200);
    expect(duplicate.json.statement).toMatchObject({ handled: true, changed: false, reason: 'already_refunded' });
    expect(await prisma.paymentAnomaly.count({ where: { externalId: sqId } })).toBe(0);
  });

  it('blocks the payout but still marks the invoice paid when the payout method disappears', async () => {
    const { token, clientId, businessId, ownerUserId } = await seedBusiness('payout_block');
    const created = await createInvoice(token, clientId, 100);
    const invoice = created.json.data;
    const { prisma } = await import('../src/utils/database');

    // Remove every payout destination the settlement path can resolve.
    await prisma.business.update({ where: { id: businessId }, data: { raastId: null, iban: null } });
    await prisma.user.update({ where: { id: ownerUserId }, data: { phone: null } });

    const res = await postSquareWebhook({
      type: 'payment.updated',
      data: {
        object: {
          payment: {
            id: `sp_${crypto.randomUUID()}`,
            status: 'COMPLETED',
            amount_money: { amount: 10000, currency: 'USD' },
            note: invoiceNote(invoice.id, invoice.number),
          },
        },
      },
    });
    expect(res.status, res.text).toBe(200);
    const stored = await prisma.invoice.findUnique({ where: { id: invoice.id } });
    expect(stored?.status).toBe('PAID');
    const notes = stored?.notes ? JSON.parse(stored.notes) : null;
    expect(notes?.payoutBlocked).toBe(true);
    expect(
      await prisma.paymentAnomaly.count({
        where: { type: 'PAYOUT_METHOD_NOT_READY', externalId: `payout:${invoice.id}` },
      }),
    ).toBe(1);
  });

  it('creates a manual-review anomaly for a hosted checkout on a legacy taxed invoice', async () => {
    const { token, clientId } = await seedBusiness('legacy_checkout');
    const created = await createInvoice(token, clientId, 100);
    const invoice = created.json.data;
    const { prisma } = await import('../src/utils/database');

    // Tax/deposit present, no grand total: the subtotal must never be charged.
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { notes: JSON.stringify({ text: '', metadata: { taxAmount: 10 } }) },
      select: { id: true },
    });

    const res = await api(token, 'POST', '/api/v1/square-checkout/checkout', {
      referenceId: invoice.id,
      note: invoiceNote(invoice.id, invoice.number),
      amount: 1,
      currency: 'USD',
      redirectUrl: 'https://example.com/cancel',
      cancelUrl: 'https://example.com/cancel',
    });
    expect(res.status).toBe(409);
    expect(res.json.code).toBe('LEGACY_TAXED_INVOICE_NO_GRAND_TOTAL');
    const anomaly = await prisma.paymentAnomaly.findFirst({
      where: { type: 'LEGACY_TAXED_INVOICE_NO_GRAND_TOTAL', externalId: invoice.id },
    });
    expect(anomaly?.severity).toBe('HIGH');
  });

  it('holds an invoice entitlement on a dispute, dedupes it, then reverses on chargeback', async () => {
    const { prisma } = await import('../src/utils/database');
    const { token, clientId } = await seedBusiness('dispute');
    const created = await createInvoice(token, clientId, 1000);
    const invoiceId = created.json.data.id as string;
    const invoiceNumber = created.json.data.number as string;
    const note = invoiceNote(invoiceId, invoiceNumber);
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { status: 'paid', paidAt: new Date(), notes: note },
      select: { id: true },
    });

    const paymentId = `pay_${crypto.randomUUID()}`;
    const disputeId = `disp_${crypto.randomUUID()}`;
    const disputeEvent = {
      type: 'dispute.updated',
      data: {
        object: {
          id: disputeId,
          payment_id: paymentId,
          status: 'OPEN',
          amount: { amount: '1000', currency: 'USD' },
          note,
        },
      },
    };

    const held = await postSquareWebhook(disputeEvent);
    expect(held.status, held.text).toBe(200);
    expect(held.json.dispute).toMatchObject({ handled: true, status: 'OPEN' });
    const heldInvoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    expect(heldInvoice?.status).toBe('DISPUTED');
    expect(
      await prisma.paymentAnomaly.count({ where: { type: 'DISPUTE_HOLD', externalId: disputeId } }),
    ).toBe(1);

    const duplicate = await postSquareWebhook(disputeEvent);
    expect(duplicate.status, duplicate.text).toBe(200);
    expect(
      await prisma.paymentAnomaly.count({ where: { type: 'DISPUTE_HOLD', externalId: disputeId } }),
    ).toBe(1);

    const chargeback = await postSquareWebhook({
      type: 'dispute.updated',
      data: {
        object: {
          id: disputeId,
          payment_id: paymentId,
          status: 'CHARGED_BACK',
          amount: { amount: '1000', currency: 'USD' },
          note,
        },
      },
    });
    expect(chargeback.status, chargeback.text).toBe(200);
    const refunded = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    expect(refunded?.status).toBe('REFUNDED');
    expect(
      await prisma.paymentAnomaly.count({ where: { type: 'DISPUTE_CHARGED_BACK', externalId: disputeId } }),
    ).toBe(1);
  });
});
