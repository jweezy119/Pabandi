import { Router } from 'express';
import { prisma } from '../utils/database';
import { createOwnerClaim } from '../services/salonOwnerClaim.service';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { resolveCrmBusiness, requireCrmContext } from '../middleware/crmContext.middleware';
import { CustomError } from '../middleware/errorHandler';
import { applySalonSuite } from '../services/salonSuite.service';
import {
  checkSchedulingConflicts,
  computeAvailableSlots,
  minutesToTime,
  parseTimeToMinutes,
} from '../services/salonScheduling.service';
import { resolveSquareCredentials } from '../services/square-connection.service';

const router = Router();
router.use(authenticate, resolveCrmBusiness);

const SUITE_NAMES = ['Guests', 'Service Menu', 'Appointments', 'Stylists & Chairs', 'Bridal & Events', 'Waitlist', 'Reminders'];

const DEFAULT_PROFILE = {
  country: 'PK',
  currency: 'PKR',
  timezone: 'Asia/Karachi',
  legalName: '',
  serviceAddress: '',
  zipCode: '',
  cashAtSalonEnabled: true,
  usdcDepositEnabled: false,
  plan: 'FREE_TRIAL',
  freePilotLimit: 3,
  pilotBookingsUsed: 0,
  perBookingFeePKR: 0,
  monthlyFeePKR: 0,
  prepaidCredits: 0,
  perBookingFeeCents: 150,
  monthlyFeeCents: 0,
  prepaidCreditsCents: 0,
  recoveryFeePercent: 10,
  billingStatus: 'PILOT',
  merchantDeposit: {
    raastId: '',
    iban: '',
    jazzCash: '',
    easyPaisa: '',
    accountTitle: '',
  },
  pabandiCollection: {
    raastId: '',
    iban: '',
    accountTitle: '',
  },
};

function normalizeRegion(countryRaw?: string | null, currencyRaw?: string | null): { country: 'US' | 'PK'; currency: 'USD' | 'PKR' } {
  const c = String(countryRaw ?? '').trim().toUpperCase();
  const cur = String(currencyRaw ?? '').trim().toUpperCase();
  if (c === 'US' || c === 'USA' || c === 'UNITED STATES' || cur === 'USD') {
    return { country: 'US', currency: 'USD' };
  }
  return { country: 'PK', currency: 'PKR' };
}

async function getSalonSquareStatus(businessId: string) {
  const creds = await resolveSquareCredentials(businessId).catch(() => null);
  const env = (process.env.SQUARE_ENV || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
  const webhookSecretConfigured = Boolean(process.env.SQUARE_WEBHOOK_SECRET);
  const configured = Boolean(creds?.accessToken && creds?.locationId);
  const mode = !configured
    ? 'unconfigured'
    : creds?.source === 'merchant'
      ? 'merchant_oauth'
      : env === 'production'
        ? 'platform_production'
        : 'platform_sandbox';
  return {
    configured,
    mode,
    env,
    locationIdPresent: Boolean(creds?.locationId),
    webhookSecretConfigured,
  };
}

type JsonObject = Record<string, any>;

async function getSettings(crm: ReturnType<typeof requireCrmContext>) {
  return prisma.businessSettings.findUnique({
    where: { businessId: crm.businessId! },
  });
}

export async function getSalonProfile(crm: ReturnType<typeof requireCrmContext>): Promise<JsonObject> {
  const settings = await getSettings(crm);
  const stored =
    settings?.customFields && typeof settings.customFields === 'object' && !Array.isArray(settings.customFields)
      ? (settings.customFields as JsonObject)
      : {};
  const salon = stored.SalonProfile && typeof stored.SalonProfile === 'object' ? (stored.SalonProfile as JsonObject) : {};
  return { ...DEFAULT_PROFILE, ...salon, merchantDeposit: { ...DEFAULT_PROFILE.merchantDeposit, ...(salon.merchantDeposit ?? {}) }, pabandiCollection: { ...DEFAULT_PROFILE.pabandiCollection, ...(salon.pabandiCollection ?? {}) } };
}

async function updateSalonProfile(crm: ReturnType<typeof requireCrmContext>, patch: JsonObject): Promise<JsonObject> {
  const settings = await getSettings(crm);
  const stored =
    settings?.customFields && typeof settings.customFields === 'object' && !Array.isArray(settings.customFields)
      ? (settings.customFields as JsonObject)
      : {};
  const salon = { ...(stored.SalonProfile ?? {}), ...patch };
  const customFields = { ...stored, SalonProfile: salon };
  const saved = await prisma.businessSettings.upsert({
    where: { businessId: crm.businessId! },
    create: { businessId: crm.businessId!, customFields },
    update: { customFields },
  });
  return { ...DEFAULT_PROFILE, ...salon, merchantDeposit: { ...DEFAULT_PROFILE.merchantDeposit, ...(salon.merchantDeposit ?? {}) }, pabandiCollection: { ...DEFAULT_PROFILE.pabandiCollection, ...(salon.pabandiCollection ?? {}) } };
}

async function getSuiteObject(crm: ReturnType<typeof requireCrmContext>, pluralName: string) {
  return prisma.crmObjectDefinition.findFirst({
    where: {
      OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }],
      pluralName,
    },
    include: { fields: { orderBy: { position: 'asc' } } },
  });
}

async function getRecords(crm: ReturnType<typeof requireCrmContext>, objectId: string) {
  return prisma.crmCustomRecord.findMany({
    where: {
      objectId,
      OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }],
    },
    orderBy: { createdAt: 'desc' },
  });
}

function fieldValue(record: any, object: any, name: string) {
  const field = object?.fields?.find((f: any) => f.name === name);
  return field ? record?.data?.[field.name] : undefined;
}

function recordData(record: any): JsonObject {
  return (record?.data ?? {}) as JsonObject;
}

function dayKey(value: unknown): string {
  if (!value) return '';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

function depositBadge(record: any, object: any): string {
  const status = String(fieldValue(record, object, 'deposit_status') ?? '');
  const paid = Boolean(fieldValue(record, object, 'deposit_paid'));
  if (status === 'CONFIRMED' || status === 'Paid' || status === 'Confirmed' || paid) return 'Paid';
  if (status === 'CASH_AT_SALON' || status === 'Cash at Salon') return 'Cash at Salon';
  if (status === 'DEPOSIT_PENDING' || status === 'Pending') return 'Deposit pending';
  if (status === 'NONE' || status === 'None' || status === '') return 'No deposit';
  return status;
}

function canManage(crm: ReturnType<typeof requireCrmContext>): boolean {
  return ['BUSINESS_OWNER', 'OPERATOR', 'OWNER'].includes(String(crm.role ?? '')) || crm.isOwner === true;
}

function canManageBilling(crm: ReturnType<typeof requireCrmContext>): boolean {
  return ['BUSINESS_OWNER', 'OWNER'].includes(String(crm.role ?? '')) || crm.isOwner === true;
}

function waitlistLink(phone: string, message: string): string {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : '';
}

async function billingEntry(crm: ReturnType<typeof requireCrmContext>, record: any, object: any): Promise<void> {
  if (fieldValue(record, object, 'billing_entry_id')) return;
  const profile = await getSalonProfile(crm);
  const used = Number(profile.pilotBookingsUsed ?? 0);
  const limit = Number(profile.freePilotLimit ?? 3);
  let status = 'UNBILLED';
  let fee = Number(profile.perBookingFeePKR ?? 0);
  const patch: JsonObject = {};

  if (used < limit) {
    status = 'FREE_PILOT';
    fee = 0;
    patch.pilotBookingsUsed = used + 1;
  } else if (Number(profile.prepaidCredits ?? 0) > 0) {
    status = 'PREPAID_CREDIT';
    fee = 0;
    patch.prepaidCredits = Number(profile.prepaidCredits ?? 0) - 1;
  } else {
    status = 'UNBILLED';
    fee = Number(profile.perBookingFeePKR ?? 0);
  }

  const updated = await updateSalonProfile(crm, { ...patch, billingStatus: status });
  record.data.billing_entry_id = `be_${Date.now()}_${record.id}`;
  record.data.billing_status = status;
  record.data.billing_fee_pkr = fee;
  void updated;
}

function trustBandForScore(score: number): string {
  if (score >= 90) return 'Verified Premier';
  if (score >= 75) return 'Trusted';
  if (score >= 60) return 'Established';
  return 'Building Trust';
}

async function emitSalonTrustEvent(params: {
  businessId: string;
  userId: string;
  eventType: string;
  referenceId: string;
  amount?: number;
  metadata?: JsonObject;
}): Promise<void> {
  try {
    if (!prisma.trustEvent?.upsert) return;
    let passportId: string | null = null;
    if (prisma.trustPassport?.findUnique) {
      const biz = await prisma.business?.findUnique?.({
        where: { id: params.businessId },
        select: { ownerId: true },
      }).catch(() => null);
      const ownerId = biz?.ownerId || params.userId;
      const passport = await prisma.trustPassport.findUnique({
        where: { userId: ownerId },
        select: { id: true },
      }).catch(() => null);
      passportId = passport?.id ?? null;
    }
    await prisma.trustEvent.upsert({
      where: {
        eventType_referenceId: {
          eventType: params.eventType,
          referenceId: params.referenceId,
        },
      },
      create: {
        eventType: params.eventType,
        referenceId: params.referenceId,
        passportId,
        amount: typeof params.amount === 'number' && Number.isFinite(params.amount) ? params.amount : null,
        metadata: { businessId: params.businessId, ...(params.metadata ?? {}) },
      },
      update: {},
    });
  } catch {
    // Trust event recording is fail-open and never blocks salon operations.
  }
}

async function loadSchedulingContext(businessId: string) {
  const [chairs, shifts, timeOffs] = await Promise.all([
    prisma.salonChair?.findMany
      ? prisma.salonChair.findMany({ where: { businessId }, orderBy: { createdAt: 'asc' } }).catch(() => [])
      : Promise.resolve([]),
    prisma.salonShift?.findMany
      ? prisma.salonShift.findMany({ where: { businessId }, orderBy: [{ overrideDate: 'asc' }, { dayOfWeek: 'asc' }] }).catch(() => [])
      : Promise.resolve([]),
    prisma.salonTimeOff?.findMany
      ? prisma.salonTimeOff.findMany({ where: { businessId, active: true }, orderBy: { startAt: 'asc' } }).catch(() => [])
      : Promise.resolve([]),
  ]);
  return { chairs, shifts, timeOffs };
}

router.get('/objects', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const objects = await prisma.crmObjectDefinition.findMany({
      where: {
        OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }],
        pluralName: { in: SUITE_NAMES },
      },
      include: { fields: { orderBy: { position: 'asc' } } },
      orderBy: { position: 'asc' },
    });
    res.json({ success: true, data: { objects } });
  } catch (e) {
    next(e);
  }
});

