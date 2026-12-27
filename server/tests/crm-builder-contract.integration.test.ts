import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { prisma } from '../src/lib/prisma';

/**
 * Real-server contract checks for the Auto Repair / Home Services / Salon
 * builtins and the shop-board to customer Magic Link payload.
 *
 * This runs against the disposable test database and boots the real Express
 * app (not a mocked Prisma fixture). It covers:
 *   - one-time creation and idempotent reuse for all three builtin templates,
 *     including ordered fields and no duplicate object creation;
 *   - the actual RepairOrder payload the Bay Board reads (vehicle, status,
 *     itemized estimate, DVI photos, totals);
 *   - the public Magic Link payload the customer tracker reads.
 *
 * The client E2E specs mock this API for rendering; this file proves the
 * contract those mocks must match.
 */

process.env.JWT_SECRET = 'test-jwt-secret';
process.env.RATE_LIMIT_MAX_REQUESTS = process.env.RATE_LIMIT_MAX_REQUESTS || '100000';
process.env.RATE_LIMIT_WINDOW_MS = process.env.RATE_LIMIT_WINDOW_MS || '900000';

const MARKER = '@crmbuildercontract.pabandi.dev';
const BUILTINS = [
  { id: 'builtin:auto-repair', fields: 27, name: 'Repair Order' },
  { id: 'builtin:home-services', fields: 29, name: 'Home Service Job' },
  { id: 'builtin:salon', fields: 23, name: 'Beauty Appointment' },
] as const;

let baseUrl: string;
let server: Server;
const businessIds: string[] = [];
const userEmails: string[] = [];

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
    /* non-JSON error page */
  }
  if (res.status >= 500) {
    console.error(`API_5XX ${method} ${path} -> ${res.status}`, JSON.stringify(json));
  }
  return { status: res.status, json };
}

async function assertIsolatedDatabase() {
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
}

async function seedBusiness(slug: string) {
  const email = `${slug}${MARKER}`;
  userEmails.push(email);
  const reg = await api('', 'POST', '/api/v1/auth/register', {
    email,
    password: 'ContractTest123!',
    firstName: 'Contract',
    lastName: 'Tester',
  });
  expect(reg.status, `register ${email}: ${JSON.stringify(reg.json)}`).toBe(201);
  const token = reg.json.data.token;

  const enroll = await api(token, 'POST', '/api/v1/crm/enroll', {
    businessName: `Contract ${slug}`,
    ownerName: 'Contract Tester',
    serviceType: 'general',
  });
  expect(enroll.status, `enroll ${slug}: ${JSON.stringify(enroll.json)}`).toBe(201);
  const businessId: string = enroll.json.data.business.id;
  businessIds.push(businessId);
  const crmToken = enroll.json.token || token;
  return { token: crmToken, businessId };
}

