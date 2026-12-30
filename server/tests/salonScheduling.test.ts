import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import http from 'http';
import {
  checkSchedulingConflicts,
  computeAvailableSlots,
  resolveEffectiveShift,
} from '../src/services/salonScheduling.service';

const state = vi.hoisted(() => ({
  chairs: [] as any[],
  shifts: [] as any[],
  timeOffs: [] as any[],
  appointments: [] as any[],
  trustEvents: [] as any[],
  role: 'BUSINESS_OWNER',
  isOwner: true,
}));

vi.mock('../src/middleware/auth.middleware', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.user = { id: 'u_owner', email: 'owner@salon.test', role: state.role };
    next();
  },
}));

vi.mock('../src/middleware/crmContext.middleware', () => ({
  resolveCrmBusiness: (req: any, _res: any, next: any) => {
    req.crm = {
      userId: 'u_owner',
      businessId: 'biz_salon_1',
      serviceBusinessId: 'biz_salon_1',
      platformBusinessId: 'biz_salon_1',
      isOwner: state.isOwner,
      role: state.role,
    };
    next();
  },
  requireCrmContext: (req: any) => req.crm,
}));

vi.mock('../src/utils/database', () => ({
  prisma: {
    salonChair: {
      findMany: vi.fn(async () => state.chairs),
      findFirst: vi.fn(async ({ where }: any) => state.chairs.find((c) => c.id === where.id) ?? null),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `ch_${state.chairs.length + 1}`, ...data };
        state.chairs.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const idx = state.chairs.findIndex((c) => c.id === where.id);
        state.chairs[idx] = { ...state.chairs[idx], ...data };
        return state.chairs[idx];
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = state.chairs.length;
        state.chairs = state.chairs.filter((c) => c.id !== where.id);
        return { count: before - state.chairs.length };
      }),
    },
    salonShift: {
      findMany: vi.fn(async () => state.shifts),
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `sh_${state.shifts.length + 1}`, ...data };
        state.shifts.push(row);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = state.shifts.length;
        state.shifts = state.shifts.filter((s) => (where.id ? s.id !== where.id : false));
        return { count: before - state.shifts.length };
      }),
    },
    salonTimeOff: {
      findMany: vi.fn(async () => state.timeOffs),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `to_${state.timeOffs.length + 1}`, ...data };
        state.timeOffs.push(row);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = state.timeOffs.length;
        state.timeOffs = state.timeOffs.filter((t) => t.id !== where.id);
        return { count: before - state.timeOffs.length };
      }),
    },
    crmObjectDefinition: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.pluralName === 'Appointments') {
          return {
            id: 'obj_appts',
            pluralName: 'Appointments',
            fields: [
              { name: 'guest_name' },
              { name: 'service' },
              { name: 'stylist' },
              { name: 'stylist_id' },
              { name: 'chair' },
              { name: 'start_at' },
              { name: 'start_time' },
              { name: 'end_time' },
              { name: 'status' },
              { name: 'deposit_status' },
              { name: 'deposit_amount' },
              { name: 'deposit_paid' },
              { name: 'payment_mode' },
            ],
          };
        }
        if (where?.pluralName === 'Service Menu') {
          return { id: 'obj_services', pluralName: 'Service Menu', fields: [{ name: 'service_name' }, { name: 'duration_min' }, { name: 'buffer_min' }] };
        }
        return null;
      }),
    },
    crmCustomRecord: {
      findMany: vi.fn(async ({ where }: any) => {
        if (where?.objectId === 'obj_appts') return state.appointments;
        if (where?.objectId === 'obj_services') {
          return [{ id: 'svc_1', data: { service_name: 'Bridal Makeup', duration_min: 90, buffer_min: 15 } }];
        }
        return [];
      }),
      findFirst: vi.fn(async ({ where }: any) => state.appointments.find((a) => a.id === where.id) ?? null),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `rec_${state.appointments.length + 1}`, createdAt: new Date(), ...data };
        state.appointments.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const idx = state.appointments.findIndex((a) => a.id === where.id);
        state.appointments[idx] = { ...state.appointments[idx], ...data };
        return state.appointments[idx];
      }),
    },
    business: {
      findUnique: vi.fn(async () => ({
        id: 'biz_salon_1',
        name: 'Lahore Atelier',
        slug: 'lahore-atelier',
        ownerId: 'u_owner',
        trustScore: 88,
        reliabilityScore: 84,
        isVerified: true,
        createdAt: new Date(),
      })),
    },
    verificationEvidence: {
      findFirst: vi.fn(async () => ({ id: 've_1', status: 'VERIFIED' })),
    },
    businessSettings: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async ({ create }: any) => create),
    },
    trustPassport: {
      findUnique: vi.fn(async () => ({
        id: 'tp_1',
        handle: 'lahore-atelier',
        displayName: 'Lahore Atelier',
        visibility: 'PUBLIC',
        category: 'SALON_BEAUTY',
        bio: null,
        createdAt: new Date(),
      })),
    },
    trustEvent: {
      upsert: vi.fn(async ({ create }: any) => {
        state.trustEvents.push(create);
        return { id: `te_${state.trustEvents.length}`, ...create };
      }),
      findMany: vi.fn(async () => state.trustEvents),
    },
  },
}));

