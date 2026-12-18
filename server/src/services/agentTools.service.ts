import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { formatBusinessDiscoveryItem } from '../utils/businessDiscovery';
import { assessBookingRisk } from './bookingRisk.service';
import {
  ensureBookingEscrow,
  advanceBookingEscrow,
  releaseOnAttendance,
  refundBookingDeposit,
  getBookingEscrow,
} from './booking-escrow.service';
import { verifyTrustDisclosure } from '../trust/disclosure.service';
import { payoutService } from './payout.service';
import { issuePaidProof } from './paidProof.service';
import { reserveAgentSpend, releaseAgentSpend } from './agentKeys.service';
import { logAgentAction } from './agentAudit.service';
import {
  assertReleasableStatus,
  normalizeReleaseEvidence,
  resolveAgentDeposit,
  validateAgentPayoutAmount,
  validateBookingWindow,
  validateCheckinEvidence,
} from './agentBookingPolicy';

export interface AgentToolUser {
  id: string;
  email: string;
  role: string;
  businessId?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  agentKeyId?: string;
  agentId?: string;
  agentPassportId?: string;
  mandateId?: string;
  scopes?: string[];
  spendLimitUsd?: number | null;
  spendUsedUsd?: number;
  x402Payment?: {
    txSignature?: string | null;
    sessionId?: string | null;
    amountAtomic: string;
    rail?: string;
    settled: boolean;
  };
}

export async function listBusinesses(query: {
  cursor?: string;
  limit?: number;
  city?: string;
  category?: string;
  query?: string;
  search?: string;
  location?: string;
}) {
  const limitNum = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
  const where: any = { isActive: true };

  const searchText = (query.query || query.search) as string | undefined;
  if (searchText && searchText.trim()) {
    const q = searchText.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { city: { contains: q, mode: 'insensitive' } },
      { address: { contains: q, mode: 'insensitive' } },
    ];
  }

  const cityText = (query.city || query.location) as string | undefined;
  if (cityText && cityText.trim()) {
    const loc = cityText.trim();
    const locConditions = [
      { city: { contains: loc, mode: 'insensitive' } },
      { state: { contains: loc, mode: 'insensitive' } },
      { address: { contains: loc, mode: 'insensitive' } },
    ];
    if (Array.isArray(where.OR)) {
      where.AND = [{ OR: where.OR }, { OR: locConditions }];
      delete where.OR;
    } else {
      where.OR = locConditions;
    }
  }

  if (query.category && query.category.toUpperCase() !== 'ALL') {
    where.category = query.category.toUpperCase();
  }

  const findArgs: any = {
    where,
    include: { owner: { select: { firstName: true, lastName: true, email: true } } },
    orderBy: { id: 'asc' },
    take: limitNum + 1,
  };

  if (query.cursor && query.cursor.trim()) {
    findArgs.cursor = { id: query.cursor.trim() };
    findArgs.skip = 1;
  }

  const rows = await prisma.business.findMany(findArgs);
  let nextCursor: string | null = null;
  if (rows.length > limitNum) {
    rows.pop();
    nextCursor = rows[rows.length - 1]?.id || null;
  }

  return {
    items: rows.map(formatBusinessDiscoveryItem),
    nextCursor,
    count: rows.length,
  };
}

export async function getBusinessById(businessId: string) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    include: { owner: { select: { firstName: true, lastName: true, email: true } } },
  });
  if (!business) throw new Error('Business not found');
  return formatBusinessDiscoveryItem(business);
}

