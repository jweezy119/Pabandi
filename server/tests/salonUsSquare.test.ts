import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  salonAppointmentNote,
  parseSalonAppointmentNote,
} from '../src/services/square-connection.service';

const state = vi.hoisted(() => ({
  record: null as any,
  anomalies: [] as any[],
  trustEvents: [] as any[],
}));

vi.mock('../src/services/square-anomaly.service', () => ({
  recordSquareAnomalyInTx: vi.fn(async (_tx: any, anomaly: any) => {
    state.anomalies.push(anomaly);
    return anomaly;
  }),
  recordSquareAnomaly: vi.fn(async (anomaly: any) => {
    state.anomalies.push(anomaly);
    return anomaly;
  }),
}));

vi.mock('../src/utils/database', () => ({
  prisma: {
    crmCustomRecord: {
      findUnique: vi.fn(async ({ where }: any) => (state.record && state.record.id === where.id ? state.record : null)),
      update: vi.fn(async ({ data }: any) => {
        state.record = { ...state.record, data: data.data };
        return state.record;
      }),
    },
    business: {
      findUnique: vi.fn(async () => ({ id: 'biz_us_salon', ownerId: 'u_owner' })),
    },
    trustPassport: {
      findUnique: vi.fn(async () => ({ id: 'tp_us_1' })),
    },
    trustEvent: {
      upsert: vi.fn(async ({ create }: any) => {
        state.trustEvents.push(create);
        return create;
      }),
    },
    $transaction: vi.fn(async (fn: any) =>
      fn({
        crmCustomRecord: {
          findUnique: vi.fn(async ({ where }: any) => (state.record && state.record.id === where.id ? state.record : null)),
          update: vi.fn(async ({ data }: any) => {
            state.record = { ...state.record, data: data.data };
            return state.record;
          }),
        },
      }),
    ),
  },
}));

import { settleSquareSalonAppointment } from '../src/services/squareSettlement';

describe('US Salon Square note parsing & atomic settlement', () => {
  beforeEach(() => {
    state.anomalies = [];
    state.trustEvents = [];
    state.record = {
      id: 'apt_us_1',
      businessId: 'biz_us_salon',
      object: { pluralName: 'Appointments' },
      data: {
        guest_name: 'Emily Carter',
        service: 'Hair Color / Balayage',
        start_at: '2026-12-31',
        start_time: '11:00',
        status: 'Deposit Pending',
        deposit_status: 'DEPOSIT_PENDING',
        deposit_amount: 50,
        deposit_paid: false,
        ref_code: 'SLUS50',
        audit_log: [],
      },
    };
  });

  it('round-trips pabandi:salon_appointment note with optional refCode', () => {
    const n1 = salonAppointmentNote('apt_us_1');
    expect(n1).toBe('pabandi:salon_appointment:apt_us_1');
    expect(parseSalonAppointmentNote(n1)).toEqual({ appointmentId: 'apt_us_1', refCode: undefined });

    const n2 = salonAppointmentNote('apt_us_1', 'SLUS50');
    expect(n2).toBe('pabandi:salon_appointment:apt_us_1:SLUS50');
    expect(parseSalonAppointmentNote(n2)).toEqual({ appointmentId: 'apt_us_1', refCode: 'SLUS50' });
    expect(parseSalonAppointmentNote('pabandi:booking:b1')).toBeNull();
  });

  it('atomically settles a COMPLETED Square USD deposit and is idempotent on replay', async () => {
    const first = await settleSquareSalonAppointment({
      appointmentId: 'apt_us_1',
      paymentId: 'sq_pay_100',
      eventId: 'sq_evt_100',
      orderId: 'sq_ord_100',
      receiptUrl: 'https://squareup.com/receipt/preview/sq_pay_100',
      amountCents: 5000,
      currency: 'USD',
      source: 'square-webhook',
    });

    expect(first).toMatchObject({
      status: 'settled',
      appointmentId: 'apt_us_1',
      amountCents: 5000,
      currency: 'USD',
      nextStatus: 'Confirmed',
      paymentId: 'sq_pay_100',
    });
    expect(state.record.data.status).toBe('Confirmed');
    expect(state.record.data.deposit_status).toBe('CONFIRMED');
    expect(state.record.data.deposit_paid).toBe(true);
    expect(state.record.data.slot_locked).toBe(true);
    expect(state.record.data.square_payment_id).toBe('sq_pay_100');
    expect(state.record.data.square_receipt_url).toBe('https://squareup.com/receipt/preview/sq_pay_100');
    expect(state.record.data.audit_log).toHaveLength(1);
    expect(state.trustEvents).toHaveLength(1);
    expect(state.trustEvents[0].eventType).toBe('SALON_DEPOSIT_CONFIRMED');

    // Replay with same paymentId/eventId does NOT double-audit or double-confirm
    const replay = await settleSquareSalonAppointment({
      appointmentId: 'apt_us_1',
      paymentId: 'sq_pay_100',
      eventId: 'sq_evt_100',
      amountCents: 5000,
      currency: 'USD',
      source: 'square-webhook',
    });
    expect(replay).toEqual({ status: 'duplicate', appointmentId: 'apt_us_1' });
    expect(state.record.data.audit_log).toHaveLength(1);
  });

  it('rejects USD amount mismatch, writes anomaly, and leaves deposit unconfirmed', async () => {
    const res = await settleSquareSalonAppointment({
      appointmentId: 'apt_us_1',
      paymentId: 'sq_pay_short',
      amountCents: 2500, // expected 5000 ($50)
      currency: 'USD',
      source: 'square-webhook',
    });
    expect(res.status).toBe('ignored');
    expect(state.record.data.deposit_paid).toBe(false);
    expect(state.record.data.status).toBe('Deposit Pending');
    expect(state.anomalies).toHaveLength(1);
    expect(state.anomalies[0].type).toBe('SALON_DEPOSIT_AMOUNT_MISMATCH');
  });

  it('does not confirm a Cancelled appointment and logs a high-severity anomaly', async () => {
    state.record.data.status = 'Cancelled';
    const res = await settleSquareSalonAppointment({
      appointmentId: 'apt_us_1',
      paymentId: 'sq_pay_cancelled',
      amountCents: 5000,
      currency: 'USD',
      source: 'square-webhook',
    });
    expect(res.status).toBe('ignored');
    expect(state.record.data.deposit_paid).toBe(false);
    expect(state.anomalies).toHaveLength(1);
    expect(state.anomalies[0].type).toBe('SALON_DEPOSIT_TERMINAL_APPOINTMENT');
  });
});