import salonRoutes from '../src/routes/salon.routes';
import { errorHandler } from '../src/middleware/errorHandler';

async function withServer<T>(fn: (baseUrl: string) => Promise<T>): Promise<T> {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/salon', salonRoutes);
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  try {
    return await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function reqJson(base: string, method: string, path: string, body?: any) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json() };
}

describe('Salon scheduling pure engine', () => {
  it('enforces shift hours, breaks, and date overrides', () => {
    // 2026-12-30 is Wednesday (dayOfWeek = 3)
    const shifts = [
      {
        id: 'sh_wed',
        stylistId: 'st_1',
        dayOfWeek: 3,
        startTime: '10:00',
        endTime: '18:00',
        breaks: [{ start: '13:00', end: '14:00' }],
        isOff: false,
      },
      {
        id: 'sh_override',
        stylistId: 'st_1',
        overrideDate: '2026-12-31',
        startTime: '10:00',
        endTime: '18:00',
        isOff: true,
      },
    ];

    expect(resolveEffectiveShift({ shifts, dateKey: '2026-12-30', stylistId: 'st_1' })?.id).toBe('sh_wed');
    expect(resolveEffectiveShift({ shifts, dateKey: '2026-12-31', stylistId: 'st_1' })?.isOff).toBe(true);

    // Outside shift (09:00 before 10:00)
    const early = checkSchedulingConflicts({
      dateKey: '2026-12-30',
      startTime: '09:00',
      endTime: '10:00',
      stylistId: 'st_1',
      shifts,
      timeOffs: [],
      appointments: [],
    });
    expect(early.ok).toBe(false);
    expect(early.conflicts[0].code).toBe('SHIFT_UNAVAILABLE');

    // Overlaps break (13:00-14:00)
    const brk = checkSchedulingConflicts({
      dateKey: '2026-12-30',
      startTime: '12:30',
      endTime: '13:30',
      stylistId: 'st_1',
      shifts,
      timeOffs: [],
      appointments: [],
    });
    expect(brk.ok).toBe(false);
    expect(brk.conflicts[0].code).toBe('SHIFT_BREAK');

    // Day-off override
    const offDay = checkSchedulingConflicts({
      dateKey: '2026-12-31',
      startTime: '11:00',
      endTime: '12:00',
      stylistId: 'st_1',
      shifts,
      timeOffs: [],
      appointments: [],
    });
    expect(offDay.ok).toBe(false);
    expect(offDay.conflicts[0].code).toBe('SHIFT_UNAVAILABLE');
  });

  it('blocks slots during time-off and overlapping appointments with buffer', () => {
    const timeOffs = [
      {
        id: 'to_1',
        stylistId: 'st_1',
        startAt: '2026-12-30T11:00:00.000Z',
        endAt: '2026-12-30T12:00:00.000Z',
        reason: 'Doctor visit',
        recurrence: 'none',
        active: true,
      },
    ];
    const appointments = [
      {
        id: 'apt_1',
        data: {
          stylist_id: 'st_1',
          stylist: 'Sana',
          start_at: '2026-12-30',
          start_time: '14:00',
          end_time: '15:00',
          buffer_min: 15,
          status: 'Confirmed',
        },
      },
    ];

    const blocked = checkSchedulingConflicts({
      dateKey: '2026-12-30',
      startTime: '11:30',
      endTime: '12:30',
      stylistId: 'st_1',
      shifts: [],
      timeOffs,
      appointments,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.conflicts[0].code).toBe('TIME_OFF_CONFLICT');

    // Buffer of 15 min after 15:00 means 15:00-16:00 overlaps buffer
    const bufferOverlap = checkSchedulingConflicts({
      dateKey: '2026-12-30',
      startTime: '15:00',
      endTime: '16:00',
      stylistId: 'st_1',
      shifts: [],
      timeOffs,
      appointments,
    });
    expect(bufferOverlap.ok).toBe(false);
    expect(bufferOverlap.conflicts[0].code).toBe('APPOINTMENT_OVERLAP');

    // 15:30 is open
    const slots = computeAvailableSlots({
      dateKey: '2026-12-30',
      durationMin: 60,
      stylistId: 'st_1',
      shifts: [{ stylistId: 'st_1', dayOfWeek: 3, startTime: '10:00', endTime: '17:00', isOff: false }],
      timeOffs,
      appointments,
    });
    expect(slots.some((s) => s.startTime === '10:00')).toBe(true);
    expect(slots.some((s) => s.startTime === '11:00')).toBe(false);
    expect(slots.some((s) => s.startTime === '14:00')).toBe(false);
    expect(slots.some((s) => s.startTime === '15:30')).toBe(true);
  });
});

describe('Salon scheduling & Trust Passport HTTP routes', () => {
  beforeEach(() => {
    state.chairs = [];
    state.shifts = [];
    state.timeOffs = [];
    state.appointments = [];
    state.trustEvents = [];
    state.role = 'BUSINESS_OWNER';
    state.isOwner = true;
  });

  it('creates chairs, shifts, time off, rejects conflicting bookings with 409, and records trust events', async () => {
    await withServer(async (base) => {
      // 1. Chair CRUD
      const chairRes = await reqJson(base, 'POST', '/api/v1/salon/chairs', { name: 'Bridal Suite 1', type: 'makeup', capacity: 1 });
      expect(chairRes.status).toBe(201);
      expect(chairRes.body.data.chair.name).toBe('Bridal Suite 1');

      // 2. Time off blocks 14:00-15:00
      const offRes = await reqJson(base, 'POST', '/api/v1/salon/time-off', {
        stylistId: 'st_1',
        startAt: '2026-12-30T14:00:00.000Z',
        endAt: '2026-12-30T15:00:00.000Z',
        reason: 'Lunch block',
      });
      expect(offRes.status).toBe(201);

      // 3. Attempting to book during blocked time returns 409
      const conflictRes = await reqJson(base, 'POST', '/api/v1/salon/appointments', {
        guest_name: 'Hina',
        service: 'Bridal Makeup',
        stylist: 'Sana',
        stylist_id: 'st_1',
        start_at: '2026-12-30',
        start_time: '14:00',
      });
      expect(conflictRes.status).toBe(409);
      expect(conflictRes.body.code).toBe('TIME_OFF_CONFLICT');

      // 4. Booking an open slot succeeds and auto-computes 90min end_time (10:00 -> 11:30)
      const okRes = await reqJson(base, 'POST', '/api/v1/salon/appointments', {
        guest_name: 'Hina',
        service: 'Bridal Makeup',
        stylist: 'Sana',
        stylist_id: 'st_1',
        start_at: '2026-12-30',
        start_time: '10:00',
        deposit_amount: 5000,
      });
      expect(okRes.status).toBe(201);
      expect(okRes.body.data.data.end_time).toBe('11:30');
      const apptId = okRes.body.data.id;

      // 5. Confirm deposit is idempotent and emits SALON_DEPOSIT_CONFIRMED TrustEvent
      const conf1 = await reqJson(base, 'POST', `/api/v1/salon/appointments/${apptId}/action`, { action: 'confirm_deposit' });
      expect(conf1.status).toBe(200);
      expect(conf1.body.data.data.deposit_status).toBe('CONFIRMED');
      const conf2 = await reqJson(base, 'POST', `/api/v1/salon/appointments/${apptId}/action`, { action: 'confirm_deposit' });
      expect(conf2.status).toBe(200);
      expect(conf2.body.idempotent).toBe(true);
      expect(state.trustEvents.some((e) => e.eventType === 'SALON_DEPOSIT_CONFIRMED')).toBe(true);

      // 6. Trust Passport returns off-chain summary with zero crypto jargon & no PKR custody
      const tpRes = await reqJson(base, 'GET', '/api/v1/salon/trust-passport');
      expect(tpRes.status).toBe(200);
      expect(tpRes.body.data.business.verificationStatus).toBe('VERIFIED');
      expect(tpRes.body.data.metrics.protectedDepositsConfirmed).toBe(1);
      expect(tpRes.body.data.custodyNotice).toMatch(/never holds or fronts PKR/i);
      expect(JSON.stringify(tpRes.body)).not.toMatch(/solana|escrow|pda|\$pab/i);
    });
  });

  it('blocks STAFF/FREELANCER from accessing financial trust-passport endpoint', async () => {
    state.role = 'FREELANCER';
    state.isOwner = false;
    await withServer(async (base) => {
      const res = await reqJson(base, 'GET', '/api/v1/salon/trust-passport');
      expect(res.status).toBe(403);
    });
  });
});
