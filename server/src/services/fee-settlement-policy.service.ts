import { Prisma } from '@prisma/client';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { getOutstandingFeeCents } from './fee-statement.service';

export type FeeSettlementMode = 'PAY' | 'HOLD' | 'NET' | 'BLOCK';

export interface FeeSettlementPolicy {
  id: string;
  businessId: string;
  currency: string;
  mode: FeeSettlementMode;
  thresholdCents: number;
  updatedBy: string | null;
  metadata: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface FeeSettlementDecision {
  allowed: boolean;
  action: 'PAY' | 'HOLD' | 'BLOCK' | 'NET';
  mode: FeeSettlementMode;
  thresholdCents: number;
  outstandingCents: number;
  candidateAmountCents: number;
  netAmountCents: number;
  reason?: string;
  policyId: string;
}

const DEFAULT_MODE: FeeSettlementMode = process.env.FEE_SETTLEMENT_POLICY
  ? normalizeMode(process.env.FEE_SETTLEMENT_POLICY)
  : 'PAY';
const DEFAULT_THRESHOLD_CENTS = Number(process.env.FEE_SETTLEMENT_THRESHOLD_CENTS ?? 0);

function normalizeMode(mode: string): FeeSettlementMode {
  const value = mode.toUpperCase();
  return value === 'NET' || value === 'BLOCK' || value === 'HOLD' || value === 'PAY' ? value : 'HOLD';
}

export async function getFeeSettlementPolicy(
  businessId: string,
  currency = 'USD',
): Promise<FeeSettlementPolicy> {
  const existing = await prisma.feeSettlementPolicy.findUnique({
    where: { businessId_currency: { businessId, currency: currency.toUpperCase() } },
  });
  if (existing) return existing as FeeSettlementPolicy;

  // No explicit policy: default to PAY so an unconfigured merchant is not
  // stopped from being paid. The operator can set HOLD/NET/BLOCK (or
  // FEE_SETTLEMENT_POLICY) to enforce the conditional rule; the effective mode
  // is logged on every settlement and snapshotted into the policy decision.
  const fallback = {
    id: `default:${businessId}:${currency.toUpperCase()}`,
    businessId,
    currency: currency.toUpperCase(),
    mode: DEFAULT_MODE,
    thresholdCents: Number.isFinite(DEFAULT_THRESHOLD_CENTS) ? DEFAULT_THRESHOLD_CENTS : 0,
    updatedBy: null,
    metadata: { source: 'default', envMode: DEFAULT_MODE },
    createdAt: new Date(),
    updatedAt: new Date(),
  } as FeeSettlementPolicy;
  logger.warn(
    `[FeeSettlement] No policy for ${businessId}/${currency}; using default ${DEFAULT_MODE} ` +
      `threshold ${fallback.thresholdCents}c. Set FEE_SETTLEMENT_POLICY=HOLD|NET|BLOCK to enforce a collection policy.`,
  );
  return fallback;
}

export async function setFeeSettlementPolicy(args: {
  businessId: string;
  currency?: string;
  mode: FeeSettlementMode | string;
  thresholdCents: number;
  updatedBy?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<FeeSettlementPolicy> {
  const currency = (args.currency ?? 'USD').toUpperCase();
  const mode = normalizeMode(args.mode);
  const thresholdCents = Math.round(Number(args.thresholdCents));
  if (!Number.isFinite(thresholdCents) || thresholdCents < 0) {
    throw new Error('thresholdCents must be a non-negative number');
  }
  return (await prisma.feeSettlementPolicy.upsert({
    where: { businessId_currency: { businessId: args.businessId, currency } },
    update: {
      mode,
      thresholdCents,
      updatedBy: args.updatedBy ?? null,
      metadata: (args.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
    },
    create: {
      businessId: args.businessId,
      currency,
      mode,
      thresholdCents,
      updatedBy: args.updatedBy ?? null,
      metadata: (args.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  })) as FeeSettlementPolicy;
}

export async function applyFeeSettlementPolicy(args: {
  businessId: string;
  currency?: string;
  candidateAmountCents: number;
  excludeFeeAssessmentId?: string;
}): Promise<FeeSettlementDecision> {
  const currency = (args.currency ?? 'USD').toUpperCase();
  const policy = await getFeeSettlementPolicy(args.businessId, currency);
  const outstandingCents = await getOutstandingFeeCents(args.businessId, currency, args.excludeFeeAssessmentId);
  const candidate = Math.round(Number(args.candidateAmountCents));
  const threshold = policy.thresholdCents;

  if (outstandingCents <= threshold) {
    return {
      allowed: true,
      action: 'PAY',
      mode: policy.mode,
      thresholdCents: threshold,
      outstandingCents,
      candidateAmountCents: candidate,
      netAmountCents: candidate,
      policyId: policy.id,
    };
  }

  if (policy.mode === 'PAY') {
    // Explicit PAY: never hold or net. The default fallback is PAY so a
    // merchant is not blocked just because no policy row exists; the operator
    // can create a HOLD/NET/BLOCK policy to enforce the conditional rule.
    return {
      allowed: true,
      action: 'PAY',
      mode: 'PAY',
      thresholdCents: threshold,
      outstandingCents,
      candidateAmountCents: candidate,
      netAmountCents: candidate,
      policyId: policy.id,
    };
  }

  if (policy.mode === 'BLOCK') {
    return {
      allowed: false,
      action: 'BLOCK',
      mode: policy.mode,
      thresholdCents: threshold,
      outstandingCents,
      candidateAmountCents: candidate,
      netAmountCents: 0,
      reason: 'fee_settlement_block',
      policyId: policy.id,
    };
  }

  if (policy.mode === 'HOLD') {
    return {
      allowed: false,
      action: 'HOLD',
      mode: policy.mode,
      thresholdCents: threshold,
      outstandingCents,
      candidateAmountCents: candidate,
      netAmountCents: 0,
      reason: 'fee_settlement_hold',
      policyId: policy.id,
    };
  }

  const netAmountCents = candidate - outstandingCents;
  if (netAmountCents <= 0) {
    return {
      allowed: false,
      action: 'BLOCK',
      mode: policy.mode,
      thresholdCents: threshold,
      outstandingCents,
      candidateAmountCents: candidate,
      netAmountCents: 0,
      reason: 'fee_settlement_net_exceeds_payout',
      policyId: policy.id,
    };
  }

  logger.info(
    `[FeeSettlement] NET ${args.businessId}/${currency}: outstanding ${outstandingCents}c ` +
      `netted from ${candidate}c -> ${netAmountCents}c (policy ${policy.id}).`,
  );
  return {
    allowed: true,
    action: 'NET',
    mode: policy.mode,
    thresholdCents: threshold,
    outstandingCents,
    candidateAmountCents: candidate,
    netAmountCents,
    policyId: policy.id,
  };
}