/**
 * Pure business-logic guards for agent-driven booking and settlement.
 *
 * These rules used to live implicitly in `agentTools.service.ts`, where the
 * caller's `depositAmount`, `locationVerified` and `txHash` were taken at face
 * value. That is unsafe for a tool an AI agent can call: a prompt-injected or
 * careless agent is an untrusted input source, not a privileged one. Keeping the
 * decisions here — with no database and no side effects — makes them testable
 * and gives every agent entry point (REST and MCP) one place to agree.
 */

import {
  evaluateBookingDepositPolicy,
  normalizeTrustScore,
  resolveRequiredDeposit,
} from './bookingDepositPolicy.service';
import type { EscrowStatus } from './booking-escrow.rules';

/** Ceiling on a deposit an agent bookings can put into escrow. */
export const MAX_AGENT_DEPOSIT_USD = 10_000;
/** A check-in beyond this is not a verified check-in, whatever the caller says. */
export const MAX_CHECKIN_DISTANCE_METERS = 250;
/** Largest payout a single agent request can move. */
export const MAX_AGENT_PAYOUT_USD = 100_000;

const SOLANA_SIGNATURE_RE = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const STRIPE_REF_RE = /^(?:pi|tr|po|ch)_[A-Za-z0-9]{6,}$/;
const GENERIC_REF_RE = /^[A-Za-z0-9_:.\\-]{6,128}$/;

export function validateBookingWindow(
  slotStartRaw: unknown,
  slotEndRaw: unknown,
): { slotStart: Date; slotEnd: Date } {
  const slotStart = new Date(String(slotStartRaw ?? ''));
  const slotEnd = new Date(String(slotEndRaw ?? ''));
  const startMs = slotStart.getTime();
  const endMs = slotEnd.getTime();

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    throw new Error('slotStart and slotEnd must be valid ISO dates');
  }
  if (endMs <= startMs) {
    throw new Error('slotEnd must be after slotStart');
  }
  // A 30-day booking window is generous enough for real appointments and short
  // enough to stop stale/accidental timestamps lingering as bookable slots.
  if (endMs - startMs > 30 * 24 * 60 * 60 * 1000) {
    throw new Error('Booking window cannot exceed 30 days');
  }
  return { slotStart, slotEnd };
}

/**
 * The deposit is a server-side fact, never a caller hint. With no catalog price
 * available to an agent we fall back to the merchant's own configured deposit,
 * exactly as `resolveRequiredDeposit` does for the REST booking path. Verified
 * clients (Trust Score >= 90) still get the 0% DRPE treatment.
 */
export function resolveAgentDeposit(params: {
  trustScore?: number | null;
  businessDepositAmount?: number | null;
  maxDepositUsd?: number;
}): number {
  const trustScore = normalizeTrustScore(params.trustScore);
  const drpe = evaluateBookingDepositPolicy({ trustScore, serviceValue: 0 });
  const deposit = resolveRequiredDeposit({
    drpe,
    businessDepositAmount: params.businessDepositAmount,
  });
  const max = params.maxDepositUsd ?? MAX_AGENT_DEPOSIT_USD;
  if (!Number.isFinite(deposit) || deposit < 0) {
    throw new Error('Invalid deposit computed for this booking');
  }
  if (deposit > max) {
    throw new Error(`Deposit $${deposit} exceeds the agent booking cap of $${max}`);
  }
  return Math.round(deposit * 100) / 100;
}

export interface CheckinEvidence {
  locationVerified: boolean;
  distanceMeters: number | null;
  overrideReason: string | null;
}

/**
 * A verified check-in needs a plausible, bounded distance and cannot carry an
 * override reason — "verified" and "I overrode the geofence" are mutually
 * exclusive claims. An unverified check-in must say why it was overridden so a
 * reviewer has something to read; it is routed to a dispute, never a release.
 */
