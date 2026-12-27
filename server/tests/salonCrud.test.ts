import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    crmObjectDefinition: { findFirst: vi.fn() },
    crmCustomRecord: { create: vi.fn(), update: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
  },
}));

vi.mock('../src/utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../src/middleware/auth.middleware', () => ({
  authenticate: (_req: any, _res: any, next: any) => next(),
  AuthRequest: class {},
}));
vi.mock('../src/middleware/crmContext.middleware', () => ({
  resolveCrmBusiness: (req: any, _res: any, next: any) => {
    req.crm = { businessId: 'biz_1', userId: 'user_1', role: String(req.headers['x-test-role'] ?? 'BUSINESS_OWNER'), isOwner: req.headers['x-test-role'] === 'BUSINESS_OWNER' };
    next();
  },
  requireCrmContext: (req: any) => req.crm,
}));

import salonRouter from '../src/routes/salon.routes';

const serviceObject = {
  id: 'obj_services',
  pluralName: 'Service Menu',
  fields: [
    { name: 'service_name' },
    { name: 'category' },
    { name: 'price_pkr' },
    { name: 'duration_min' },
    { name: 'buffer_min' },
    { name: 'deposit_rule' },
    { name: 'active' },
  ],
};

describe('Salon minimal CRUD', () => {
  let server: any;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/salon', salonRouter);
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.crmObjectDefinition.findFirst.mockImplementation(async ({ where }: any) => {
      if (where?.pluralName === 'Service Menu') return serviceObject;
      if (where?.pluralName === 'Stylists & Chairs') return { id: 'obj_stylists', pluralName: 'Stylists & Chairs', fields: [{ name: 'name' }, { name: 'role' }, { name: 'active' }] };
      if (where?.pluralName === 'Guests') return { id: 'obj_guests', pluralName: 'Guests', fields: [{ name: 'name' }, { name: 'whatsapp_phone' }, { name: 'preferred_stylist' }, { name: 'notes' }, { name: 'active' }] };
      return null;
    });
  });

  it('creates and edits a service menu entry', async () => {
    mockPrisma.crmCustomRecord.create.mockResolvedValue({ id: 'rec_1', data: { service_name: 'Haircut', price_pkr: 500, active: true } });
    const create = await fetch(`${baseUrl}/salon/crud/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service_name: 'Haircut', price_pkr: 500, active: true }),
    });
    expect(create.status).toBe(201);
    expect((await create.json()).data.record.data.service_name).toBe('Haircut');

    mockPrisma.crmCustomRecord.findFirst.mockResolvedValue({ id: 'rec_1', data: { service_name: 'Haircut', price_pkr: 500 } });
    mockPrisma.crmCustomRecord.update.mockResolvedValue({ id: 'rec_1', data: { service_name: 'Haircut', price_pkr: 600, active: true } });
    const update = await fetch(`${baseUrl}/salon/crud/services/rec_1`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ price_pkr: 600 }),
    });
    expect(update.status).toBe(200);
    expect((await update.json()).data.record.data.price_pkr).toBe(600);
  });

  it('lists guests and stylists/chairs', async () => {
    mockPrisma.crmCustomRecord.findMany.mockResolvedValue([
      { id: 'rec_g1', data: { name: 'Amina', whatsapp_phone: '03001234567', preferred_stylist: 'Sana' } },
    ]);
    const guests = await fetch(`${baseUrl}/salon/crud/guests`);
    expect(guests.status).toBe(200);
    expect((await guests.json()).data.records).toHaveLength(1);
  });

  it('rejects a non-manager role from CRUD', async () => {
    const response = await fetch(`${baseUrl}/salon/crud/services`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-role': 'STAFF',
      },
      body: JSON.stringify({ service_name: 'Haircut', price_pkr: 500 }),
    });
    expect(response.status).toBe(403);
  });
});