const CRUD_OBJECTS: Record<string, string> = {
  services: 'Service Menu',
  stylists: 'Stylists & Chairs',
  guests: 'Guests',
  reminders: 'Reminders',
  bridal: 'Bridal & Events',
  waitlist: 'Waitlist',
};

function pickFields(body: JsonObject, object: any): JsonObject {
  const allowed = new Set((object?.fields ?? []).map((field: any) => field.name));
  const picked: JsonObject = {};
  for (const [key, value] of Object.entries(body ?? {})) {
    if (allowed.has(key)) picked[key] = value;
  }
  return picked;
}

async function getCrudObject(crm: ReturnType<typeof requireCrmContext>, kind: string) {
  const pluralName = CRUD_OBJECTS[kind];
  if (!pluralName) throw new CustomError('Unknown CRUD object', 404);
  const object = await getSuiteObject(crm, pluralName);
  if (!object) throw new CustomError('Salon suite is not applied', 409);
  return object;
}

async function createCrudRecord(crm: ReturnType<typeof requireCrmContext>, kind: string, body: JsonObject) {
  const object = await getCrudObject(crm, kind);
  const data = pickFields(body ?? {}, object);
  if (!Object.keys(data).length) throw new CustomError('No valid fields supplied', 400);
  const record = await prisma.crmCustomRecord.create({
    data: { objectId: object.id, businessId: crm.businessId!, data },
    include: { object: true },
  });
  return record;
}

async function updateCrudRecord(crm: ReturnType<typeof requireCrmContext>, kind: string, id: string, body: JsonObject) {
  const object = await getCrudObject(crm, kind);
  const existing = await prisma.crmCustomRecord.findFirst({
    where: { id, objectId: object.id, OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }] },
  });
  if (!existing) throw new CustomError('Record not found', 404);
  const data = { ...recordData(existing), ...pickFields(body ?? {}, object) };
  const record = await prisma.crmCustomRecord.update({
    where: { id },
    data: { data },
    include: { object: true },
  });
  return record;
}

router.get('/crud/:kind', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const kind = String(req.params.kind ?? '');
    const object = await getCrudObject(crm, kind);
    const records = await getRecords(crm, object.id);
    res.json({ success: true, data: { object, records } });
  } catch (e) {
    next(e);
  }
});

router.post('/crud/:kind', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const kind = String(req.params.kind ?? '');
    const record = await createCrudRecord(crm, kind, req.body ?? {});
    res.status(201).json({ success: true, data: { record } });
  } catch (e) {
    next(e);
  }
});

router.put('/crud/:kind/:id', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const kind = String(req.params.kind ?? '');
    const record = await updateCrudRecord(crm, kind, String(req.params.id ?? ''), req.body ?? {});
    res.json({ success: true, data: { record } });
  } catch (e) {
    next(e);
  }
});

router.get('/board', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const appointmentObject = await getSuiteObject(crm, 'Appointments');
    if (!appointmentObject) {
      return res.json({ success: true, data: { appointments: [], stylists: [], date: req.query.date ?? new Date().toISOString().slice(0, 10), canManage: canManage(crm), role: crm.role ?? null } });
    }
    const records = await getRecords(crm, appointmentObject.id);
    const target = String(req.query.date ?? new Date().toISOString().slice(0, 10));
    const stylistObject = await getSuiteObject(crm, 'Stylists & Chairs');
    const stylists = stylistObject ? await getRecords(crm, stylistObject.id) : [];

    let appointments = records.map((record) => {
      const start = fieldValue(record, appointmentObject, 'start_at');
      const key = dayKey(start) || dayKey(record.createdAt);
      return {
        id: record.id,
        objectId: appointmentObject.id,
        data: record.data,
        createdAt: record.createdAt,
        start_at: start ?? null,
        end_at: fieldValue(record, appointmentObject, 'end_at') ?? null,
        start_time: fieldValue(record, appointmentObject, 'start_time') ?? null,
        end_time: fieldValue(record, appointmentObject, 'end_time') ?? null,
        dateKey: key,
        status: String(fieldValue(record, appointmentObject, 'status') ?? 'Inquiry'),
        depositStatus: depositBadge(record, appointmentObject),
        depositAmount: Number(fieldValue(record, appointmentObject, 'deposit_amount') ?? 0),
        paymentMode: String(fieldValue(record, appointmentObject, 'payment_mode') ?? 'Cash at Salon'),
        bridal: Boolean(fieldValue(record, appointmentObject, 'bridal_priority')),
        recoveredByWaitlist: Boolean(fieldValue(record, appointmentObject, 'recovered_by_waitlist')),
        refCode: String(fieldValue(record, appointmentObject, 'ref_code') ?? ''),
        canManage: canManage(crm),
        role: crm.role ?? null,
      };
    });

    if (req.query.date) appointments = appointments.filter((a) => a.dateKey === target);
    if (req.query.stylist) appointments = appointments.filter((a) => String(recordData(a).stylist ?? '') === String(req.query.stylist));
    if (req.query.chair) appointments = appointments.filter((a) => String(recordData(a).chair ?? '') === String(req.query.chair));
    if (req.query.status) appointments = appointments.filter((a) => a.status === String(req.query.status));

    // Technicians see their own work only. The suite stores the linked user id
    // when one is available; otherwise fall back to a stylist-name match so an
    // existing salon without user IDs is not silently empty.
    if (crm.role === 'FREELANCER' || crm.role === 'CUSTOMER') {
      const me = String(req.user?.id ?? '');
      const email = String(req.user?.email ?? '').toLowerCase();
      const byUser = stylists.find((s: any) => String(recordData(s).user_id ?? '') === me || String(recordData(s).email ?? '').toLowerCase() === email);
      const name = `${req.user?.firstName ?? ''} ${req.user?.lastName ?? ''}`.trim().toLowerCase();
      appointments = byUser
        ? appointments.filter((a) => String(recordData(a).stylist_id ?? '') === String(byUser.id) || String(recordData(a).stylist ?? '').toLowerCase() === name)
        : [];
    }

    appointments.sort((a, b) => String(a.start_time ?? '00:00').localeCompare(String(b.start_time ?? '00:00')));
    res.json({
      success: true,
      data: {
        date: target,
        appointments,
        stylists: stylists.map((s: any) => ({ id: s.id, name: s.data.name, role: s.data.role, active: s.data.active !== false, chairRoomType: s.data.chair_room_type })),
        canManage: canManage(crm),
        role: crm.role ?? null,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.delete('/crud/:kind/:id', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const kind = String(req.params.kind ?? '');
    const object = await getCrudObject(crm, kind);
    const result = await prisma.crmCustomRecord.deleteMany({
      where: {
        id: String(req.params.id ?? ''),
        objectId: object.id,
        OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }],
      },
    });
    if (result.count === 0) throw new CustomError('Record not found', 404);
    res.json({ success: true, data: { deleted: true } });
  } catch (e) {
    next(e);
  }
});