export async function createBookingForAgent(
  user: AgentToolUser,
  input: {
    businessId: string;
    slotStart: string;
    slotEnd: string;
    serviceType: string;
    numberOfGuests?: number;
    /** Deprecated and ignored. The deposit is derived server-side; see below. */
    depositAmount?: number;
  }
) {
  if (!input.businessId || !input.slotStart || !input.slotEnd || !input.serviceType) {
    throw new Error('businessId, slotStart, slotEnd, serviceType are required');
  }
  const serviceType = String(input.serviceType).trim().slice(0, 200);
  if (!serviceType) throw new Error('serviceType is required');

  const { slotStart, slotEnd } = validateBookingWindow(input.slotStart, input.slotEnd);

  const business = await prisma.business.findUnique({
    where: { id: input.businessId },
    select: { id: true, ownerId: true, depositAmount: true },
  });
  if (!business) throw new Error('Business not found');

  // Overlaps matter, not just identical start times: an agent can otherwise
  // reserve the same slot twice with a one-minute offset and block the merchant.
  const existing = await prisma.booking.findFirst({
    where: {
      businessId: business.id,
      status: { in: ['pending', 'confirmed'] },
      AND: [{ slotStart: { lt: slotEnd } }, { slotEnd: { gt: slotStart } }],
    },
    select: { id: true },
  });
  if (existing) throw new Error('Slot already booked');

  const client = await prisma.user.findUnique({
    where: { id: user.id },
    select: { trustScore: true },
  });
  // The caller's depositAmount is deliberately never consulted. It used to let
  // an agent choose its own escrow amount (or skip it entirely) regardless of
  // the merchant's deposit policy and the client's trust band.
  const depositAmount = resolveAgentDeposit({
    trustScore: client?.trustScore,
    businessDepositAmount: business.depositAmount,
  });

  const spendReserved = depositAmount > 0 ? await reserveAgentSpend(user, depositAmount) : false;
  let booking;
  try {
    booking = await prisma.booking.create({
      data: {
        businessId: business.id,
        clientId: user.id,
        slotStart,
        slotEnd,
        serviceType,
        depositAmount,
        depositPaid: false,
        depositStatus: depositAmount > 0 ? 'pending' : 'waived',
        status: depositAmount > 0 ? 'pending' : 'confirmed',
      },
    });
  } catch (err) {
    if (spendReserved) await releaseAgentSpend(user, depositAmount);
    throw err;
  }

  await logAgentAction({
    agentKeyId: user.agentKeyId!,
    agentId: user.agentId ?? null,
    userId: user.id,
    action: 'booking.create',
    resourceType: 'booking',
    resourceId: booking.id,
    amountUsd: depositAmount,
    currency: 'USD',
    status: 'success',
  });

  let risk: any = null;
  try {
    risk = await assessBookingRisk({
      bookingId: booking.id,
      businessId: business.id,
      slotStart: booking.slotStart,
      serviceType,
    });
  } catch (error: any) {
    logger.error('[AgentTools] risk assessment failed:', error?.message || error);
  }

  if (business.ownerId) {
    try {
      await ensureBookingEscrow({
        bookingId: booking.id,
        businessId: business.id,
        sellerPartyId: business.ownerId,
        buyerPartyId: user.id,
        amount: depositAmount,
        currency: 'USD',
        slotStart: booking.slotStart,
        slotEnd: booking.slotEnd,
      });
    } catch (error: any) {
      logger.error('[AgentTools] escrow creation failed:', error?.message || error);
    }
  }

  return { ...booking, risk };
}

/**
 * A booking id is an identifier, not an authorization. Both the REST and MCP
 * surfaces call this with the resolved agent user, so a scoped key can no longer
 * walk other tenants' bookings by guessing ids.
 */
export async function assertBookingAccess(user: AgentToolUser, bookingId: string) {
  if (!user) throw new Error('Authentication required');
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      clientId: true,
      business: { select: { ownerId: true } },
    },
  });
  if (!booking) throw new Error('Booking not found');
  const allowed =
    booking.clientId === user.id ||
    booking.business?.ownerId === user.id ||
    user.role === 'ADMIN';
  if (!allowed) throw new Error('Not authorized to access this booking');
  return booking;
}

export async function getBookingForAgent(bookingId: string, user?: AgentToolUser) {
  await assertBookingAccess(user as AgentToolUser, bookingId);
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { business: true },
  });
  if (!booking) throw new Error('Booking not found');
  const escrow = await getBookingEscrow(bookingId);
  return { ...booking, escrow };
}

