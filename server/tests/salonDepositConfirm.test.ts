import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    crmCustomRecord: { findFirst: vi.fn(), update: vi.fn() },
    crmObjectDefinition: { findFirst: vi.fn() },
    businessSettings: { findUnique: vi.fn(), upsert: vi.fn() },
  },
}));

vi.mock('../src/utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../src/middleware/auth.middleware', () => ({
  authenticate: (_req: any, _res: any, next: any) => next(),
  AuthRequest: class {},
}));
vi.mock('../src/middleware/crmContext.middleware', () => ({
  resolveCrmBusiness: (req: any, _res: any, next: any) => {
    req.crm = { businessId: 'biz_1', userId: 'owner_1', role: req.header('x-test-role') ?? 'BUSINESS_OWNER', isOwner: req.header('x-test-role') == null };
    next();
  },
  requireCrmContext: (req: any) => req.crm,
}));

import salonRouter from '../src/routes/salon.routes';

const appointmentObject = {
  id: 'obj_appointments',
  pluralName: 'Appointments',
  fields: [
    { name: 'deposit_status' },
    { name: 'deposit_paid' },
    { name: 'status' },
    { name: 'payment_mode' },
    { name: 'audit_log' },
  ],
};

const appointment = {
  id: 'appt_salon_1',
  businessId: 'biz_1',
  objectId: 'obj_appointments',
  data: {
    guest_name: 'Ayesha',
    status: 'Deposit Pending',
    deposit_status: 'DEPOSIT_PENDING',
    deposit_paid: false,
    payment_mode: 'Raast',
    receipt_ref: 'SL123',
  },
};

const originalData = { ...appointment.data };

describe('Salon owner deposit confirmation', () => {
  let server: any;
  let baseUrl = '';

  function app() {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/salon', salonRouter);
    return app;
  }

  beforeAll(async () => {
    server = app().listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    appointment.data = { ...originalData };
    mockPrisma.crmObjectDefinition.findFirst.mockResolvedValue(appointmentObject);
    mockPrisma.crmCustomRecord.findFirst.mockResolvedValue(appointment);
    mockPrisma.businessSettings.findUnique.mockResolvedValue({ customFields: { SalonProfile: { recoveryFeePercent: 10 } } });
    mockPrisma.crmCustomRecord.update.mockImplementation(async ({ data }: any) => ({ ...appointment, data: data.data }));
  });

  it('confirms a deposit exactly once, locks the slot, and writes an audit entry', async () => {
    const response = await fetch(`${baseUrl}/api/v1/salon/appointments/appt_salon_1/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm_deposit', source: 'merchant_transfer' }),
    });
    expect(response.status).toBe(200);
    const json: any = await response.json();
    expect(json.success).toBe(true);
    expect(json.data.data.deposit_status).toBe('CONFIRMED');
    expect(json.data.data.deposit_paid).toBe(true);
    expect(json.data.data.slot_locked).toBe(true);
    expect(json.data.data.deposit_source).toBe('merchant_transfer');
    expect(json.data.data.audit_log).toHaveLength(1);
    expect(json.data.data.audit_log[0]).toMatchObject({ action: 'confirm_deposit', actorUserId: 'owner_1', nextDepositStatus: 'CONFIRMED' });
    expect(mockPrisma.crmCustomRecord.update).toHaveBeenCalledTimes(1);
  });

  it('is idempotent on a repeated confirm and writes no second audit entry', async () => {
    await fetch(`${baseUrl}/api/v1/salon/appointments/appt_salon_1/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm_deposit' }),
    });
    const second = await fetch(`${baseUrl}/api/v1/salon/appointments/appt_salon_1/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm_deposit' }),
    });
    expect(second.status).toBe(200);
    const json: any = await second.json();
    expect(json.idempotent).toBe(true);
    expect(mockPrisma.crmCustomRecord.update).toHaveBeenCalledTimes(1);
  });

  it('scopes the lookup to the current business and appointment object', async () => {
    await fetch(`${baseUrl}/api/v1/salon/appointments/appt_salon_1/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm_deposit' }),
    });
    const where = mockPrisma.crmCustomRecord.findFirst.mock.calls[0][0].where;
    expect(where.objectId).toBe('obj_appointments');
    expect(where.OR).toEqual(expect.arrayContaining([{ businessId: 'biz_1' }, { serviceBusinessId: 'biz_1' }]));
  });

  it('refuses a closed appointment and writes nothing', async () => {
    appointment.data.status = 'Cancelled';
    const response = await fetch(`${baseUrl}/api/v1/salon/appointments/appt_salon_1/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm_deposit' }),
    });
    expect(response.status).toBe(409);
    expect(mockPrisma.crmCustomRecord.update).not.toHaveBeenCalled();
  });

  it('does not write an audit entry when the update fails', async () => {
    mockPrisma.crmCustomRecord.update.mockRejectedValue(new Error('database down'));
    const response = await fetch(`${baseUrl}/api/v1/salon/appointments/appt_salon_1/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm_deposit' }),
    });
    expect(response.status).toBe(500);
    expect(mockPrisma.crmCustomRecord.update).toHaveBeenCalledTimes(1);
  });

  it('creates a pending top-up request and credits it once on owner confirmation', async () => {
    mockPrisma.businessSettings.findUnique.mockResolvedValue({
      customFields: { SalonProfile: { prepaidCredits: 0, billingRequests: [] } },
    });
    mockPrisma.businessSettings.upsert.mockImplementation(async ({ update }: any) => ({ customFields: update.customFields }));

    const topUp = await fetch(`${baseUrl}/api/v1/salon/billing/topup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountPkr: 10000, pack: 'PKR 10,000', receiptFileName: 'receipt.jpg' }),
    });
    expect(topUp.status).toBe(200);
    const topUpJson: any = await topUp.json();
    expect(topUpJson.data.request.status).toBe('PENDING_REVIEW');
    mockPrisma.businessSettings.findUnique.mockResolvedValue({
      customFields: { SalonProfile: { prepaidCredits: 0, billingRequests: [topUpJson.data.request] } },
    });

    const confirm = await fetch(`${baseUrl}/api/v1/salon/billing/topup/${topUpJson.data.request.id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(confirm.status).toBe(200);
    const confirmJson: any = await confirm.json();
    expect(confirmJson.data.request.status).toBe('CREDITED');
    expect(confirmJson.data.profile.prepaidCredits).toBe(10000);
    mockPrisma.businessSettings.findUnique.mockResolvedValue({
      customFields: { SalonProfile: { prepaidCredits: 10000, billingRequests: [confirmJson.data.request] } },
    });

    const again = await fetch(`${baseUrl}/api/v1/salon/billing/topup/${topUpJson.data.request.id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(again.status).toBe(200);
    expect((await again.json()).idempotent).toBe(true);
  });

  it('rejects technicians and writes nothing', async () => {
    const response = await fetch(`${baseUrl}/api/v1/salon/appointments/appt_salon_1/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-role': 'TECHNICIAN' },
      body: JSON.stringify({ action: 'confirm_deposit' }),
    });
    expect(response.status).toBe(403);
    expect(mockPrisma.crmCustomRecord.update).not.toHaveBeenCalled();
  });
});
