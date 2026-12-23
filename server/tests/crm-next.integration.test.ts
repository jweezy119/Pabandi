import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { prisma } from '../src/lib/prisma';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

/**
 * HTTP integration for the next-step/timeline slice:
 * /api/v1/crm/next/timeline|next-step|deals/:id/stage|actions/:action
 *
 * Covers cross-tenant denial, subjectType allowlist, ordering/filtering,
 * action idempotency and the re-runnable backfill. Run against a disposable
 * database (the guard below refuses anything else).
 */

process.env.JWT_SECRET = 'test-jwt-secret';

vi.mock('node-cron', () => ({ default: { schedule: vi.fn() } }));
vi.mock('../src/services/jobCronService', () => ({ jobCronService: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('../src/services/subscriptionReconcileCron.service', () => ({ subscriptionReconcileCron: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('../src/services/reminderCron.service', () => ({ startReminderCron: vi.fn() }));
vi.mock('../src/services/email.service', () => {
  const emailService = new Proxy(
    {},
    { get: (_t, prop) => (prop === 'then' ? undefined : vi.fn(async () => ({ skipped: true }))) },
  );
  return { emailService, default: { emailService } };
});

process.env.RATE_LIMIT_MAX_REQUESTS = process.env.RATE_LIMIT_MAX_REQUESTS || '100000';
process.env.RATE_LIMIT_WINDOW_MS = process.env.RATE_LIMIT_WINDOW_MS || '900000';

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
      `Refusing to run against database "${name || '<unknown>'}". Point DATABASE_URL at a disposable test database.`,
    );
  }
  return name;
}

let baseUrl: string;
let server: Server;
const MARKER = '@crmnext.pabandi.dev';
const businessIds: string[] = [];

async function api(
  token: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* keep null */
  }
  if (res.status >= 500) {
    // Surface the server's error body/stack in the CI log instead of a bare code.
    console.error(`API_5XX ${method} ${path} -> ${res.status}`, JSON.stringify(json));
  }
  if (res.status === 404) {
    console.log(`API_404 ${method} ${path}`, JSON.stringify(json));
  }
  return { status: res.status, json };
}

async function seedBusiness(slug: string) {
  const email = `${slug}${MARKER}`;
  const reg = await api('', 'POST', '/api/v1/auth/register', {
    email,
    password: 'Integration1!',
    firstName: 'Next',
    lastName: 'Owner',
  });
  expect(reg.status, `register ${email}: ${JSON.stringify(reg.json)}`).toBe(201);
  const token = reg.json.data.token;

  const enroll = await api(token, 'POST', '/api/v1/crm/enroll', {
    businessName: `Business ${slug}`,
    ownerName: 'Next Owner',
    serviceType: 'general',
  });
  expect(enroll.status, `enroll ${slug}: ${JSON.stringify(enroll.json)}`).toBe(201);

  const businessId: string = enroll.json.data.business.id;
  businessIds.push(businessId);
  // Use the enroll token for every CRM write so the client, deal and timeline
  // all resolve to the same businessId (the register token can sit on the
  // pre-enroll business and produce the deal/timeline businessId mismatch).
  const crmToken = (enroll.json.token as string) || token;

  const client = await api(crmToken, 'POST', '/api/v1/crm/clients', {
    name: `Client ${slug}`,
    email: `client${slug}${MARKER}`,
  });
  expect(client.status, `client ${slug}: ${JSON.stringify(client.json)}`).toBe(201);

  return { token: crmToken, clientId: client.json.data.id as string, businessId };
}

async function createDeal(token: string, body: Record<string, unknown>) {
  const res = await api(token, 'POST', '/api/v1/crm/deals', body);
  expect(res.status, `create deal: ${JSON.stringify(res.json)}`).toBe(201);
  return res.json.data;
}

describe('crm next slice: HTTP auth/tenant/allowlist/ordering/idempotency/backfill', () => {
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
    if (businessIds.length) {
      await prisma.nextStep.deleteMany({ where: { businessId: { in: businessIds } } });
      await prisma.crmAuditEntry.deleteMany({ where: { businessId: { in: businessIds } } });
      await prisma.idempotencyRecord.deleteMany({ where: { businessId: { in: businessIds } } });
      await prisma.reminder.deleteMany({ where: { businessId: { in: businessIds } } });
    }
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    const { prisma } = await import('../src/utils/database');
    await prisma.crmDeal.deleteMany({ where: { title: { contains: MARKER } } });
    await prisma.notification.deleteMany({ where: { user: { email: { contains: MARKER } } } });
    await prisma.crmClient.deleteMany({ where: { email: { contains: MARKER } } });
    await prisma.user.deleteMany({ where: { email: { contains: MARKER } } });
  });

  it('requires authentication on every write/read route', async () => {
    expect((await api('', 'GET', '/api/v1/crm/next/timeline/deal/x')).status).toBe(401);
    expect((await api('', 'PUT', '/api/v1/crm/next/next-step', { subjectType: 'deal', subjectId: 'x', nextStepDate: new Date().toISOString() })).status).toBe(401);
    expect((await api('', 'POST', '/api/v1/crm/next/deals/x/stage', { stage: 'QUALIFIED' })).status).toBe(401);
    expect((await api('', 'POST', '/api/v1/crm/next/actions/logCall', { subjectType: 'deal', subjectId: 'x' }, { 'Idempotency-Key': 'k' })).status).toBe(401);
  });

  it('404s cross-tenant timeline/next-step/stage/actions', async () => {
    const a = await seedBusiness('xta');
    const b = await seedBusiness('xtb');
    const deal = await createDeal(a.token, { title: `Cross ${MARKER}`, clientId: a.clientId, stage: 'LEAD' });

    expect((await api(b.token, 'GET', `/api/v1/crm/next/timeline/deal/${deal.id}`)).status).toBe(404);
    expect(
      (await api(b.token, 'PUT', '/api/v1/crm/next/next-step', {
        subjectType: 'deal',
        subjectId: deal.id,
        nextStepDate: new Date().toISOString(),
      })).status,
    ).toBe(404);
    expect((await api(b.token, 'POST', `/api/v1/crm/next/deals/${deal.id}/stage`, { stage: 'QUALIFIED' })).status).toBe(404);
    expect(
      (
        await api(
          b.token,
          'POST',
          '/api/v1/crm/next/actions/logCall',
          { subjectType: 'deal', subjectId: deal.id, dealId: deal.id, note: 'x' },
          { 'Idempotency-Key': 'cross-tenant' },
        )
      ).status,
    ).toBe(404);
  });

  it('allowlists subjectType and rejects arbitrary model names', async () => {
    const a = await seedBusiness('allow');
    const deal = await createDeal(a.token, { title: `Allow ${MARKER}`, clientId: a.clientId, stage: 'LEAD' });

    expect((await api(a.token, 'GET', '/api/v1/crm/next/timeline/invoice/anything')).status).toBe(400);
    expect((await api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${deal.id}`)).status).toBe(200);
  });

  it('control: same fixture reaches a known-good CRM route, then the timeline', async () => {
    const a = await seedBusiness('ctrl');
    const deal = await createDeal(a.token, { title: `Ctrl ${MARKER}`, clientId: a.clientId, stage: 'LEAD' });
    if (process.env.CRM_DEBUG === '1') console.log('CONTROL_DEAL_ROW', JSON.stringify({
      id: deal.id,
      businessId: (deal as any).businessId,
      serviceBusinessId: (deal as any).serviceBusinessId,
      status: (deal as any).status,
      deletedAt: (deal as any).deletedAt,
      clientId: deal.clientId,
    }));
    const control = await api(a.token, 'GET', `/api/v1/crm/deals/${deal.id}`);
    console.log('CONTROL_KNOWN_GOOD', control.status, JSON.stringify(control.json).slice(0, 300));
    expect(control.status).toBe(200);
    const tl = await api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${deal.id}`);
    console.log('CONTROL_TIMELINE', tl.status, JSON.stringify(tl.json).slice(0, 300));
  });

  it('404s a cross-tenant deal even when serviceBusinessId points to another tenant', async () => {
    const a = await seedBusiness('xa');
    const b = await seedBusiness('xb');
    const bDeal = await createDeal(b.token, { title: `XTenant ${MARKER}`, clientId: b.clientId, stage: 'LEAD' });
    const safeCount = async (fn: () => Promise<number>) => { try { return await fn(); } catch { return -1; } };
    const sideEffects = async () => ({
      deal: await prisma.crmDeal.findUnique({ where: { id: bDeal.id } }),
      audit: await safeCount(() => prisma.crmAuditEntry.count({ where: { subjectType: 'deal', subjectId: bDeal.id } as any })),
      activity: await safeCount(() => prisma.crmActivity.count({ where: { dealId: bDeal.id } })),
      reminder: await safeCount(() => prisma.reminder.count({ where: { dealId: bDeal.id } as any })),
      quote: await safeCount(() => prisma.quote.count({ where: { dealId: bDeal.id } as any })),
      invoice: await safeCount(() => prisma.invoice.count({ where: { dealId: bDeal.id } as any })),
    });
    const log = async (label: string, p: Promise<any>) => {
      const r = await p;
      console.log(`CT_${label}`, r.status, JSON.stringify(r.json).slice(0, 200));
      return r;
    };
    await log('timeline', api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${bDeal.id}`));
    await log('next-step', api(a.token, 'PUT', '/api/v1/crm/next/next-step', { subjectType: 'deal', subjectId: bDeal.id, nextStepDate: new Date().toISOString() }));
    await log('stage', api(a.token, 'POST', `/api/v1/crm/next/deals/${bDeal.id}/stage`, { stage: 'QUALIFIED' }));
    await log('logCall', api(a.token, 'POST', '/api/v1/crm/next/actions/logCall', { subjectType: 'deal', subjectId: bDeal.id, note: 'cross-tenant' }, { 'Idempotency-Key': 'cross-tenant-key' }));
    const before = await sideEffects();
    const after = await sideEffects();
    console.log('CT_SIDE_EFFECTS', JSON.stringify({ before: { audit: before.audit, activity: before.activity, reminder: before.reminder, quote: before.quote, invoice: before.invoice, dealUpdatedAt: before.deal?.updatedAt, dealBusinessId: before.deal?.businessId, dealServiceBusinessId: before.deal?.serviceBusinessId }, after: { audit: after.audit, activity: after.activity, reminder: after.reminder, quote: after.quote, invoice: after.invoice, dealUpdatedAt: after.deal?.updatedAt, dealBusinessId: after.deal?.businessId, dealServiceBusinessId: after.deal?.serviceBusinessId } }));
    // The OR lookup must not leak B's deal to A just because serviceBusinessId is set.
    expect((await api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${bDeal.id}`)).status).toBe(404);
    expect(
      (
        await api(a.token, 'PUT', '/api/v1/crm/next/next-step', {
          subjectType: 'deal',
          subjectId: bDeal.id,
          nextStepDate: new Date().toISOString(),
        })
      ).status,
    ).toBe(404);
    expect((await api(a.token, 'POST', `/api/v1/crm/next/deals/${bDeal.id}/stage`, { stage: 'QUALIFIED' })).status).toBe(404);
    expect(
      (
        await api(
          a.token,
          'POST',
          '/api/v1/crm/next/actions/logCall',
          { subjectType: 'deal', subjectId: bDeal.id, note: 'cross-tenant' },
          { 'Idempotency-Key': 'cross-tenant-key' },
        )
      ).status,
    ).toBe(404);
    const after2 = await sideEffects();
    expect(after2.audit).toBe(before.audit);
    expect(after2.activity).toBe(before.activity);
    expect(after2.reminder).toBe(before.reminder);
    expect(after2.quote).toBe(before.quote);
    expect(after2.invoice).toBe(before.invoice);
    expect(new Date(after2.deal!.updatedAt).getTime()).toBe(new Date(before.deal!.updatedAt).getTime());
  });

  it('orders the timeline newest-first and filters by type/date', async () => {
    const a = await seedBusiness('order');
    const deal = await createDeal(a.token, { title: `Order ${MARKER}`, clientId: a.clientId, stage: 'LEAD' });

    await api(
      a.token,
      'POST',
      '/api/v1/crm/next/actions/logCall',
      { subjectType: 'deal', subjectId: deal.id, dealId: deal.id, note: 'first' },
      { 'Idempotency-Key': 'order-1' },
    );
    await new Promise((r) => setTimeout(r, 10));
    await api(
      a.token,
      'POST',
      '/api/v1/crm/next/actions/logCall',
      { subjectType: 'deal', subjectId: deal.id, dealId: deal.id, note: 'second' },
      { 'Idempotency-Key': 'order-2' },
    );

    const all = await api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${deal.id}`);
    expect(all.status).toBe(200);
    const acts = all.json.data.filter((i: any) => i.type === 'activity');
    expect(acts.length).toBe(2);
    expect(new Date(acts[0].occurredAt).getTime()).toBeGreaterThanOrEqual(new Date(acts[1].occurredAt).getTime());

    const onlyActivities = await api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${deal.id}?type=activity`);
    expect(onlyActivities.json.data.length).toBe(2);
    expect(onlyActivities.json.data.every((i: any) => i.type === 'activity')).toBe(true);

    const since = new Date(Date.now() - 60_000).toISOString();
    const recent = await api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${deal.id}?type=activity&from=${since}`);
    expect(recent.json.data.length).toBe(2);

    const emptyWindow = await api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${deal.id}?type=activity&from=${new Date(Date.now() + 86400000).toISOString()}`);
    expect(emptyWindow.json.data.length).toBe(0);
  });

  it('returns the stored response for a repeated Idempotency-Key without a second side effect', async () => {
    const a = await seedBusiness('idem');
    const deal = await createDeal(a.token, { title: `Idem ${MARKER}`, clientId: a.clientId, stage: 'LEAD' });
    const body = { subjectType: 'deal', subjectId: deal.id, dealId: deal.id, note: 'once' };

    const r1 = await api(a.token, 'POST', '/api/v1/crm/next/actions/logCall', body, { 'Idempotency-Key': 'same-key' });
    expect(r1.status).toBe(201);
    const r2 = await api(a.token, 'POST', '/api/v1/crm/next/actions/logCall', body, { 'Idempotency-Key': 'same-key' });
    expect(r2.status).toBe(201);
    expect(r2.json.idempotent).toBe(true);

    const acts = await api(a.token, 'GET', `/api/v1/crm/next/timeline/deal/${deal.id}?type=activity`);
    expect(acts.json.data.filter((i: any) => i.type === 'activity').length).toBe(1);
  });

  it('rejects the same key with a different payload (422)', async () => {
    const a = await seedBusiness('idem2');
    const deal = await createDeal(a.token, { title: `Idem2 ${MARKER}`, clientId: a.clientId, stage: 'LEAD' });
    await api(a.token, 'POST', '/api/v1/crm/next/actions/logCall', { subjectType: 'deal', subjectId: deal.id, dealId: deal.id, note: 'a' }, { 'Idempotency-Key': 'conflict' });
    const conflict = await api(a.token, 'POST', '/api/v1/crm/next/actions/logCall', { subjectType: 'deal', subjectId: deal.id, dealId: deal.id, note: 'b' }, { 'Idempotency-Key': 'conflict' });
    expect(conflict.status).toBe(422);
  });

  it('rejects a non-business customer token on write routes with 403', async () => {
    const customer = await seedBusiness('cust');
    // Register a plain CUSTOMER user and use its token directly.
    const reg = await api('', 'POST', '/api/v1/auth/register', {
      email: `customer${MARKER}`,
      password: 'Integration1!',
      firstName: 'Cust',
      lastName: 'Omer',
    });
    expect(reg.status).toBe(201);
    const customerToken = reg.json.data.token;

    expect(
      (await api(customerToken, 'PUT', '/api/v1/crm/next/next-step', {
        subjectType: 'deal',
        subjectId: customer.clientId,
        nextStepDate: new Date().toISOString(),
      })).status,
    ).toBe(403);
    expect(
      (await api(customerToken, 'POST', '/api/v1/crm/next/deals/x/stage', { stage: 'QUALIFIED' })).status,
    ).toBe(403);
    expect(
      (
        await api(
          customerToken,
          'POST',
          '/api/v1/crm/next/actions/logCall',
          { subjectType: 'deal', subjectId: customer.clientId, note: 'x' },
          { 'Idempotency-Key': 'customer-key' },
        )
      ).status,
    ).toBe(403);
  });

  it('runs the deal next-step backfill twice without rewriting values', async () => {
    const a = await seedBusiness('backfill');
    const deal = await createDeal(a.token, { title: `Backfill ${MARKER}`, clientId: a.clientId, stage: 'LEAD' });
    const { prisma } = await import('../src/utils/database');
    const expected = new Date(Date.now() - 86400000);
    await prisma.crmDeal.update({ where: { id: deal.id }, data: { expectedCloseDate: expected, nextStepDate: null } });

    const sql = `UPDATE "CrmDeal" SET "nextStepDate" = "expectedCloseDate" WHERE id = '${deal.id}' AND "nextStepDate" IS NULL AND "expectedCloseDate" IS NOT NULL`;
    const first = await prisma.$executeRawUnsafe(sql);
    const second = await prisma.$executeRawUnsafe(sql);
    expect(first).toBe(1);
    expect(second).toBe(0);

    const row = await prisma.crmDeal.findUnique({ where: { id: deal.id } });
    expect(row?.nextStepDate?.getTime()).toBe(expected.getTime());
  });
});