export async function markBookingCheckin(
  user: AgentToolUser,
  bookingId: string,
  input: { locationVerified?: unknown; distanceMeters?: unknown; overrideReason?: unknown }
) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { business: true },
  });
  if (!booking) throw new Error('Booking not found');
  // The client must not be able to check themselves in: that would let a party
  // with a financial interest assert the very fact that releases the deposit.
  if (booking.business?.ownerId !== user.id && user.role !== 'ADMIN') {
    throw new Error('Only the business owner or an admin can check in this booking');
  }

  const evidence = validateCheckinEvidence(input);
  const ok = await releaseOnAttendance({
    bookingId,
    locationVerified: evidence.locationVerified,
    distanceMeters: evidence.distanceMeters,
    overrideReason: evidence.overrideReason,
  });

  await logAgentAction({
    agentKeyId: user.agentKeyId!,
    agentId: user.agentId ?? null,
    userId: user.id,
    action: 'booking.checkin',
    resourceType: 'booking',
    resourceId: bookingId,
    amountUsd: ok ? (booking.depositAmount ?? 0) : 0,
    currency: 'USD',
    status: ok ? 'success' : 'pending',
  });

  return { bookingId, advanced: ok, status: ok ? 'conditions_met' : 'unchanged' };
}

export async function releaseBookingEscrow(
  user: AgentToolUser,
  bookingId: string,
  input: { reason?: string; rail?: 'solana_pay' | 'x402' | 'stripe_connect' | 'circle' | 'square' | 'raast'; txHash?: string; receiptRef?: string }
) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { business: true } });
  if (!booking) throw new Error('Booking not found');
  const isOwner = booking.business?.ownerId === user.id;
  if (!isOwner && user.role !== 'ADMIN') throw new Error('Only the business owner or an admin can release escrow');

  const escrowBefore = await getBookingEscrow(bookingId);
  // An agent must not release an escrow that was never funded, nor settle a
  // dispute it has no authority to decide. Only a completed, verified check-in
  // unlocks a release; disputes need a human reviewer.
  assertReleasableStatus(escrowBefore?.status);
  const evidence = normalizeReleaseEvidence(input, escrowBefore);
  const releaseAmount = escrowBefore?.amount ?? booking.depositAmount ?? 0;
  const spendReserved = releaseAmount > 0 ? await reserveAgentSpend(user, releaseAmount) : false;

  let ok: boolean;
  try {
    ok = await advanceBookingEscrow(bookingId, 'released', evidence);
  } catch (err) {
    if (spendReserved) await releaseAgentSpend(user, releaseAmount);
    throw err;
  }

  if (!ok && spendReserved) {
    await releaseAgentSpend(user, releaseAmount);
  }

  await logAgentAction({
    agentKeyId: user.agentKeyId!,
    agentId: user.agentId ?? null,
    userId: user.id,
    action: 'escrow.release',
    resourceType: 'escrow',
    resourceId: bookingId,
    amountUsd: releaseAmount,
    currency: 'USD',
    status: ok ? 'success' : 'failed',
    metadata: { rail: evidence.rail, txHash: evidence.txHash, receiptRef: evidence.receiptRef },
  });

  const escrow = await getBookingEscrow(bookingId);
  const workerId = booking.business?.ownerId || user.id;
  const amount = escrow?.amount ?? booking.depositAmount ?? 0;
  const currency = escrow?.currency || 'USD';
  const proof = await issuePaidProof({
    bookingId,
    workerId,
    amount,
    currency,
    rail: evidence.rail,
    txHash: evidence.txHash,
    receiptRef: evidence.receiptRef,
  });

  return { bookingId, released: ok, proof };
}

