import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../utils/database';
import { authenticate, optionalAuthenticate, AuthRequest } from '../middleware/auth.middleware';
import { logger } from '../utils/logger';
import { formatBusinessDiscoveryItem } from '../utils/businessDiscovery';
import { assessBookingRisk, quoteBookingRiskAndDeposit } from '../services/bookingRisk.service';
import { resolveRequiredDeposit } from '../services/bookingDepositPolicy.service';
import {

  cancelWorkOrderForBooking,

  auditWorkOrderCreation,
  buildWorkOrderDraft,
  createWorkOrderForBooking,

} from '../services/bookingWorkOrder.service';
import {
  advanceBookingEscrow,
  bookingEscrowReference,
  ensureBookingEscrow,
  forfeitBookingDeposit,
  refundBookingDeposit,
} from '../services/booking-escrow.service';

const router = Router();

// Zod schema for booking creation
const CreateBookingSchema = z.object({
  businessId: z.string().min(1, 'businessId is required'),
  slotStart: z.string().datetime().optional(),
  slotEnd: z.string().datetime().optional(),
  reservationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reservationTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  durationMinutes: z.number().int().positive().max(480).optional(),
  serviceType: z.string().max(100).optional(),
  serviceId: z.string().optional(),
  serviceName: z.string().max(100).optional(),
  serviceValue: z.number().nonnegative().optional(),
  numberOfGuests: z.number().int().positive().max(50).optional(),
  customerName: z.string().max(200).optional(),
  customerEmail: z.string().email().optional(),
  customerPhone: z.string().max(50).optional(),
  clientAddress: z.string().max(500).optional(),
  serviceAddress: z.string().max(500).optional(),
  specialRequests: z.string().max(2000).optional(),
  projectDescription: z.string().max(5000).optional(),
  paymentMethod: z.string().max(50).optional(),
  dryRun: z.boolean().optional(),
}).refine(
  (data) => data.slotStart || (data.reservationDate && data.reservationTime),
  { message: 'Either slotStart or reservationDate+reservationTime is required' }
);

const OSM_CATEGORY_MAP: Record<string, string> = {
  restaurant: 'RESTAURANT',
  cafe: 'RESTAURANT',
  fast_food: 'RESTAURANT',
  bar: 'RESTAURANT',
  hairdresser: 'SALON',
  beauty: 'SALON',
  clinic: 'CLINIC',
  hospital: 'CLINIC',
  doctor: 'CLINIC',
  dentist: 'CLINIC',
  spa: 'SPA',
  massage: 'SPA',
  gym: 'FITNESS_CENTER',
  fitness_centre: 'FITNESS_CENTER',
};

