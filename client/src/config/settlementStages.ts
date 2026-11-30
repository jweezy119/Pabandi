/**
 * Human-readable settlement stages for a booking.
 *
 * The authoritative state is UniversalEscrow (booking:<id>), projected into
 * `booking.escrow` by the API. Booking columns are only a fallback for older
 * records — they are written inconsistently and must never override escrow.
 */

export const SETTLEMENT_STAGES = [
  {
    id: 'draft',
    title: 'Booking reserved',
    description: 'Your time is saved. Your deposit has not been paid yet.',
  },
  {
    id: 'funded',
    title: 'Deposit held safely',
    description: 'Your deposit is held until your visit is confirmed. It is not charged yet.',
  },
  {
    id: 'conditions_met',
    title: 'Visit confirmed',
    description: 'Your provider checked you in. Your deposit can now be applied to your bill.',
  },
  {
    id: 'released',
    title: 'Deposit released',
    description: 'Your deposit was applied to your bill. Nothing else is needed from you.',
  },
] as const;

export type SettlementStage = (typeof SETTLEMENT_STAGES)[number]['id'] | 'refunded' | 'disputed';

export type RecoveryAction = 'pay_deposit' | 'refresh' | 'dispute' | 'none';

export interface SettlementIssue {
  code: string;
  title: string;
  body: string;
  action: RecoveryAction;
}

const VALID: SettlementStage[] = [
  'draft', 'funded', 'conditions_met', 'released', 'refunded', 'disputed',
];

function normalize(value: unknown): SettlementStage | null {
  if (typeof value !== 'string') return null;
  const lower = value.toLowerCase();
  // UniversalEscrow also has in_progress; for customers it means funds held.
  if (lower === 'in_progress') return 'funded';
  return VALID.includes(lower as SettlementStage) ? (lower as SettlementStage) : null;
}

export interface SettlementBooking {
  escrow?: { status?: string; settledAt?: string | null; rail?: string | null } | null;
  escrowStatus?: string | null;
  status?: string | null;
  depositStatus?: string | null;
  depositPaid?: boolean | null;
  depositAmount?: number | null;
  paymentRef?: string | null;
  metadata?: Record<string, any> | null;
}

export function deriveSettlementStage(booking: SettlementBooking): SettlementStage {
  const escrowStage = normalize(booking.escrow?.status) ?? normalize(booking.escrowStatus);
  if (escrowStage) return escrowStage;

  const deposit = String(booking.depositStatus || '').toLowerCase();
  if (deposit === 'refunded' || deposit === 'waived') return 'refunded';
  if (deposit === 'failed') return 'draft';
  if (booking.depositPaid || deposit === 'paid' || deposit === 'funded') return 'funded';

  return 'draft';
}

export function settlementIssue(booking: SettlementBooking, stage: SettlementStage): SettlementIssue | null {
  const deposit = String(booking.depositStatus || '').toLowerCase();
  const metadata = booking.metadata || {};

  if (deposit === 'failed' || deposit === 'payment_failed' || metadata.paymentFailure) {
    return {
      code: 'payment_failed',
      title: 'Your deposit did not go through',
      body: 'No money was taken. You can try again with a card — no wallet needed.',
      action: 'pay_deposit',
    };
  }

  if (String(booking.paymentRef || '').toUpperCase().includes('PENDING_MANUAL_REVIEW')) {
    return {
      code: 'manual_review',
      title: 'We are checking your payment',
      body: 'This usually takes a few minutes. We will let you know as soon as it is confirmed.',
      action: 'none',
    };
  }

  if (stage === 'draft' && (booking.depositPaid || deposit === 'paid' || deposit === 'funded')) {
    return {
      code: 'escrow_pending',
      title: 'Still confirming your deposit',
      body: 'Your payment reached us, but the escrow record has not caught up yet. Refresh to check again.',
      action: 'refresh',
    };
  }

  if (stage === 'disputed') {
    return {
      code: 'disputed',
      title: 'This deposit is under review',
      body: 'Your provider disagreed with the check-in. We are looking at the booking details before any money moves.',
      action: 'dispute',
    };
  }

  if (String(booking.status || '').toLowerCase() === 'no_show') {
    return {
      code: 'no_show',
      title: 'This booking was marked as a no-show',
      body: 'If you were there or had a valid reason, you can tell us what happened.',
      action: 'dispute',
    };
  }

  if (stage === 'refunded') {
    return {
      code: 'refunded',
      title: 'Your deposit was returned',
      body: 'The refund has been processed. It may take a few days to appear on your statement.',
      action: 'none',
    };
  }

  return null;
}

/** Index of the current stage in the forward path, or -1 for terminal states. */
export function stageIndex(stage: SettlementStage): number {
  return SETTLEMENT_STAGES.findIndex((item) => item.id === stage);
}

export function stageLabel(stage: SettlementStage): string {
  if (stage === 'refunded') return 'Deposit refunded';
  if (stage === 'disputed') return 'Under review';
  return SETTLEMENT_STAGES.find((item) => item.id === stage)?.title ?? 'Booking reserved';
}