export async function refundBookingForAgent(user: AgentToolUser, bookingId: string, reason: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { business: true } });
  if (!booking) throw new Error('Booking not found');
  if (booking.clientId !== user.id && booking.business?.ownerId !== user.id && user.role !== 'ADMIN') {
    throw new Error('Not authorized to refund this booking');
  }
  const refundAmount = Number(booking.depositAmount ?? 0);
  const spendReserved = refundAmount > 0 ? await reserveAgentSpend(user, refundAmount) : false;
  let ok = false;
  try {
    ok = await refundBookingDeposit(bookingId, reason || 'Refunded by agent');
    if (!ok && spendReserved) {
      await releaseAgentSpend(user, refundAmount);
    }
  } catch (err) {
    if (spendReserved) {
      await releaseAgentSpend(user, refundAmount);
    }
    throw err;
  }

  await logAgentAction({
    agentKeyId: user.agentKeyId!,
    agentId: user.agentId ?? null,
    userId: user.id,
    action: 'booking.refund',
    resourceType: 'booking',
    resourceId: bookingId,
    amountUsd: booking.depositAmount ?? 0,
    currency: 'USD',
    status: ok ? 'success' : 'failed',
    metadata: { reason },
  });

  return { bookingId, refunded: ok };
}

export async function verifyPassportProof(input: {
  credential?: string;
  payload?: any;
  audienceBusinessId?: string;
  threshold?: number;
}) {
  if (input.credential) {
    if (input.credential.includes('~')) {
      const { verifySdJwtPresentation } = await import('../trust/sdJwt.service');
      return verifySdJwtPresentation(input.credential, {
        audienceBusinessId: input.audienceBusinessId,
        threshold: input.threshold,
      });
    }
    return verifyTrustDisclosure(input.credential, {
      audienceBusinessId: input.audienceBusinessId,
      threshold: input.threshold,
    });
  }

  const payload = input.payload;
  if (!payload?.signature) return { valid: false, reason: 'Missing signature' };
  try {
    const { vcPublicJwk } = await import('../trust/vcKeys');
    const jwt = (await import('jsonwebtoken')).default;
    const { createPublicKey } = await import('crypto');
    const jwk = vcPublicJwk();
    const publicKey = createPublicKey({ key: { ...jwk } as any, format: 'jwk' });
    const verified = jwt.verify(payload.signature, publicKey, { algorithms: ['ES256'] }) as Record<string, any>;
    if (verified.subjectId !== payload.subjectId) return { valid: false, reason: 'Subject mismatch' };
    return {
      valid: true,
      verifiedPredicates: Object.entries(verified.predicates ?? {}).map(([k, v]) => `${k} ${String(v)}`),
    };
  } catch (error: any) {
    return { valid: false, reason: error?.message || 'Verification failed' };
  }
}

export async function requestPayoutForAgent(
  user: AgentToolUser,
  input: { amountUsdc: number; method?: 'BANK' | 'CONNECT' | 'LOCAL' | 'CASHAPP'; destinationRef?: string }
) {
  const amount = validateAgentPayoutAmount(input.amountUsdc);
  const spendReserved = amount > 0 ? await reserveAgentSpend(user, amount) : false;
  let payout;
  try {
    payout = await payoutService.request(user.id, amount, input.method || 'BANK', input.destinationRef);
  } catch (err) {
    if (spendReserved) await releaseAgentSpend(user, amount);
    throw err;
  }

  await logAgentAction({
    agentKeyId: user.agentKeyId!,
    agentId: user.agentId ?? null,
    userId: user.id,
    action: 'payout.request',
    resourceType: 'payout',
    resourceId: payout.id,
    amountUsd: amount,
    currency: 'USD',
    status: 'success',
    metadata: { method: input.method, destinationRef: input.destinationRef },
  });

  return payout;
}

export async function getPayoutHistoryForAgent(user: AgentToolUser) {
  return payoutService.history(user.id);
}

export const agentTools = {
  listBusinesses,
  getBusinessById,
  createBookingForAgent,
  getBookingForAgent,
  markBookingCheckin,
  releaseBookingEscrow,
  refundBookingForAgent,
  verifyPassportProof,
  requestPayoutForAgent,
  getPayoutHistoryForAgent,
};