// GET /api/v1/booking/businesses - List businesses for BookingOS Discovery with cursor pagination
router.get('/businesses', async (req: Request, res: Response) => {
  try {
    const { cursor, limit, city, category, query, search, location } = req.query;

    const limitNum = Math.min(Math.max(parseInt(String(limit || '20'), 10) || 20, 1), 100);

    const where: any = {
      isActive: true,
    };

    const searchText = (query || search) as string | undefined;
    if (searchText && typeof searchText === 'string' && searchText.trim()) {
      const q = searchText.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
        { address: { contains: q, mode: 'insensitive' } },
      ];
    }

    const cityText = (city || location) as string | undefined;
    if (cityText && typeof cityText === 'string' && cityText.trim()) {
      const loc = cityText.trim();
      const locConditions = [
        { city: { contains: loc, mode: 'insensitive' } },
        { state: { contains: loc, mode: 'insensitive' } },
        { address: { contains: loc, mode: 'insensitive' } },
      ];
      if (Array.isArray(where.OR)) {
        where.AND = [
          { OR: where.OR },
          { OR: locConditions },
        ];
        delete where.OR;
      } else {
        where.OR = locConditions;
      }
    }

    if (category && typeof category === 'string' && category.toUpperCase() !== 'ALL') {
      where.category = category.toUpperCase();
    }

    const findArgs: any = {
      where,
      include: {
        owner: {
          select: { firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { id: 'asc' },
      take: limitNum + 1,
    };

    if (cursor && typeof cursor === 'string' && cursor.trim()) {
      findArgs.cursor = { id: cursor.trim() };
      findArgs.skip = 1;
    }

    const dbBusinesses = await prisma.business.findMany(findArgs);

    let nextCursor: string | null = null;
    if (dbBusinesses.length > limitNum) {
      dbBusinesses.pop();
      nextCursor = dbBusinesses[dbBusinesses.length - 1]?.id || null;
    }

    const items = dbBusinesses.map(formatBusinessDiscoveryItem);

    return res.json({
      items,
      nextCursor,
      success: true,
      count: items.length,
      data: items,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] businesses error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

const DEFAULT_SLOT_TIMES = [
  '11:00',
  '11:30',
  '12:00',
  '12:30',
  '13:00',
  '13:30',
  '18:00',
  '18:30',
  '19:00',
  '19:30',
  '20:00',
  '20:30',
  '21:00',
];

function addMinutesToTime(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  const total = h * 60 + m + minutes;
  const endH = Math.floor(total / 60) % 24;
  const endM = total % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

// GET /api/v1/booking/my-bookings - Authenticated user's bookings
router.get('/my-bookings', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const email = req.user.email?.trim().toLowerCase();
    const matchingClients = email
      ? await prisma.crmClient.findMany({
          where: { email: { equals: email, mode: 'insensitive' } },
          select: { id: true },
        })
      : [];
    const clientIds = matchingClients.map((c) => c.id);

    const bookings = await prisma.booking.findMany({
      where:
        clientIds.length > 0
          ? { clientId: { in: clientIds } }
          : { id: { in: [] } },
      include: {
        business: {
          select: {
            id: true,
            name: true,
            slug: true,
            city: true,
            address: true,
            category: true,
            logoUrl: true,
          },
        },
      },
      orderBy: { slotStart: 'desc' },
      take: 100,
    });

    // The authoritative settlement state lives in UniversalEscrow, not on the
    // booking row. Join it here so the customer timeline cannot disagree with
    // what the escrow service actually did.
    const escrows = await prisma.universalEscrow.findMany({
      where: { referenceId: { in: bookings.map((b) => `booking:${b.id}`) } },
      select: {
        referenceId: true, status: true, rail: true, txHash: true,
        receiptRef: true, settledAt: true, metadata: true,
      },
    });
    const byReference = new Map(escrows.map((escrow) => [escrow.referenceId, escrow]));

    return res.json({
      success: true,
      data: bookings.map((booking) => {
        const escrow = byReference.get(`booking:${booking.id}`);
        return {
          ...booking,
          escrow: escrow
            ? {
                status: escrow.status,
                rail: escrow.rail,
                txHash: escrow.txHash,
                receiptRef: escrow.receiptRef,
                settledAt: escrow.settledAt,
                evidence: (escrow.metadata as any)?.evidence ?? null,
              }
            : null,
        };
      }),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] my-bookings error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// ── Business-owner booking management (/bookings/public/...) ────────────────

async function resolveOwnedBusinessId(
  req: AuthRequest,
  requestedId?: string
): Promise<string | null> {
  const userId = req.user?.id;
  if (!userId) return null;

  const cleanRequested =
    requestedId && !['me', 'null', 'undefined'].includes(requestedId.trim().toLowerCase())
      ? requestedId.trim()
      : undefined;

  if (req.user?.role === 'ADMIN' && cleanRequested) {
    return cleanRequested;
  }

  const owned = await prisma.business.findFirst({
    where: cleanRequested
      ? { id: cleanRequested, ownerId: userId }
      : { ownerId: userId },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return owned?.id ?? null;
}

async function findAuthorizedBooking(req: AuthRequest, bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { business: { select: { id: true, ownerId: true } } },
  });
  if (!booking) return { error: 404 as const, message: 'Booking not found', booking: null };
  const isAdmin = req.user?.role === 'ADMIN';
  const isOwner = Boolean(req.user?.id && booking.business?.ownerId === req.user.id);
  if (!isAdmin && !isOwner) {
    return { error: 403 as const, message: 'Not authorized to manage this booking', booking: null };
  }
  return { error: null, message: null, booking };
}

// GET /api/v1/bookings/public/business/:businessId - List bookings for business owner
router.get('/public/business/:businessId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const businessId = await resolveOwnedBusinessId(req, req.params.businessId);
    if (!businessId) {
      return res.status(403).json({ success: false, error: 'No business found for this account' });
    }

    const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20));

    const where: any = { businessId };
    if (status && status !== 'all') {
      where.status = status;
    }

    const [bookings, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        include: {
          client: { select: { id: true, name: true, email: true, phone: true } },
        },
        orderBy: { slotStart: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.booking.count({ where }),
    ]);

    return res.json({
      success: true,
      data: bookings,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] business list error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/v1/bookings/public/:id/confirm
router.post('/public/:id/confirm', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const check = await findAuthorizedBooking(req, req.params.id);
    if (check.error || !check.booking) {
      return res.status(check.error || 404).json({ success: false, error: check.message });
    }
    const updated = await prisma.booking.update({
      where: { id: check.booking.id },
      data: { status: 'confirmed' },
    });
    return res.json({ success: true, data: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] confirm error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/v1/bookings/public/:id/cancel
router.post('/public/:id/cancel', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const check = await findAuthorizedBooking(req, req.params.id);
    if (check.error || !check.booking) {
      return res.status(check.error || 404).json({ success: false, error: check.message });
    }
    const updated = await prisma.booking.update({
      where: { id: check.booking.id },
      data: { status: 'cancelled' },
    });
    await refundBookingDeposit(check.booking.id, 'Cancelled by business').catch(() => {});
    // A cancelled booking should not stay live in the coordinator.
    await cancelWorkOrderForBooking(check.booking.id).catch((err: unknown) => {
      logger.error('[Booking] work order cancellation failed:', err);
    });
    await prisma.bookingRisk
      .updateMany({
        where: { bookingId: check.booking.id },
        data: { outcome: 'cancelled', outcomeAt: new Date() },
      })
      .catch(() => {});
    return res.json({ success: true, data: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] cancel error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/v1/bookings/public/:id/attend
router.post('/public/:id/attend', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const check = await findAuthorizedBooking(req, req.params.id);
    if (check.error || !check.booking) {
      return res.status(check.error || 404).json({ success: false, error: check.message });
    }
    const now = new Date();
    const updated = await prisma.booking.update({
      where: { id: check.booking.id },
      data: { status: 'attended', completedAt: now, escrowStatus: 'released' },
    });

    await advanceBookingEscrow(check.booking.id, 'conditions_met', {
      source: 'owner-checkin',
      reason: 'Client checked in by business owner',
    }).catch(() => {});
    await advanceBookingEscrow(check.booking.id, 'released', {
      source: 'owner-checkin',
      reason: 'Appointment attended — deposit released',
    }).catch(() => {});

    if (check.booking.clientId) {
      await prisma.crmClient
        .update({
          where: { id: check.booking.clientId },
          data: { totalJobs: { increment: 1 }, lastJobAt: now },
        })
        .catch(() => {});
    }
    await prisma.bookingRisk
      .updateMany({
        where: { bookingId: check.booking.id },
        data: { outcome: 'attended', outcomeAt: now },
      })
      .catch(() => {});

    return res.json({ success: true, data: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] attend error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/v1/bookings/public/:id/no-show
router.post('/public/:id/no-show', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const check = await findAuthorizedBooking(req, req.params.id);
    if (check.error || !check.booking) {
      return res.status(check.error || 404).json({ success: false, error: check.message });
    }
    const now = new Date();
    const updated = await prisma.booking.update({
      where: { id: check.booking.id },
      data: { status: 'no_show', escrowStatus: 'released' },
    });
    await forfeitBookingDeposit(check.booking.id, 'Marked as no-show by business').catch(() => {});
    await prisma.bookingRisk
      .updateMany({
        where: { bookingId: check.booking.id },
        data: { outcome: 'no_show', outcomeAt: now },
      })
      .catch(() => {});
    return res.json({ success: true, data: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] no-show error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// GET /api/v1/booking/:businessId/slots - Real slot availability for a business
router.get('/:businessId/slots', async (req: Request, res: Response) => {
  try {
    const { businessId } = req.params;
    const dateParam = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const startDateParam = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDateParam = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';

    const business = await prisma.business.findFirst({
      where: { OR: [{ id: businessId }, { slug: businessId }] },
      select: { id: true, maxConcurrentBookings: true },
    });

    if (!business) {
      return res.status(404).json({ success: false, error: 'Business not found' });
    }

    const dates: string[] = [];
    if (dateParam) {
      dates.push(dateParam);
    } else if (startDateParam) {
      const start = new Date(`${startDateParam}T00:00:00Z`);
      const end = endDateParam ? new Date(`${endDateParam}T00:00:00Z`) : new Date(start.getTime() + 6 * 86400000);
      const cur = new Date(start);
      while (cur <= end && dates.length < 14) {
        dates.push(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    } else {
      dates.push(new Date().toISOString().slice(0, 10));
    }

    const rangeStart = new Date(`${dates[0]}T00:00:00Z`);
    const rangeEnd = new Date(`${dates[dates.length - 1]}T23:59:59Z`);

    const existing = await prisma.booking.findMany({
      where: {
        businessId: business.id,
        slotStart: { gte: rangeStart, lte: rangeEnd },
        status: { in: ['pending', 'confirmed'] },
      },
      select: { slotStart: true },
    });

    const bookedCounts = new Map<string, number>();
    for (const row of existing) {
      const iso = row.slotStart.toISOString();
      const key = `${iso.slice(0, 10)}T${iso.slice(11, 16)}`;
      bookedCounts.set(key, (bookedCounts.get(key) || 0) + 1);
    }

    const capacity = Math.max(1, business.maxConcurrentBookings || 1);
    const slots = dates.flatMap((d) =>
      DEFAULT_SLOT_TIMES.map((time) => {
        const used = bookedCounts.get(`${d}T${time}`) || 0;
        const remainingCapacity = Math.max(0, capacity - used);
        return {
          date: d,
          time,
          startTime: time,
          endTime: addMinutesToTime(time, 60),
          available: remainingCapacity > 0,
          remainingCapacity,
        };
      })
    );

    return res.json({ success: true, data: slots, slots });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] slots error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/v1/booking/risk-quote - Pre-checkout DRPE Trust Score & deposit evaluation
router.post('/risk-quote', optionalAuthenticate, async (req: AuthRequest, res: Response) => {
  try {
    const {
      businessId,
      serviceType,
      serviceValue,
      slotStart: rawSlotStart,
      reservationDate,
      reservationTime,
      customerEmail,
    } = req.body ?? {};

    if (!businessId) {
      return res.status(400).json({ success: false, error: 'businessId is required' });
    }

    let slotStartDate = new Date();
    if (rawSlotStart) {
      const parsed = new Date(rawSlotStart);
      if (!Number.isNaN(parsed.getTime())) slotStartDate = parsed;
    } else if (reservationDate && reservationTime) {
      const parsed = new Date(`${reservationDate}T${reservationTime}:00Z`);
      if (!Number.isNaN(parsed.getTime())) slotStartDate = parsed;
    }

    // Resolve client's Trust Score (defaults to 70 for brand new clients)
    let resolvedTrustScore: number = 70;
    if (req.user?.id) {
      const userRecord = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { trustScore: true },
      });
      if (typeof userRecord?.trustScore === 'number') {
        resolvedTrustScore = userRecord.trustScore;
      }
    } else if (typeof customerEmail === 'string' && customerEmail.trim()) {
      const userRecord = await prisma.user.findUnique({
        where: { email: customerEmail.trim().toLowerCase() },
        select: { trustScore: true },
      });
      if (typeof userRecord?.trustScore === 'number') {
        resolvedTrustScore = userRecord.trustScore;
      }
    }

    const numericServiceValue = Number.isFinite(Number(serviceValue))
      ? Math.max(0, Number(serviceValue))
      : 0;

    const { prediction, drpe } = await quoteBookingRiskAndDeposit({
      businessId: String(businessId),
      slotStart: slotStartDate,
      serviceType: typeof serviceType === 'string' && serviceType.trim() ? serviceType.trim() : 'Booking',
      serviceValue: numericServiceValue,
      trustScore: resolvedTrustScore,
    });

    return res.json({
      success: true,
      data: {
        ...drpe,
        riskScore: prediction.riskScore,
        riskBand: prediction.band,
        policy: prediction.policy,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] risk-quote error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/v1/booking - Create a booking + escrow (supports authenticated & guest bookings)
router.post('/', optionalAuthenticate, async (req: AuthRequest, res: Response) => {
  try {
    // Validate request body with Zod
    const parseResult = CreateBookingSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: parseResult.error.flatten().fieldErrors,
      });
    }

    const {
      businessId,
      slotStart: rawSlotStart,
      slotEnd: rawSlotEnd,
      reservationDate,
      reservationTime,
      durationMinutes,
      serviceType,
      serviceId,
      serviceName,
      serviceValue,
      numberOfGuests,
      // `depositAmount` is deliberately not read: the server derives the
      // deposit from the DRPE policy and the catalog price.
      customerName,
      customerEmail,
      customerPhone,
      clientAddress,
      serviceAddress,
      specialRequests,
      projectDescription,
      paymentMethod,
      dryRun,
    } = parseResult.data;

    // Dry-run mode: validate everything but don't persist
    if (dryRun) {
      return res.json({
        success: true,
        dryRun: true,
        message: 'Dry run completed - no booking created',
        data: {
          wouldCreateBooking: true,
          businessId,
          slotStart: rawSlotStart,
          slotEnd: rawSlotEnd,
          serviceType,
          depositAmount: 0, // Would be calculated
        },
      });
    }

    // Resolve business by id or slug
    const business = await prisma.business.findFirst({
      where: { OR: [{ id: String(businessId) }, { slug: String(businessId) }] },
      select: {
        id: true,
        ownerId: true,
        category: true,
        maxConcurrentBookings: true,
        // Server-side pricing. The deposit is a percentage of the service's real
        // price, so the business's own deposit settings have to be in scope too.
        depositAmount: true,
        depositPercentage: true,
      },
    });

    if (!business) {
      return res.status(404).json({ success: false, error: 'Business not found' });
    }

    // Resolve slotStart / slotEnd from either ISO timestamps or date + time fields
    let slotStartDate: Date | null = null;
    let slotEndDate: Date | null = null;
    if (rawSlotStart) {
      slotStartDate = new Date(rawSlotStart);
      slotEndDate = rawSlotEnd
        ? new Date(rawSlotEnd)
        : new Date(slotStartDate.getTime() + (Number(durationMinutes) || 60) * 60 * 1000);
    } else if (reservationDate && reservationTime) {
      slotStartDate = new Date(`${reservationDate}T${reservationTime}:00Z`);
      slotEndDate = new Date(slotStartDate.getTime() + (Number(durationMinutes) || 60) * 60 * 1000);
    }

    if (!slotStartDate || !slotEndDate || Number.isNaN(slotStartDate.getTime()) || Number.isNaN(slotEndDate.getTime())) {
      return res.status(400).json({ success: false, error: 'Valid slotStart/slotEnd or reservationDate/reservationTime required' });
    }

    const resolvedServiceType =
      (typeof serviceType === 'string' && serviceType.trim()) ||
      (typeof serviceName === 'string' && serviceName.trim()) ||
      business.category ||
      'Booking';

    // Check if slot is already booked at capacity
    const existingCount = await prisma.booking.count({
      where: {
        businessId: business.id,
        slotStart: slotStartDate,
        status: { in: ['pending', 'confirmed'] },
      },
    });

    const maxConcurrent = Math.max(1, business.maxConcurrentBookings || 1);
    if (existingCount >= maxConcurrent) {
      return res.status(409).json({ success: false, error: 'Slot already booked' });
    }

    // Resolve or create CrmClient for this booking (works for both signed-in users and guests)
    const resolvedEmail = (
      (typeof customerEmail === 'string' && customerEmail.trim()) ||
      req.user?.email ||
      ''
    ).toLowerCase();
    const resolvedName =
      (typeof customerName === 'string' && customerName.trim()) ||
      `${req.user?.firstName ?? ''} ${req.user?.lastName ?? ''}`.trim() ||
      resolvedEmail ||
      'Guest Client';
    const resolvedPhone =
      (typeof customerPhone === 'string' && customerPhone.trim()) ||
      req.user?.phone ||
      null;
    const resolvedAddress =
      (typeof clientAddress === 'string' && clientAddress.trim()) ||
      (typeof serviceAddress === 'string' && serviceAddress.trim()) ||
      null;

    const existingClient = resolvedEmail
      ? await prisma.crmClient.findFirst({
          where: {
            businessId: business.id,
            email: { equals: resolvedEmail, mode: 'insensitive' },
          },
          select: { id: true },
        })
      : null;

    const client =
      existingClient ??
      (await prisma.crmClient.create({
        data: {
          businessId: business.id,
          serviceBusinessId: business.id,
          name: resolvedName,
          email: resolvedEmail || null,
          phone: resolvedPhone,
          address: resolvedAddress,
        },
        select: { id: true },
      }));

    // Run DRPE predictive risk check before finalizing deposit requirements
    let resolvedTrustScore = 70;
    if (req.user?.id) {
      const userRecord = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { trustScore: true },
      });
      if (typeof userRecord?.trustScore === 'number') {
        resolvedTrustScore = userRecord.trustScore;
      }
    } else if (resolvedEmail) {
      const userRecord = await prisma.user.findUnique({
        where: { email: resolvedEmail },
        select: { trustScore: true },
      });
      if (typeof userRecord?.trustScore === 'number') {
        resolvedTrustScore = userRecord.trustScore;
      }
    }

    // Price the service server-side. The client's serviceValue is only a last
    // resort for bookings that reference no catalog entry: using it as the
    // primary source lets a caller understate the value and shrink its own
    // deposit.
    let numericServiceValue = 0;
    if (serviceId) {
      const catalogService = await prisma.businessService.findFirst({
        where: { id: String(serviceId), businessId: business.id, isActive: true },
        select: { price: true },
      });
      if (catalogService) numericServiceValue = Math.max(0, catalogService.price);
    }
    if (numericServiceValue === 0) {
      numericServiceValue = Number.isFinite(Number(serviceValue))
        ? Math.max(0, Number(serviceValue))
        : 0;
    }

    const { drpe } = await quoteBookingRiskAndDeposit({
      businessId: business.id,
      slotStart: slotStartDate,
      serviceType: resolvedServiceType,
      serviceValue: numericServiceValue,
      trustScore: resolvedTrustScore,
    });

    // The caller's depositAmount is deliberately not consulted. It used to be
    // the fallback whenever the service value was unknown, which meant sending
    // `serviceValue: 0` (or omitting it) produced a deposit-free booking
    // regardless of trust score.
    const numericDeposit = resolveRequiredDeposit({
      drpe,
      businessDepositAmount: business.depositAmount,
    });

    // Atomically lock the slot, re-check capacity, and create the booking to prevent double-booking races
    let booking;
    try {
      booking = await prisma.$transaction(async (tx) => {
        const lockKey = `${business.id}:${slotStartDate.toISOString()}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        const currentCount = await tx.booking.count({
          where: {
            businessId: business.id,
            slotStart: slotStartDate,
            status: { in: ['pending', 'confirmed'] },
          },
        });
        if (currentCount >= maxConcurrent) {
          throw new Error('SLOT_ALREADY_BOOKED');
        }
        return tx.booking.create({
          data: {
            businessId: business.id,
            clientId: client.id,
            slotStart: slotStartDate,
            slotEnd: slotEndDate,
            serviceType: resolvedServiceType,
            depositAmount: numericDeposit,
            depositPaid: false,
            depositStatus: numericDeposit > 0 ? 'pending' : 'waived',
            status: numericDeposit > 0 ? 'pending' : 'confirmed',
            clientAddress: resolvedAddress,
            metadata: {
              userId: req.user?.id ?? null,
              customerName: resolvedName,
              customerEmail: resolvedEmail || null,
              customerPhone: resolvedPhone,
              serviceId: serviceId ?? null,
              serviceName: serviceName ?? resolvedServiceType,
              serviceValue: numericServiceValue || null,
              numberOfGuests: Number.isFinite(Number(numberOfGuests)) ? Number(numberOfGuests) : 1,
              specialRequests: specialRequests ?? null,
              projectDescription: projectDescription ?? null,
              paymentMethod: paymentMethod ?? null,
              drpe,
            } as any,
          },
        });
      });
    } catch (txErr: any) {
      if (txErr?.message === 'SLOT_ALREADY_BOOKED') {
        return res.status(409).json({ success: false, error: 'Slot already booked' });
      }
      throw txErr;
    }

    let risk: any = null;
    try {
      risk = await assessBookingRisk({
        bookingId: booking.id,
        businessId: business.id,
        slotStart: booking.slotStart,
        serviceType: resolvedServiceType,
        serviceValue: numericServiceValue,
      });
    } catch (riskError: any) {
      logger.error('[Booking] risk assessment failed:', riskError?.message || riskError);
    }

    const escrowId = bookingEscrowReference(booking.id);
    if (business.ownerId) {
      try {
        await ensureBookingEscrow({
          bookingId: booking.id,
          businessId: business.id,
          sellerPartyId: business.ownerId,
          buyerPartyId: req.user?.id ?? null,
          amount: numericDeposit,
          currency: 'USD',
          slotStart: booking.slotStart,
          slotEnd: booking.slotEnd,
        });
      } catch (escrowError: any) {
        logger.error('[Booking] escrow creation failed:', escrowError?.message || escrowError);
      }
    }

    // Turn the booking into a coordinator work order. Best effort on purpose:
    // a failure here must never fail the booking, which is the thing the
    // customer actually asked for. See services/bookingWorkOrder.service.ts.
    try {
      const bookingMetadata = (booking.metadata ?? {}) as Record<string, unknown>;
      const source = {
        bookingId: booking.id,
        businessId: business.id,
        serviceType: resolvedServiceType,
        serviceName: (bookingMetadata.serviceName as string) || serviceName || null,
        notes:
          [specialRequests, projectDescription].filter(Boolean).join('\n') || null,
        address: resolvedAddress,
        slotStart: booking.slotStart,
        createdById: business.ownerId || req.user?.id || 'system',
      };
      const workOrderId = await createWorkOrderForBooking(source, {
        name: resolvedName,
        email: resolvedEmail,
      });
      if (workOrderId) {
        await auditWorkOrderCreation(workOrderId, source, buildWorkOrderDraft(source));
      }
    } catch (workOrderError: any) {
      logger.error('[Booking] work order creation failed:', workOrderError?.message || workOrderError);
    }

    return res.json({
      success: true,
      data: {
        ...booking,
        bookingId: booking.id,
        escrowId,
        risk,
        drpe,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] create error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/v1/booking/:id/confirm-deposit - Record funded deposit on a booking
router.post('/:id/confirm-deposit', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { rail, txHash, paymentRef } = req.body ?? {};

    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { business: { select: { ownerId: true } } },
    });
    if (!booking) {
      return res.status(404).json({ success: false, error: 'Booking not found' });
    }

    // A booking id is not a credential. Previously any anonymous caller who
    // knew an id could mark the deposit paid and fund its escrow.
    const isClient = booking.clientId === req.user?.id;
    const isOwner = booking.business?.ownerId === req.user?.id;
    if (!isClient && !isOwner && req.user?.role !== 'ADMIN') {
      return res.status(403).json({ success: false, error: 'Not authorized to confirm this deposit' });
    }

    // paymentRef/txHash from a browser is a claim, not a settlement. Only a
    // payment the server has already recorded as COMPLETED — or a rail webhook
    // that already funded the booking — can flip this state.
    if (!booking.depositPaid) {
      const reference = String(txHash || paymentRef || '').trim();
      if (!reference || reference.length > 256) {
        return res.status(400).json({
          success: false,
          error: 'A valid payment reference is required to confirm a deposit',
        });
      }
      const settledPayment = await prisma.payment.findFirst({
        where: {
          bookingId: booking.id,
          status: 'COMPLETED',
          transactionId: reference,
        },
        select: { id: true },
      });
      if (!settledPayment) {
        return res.status(409).json({
          success: false,
          error: 'Payment not yet verified. The payment provider will confirm this deposit.',
          requiresProviderConfirmation: true,
        });
      }
    }

    const updated = await prisma.booking.update({
      where: { id },
      data: {
        depositPaid: true,
        depositStatus: 'paid',
        status: 'confirmed',
        ...(txHash || paymentRef ? { paymentRef: String(txHash || paymentRef) } : {}),
        ...(rail ? { paidVia: String(rail) } : {}),
      },
    });

    await advanceBookingEscrow(booking.id, 'funded', {
      source: 'booking-checkout',
      rail: rail === 'solana' ? 'solana_pay' : rail === 'square' ? 'square' : rail === 'raast' ? 'raast' : undefined,
      txHash: txHash ? String(txHash) : undefined,
      receiptRef: paymentRef ? String(paymentRef) : undefined,
    }).catch(() => {});

    return res.json({ success: true, data: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Booking] confirm-deposit error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

export default router;