router.get('/calendar', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const appointmentObject = await getSuiteObject(crm, 'Appointments');
    const stylistObject = await getSuiteObject(crm, 'Stylists & Chairs');
    const stylists = stylistObject ? await getRecords(crm, stylistObject.id) : [];

    const today = new Date().toISOString().slice(0, 10);
    const start = String(req.query.start ?? today);
    const end = String(req.query.end ?? today);

    if (!appointmentObject) {
      return res.json({
        success: true,
        data: { start, end, appointments: [], stylists: [], canManage: canManage(crm), role: crm.role ?? null },
      });
    }

    const records = await getRecords(crm, appointmentObject.id);
    let appointments = records.map((record) => {
      const startAt = fieldValue(record, appointmentObject, 'start_at');
      const key = dayKey(startAt) || dayKey(record.createdAt);
      return {
        id: record.id,
        objectId: appointmentObject.id,
        data: record.data,
        createdAt: record.createdAt,
        start_at: startAt ?? null,
        end_at: fieldValue(record, appointmentObject, 'end_at') ?? null,
        start_time: fieldValue(record, appointmentObject, 'start_time') ?? null,
        end_time: fieldValue(record, appointmentObject, 'end_time') ?? null,
        dateKey: key,
        status: String(fieldValue(record, appointmentObject, 'status') ?? 'Inquiry'),
        depositStatus: depositBadge(record, appointmentObject),
        depositAmount: Number(fieldValue(record, appointmentObject, 'deposit_amount') ?? 0),
        paymentMode: String(fieldValue(record, appointmentObject, 'payment_mode') ?? 'Cash at Salon'),
        bridal: Boolean(fieldValue(record, appointmentObject, 'bridal_priority')),
        recoveredByWaitlist: Boolean(fieldValue(record, appointmentObject, 'recovered_by_waitlist')),
        refCode: String(fieldValue(record, appointmentObject, 'ref_code') ?? ''),
        canManage: canManage(crm),
        role: crm.role ?? null,
      };
    });

    appointments = appointments.filter((appointment) => appointment.dateKey >= start && appointment.dateKey <= end);

    // Technicians see their own work only. The suite stores the linked user id
    // when one is available; otherwise fall back to a stylist-name match so an
    // existing salon without user IDs is not silently empty.
    if (crm.role === 'FREELANCER' || crm.role === 'CUSTOMER') {
      const me = String(req.user?.id ?? '');
      const email = String(req.user?.email ?? '').toLowerCase();
      const byUser = stylists.find((s: any) => String(recordData(s).user_id ?? '') === me || String(recordData(s).email ?? '').toLowerCase() === email);
      const name = `${req.user?.firstName ?? ''} ${req.user?.lastName ?? ''}`.trim().toLowerCase();
      appointments = byUser
        ? appointments.filter((a) => String(recordData(a).stylist_id ?? '') === String(byUser.id) || String(recordData(a).stylist ?? '').toLowerCase() === name)
        : [];
    }

    const { chairs, shifts, timeOffs } = await loadSchedulingContext(crm.businessId!);

    appointments.sort((a, b) =>
      a.dateKey.localeCompare(b.dateKey) || String(a.start_time ?? '00:00').localeCompare(String(b.start_time ?? '00:00')),
    );
    res.json({
      success: true,
      data: {
        start,
        end,
        appointments,
        stylists: stylists.map((s: any) => ({ id: s.id, name: s.data.name, role: s.data.role, active: s.data.active !== false, chairRoomType: s.data.chair_room_type })),
        chairs,
        shifts,
        timeOff: timeOffs,
        canManage: canManage(crm),
        role: crm.role ?? null,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.get('/bridal', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const object = await getSuiteObject(crm, 'Bridal & Events');
    if (!object) return res.json({ success: true, data: { deals: [] } });
    const records = await getRecords(crm, object.id);
    const deals = records
      .map((record) => ({
        id: record.id,
        objectId: object.id,
        data: record.data,
        stage: String(fieldValue(record, object, 'pipeline_stage') ?? 'Inquiry'),
        eventDate: fieldValue(record, object, 'event_date') ?? null,
        totalPkr: Number(fieldValue(record, object, 'total_pkr') ?? 0),
        advanceDeposit: Number(fieldValue(record, object, 'advance_deposit') ?? 0),
        balance: Number(fieldValue(record, object, 'balance') ?? 0),
      }))
      .sort((a, b) => String(a.eventDate ?? '').localeCompare(String(b.eventDate ?? '')));
    res.json({ success: true, data: { deals } });
  } catch (e) {
    next(e);
  }
});

router.get('/waitlist', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const object = await getSuiteObject(crm, 'Waitlist');
    if (!object) return res.json({ success: true, data: { entries: [] } });
    const records = await getRecords(crm, object.id);
    const entries = records
      .map((record) => ({
        id: record.id,
        objectId: object.id,
        data: record.data,
        status: String(fieldValue(record, object, 'status') ?? 'Waiting'),
        lastMinute: Boolean(fieldValue(record, object, 'last_minute')),
        preferredWindow: String(fieldValue(record, object, 'preferred_window') ?? ''),
      }))
      .sort((a, b) => String(recordData(a).guest_name ?? '').localeCompare(String(recordData(b).guest_name ?? '')));
    res.json({ success: true, data: { entries } });
  } catch (e) {
    next(e);
  }
});

router.get('/dashboard', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const appointmentObject = await getSuiteObject(crm, 'Appointments');
    const bridalObject = await getSuiteObject(crm, 'Bridal & Events');
    const waitlistObject = await getSuiteObject(crm, 'Waitlist');
    const appointments = appointmentObject ? await getRecords(crm, appointmentObject.id) : [];
    const bridal = bridalObject ? await getRecords(crm, bridalObject.id) : [];
    const waitlist = waitlistObject ? await getRecords(crm, waitlistObject.id) : [];

    const scheduled = appointments.filter((r) => ['Confirmed', 'Checked In', 'In Chair', 'Completed'].includes(String(fieldValue(r, appointmentObject, 'status') ?? '')));
    const completed = appointments.filter((r) => String(fieldValue(r, appointmentObject, 'status') ?? '') === 'Completed');
    const noShows = appointments.filter((r) => String(fieldValue(r, appointmentObject, 'status') ?? '') === 'No-Show');
    const cancelled = appointments.filter((r) => String(fieldValue(r, appointmentObject, 'status') ?? '') === 'Cancelled');
    const recovered = appointments.filter((r) => Boolean(fieldValue(r, appointmentObject, 'recovered_by_waitlist')));
    const paid = appointments.filter((r) => {
      const status = String(fieldValue(r, appointmentObject, 'deposit_status') ?? '');
      return status === 'Paid' || status === 'Confirmed' || Boolean(fieldValue(r, appointmentObject, 'deposit_paid'));
    });
    const pending = appointments.filter((r) => ['DEPOSIT_PENDING', 'Pending'].includes(String(fieldValue(r, appointmentObject, 'deposit_status') ?? '')));
    const cash = appointments.filter((r) => ['CASH_AT_SALON', 'Cash at Salon'].includes(String(fieldValue(r, appointmentObject, 'deposit_status') ?? '')));
    const bridalPipeline = bridal.filter((r) => {
      const stage = String(fieldValue(r, bridalObject, 'pipeline_stage') ?? 'Inquiry');
      return !['Completed', 'Event Day'].includes(stage);
    });

    const recoveredPkr = appointments.reduce((sum, r) => sum + Number(fieldValue(r, appointmentObject, 'recovered_amount_pkr') ?? 0), 0);
    const bridalValue = bridalPipeline.reduce((sum, r) => sum + Number(fieldValue(r, bridalObject, 'total_pkr') ?? 0), 0);
    const rebookCount = appointments.filter((r) => {
      const next = fieldValue(r, appointmentObject, 'rebook_next');
      return next && String(next) >= new Date().toISOString().slice(0, 10);
    }).length;

    const totalScheduled = Math.max(1, scheduled.length + noShows.length + cancelled.length);
    const utilization = Math.round(((completed.length + (scheduled.length - completed.length)) / totalScheduled) * 100);
    const noShowShield = Math.max(0, 100 - Math.round((noShows.length / totalScheduled) * 100));
    const depositTotal = paid.length + pending.length + cash.length;
    const depositProtected = depositTotal ? Math.round((paid.length / depositTotal) * 100) : 0;

    res.json({
      success: true,
      data: {
        noShowShield,
        chairUtilization: utilization,
        recoveredRevenuePkr: recoveredPkr,
        rebookStreak: rebookCount,
        depositProtectedPct: depositProtected,
        bridalPipelineValue: bridalValue,
        counts: {
          scheduled: scheduled.length,
          completed: completed.length,
          noShows: noShows.length,
          cancelled: cancelled.length,
          recovered: recovered.length,
          paidDeposits: paid.length,
          pendingDeposits: pending.length,
          cashDeposits: cash.length,
        },
        waitlist: {
          waiting: waitlist.filter((r) => String(fieldValue(r, waitlistObject, 'status') ?? 'Waiting') === 'Waiting').length,
          claimed: waitlist.filter((r) => String(fieldValue(r, waitlistObject, 'status') ?? 'Waiting') === 'Claimed').length,
        },
      },
    });
  } catch (e) {
    next(e);
  }
});

