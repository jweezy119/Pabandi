import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    crmCustomRecord: { findUnique: vi.fn(), update: vi.fn() },
    business: { findUnique: vi.fn() },
    businessSettings: { findUnique: vi.fn() },
    invoice: { findUnique: vi.fn() },
    booking: { findUnique: vi.fn() },
    repairOrder: { findUnique: vi.fn() },
  },
}));

vi.mock('../src/utils/database', () => ({ prisma: mockPrisma }));

import magicRouter from '../src/routes/magicLink.routes';

const appointment = {
  id: 'appt_salon_1',
  businessId: 'biz_1',
  serviceBusinessId: 'biz_1',
  object: { pluralName: 'Appointments' },
  data: {
    guest_name: 'Ayesha',
    guest_phone: '03001234567',
    service: 'Hair',
    stylist: 'Sana',
    start_at: '2026-12-27',
    start_time: '10:00',
    end_at: '2026-12-27',
    end_time: '11:00',
    status: 'Deposit Pending',
    deposit_status: 'DEPOSIT_PENDING',
    payment_mode: 'Raast',
    deposit_amount: 5000,
    deposit_paid: false,
    ref_code: 'SL123',
  },
};

describe('Salon Magic Link', () => {
  let server: any;
  let baseUrl = '';

  function app() {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/public/magic', magicRouter);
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
    mockPrisma.crmCustomRecord.findUnique.mockResolvedValue(appointment);
    mockPrisma.business.findUnique.mockResolvedValue({
      id: 'biz_1',
      name: 'Glow Beauty Studio',
      logoUrl: null,
      slug: 'glow',
      currency: 'PKR',
      trustScore: 85,
      isVerified: true,
    });
    mockPrisma.businessSettings.findUnique.mockResolvedValue({
      customFields: {
        SalonProfile: {
          merchantDeposit: {
            raastId: 'RAAST001',
            iban: 'IBAN001',
            jazzCash: '0300-JazzCash',
            easyPaisa: '0300-EasyPaisa',
            accountTitle: 'Glow Beauty Studio',
          },
        },
      },
    });
    mockPrisma.invoice.findUnique.mockResolvedValue(null);
    mockPrisma.booking.findUnique.mockResolvedValue(null);
    mockPrisma.repairOrder.findUnique.mockResolvedValue(null);
    mockPrisma.crmCustomRecord.update.mockResolvedValue(appointment);
  });

  it('resolves a salon appointment with merchant deposit details and a protected deposit flag', async () => {
    const response = await fetch(`${baseUrl}/api/v1/public/magic/appt_salon_1`);
    expect(response.status).toBe(200);
    const json: any = await response.json();
    expect(json.success).toBe(true);
    expect(json.data.type).toBe('salon_appointment');
    expect(json.data.title).toBe('Hair');
    expect(json.data.refCode).toBe('SL123');
    expect(json.data.depositAmount).toBe(5000);
    expect(json.data.depositStatus).toBe('DEPOSIT_PENDING');
    expect(json.data.paymentMode).toBe('Raast');
    expect(json.data.protectedDeposit).toBe(true);
    expect(json.data.pabandiHoldsFunds).toBe(false);
    expect(json.data.merchantDeposit).toMatchObject({ raastId: 'RAAST001', iban: 'IBAN001' });
  });

  it('records a matching ref code as deposit pending without confirming payment', async () => {
    const response = await fetch(`${baseUrl}/api/v1/public/magic/appt_salon_1/salon-deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refCode: 'SL123', receiptFileName: 'receipt.jpg' }),
    });
    expect(response.status).toBe(200);
    const json: any = await response.json();
    expect(json.data.depositStatus).toBe('DEPOSIT_PENDING');
    expect(mockPrisma.crmCustomRecord.update).toHaveBeenCalledTimes(1);
    const updateInput = mockPrisma.crmCustomRecord.update.mock.calls[0][0].data.data;
    expect(updateInput.deposit_status).toBe('DEPOSIT_PENDING');
    expect(updateInput.receipt_ref).toBe('SL123');
    expect(updateInput.receipt_file_name).toBe('receipt.jpg');
  });

  it('rejects a wrong ref code', async () => {
    const response = await fetch(`${baseUrl}/api/v1/public/magic/appt_salon_1/salon-deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refCode: 'WRONG' }),
    });
    expect(response.status).toBe(400);
    expect(mockPrisma.crmCustomRecord.update).not.toHaveBeenCalled();
  });
});