export function validateCheckinEvidence(input: {
  locationVerified?: unknown;
  distanceMeters?: unknown;
  overrideReason?: unknown;
}): CheckinEvidence {
  if (typeof input.locationVerified !== 'boolean') {
    throw new Error('locationVerified must be a boolean');
  }

  const distance =
    input.distanceMeters === null || input.distanceMeters === undefined || input.distanceMeters === ''
      ? null
      : Number(input.distanceMeters);
  if (distance !== null && (!Number.isFinite(distance) || distance < 0)) {
    throw new Error('distanceMeters must be a non-negative number');
  }

  const reason =
    typeof input.overrideReason === 'string' && input.overrideReason.trim()
      ? input.overrideReason.trim().slice(0, 1000)
      : null;

  if (input.locationVerified) {
    if (reason) throw new Error('A verified check-in cannot include an override reason');
    if (distance === null) throw new Error('A verified check-in requires distanceMeters');
    if (distance > MAX_CHECKIN_DISTANCE_METERS) {
      throw new Error(`Verified check-in distance exceeds ${MAX_CHECKIN_DISTANCE_METERS}m`);
    }
    return { locationVerified: true, distanceMeters: distance, overrideReason: null };
  }

  if (!reason) throw new Error('An unverified check-in requires an overrideReason for review');
  return { locationVerified: false, distanceMeters: distance, overrideReason: reason };
}

/** Agent releases may only settle work that passed a verified check-in. */
export function assertReleasableStatus(status: EscrowStatus | string | null | undefined): void {
  if (status !== 'conditions_met') {
    throw new Error(
      'Escrow must be in conditions_met state before an agent can release it (complete a verified check-in first)',
    );
  }
}

export type SettlementRail =
  | 'solana_pay'
  | 'x402'
  | 'stripe_connect'
  | 'circle'
  | 'square'
  | 'raast';

const RAILS: readonly SettlementRail[] = [
  'solana_pay', 'x402', 'stripe_connect', 'circle', 'square', 'raast',
];

export interface ReleaseEvidence {
  source: string;
  reason?: string;
  rail?: SettlementRail;
  txHash?: string;
  receiptRef?: string;
}

/**
 * Never let an agent overwrite rail evidence that a verified webhook recorded.
 * If a rail did not record a reference, accept one only when it has the shape of
 * a real provider reference — a fabricated hash must not become a public paid
 * proof.
 */
export function normalizeReleaseEvidence(
  input: { reason?: unknown; rail?: unknown; txHash?: unknown; receiptRef?: unknown },
  escrow: {
    rail?: string | null;
    txHash?: string | null;
    receiptRef?: string | null;
  } | null,
): ReleaseEvidence {
  const requestedRail = typeof input.rail === 'string' && input.rail ? input.rail : escrow?.rail;
  if (requestedRail && !RAILS.includes(requestedRail as SettlementRail)) {
    throw new Error('Unsupported settlement rail');
  }
  const rail = requestedRail as SettlementRail | undefined;
  const providedTx = typeof input.txHash === 'string' && input.txHash ? input.txHash.trim() : '';
  const providedReceipt =
    typeof input.receiptRef === 'string' && input.receiptRef ? input.receiptRef.trim() : '';

  const evidence: ReleaseEvidence = {
    source: 'agent-release',
    reason:
      typeof input.reason === 'string' && input.reason.trim()
        ? input.reason.trim().slice(0, 1000)
        : 'Released by agent after verified completion',
  };
  if (rail) evidence.rail = rail;

  const txHash = escrow?.txHash || providedTx;
  if (txHash) {
    const valid =
      rail === 'solana_pay' || rail === 'x402'
        ? SOLANA_SIGNATURE_RE.test(txHash)
        : rail === 'stripe_connect'
          ? STRIPE_REF_RE.test(txHash)
          : GENERIC_REF_RE.test(txHash);
    if (!valid) throw new Error('txHash is not a valid rail transaction reference');
    evidence.txHash = txHash;
  }

  const receiptRef = escrow?.receiptRef || providedReceipt;
  if (receiptRef) {
    if (!GENERIC_REF_RE.test(receiptRef)) {
      throw new Error('receiptRef is not a valid payment reference');
    }
    evidence.receiptRef = receiptRef;
  }

  return evidence;
}

export function validateAgentPayoutAmount(raw: unknown): number {
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('amountUsdc must be a positive number');
  if (amount > MAX_AGENT_PAYOUT_USD) {
    throw new Error(`Payout exceeds the agent single-request cap of $${MAX_AGENT_PAYOUT_USD}`);
  }
  return Math.round(amount * 100) / 100;
}