router.get('/profile', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const [profile, business, squareStatus] = await Promise.all([
      getSalonProfile(crm),
      prisma.business
        ?.findUnique?.({
          where: { id: crm.businessId! },
          select: { name: true, country: true, currency: true, timezone: true, postalCode: true, serviceAddress: true },
        })
        .catch(() => null),
      getSalonSquareStatus(crm.businessId!),
    ]);
    const hasExplicitCountry = Boolean(profile.country && profile.country !== DEFAULT_PROFILE.country);
    const region = hasExplicitCountry
      ? normalizeRegion(profile.country, profile.currency)
      : normalizeRegion(business?.country ?? profile.country, profile.currency === 'USD' ? 'USD' : business?.country === 'US' ? 'USD' : profile.currency);

    res.json({
      success: true,
      data: {
        profile: {
          ...profile,
          country: region.country,
          currency: region.currency,
          timezone: profile.timezone || business?.timezone || (region.country === 'US' ? 'America/New_York' : 'Asia/Karachi'),
          legalName: profile.legalName || business?.name || '',
          serviceAddress: profile.serviceAddress || business?.serviceAddress || '',
          zipCode: profile.zipCode || business?.postalCode || '',
        },
        squareStatus,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.put('/profile', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManageBilling(crm)) throw new CustomError('Owner or billing permission required', 403);
    const body = (req.body?.profile ?? req.body) as JsonObject;
    const allowed = [
      'country', 'currency', 'timezone', 'legalName', 'serviceAddress', 'zipCode',
      'cashAtSalonEnabled', 'usdcDepositEnabled',
      'plan', 'freePilotLimit', 'pilotBookingsUsed',
      'perBookingFeePKR', 'monthlyFeePKR', 'prepaidCredits',
      'perBookingFeeCents', 'monthlyFeeCents', 'prepaidCreditsCents',
      'recoveryFeePercent', 'billingStatus', 'merchantDeposit', 'pabandiCollection',
      'walletProvider', 'walletNumber', 'whatsappTemplates',
    ];
    const patch: JsonObject = {};
    for (const key of allowed) if (body[key] !== undefined) patch[key] = body[key];
    if (patch.country !== undefined || patch.currency !== undefined) {
      const region = normalizeRegion(patch.country, patch.currency);
      patch.country = region.country;
      patch.currency = region.currency;
      if (!patch.timezone) {
        patch.timezone = region.country === 'US' ? 'America/New_York' : 'Asia/Karachi';
      }
    }
    if (Object.keys(patch).length === 0) throw new CustomError('No profile fields supplied', 400);
    const profile = await updateSalonProfile(crm, patch);

    // Keep Business columns in sync for Magic Link & Square checkout resolution
    if (prisma.business?.update && (patch.country || patch.currency || patch.timezone || patch.zipCode || patch.serviceAddress)) {
      await prisma.business
        .update({
          where: { id: crm.businessId! },
          data: {
            ...(patch.country ? { country: patch.country === 'US' ? 'US' : 'Pakistan' } : {}),
            ...(patch.currency ? { currency: String(patch.currency) } : {}),
            ...(patch.timezone ? { timezone: String(patch.timezone) } : {}),
            ...(patch.zipCode !== undefined ? { postalCode: String(patch.zipCode || '') || null } : {}),
            ...(patch.serviceAddress !== undefined ? { serviceAddress: String(patch.serviceAddress || '') || null } : {}),
          },
        })
        .catch(() => null);
    }

    const squareStatus = await getSalonSquareStatus(crm.businessId!);
    res.json({ success: true, data: { profile, squareStatus } });
  } catch (e) {
    next(e);
  }
});

const US_STARTER_SERVICES = [
  { service_name: 'Haircut & Blowdry', category: 'Hair', price_pkr: 65, price_usd: 65, duration_min: 60, buffer_min: 10, deposit_rule: '$20', required_chair_room: 'Hair Station', active: true },
  { service_name: 'Hair Color / Balayage', category: 'Color', price_pkr: 160, price_usd: 160, duration_min: 120, buffer_min: 15, deposit_rule: '$50', required_chair_room: 'Color Chair', active: true },
  { service_name: 'Signature Facial', category: 'Skin', price_pkr: 95, price_usd: 95, duration_min: 60, buffer_min: 10, deposit_rule: '$25', required_chair_room: 'Facial Suite', active: true },
  { service_name: 'Gel Manicure', category: 'Nails', price_pkr: 35, price_usd: 35, duration_min: 45, buffer_min: 10, deposit_rule: '$15', required_chair_room: 'Nail Bar', active: true },
  { service_name: 'Bridal / Party Makeup', category: 'Bridal', price_pkr: 250, price_usd: 250, duration_min: 90, buffer_min: 15, deposit_rule: '$75', required_chair_room: 'Bridal Suite', active: true },
];

router.post('/services/seed-starter', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const serviceObject = await getSuiteObject(crm, 'Service Menu');
    if (!serviceObject) throw new CustomError('Salon suite is not applied', 409);
    const existing = await getRecords(crm, serviceObject.id);
    const existingNames = new Set(existing.map((r) => String(recordData(r).service_name ?? '').trim().toLowerCase()));
    const toAdd = US_STARTER_SERVICES.filter((s) => !existingNames.has(s.service_name.toLowerCase()));
    for (const item of toAdd) {
      await prisma.crmCustomRecord.create({
        data: { objectId: serviceObject.id, businessId: crm.businessId!, data: item },
      });
    }
    const services = await getRecords(crm, serviceObject.id);
    res.json({ success: true, data: { services, added: toAdd.length } });
  } catch (e) {
    next(e);
  }
});

router.get('/services', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const serviceObject = await getSuiteObject(crm, 'Service Menu');
    if (!serviceObject) throw new CustomError('Salon suite is not applied', 409);
    const records = await getRecords(crm, serviceObject.id);
    res.json({ success: true, data: { services: records } });
  } catch (e) {
    next(e);
  }
});

router.put('/services', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const serviceObject = await getSuiteObject(crm, 'Service Menu');
    if (!serviceObject) throw new CustomError('Salon suite is not applied', 409);
    const incoming = Array.isArray(req.body?.services) ? req.body.services.slice(0, 10) : [];
    if (incoming.length === 0) throw new CustomError('At least one service is required', 400);
    const records = await getRecords(crm, serviceObject.id);
    const byName = new Map(records.map((record) => { const data = (record.data ?? {}) as JsonObject; return [String(data.service_name ?? '').trim().toLowerCase(), record]; }));
    for (const item of incoming) {
      const name = String(item?.service_name ?? '').trim();
      if (!name) throw new CustomError('Service name is required', 400);
      const data: JsonObject = {
        service_name: name,
        category: String(item?.category ?? 'Hair'),
        price_pkr: Number(item?.price_pkr ?? 0),
        duration_min: Number(item?.duration_min ?? 30),
        buffer_min: Number(item?.buffer_min ?? 0),
        deposit_rule: String(item?.deposit_rule ?? 'None'),
        required_chair_room: String(item?.required_chair_room ?? ''),
        add_ons: String(item?.add_ons ?? ''),
        active: item?.active !== false,
      };
      const existing = byName.get(name.toLowerCase());
      if (existing) {
        await prisma.crmCustomRecord.update({ where: { id: existing.id }, data: { data } });
      } else {
        await prisma.crmCustomRecord.create({ data: { objectId: serviceObject.id, businessId: crm.businessId!, data } });
      }
    }
    const saved = await getRecords(crm, serviceObject.id);
    res.json({ success: true, data: { services: saved } });
  } catch (e) {
    next(e);
  }
});

router.post('/owner-claim', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManageBilling(crm)) throw new CustomError('Owner or billing permission required', 403);
    const requestedBusinessId = String(req.body?.businessId || crm.businessId || '');
    if (requestedBusinessId !== crm.businessId && !crm.isOwner) {
      throw new CustomError('You can only create a claim for your own business', 403);
    }
    const phone = req.body?.phone ? String(req.body.phone) : undefined;
    const pin = req.body?.pin ? String(req.body.pin) : undefined;
    const result = await createOwnerClaim({
      businessId: requestedBusinessId,
      createdBy: crm.userId,
      phone,
      pin,
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });
    const base = process.env.PABANDI_PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
    const link = `${base}/claim/${result.token}?biz=${encodeURIComponent(requestedBusinessId)}`;
    res.json({ success: true, data: { ...result, link, businessId: requestedBusinessId } });
  } catch (e) {
    next(e);
  }
});