describe('Auto Repair / Home Services / Salon real-server contract', () => {
  beforeAll(async () => {
    await assertIsolatedDatabase();
    const { default: app } = await import('../src/app');
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (businessIds.length) {
      await prisma.repairOrder.deleteMany({ where: { businessId: { in: businessIds } } });
      await prisma.vehicle.deleteMany({ where: { businessId: { in: businessIds } } });
      await prisma.crmObjectDefinition.deleteMany({
        where: {
          OR: [
            { businessId: { in: businessIds } },
            { serviceBusinessId: { in: businessIds } },
          ],
        },
      });
      await prisma.crmBuilderProgress.deleteMany({ where: { businessId: { in: businessIds } } });
      await prisma.merchantSubscription.deleteMany({ where: { businessId: { in: businessIds } } });
      await prisma.business.deleteMany({ where: { id: { in: businessIds } } });
    }
    if (userEmails.length) {
      await prisma.user.deleteMany({ where: { email: { in: userEmails } } });
    }
    await prisma.$disconnect();
  });

  it('applies each builtin once and reuses it with ordered fields on the second apply', async () => {
    const { token, businessId } = await seedBusiness('contractblueprint');

    for (const template of BUILTINS) {
      const first = await api(token, 'POST', `/api/v1/crm/builder/templates/${template.id}/use`);
      expect(first.status, `${template.id} first apply: ${JSON.stringify(first.json)}`).toBe(201);
      expect(first.json.data.id, `${template.id} first id`).toBeTruthy();
      expect(first.json.data.fields, `${template.id} first fields`).toHaveLength(template.fields);
      expect(first.json.data.fields.map((f: any) => f.position)).toEqual(
        Array.from({ length: template.fields }, (_, i) => i),
      );

      const second = await api(token, 'POST', `/api/v1/crm/builder/templates/${template.id}/use`);
      expect(second.status, `${template.id} second apply: ${JSON.stringify(second.json)}`).toBe(200);
      expect(second.json.idempotent, `${template.id} idempotent flag`).toBe(true);
      expect(second.json.data.id, `${template.id} reused id`).toBe(first.json.data.id);
      expect(second.json.data.fields, `${template.id} reused fields`).toHaveLength(template.fields);
      expect(second.json.data.fields.map((f: any) => f.position)).toEqual(
        Array.from({ length: template.fields }, (_, i) => i),
      );
    }

    const objects = await prisma.crmObjectDefinition.findMany({
      where: {
        OR: [{ businessId }, { serviceBusinessId: businessId }],
      },
      select: {
        id: true,
        name: true,
        fields: { select: { id: true, position: true } },
      },
      orderBy: { name: 'asc' },
    });
    expect(objects).toHaveLength(3);
    expect(objects.map((o) => o.name).sort()).toEqual(
      BUILTINS.map((t) => t.name).sort(),
    );
    for (const object of objects) {
      expect(object.fields).toHaveLength(
        BUILTINS.find((t) => t.name === object.name)!.fields,
      );
      expect(object.fields.map((f) => f.position)).toEqual(
        Array.from({ length: object.fields.length }, (_, i) => i),
      );
    }
  });

  it('returns the real RepairOrder, estimate and Magic Link payloads the board and tracker read', async () => {
    const { token } = await seedBusiness('contractorder');

    const created = await api(token, 'POST', '/api/v1/auto-repair/orders', {
      vin: '1HGCM82633A004352',
      year: 2018,
      make: 'Honda',
      model: 'Accord',
      licensePlate: 'TEST123',
      clientName: 'Contract Tester',
      clientPhone: '+15555550123',
      serviceType: 'Brake Pad & Rotor Service',
      odometerIn: 45000,
      obdCodes: ['P0420'],
    });
    expect(created.status, `create order: ${JSON.stringify(created.json)}`).toBe(201);
    const order = created.json.data.repairOrder;
    expect(order.id).toBeTruthy();
    expect(order.status).toBe('CHECKED_IN');
    expect(order.vehicle.vin).toBe('1HGCM82633A004352');
    expect(order.dviPhotos).toEqual([]);
    expect(order.itemizedEstimate).toBeNull();
    expect(order.totalAmount).toBe(0);
    expect(created.json.data.magicLinkUrl).toContain(`/b/${order.id}`);

    const list = await api(token, 'GET', '/api/v1/auto-repair/orders');
    expect(list.status).toBe(200);
    const listed = list.json.data.find((o: any) => o.id === order.id);
    expect(listed, 'board list contains the created order').toBeTruthy();
    expect(listed.vehicle.vin).toBe('1HGCM82633A004352');
    expect(listed.dviPhotos).toEqual([]);
    expect(listed.itemizedEstimate).toBeNull();

    const estimate = await api(token, 'POST', `/api/v1/auto-repair/orders/${order.id}/estimate`, {
      items: [
        {
          serviceKey: 'brakes',
          description: 'Front brake pads & rotors',
          partCost: 145,
          laborHours: 1.5,
          laborRate: 130,
        },
      ],
      depositPercent: 25,
      taxRatePct: 8.25,
      shopSuppliesFee: 18,
    });
    expect(estimate.status, `submit estimate: ${JSON.stringify(estimate.json)}`).toBe(200);
    expect(estimate.json.data.fairPriceEvaluation, 'estimate returns a fair-price evaluation').toBeTruthy();
    expect(estimate.json.data.repairOrder.itemizedEstimate.items).toHaveLength(1);
    expect(estimate.json.data.repairOrder.itemizedEstimate.grandTotal).toBe(
      estimate.json.data.repairOrder.totalAmount,
    );
    expect(estimate.json.data.repairOrder.itemizedEstimate.depositAmount).toBeCloseTo(
      estimate.json.data.repairOrder.depositAmount,
      2,
    );

    const inProgress = await api(token, 'PATCH', `/api/v1/auto-repair/orders/${order.id}/status`, {
      status: 'IN_PROGRESS',
    });
    expect(inProgress.status, `move to in progress: ${JSON.stringify(inProgress.json)}`).toBe(200);
    expect(inProgress.json.data.status).toBe('IN_PROGRESS');

    const magic = await api('', 'GET', `/api/v1/public/magic/${order.id}`);
    expect(magic.status, `public magic link: ${JSON.stringify(magic.json)}`).toBe(200);
    expect(magic.json.data.type).toBe('repair_order');
    expect(magic.json.data.status).toBe('IN_PROGRESS');
    expect(magic.json.data.vehicle.vin).toBe('1HGCM82633A004352');
    expect(magic.json.data.itemizedEstimate).toBeTruthy();
    expect(magic.json.data.itemizedEstimate.items).toHaveLength(1);
    expect(magic.json.data.dviPhotos).toEqual([]);
    expect(magic.json.data.business.name).toBeTruthy();
    expect(magic.json.data.fairPriceReport).toBeTruthy();

    const ready = await api(token, 'PATCH', `/api/v1/auto-repair/orders/${order.id}/status`, {
      status: 'READY',
    });
    expect(ready.status, `move to ready: ${JSON.stringify(ready.json)}`).toBe(200);
    expect(ready.json.data.status).toBe('READY');

    const magicReady = await api('', 'GET', `/api/v1/public/magic/${order.id}`);
    expect(magicReady.status).toBe(200);
    expect(magicReady.json.data.status).toBe('READY');
    expect(magicReady.json.data.finalPaid).toBe(false);
  });
});