router.post('/billing/topup', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManageBilling(crm)) throw new CustomError('Owner or billing permission required', 403);
    const amountPkr = Number(req.body?.amountPkr ?? 0);
    if (!Number.isFinite(amountPkr) || amountPkr <= 0) throw new CustomError('A positive top-up amount is required', 400);
    const profile = await getSalonProfile(crm);
    const requests: JsonObject[] = Array.isArray(profile.billingRequests) ? profile.billingRequests : [];
    const request: JsonObject = {
      id: `btr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      amountPkr,
      pack: String(req.body?.pack ?? `PKR ${amountPkr.toLocaleString('en-PK')}`),
      receiptFileName: String(req.body?.receiptFileName ?? ''),
      status: 'PENDING_REVIEW',
      createdAt: new Date().toISOString(),
    };
    const saved = await updateSalonProfile(crm, { billingRequests: [...requests, request] });
    const savedRequests: JsonObject[] = Array.isArray(saved.billingRequests) ? saved.billingRequests : [];
    res.json({ success: true, data: { request: savedRequests.find((item) => item.id === request.id) ?? request } });
  } catch (e) {
    next(e);
  }
});

router.post('/billing/topup/:id/confirm', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManageBilling(crm)) throw new CustomError('Owner or billing permission required', 403);
    const profile = await getSalonProfile(crm);
    const requests: JsonObject[] = Array.isArray(profile.billingRequests) ? profile.billingRequests : [];
    const request = requests.find((item) => item.id === req.params.id);
    if (!request) throw new CustomError('Top-up request not found', 404);
    if (request.status === 'CREDITED') {
      return res.json({ success: true, idempotent: true, data: { request } });
    }
    if (request.status !== 'PENDING_REVIEW') throw new CustomError('Only pending receipts can be confirmed', 409);
    const credited = { ...request, status: 'CREDITED', creditedAt: new Date().toISOString() };
    const updated = await updateSalonProfile(crm, {
      billingRequests: requests.map((item) => (item.id === request.id ? credited : item)),
      prepaidCredits: Number(profile.prepaidCredits ?? 0) + Number(request.amountPkr ?? 0),
    });
    res.json({ success: true, data: { request: credited, profile: updated } });
  } catch (e) {
    next(e);
  }
});

router.post('/appointments/:id/action', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const appointmentObject = await getSuiteObject(crm, 'Appointments');
    if (!appointmentObject) throw new CustomError('Salon suite is not applied', 409);
    const record = await prisma.crmCustomRecord.findFirst({
      where: {
        id: req.params.id,
        objectId: appointmentObject.id,
        OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }],
      },
    });
    if (!record) throw new CustomError('Appointment not found', 404);
    const action = String(req.body?.action ?? '');
    const data = (record.data ?? {}) as JsonObject;

    if (action === 'mark_arrived') {
      data.status = 'Checked In';
      data.arrival_late = Boolean(req.body?.arrival_late);
      data.audit_log = [
        ...(Array.isArray(data.audit_log) ? data.audit_log : []),
        { at: new Date().toISOString(), action: 'mark_arrived', actorUserId: crm.userId, actorRole: crm.role ?? null },
      ];
    } else if (action === 'in_chair') {
      data.status = 'In Chair';
      data.audit_log = [
        ...(Array.isArray(data.audit_log) ? data.audit_log : []),
        { at: new Date().toISOString(), action: 'in_chair', actorUserId: crm.userId, actorRole: crm.role ?? null },
      ];
    } else if (action === 'confirm_deposit') {
      if (['Cancelled', 'No-Show', 'Completed'].includes(String(data.status ?? ''))) {
        throw new CustomError('This appointment is closed and cannot confirm a deposit', 409);
      }
      if (data.deposit_status === 'CONFIRMED' && data.deposit_confirmed_at) {
        return res.json({ success: true, idempotent: true, data: { id: record.id, data: record.data } });
      }
      const previousStatus = String(data.deposit_status ?? 'NONE');
      data.deposit_status = 'CONFIRMED';
      if (data.status === 'Deposit Pending' || data.status === 'Inquiry') {
        data.status = 'Confirmed';
      }
      data.deposit_paid = true;
      data.deposit_confirmed_at = new Date().toISOString();
      data.deposit_confirmed_by = crm.userId;
      data.deposit_source = req.body?.source === 'cash' ? 'cash_at_salon' : 'merchant_transfer';
      data.slot_locked = true;
      const auditLog = Array.isArray(data.audit_log) ? data.audit_log : [];
      data.audit_log = [
        ...auditLog,
        {
          at: new Date().toISOString(),
          action: 'confirm_deposit',
          actorUserId: crm.userId,
          actorRole: crm.role ?? null,
          previousDepositStatus: previousStatus,
          nextDepositStatus: 'CONFIRMED',
          receiptRef: data.receipt_ref ?? data.ref_code ?? null,
          source: data.deposit_source,
        },
      ];
      await emitSalonTrustEvent({
        businessId: crm.businessId!,
        userId: crm.userId,
        eventType: 'SALON_DEPOSIT_CONFIRMED',
        referenceId: `salon_deposit_${record.id}`,
        amount: Number(data.deposit_amount ?? 0),
        metadata: { appointmentId: record.id, guestName: data.guest_name ?? null, service: data.service ?? null, source: data.deposit_source },
      });
    } else if (action === 'reject_deposit') {
      data.deposit_status = 'NEEDS_RETRY';
      data.deposit_paid = false;
      data.deposit_rejection_reason = String(req.body?.reason ?? 'Receipt could not be verified. Please re-upload.');
      data.audit_log = [
        ...(Array.isArray(data.audit_log) ? data.audit_log : []),
        {
          at: new Date().toISOString(),
          action: 'reject_deposit',
          actorUserId: crm.userId,
          actorRole: crm.role ?? null,
          reason: data.deposit_rejection_reason,
        },
      ];
    } else if (action === 'complete') {
      data.status = 'Completed';
      if (String(data.payment_mode ?? '') === 'Cash at Salon') {
        data.deposit_status = 'CASH_AT_SALON';
        data.deposit_paid = true;
        data.deposit_source = 'cash_at_salon';
      } else if (data.deposit_status === 'CONFIRMED') {
        data.deposit_paid = true;
        data.deposit_source = data.deposit_source ?? 'merchant_transfer';
      }
      data.slot_locked = true;
      data.audit_log = [
        ...(Array.isArray(data.audit_log) ? data.audit_log : []),
        { at: new Date().toISOString(), action: 'complete', actorUserId: crm.userId, actorRole: crm.role ?? null },
      ];
      await billingEntry(crm, record, appointmentObject);
      await emitSalonTrustEvent({
        businessId: crm.businessId!,
        userId: crm.userId,
        eventType: 'SALON_APPOINTMENT_COMPLETED',
        referenceId: `salon_complete_${record.id}`,
        amount: Number(data.deposit_amount ?? 0),
        metadata: { appointmentId: record.id, guestName: data.guest_name ?? null, service: data.service ?? null },
      });
    } else if (action === 'no_show') {
      data.status = 'No-Show';
      data.audit_log = [
        ...(Array.isArray(data.audit_log) ? data.audit_log : []),
        { at: new Date().toISOString(), action: 'no_show', actorUserId: crm.userId, actorRole: crm.role ?? null },
      ];
      await emitSalonTrustEvent({
        businessId: crm.businessId!,
        userId: crm.userId,
        eventType: 'SALON_APPOINTMENT_NO_SHOW',
        referenceId: `salon_noshow_${record.id}`,
        metadata: { appointmentId: record.id, guestName: data.guest_name ?? null, service: data.service ?? null },
      });
    } else if (action === 'cancel') {
      data.status = 'Cancelled';
      data.recovery_status = 'Open';
      const phone = String(data.guest_phone ?? '');
      const message = `Your appointment has been released. Reply to this message or check the waitlist for an opening: ${process.env.PABANDI_PUBLIC_URL ?? 'https://pabandi.com'}/contact/salon`;
      data.recovery_link = waitlistLink(phone, message);
      data.recovery_fee_percent = Number((await getSalonProfile(crm)).recoveryFeePercent ?? 10);
      data.audit_log = [
        ...(Array.isArray(data.audit_log) ? data.audit_log : []),
        { at: new Date().toISOString(), action: 'cancel', actorUserId: crm.userId, actorRole: crm.role ?? null },
      ];
      await emitSalonTrustEvent({
        businessId: crm.businessId!,
        userId: crm.userId,
        eventType: 'SALON_APPOINTMENT_CANCELLED',
        referenceId: `salon_cancel_${record.id}`,
        metadata: { appointmentId: record.id, guestName: data.guest_name ?? null, service: data.service ?? null },
      });
    } else {
      throw new CustomError('Unknown salon action', 400);
    }

    const updated = await prisma.crmCustomRecord.update({ where: { id: record.id }, data: { data } });
    res.json({ success: true, data: { id: updated.id, data: updated.data } });
  } catch (e) {
    next(e);
  }
});

router.post('/waitlist/:waitlistId/claim', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const waitlistObject = await getSuiteObject(crm, 'Waitlist');
    const appointmentObject = await getSuiteObject(crm, 'Appointments');
    if (!waitlistObject || !appointmentObject) throw new CustomError('Salon suite is not applied', 409);
    const waitlist = await prisma.crmCustomRecord.findFirst({
      where: { id: req.params.waitlistId, objectId: waitlistObject.id, OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }] },
    });
    if (!waitlist) throw new CustomError('Waitlist entry not found', 404);
    const appointmentId = String(req.body?.appointmentId ?? '');
    if (!appointmentId) throw new CustomError('Appointment ID required', 400);
    const appointment = await prisma.crmCustomRecord.findFirst({
      where: { id: appointmentId, objectId: appointmentObject.id, OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }] },
    });
    if (!appointment) throw new CustomError('Appointment not found', 404);

    const profile = await getSalonProfile(crm);
    const wd = recordData(waitlist);
    const ad = recordData(appointment);
    wd.status = 'Claimed';
    if (['Cancelled', 'No-Show'].includes(String(ad.status ?? ''))) ad.status = 'Confirmed';
    ad.recovered_by_waitlist = true;
    ad.recovery_status = 'Claimed';
    ad.recovered_amount_pkr = Number(ad.deposit_amount ?? ad.price_pkr ?? 0);
    ad.recovery_fee_percent = Number(profile.recoveryFeePercent ?? 10);
    ad.recovered_by_waitlist_at = new Date().toISOString();

    const updatedWaitlist = await prisma.crmCustomRecord.update({ where: { id: waitlist.id }, data: { data: wd } });
    const updatedAppointment = await prisma.crmCustomRecord.update({ where: { id: appointment.id }, data: { data: ad } });
    await emitSalonTrustEvent({
      businessId: crm.businessId!,
      userId: crm.userId,
      eventType: 'SALON_WAITLIST_RECOVERED',
      referenceId: `salon_waitlist_${waitlist.id}_${appointment.id}`,
      amount: Number(ad.recovered_amount_pkr ?? 0),
      metadata: { waitlistId: waitlist.id, appointmentId: appointment.id, recoveryFeePercent: ad.recovery_fee_percent },
    });
    res.json({ success: true, data: { waitlist: updatedWaitlist.data, appointment: updatedAppointment.data } });
  } catch (e) {
    next(e);
  }
});

router.post('/bridal/:id/action', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const bridalObject = await getSuiteObject(crm, 'Bridal & Events');
    if (!bridalObject) throw new CustomError('Salon suite is not applied', 409);
    const record = await prisma.crmCustomRecord.findFirst({
      where: { id: req.params.id, objectId: bridalObject.id, OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }] },
    });
    if (!record) throw new CustomError('Bridal deal not found', 404);
    const data = (record.data ?? {}) as JsonObject;
    const action = String(req.body?.action ?? '');
    if (action === 'move_stage') {
      const stage = String(req.body?.stage ?? '');
      if (!['Inquiry', 'Trial', 'Advance Deposit', 'Confirmed', 'Event Day', 'Completed'].includes(stage)) {
        throw new CustomError('Invalid bridal stage', 400);
      }
      data.pipeline_stage = stage;
    } else {
      throw new CustomError('Unknown bridal action', 400);
    }
    const updated = await prisma.crmCustomRecord.update({ where: { id: record.id }, data: { data } });
    res.json({ success: true, data: { id: updated.id, data: updated.data } });
  } catch (e) {
    next(e);
  }
});

// ============================================================================
// CHAIRS / ROOMS CRUD
// ============================================================================

router.get('/chairs', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const chairs = await prisma.salonChair.findMany({
      where: { businessId: crm.businessId! },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ success: true, data: { chairs } });
  } catch (e) {
    next(e);
  }
});

router.post('/chairs', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const name = String(req.body?.name ?? '').trim();
    if (!name) throw new CustomError('Chair or room name is required', 400);
    const type = String(req.body?.type ?? 'general').trim().toLowerCase();
    const capacity = Math.max(1, Number(req.body?.capacity ?? 1));
    const assignedStylistIds = Array.isArray(req.body?.assignedStylistIds) ? req.body.assignedStylistIds : [];
    const chair = await prisma.salonChair.create({
      data: {
        businessId: crm.businessId!,
        name,
        type,
        capacity,
        assignedStylistIds,
        active: req.body?.active !== false,
        notes: req.body?.notes ? String(req.body.notes).trim() : null,
      },
    });
    res.status(201).json({ success: true, data: { chair } });
  } catch (e) {
    next(e);
  }
});

router.put('/chairs/:id', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const existing = await prisma.salonChair.findFirst({
      where: { id: String(req.params.id), businessId: crm.businessId! },
    });
    if (!existing) throw new CustomError('Chair not found', 404);
    const chair = await prisma.salonChair.update({
      where: { id: existing.id },
      data: {
        ...(req.body?.name !== undefined ? { name: String(req.body.name).trim() } : {}),
        ...(req.body?.type !== undefined ? { type: String(req.body.type).trim().toLowerCase() } : {}),
        ...(req.body?.capacity !== undefined ? { capacity: Math.max(1, Number(req.body.capacity)) } : {}),
        ...(req.body?.assignedStylistIds !== undefined ? { assignedStylistIds: Array.isArray(req.body.assignedStylistIds) ? req.body.assignedStylistIds : [] } : {}),
        ...(req.body?.active !== undefined ? { active: Boolean(req.body.active) } : {}),
        ...(req.body?.notes !== undefined ? { notes: req.body.notes ? String(req.body.notes).trim() : null } : {}),
      },
    });
    res.json({ success: true, data: { chair } });
  } catch (e) {
    next(e);
  }
});

router.delete('/chairs/:id', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const deleted = await prisma.salonChair.deleteMany({
      where: { id: String(req.params.id), businessId: crm.businessId! },
    });
    if (deleted.count === 0) throw new CustomError('Chair not found', 404);
    res.json({ success: true, data: { deleted: true } });
  } catch (e) {
    next(e);
  }
});

// ============================================================================
// SHIFTS / WORKING HOURS CRUD
// ============================================================================

router.get('/shifts', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const where: JsonObject = { businessId: crm.businessId! };
    if (req.query.stylistId) where.stylistId = String(req.query.stylistId);
    if (req.query.chairId) where.chairId = String(req.query.chairId);
    const shifts = await prisma.salonShift.findMany({
      where,
      orderBy: [{ overrideDate: 'asc' }, { dayOfWeek: 'asc' }],
    });
    res.json({ success: true, data: { shifts } });
  } catch (e) {
    next(e);
  }
});

router.post('/shifts', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const stylistId = req.body?.stylistId ? String(req.body.stylistId) : null;
    const chairId = req.body?.chairId ? String(req.body.chairId) : null;
    const overrideDate = req.body?.overrideDate ? String(req.body.overrideDate).slice(0, 10) : null;
    const dayOfWeek =
      overrideDate ? null : req.body?.dayOfWeek !== undefined && req.body?.dayOfWeek !== null ? Number(req.body.dayOfWeek) : null;
    if (!overrideDate && (dayOfWeek === null || dayOfWeek < 0 || dayOfWeek > 6)) {
      throw new CustomError('Provide either dayOfWeek (0-6) or overrideDate (YYYY-MM-DD)', 400);
    }
    const isOff = Boolean(req.body?.isOff);
    const startTime = String(req.body?.startTime ?? '09:00');
    const endTime = String(req.body?.endTime ?? '21:00');
    if (!isOff) {
      const s = parseTimeToMinutes(startTime);
      const e = parseTimeToMinutes(endTime);
      if (s === null || e === null || e <= s) {
        throw new CustomError('Shift endTime must be after startTime (HH:MM)', 400);
      }
    }
    const breaks = Array.isArray(req.body?.breaks) ? req.body.breaks : [];

    // Upsert by (businessId, stylistId, chairId, dayOfWeek or overrideDate)
    const existing = await prisma.salonShift.findFirst({
      where: {
        businessId: crm.businessId!,
        stylistId,
        chairId,
        ...(overrideDate ? { overrideDate } : { dayOfWeek, overrideDate: null }),
      },
    });
    const shift = existing
      ? await prisma.salonShift.update({
          where: { id: existing.id },
          data: { startTime, endTime, breaks, isOff, notes: req.body?.notes ? String(req.body.notes) : null },
        })
      : await prisma.salonShift.create({
          data: {
            businessId: crm.businessId!,
            stylistId,
            chairId,
            dayOfWeek,
            overrideDate,
            startTime,
            endTime,
            breaks,
            isOff,
            notes: req.body?.notes ? String(req.body.notes) : null,
          },
        });
    res.status(existing ? 200 : 201).json({ success: true, data: { shift } });
  } catch (e) {
    next(e);
  }
});

router.put('/shifts/bulk', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const stylistId = req.body?.stylistId ? String(req.body.stylistId) : null;
    const chairId = req.body?.chairId ? String(req.body.chairId) : null;
    const days = Array.isArray(req.body?.days) ? req.body.days : [];
    if (!days.length) throw new CustomError('days array is required', 400);

    await prisma.salonShift.deleteMany({
      where: { businessId: crm.businessId!, stylistId, chairId, overrideDate: null },
    });

    const created = await Promise.all(
      days.map((d: any) =>
        prisma.salonShift.create({
          data: {
            businessId: crm.businessId!,
            stylistId,
            chairId,
            dayOfWeek: Number(d.dayOfWeek),
            overrideDate: null,
            startTime: String(d.startTime ?? '09:00'),
            endTime: String(d.endTime ?? '21:00'),
            breaks: Array.isArray(d.breaks) ? d.breaks : [],
            isOff: Boolean(d.isOff),
            notes: d.notes ? String(d.notes) : null,
          },
        }),
      ),
    );
    res.json({ success: true, data: { shifts: created } });
  } catch (e) {
    next(e);
  }
});

router.delete('/shifts/:id', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const deleted = await prisma.salonShift.deleteMany({
      where: { id: String(req.params.id), businessId: crm.businessId! },
    });
    if (deleted.count === 0) throw new CustomError('Shift not found', 404);
    res.json({ success: true, data: { deleted: true } });
  } catch (e) {
    next(e);
  }
});

// ============================================================================
// TIME OFF / BLOCKED TIME CRUD
// ============================================================================

router.get('/time-off', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const where: JsonObject = { businessId: crm.businessId!, active: true };
    if (req.query.stylistId) where.stylistId = String(req.query.stylistId);
    if (req.query.chairId) where.chairId = String(req.query.chairId);
    const timeOff = await prisma.salonTimeOff.findMany({
      where,
      orderBy: { startAt: 'asc' },
    });
    res.json({ success: true, data: { timeOff } });
  } catch (e) {
    next(e);
  }
});

router.post('/time-off', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const startAt = new Date(String(req.body?.startAt ?? ''));
    const endAt = new Date(String(req.body?.endAt ?? ''));
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new CustomError('Valid startAt and endAt (endAt after startAt) are required', 400);
    }
    const recurrence = ['none', 'daily', 'weekly'].includes(String(req.body?.recurrence ?? 'none').toLowerCase())
      ? String(req.body?.recurrence ?? 'none').toLowerCase()
      : 'none';
    const entry = await prisma.salonTimeOff.create({
      data: {
        businessId: crm.businessId!,
        stylistId: req.body?.stylistId ? String(req.body.stylistId) : null,
        chairId: req.body?.chairId ? String(req.body.chairId) : null,
        startAt,
        endAt,
        reason: req.body?.reason ? String(req.body.reason).trim() : 'Blocked time',
        recurrence,
        active: true,
      },
    });
    res.status(201).json({ success: true, data: { timeOff: entry } });
  } catch (e) {
    next(e);
  }
});

router.put('/time-off/:id', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const existing = await prisma.salonTimeOff.findFirst({
      where: { id: String(req.params.id), businessId: crm.businessId! },
    });
    if (!existing) throw new CustomError('Time off entry not found', 404);
    const startAt = req.body?.startAt ? new Date(String(req.body.startAt)) : existing.startAt;
    const endAt = req.body?.endAt ? new Date(String(req.body.endAt)) : existing.endAt;
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new CustomError('Valid startAt and endAt are required', 400);
    }
    const updated = await prisma.salonTimeOff.update({
      where: { id: existing.id },
      data: {
        stylistId: req.body?.stylistId !== undefined ? (req.body.stylistId ? String(req.body.stylistId) : null) : existing.stylistId,
        chairId: req.body?.chairId !== undefined ? (req.body.chairId ? String(req.body.chairId) : null) : existing.chairId,
        startAt,
        endAt,
        reason: req.body?.reason !== undefined ? String(req.body.reason).trim() : existing.reason,
        recurrence: req.body?.recurrence !== undefined ? String(req.body.recurrence).toLowerCase() : existing.recurrence,
        active: req.body?.active !== undefined ? Boolean(req.body.active) : existing.active,
      },
    });
    res.json({ success: true, data: { timeOff: updated } });
  } catch (e) {
    next(e);
  }
});

router.delete('/time-off/:id', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const deleted = await prisma.salonTimeOff.deleteMany({
      where: { id: String(req.params.id), businessId: crm.businessId! },
    });
    if (deleted.count === 0) throw new CustomError('Time off entry not found', 404);
    res.json({ success: true, data: { deleted: true } });
  } catch (e) {
    next(e);
  }
});

// ============================================================================
// AVAILABILITY ENGINE & CONFLICT-CHECKED APPOINTMENT SCHEDULING
// ============================================================================

router.get('/availability', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    const dateKey = String(req.query.date ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
    const durationMin = Math.max(15, Number(req.query.durationMin ?? 60));
    const bufferMin = Math.max(0, Number(req.query.bufferMin ?? 0));
    const stylistId = req.query.stylistId ? String(req.query.stylistId) : null;
    const stylistName = req.query.stylist ? String(req.query.stylist) : null;
    const chairId = req.query.chairId ? String(req.query.chairId) : null;
    const chairName = req.query.chair ? String(req.query.chair) : null;

    const [{ shifts, timeOffs }, appointmentObject] = await Promise.all([
      loadSchedulingContext(crm.businessId!),
      getSuiteObject(crm, 'Appointments'),
    ]);
    const appointments = appointmentObject ? await getRecords(crm, appointmentObject.id) : [];

    const slots = computeAvailableSlots({
      dateKey,
      durationMin,
      bufferMin,
      stylistId,
      stylistName,
      chairId,
      chairName,
      shifts,
      timeOffs,
      appointments,
    });
    res.json({ success: true, data: { date: dateKey, durationMin, bufferMin, slots } });
  } catch (e) {
    next(e);
  }
});

router.post('/appointments', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const appointmentObject = await getSuiteObject(crm, 'Appointments');
    if (!appointmentObject) throw new CustomError('Salon suite is not applied', 409);

    const body = (req.body ?? {}) as JsonObject;
    const guestName = String(body.guest_name ?? '').trim();
    const serviceName = String(body.service ?? '').trim();
    if (!guestName || !serviceName) {
      throw new CustomError('Guest name and service are required', 400);
    }

    const dateKey = String(body.start_at ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
    const startTime = String(body.start_time ?? '10:00');
    const startMin = parseTimeToMinutes(startTime);
    if (startMin === null) throw new CustomError('Valid start_time (HH:MM) is required', 400);

    // Look up service duration & buffer if available
    let durationMin = Number(body.duration_min ?? 0);
    let bufferMin = Number(body.buffer_min ?? 0);
    if (!durationMin) {
      const serviceObj = await getSuiteObject(crm, 'Service Menu');
      const services = serviceObj ? await getRecords(crm, serviceObj.id) : [];
      const matched = services.find(
        (s) => String(recordData(s).service_name ?? '').trim().toLowerCase() === serviceName.toLowerCase(),
      );
      if (matched) {
        durationMin = Number(recordData(matched).duration_min ?? 60);
        bufferMin = Number(recordData(matched).buffer_min ?? 0);
      } else {
        durationMin = 60;
      }
    }

    const endTime =
      body.end_time && parseTimeToMinutes(body.end_time) !== null && parseTimeToMinutes(body.end_time)! > startMin
        ? String(body.end_time)
        : minutesToTime(startMin + durationMin);

    const stylistId = body.stylist_id ? String(body.stylist_id) : null;
    const stylistName = body.stylist ? String(body.stylist).trim() : null;
    const chairId = body.chair_id ? String(body.chair_id) : null;
    const chairName = body.chair ? String(body.chair).trim() : null;

    if (!body.force) {
      const [{ shifts, timeOffs }, existingAppointments] = await Promise.all([
        loadSchedulingContext(crm.businessId!),
        getRecords(crm, appointmentObject.id),
      ]);
      const check = checkSchedulingConflicts({
        dateKey,
        startTime,
        endTime,
        bufferMin,
        stylistId,
        stylistName,
        chairId,
        chairName,
        shifts,
        timeOffs,
        appointments: existingAppointments,
      });
      if (!check.ok) {
        return res.status(409).json({
          success: false,
          code: check.conflicts[0]?.code ?? 'SCHEDULING_CONFLICT',
          error: check.conflicts[0]?.message ?? 'Requested slot is not available',
          conflicts: check.conflicts,
        });
      }
    }

    const depositMode = String(body.deposit_mode ?? (body.payment_mode === 'Cash at Salon' ? 'Cash at Salon' : 'Online Protected Deposit'));
    const isCash = depositMode === 'Cash at Salon';
    const data: JsonObject = {
      ...body,
      guest_name: guestName,
      guest_phone: String(body.guest_phone ?? '').trim(),
      service: serviceName,
      stylist: stylistName ?? '',
      stylist_id: stylistId ?? '',
      chair: chairName ?? '',
      chair_id: chairId ?? '',
      start_at: dateKey,
      end_at: String(body.end_at || dateKey).slice(0, 10),
      start_time: startTime,
      end_time: endTime,
      buffer_min: bufferMin,
      status: body.status || (isCash ? 'Confirmed' : 'Deposit Pending'),
      deposit_mode: depositMode,
      deposit_status: body.deposit_status || (isCash ? 'CASH_AT_SALON' : 'DEPOSIT_PENDING'),
      payment_mode: body.payment_mode || (isCash ? 'Cash at Salon' : 'Raast'),
      deposit_amount: isCash ? 0 : Number(body.deposit_amount ?? 0),
      deposit_paid: false,
      ref_code: body.ref_code || `SL${Date.now().toString(36).toUpperCase()}`,
      recovery_status: 'Not applicable',
      audit_log: [
        {
          at: new Date().toISOString(),
          action: 'created',
          actorUserId: crm.userId,
          actorRole: crm.role ?? null,
          dateKey,
          startTime,
          endTime,
        },
      ],
    };

    const created = await prisma.crmCustomRecord.create({
      data: { objectId: appointmentObject.id, businessId: crm.businessId!, data },
    });
    res.status(201).json({ success: true, data: { id: created.id, data: created.data } });
  } catch (e) {
    next(e);
  }
});

router.put('/appointments/:id', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const appointmentObject = await getSuiteObject(crm, 'Appointments');
    if (!appointmentObject) throw new CustomError('Salon suite is not applied', 409);

    const existing = await prisma.crmCustomRecord.findFirst({
      where: {
        id: String(req.params.id),
        objectId: appointmentObject.id,
        OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }],
      },
    });
    if (!existing) throw new CustomError('Appointment not found', 404);

    const prev = recordData(existing);
    const body = (req.body ?? {}) as JsonObject;
    const dateKey = String(body.start_at ?? prev.start_at ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
    const startTime = String(body.start_time ?? prev.start_time ?? '10:00');
    const startMin = parseTimeToMinutes(startTime);
    if (startMin === null) throw new CustomError('Valid start_time (HH:MM) is required', 400);
    const endTime = String(body.end_time ?? prev.end_time ?? minutesToTime(startMin + 60));
    const bufferMin = Number(body.buffer_min ?? prev.buffer_min ?? 0);
    const stylistId = body.stylist_id !== undefined ? (body.stylist_id ? String(body.stylist_id) : null) : (prev.stylist_id || null);
    const stylistName = body.stylist !== undefined ? String(body.stylist).trim() : String(prev.stylist ?? '');
    const chairId = body.chair_id !== undefined ? (body.chair_id ? String(body.chair_id) : null) : (prev.chair_id || null);
    const chairName = body.chair !== undefined ? String(body.chair).trim() : String(prev.chair ?? '');

    if (!body.force) {
      const [{ shifts, timeOffs }, allAppointments] = await Promise.all([
        loadSchedulingContext(crm.businessId!),
        getRecords(crm, appointmentObject.id),
      ]);
      const check = checkSchedulingConflicts({
        dateKey,
        startTime,
        endTime,
        bufferMin,
        stylistId,
        stylistName,
        chairId,
        chairName,
        excludeAppointmentId: existing.id,
        shifts,
        timeOffs,
        appointments: allAppointments,
      });
      if (!check.ok) {
        return res.status(409).json({
          success: false,
          code: check.conflicts[0]?.code ?? 'SCHEDULING_CONFLICT',
          error: check.conflicts[0]?.message ?? 'Requested slot is not available',
          conflicts: check.conflicts,
        });
      }
    }

    const nextData: JsonObject = {
      ...prev,
      ...body,
      start_at: dateKey,
      end_at: String(body.end_at ?? dateKey).slice(0, 10),
      start_time: startTime,
      end_time: endTime,
      stylist: stylistName,
      stylist_id: stylistId ?? '',
      chair: chairName,
      chair_id: chairId ?? '',
      audit_log: [
        ...(Array.isArray(prev.audit_log) ? prev.audit_log : []),
        {
          at: new Date().toISOString(),
          action: 'rescheduled',
          actorUserId: crm.userId,
          actorRole: crm.role ?? null,
          from: `${prev.start_at ?? ''} ${prev.start_time ?? ''}`.trim(),
          to: `${dateKey} ${startTime}-${endTime}`,
        },
      ],
    };

    const updated = await prisma.crmCustomRecord.update({
      where: { id: existing.id },
      data: { data: nextData },
    });
    res.json({ success: true, data: { id: updated.id, data: updated.data } });
  } catch (e) {
    next(e);
  }
});

// ============================================================================
// TEAM MEMBER CLAIM / PIN GENERATOR
// ============================================================================

router.post('/team/:id/claim', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) throw new CustomError('Owner or coordinator permission required', 403);
    const stylistObj = await getSuiteObject(crm, 'Stylists & Chairs');
    if (!stylistObj) throw new CustomError('Salon suite is not applied', 409);
    const member = await prisma.crmCustomRecord.findFirst({
      where: {
        id: String(req.params.id),
        objectId: stylistObj.id,
        OR: [{ businessId: crm.businessId! }, { serviceBusinessId: crm.businessId! }],
      },
    });
    if (!member) throw new CustomError('Team member not found', 404);
    const memberData = recordData(member);
    const result = await createOwnerClaim({
      businessId: crm.businessId!,
      createdBy: crm.userId,
      phone: req.body?.phone ? String(req.body.phone) : memberData.phone ? String(memberData.phone) : undefined,
      pin: req.body?.pin ? String(req.body.pin) : undefined,
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });
    const base = process.env.PABANDI_PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
    const link = `${base}/claim/${result.token}?biz=${encodeURIComponent(crm.businessId!)}&member=${encodeURIComponent(member.id)}`;
    await prisma.crmCustomRecord.update({
      where: { id: member.id },
      data: { data: { ...memberData, claim_link: link } },
    });
    res.json({ success: true, data: { ...result, link, memberId: member.id } });
  } catch (e) {
    next(e);
  }
});

// ============================================================================
// SALON TRUST PASSPORT (OFF-CHAIN, CRYPTO-FREE SUMMARY FOR MONEY / ADVANCED)
// ============================================================================

router.get('/trust-passport', async (req: AuthRequest, res, next) => {
  try {
    const crm = requireCrmContext(req);
    if (!canManage(crm)) {
      throw new CustomError('Owner or coordinator permission required to view financial trust settings', 403);
    }

    const business = await prisma.business.findUnique({
      where: { id: crm.businessId! },
      select: {
        id: true,
        name: true,
        slug: true,
        ownerId: true,
        trustScore: true,
        reliabilityScore: true,
        isVerified: true,
        createdAt: true,
      },
    });

    const verifiedEvidence = prisma.verificationEvidence?.findFirst
      ? await prisma.verificationEvidence
          .findFirst({
            where: { holderId: crm.businessId!, status: 'VERIFIED' },
            select: { id: true, status: true },
          })
          .catch(() => null)
      : null;
    const verificationStatus = verifiedEvidence ? 'VERIFIED' : business?.isVerified ? 'VERIFIED' : 'UNVERIFIED';

    const ownerId = business?.ownerId || crm.userId;
    let passport = await prisma.trustPassport.findUnique({
      where: { userId: ownerId },
      select: {
        id: true,
        handle: true,
        displayName: true,
        visibility: true,
        category: true,
        bio: true,
        createdAt: true,
      },
    });

    if (!passport && prisma.trustPassport?.create) {
      const slugBase = (business?.slug || business?.name || `salon-${crm.businessId!.slice(-6)}`)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32) || `salon-${crm.businessId!.slice(-6)}`;
      try {
        passport = await prisma.trustPassport.create({
          data: {
            userId: ownerId,
            handle: `${slugBase}-${ownerId.slice(-4)}`,
            displayName: business?.name || 'Salon Workspace',
            category: 'SALON_BEAUTY',
            visibility: 'PUBLIC',
          },
          select: {
            id: true,
            handle: true,
            displayName: true,
            visibility: true,
            category: true,
            bio: true,
            createdAt: true,
          },
        });
      } catch {
        passport = await prisma.trustPassport.findUnique({
          where: { userId: ownerId },
          select: { id: true, handle: true, displayName: true, visibility: true, category: true, bio: true, createdAt: true },
        });
      }
    }

    const appointmentObject = await getSuiteObject(crm, 'Appointments');
    const appointments = appointmentObject ? await getRecords(crm, appointmentObject.id) : [];

    const confirmedDeposits = appointments.filter((r) => {
      const d = recordData(r);
      return d.deposit_status === 'CONFIRMED' || d.deposit_status === 'Paid' || d.deposit_paid === true;
    });
    const completedAppointments = appointments.filter((r) => String(recordData(r).status ?? '') === 'Completed');
    const noShows = appointments.filter((r) => String(recordData(r).status ?? '') === 'No-Show');
    const recoveredSlots = appointments.filter((r) => Boolean(recordData(r).recovered_by_waitlist));

    // Protected deposit streak: consecutive recent non-cancelled appointments with confirmed/paid deposit
    let streak = 0;
    for (const r of appointments) {
      const d = recordData(r);
      if (['Cancelled'].includes(String(d.status ?? ''))) continue;
      if (d.deposit_status === 'CONFIRMED' || d.deposit_status === 'Paid' || d.deposit_paid === true) {
        streak += 1;
      } else {
        break;
      }
    }

    const recentEvents = prisma.trustEvent?.findMany
      ? await prisma.trustEvent
          .findMany({
            where: passport?.id ? { passportId: passport.id } : { eventType: { startsWith: 'SALON_' } },
            orderBy: { createdAt: 'desc' },
            take: 15,
          })
          .catch(() => [])
      : [];

    const score = Number(business?.trustScore ?? 70);
    const base = process.env.PABANDI_PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
    const publicVerifyUrl = passport?.handle ? `${base}/passport/${encodeURIComponent(passport.handle)}` : `${base}/trust/passports`;

    res.json({
      success: true,
      data: {
        business: {
          id: business?.id ?? crm.businessId,
          name: business?.name ?? 'Salon Workspace',
          verificationStatus,
          trustScore: score,
          reliabilityScore: Number(business?.reliabilityScore ?? 50),
          trustBand: trustBandForScore(score),
        },
        passport,
        metrics: {
          protectedDepositsConfirmed: confirmedDeposits.length,
          protectedDepositStreak: streak,
          completedAppointments: completedAppointments.length,
          noShows: noShows.length,
          recoveredSlots: recoveredSlots.length,
        },
        recentEvents: recentEvents.map((ev: any) => ({
          id: ev.id,
          eventType: ev.eventType,
          amount: ev.amount,
          metadata: ev.metadata,
          createdAt: ev.createdAt,
        })),
        publicVerifyUrl,
        custodyNotice: 'Pabandi never holds or fronts PKR. Deposits go directly to the salon merchant account.',
      },
    });
  } catch (e) {
    next(e);
  }
});

export default router;