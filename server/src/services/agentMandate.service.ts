/**
 * agentMandate.service.ts — Agent Mandates & Identity-Bound KYA Verification (RFC 0001).
 *
 * Enforces:
 * 1. Identity-bound KYA (Know Your Agent): verifies that the AgentApiKey has a non-null
 *    `agentId` bound to an active, non-revoked, non-expired `AgentPassport` whose subject
 *    matches `AgentApiKey.agentId`.
 * 2. Atomic AgentMandate spend caps & shop allowlists inside a single Prisma transaction
 *    so concurrent requests cannot race past `maxTotalUsd`.
 */

import crypto from 'crypto';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import type { AgentToolUser } from './agentTools.service';

export const TRUST_VERIFY_URL = '/api/v1/trust/verify';

export class MandateError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 403) {
    super(message);
    this.name = 'MandateError';
    this.code = code;
    this.status = status;
  }
}

export interface KyaVerificationSuccess {
  valid: true;
  passportId: string;
  agentId: string;
  riskBand: string;
  capabilities: string[];
}

export interface KyaVerificationFailure {
  valid: false;
  status: 403;
  code: 'KYA_REQUIRED';
  verify_url: string;
  error: string;
  reason: string;
}

export type KyaVerificationResult = KyaVerificationSuccess | KyaVerificationFailure;

function kyaFail(reason: string, error?: string): KyaVerificationFailure {
  return {
    valid: false,
    status: 403,
    code: 'KYA_REQUIRED',
    verify_url: TRUST_VERIFY_URL,
    error: error || 'Valid identity-bound AgentPassport (KYA) is required for escrow and booking tools.',
    reason,
  };
}

/**
 * Verify that the calling agent's API key is bound to an active, non-revoked,
 * non-expired AgentPassport whose subject/agentId matches `user.agentId`.
 */
export async function verifyAgentKya(
  user?: AgentToolUser,
  args?: Record<string, unknown>,
): Promise<KyaVerificationResult> {
  if (!user || !user.agentKeyId) {
    return kyaFail('missing_agent_key', 'An authenticated agent API key bound to an AgentPassport is required.');
  }

  const boundAgentId = typeof user.agentId === 'string' ? user.agentId.trim() : '';
  if (!boundAgentId) {
    return kyaFail(
      'agent_id_missing_on_key',
      'AgentApiKey.agentId is null or unbound. Bind this key to an active AgentPassport before invoking escrow or booking tools.',
    );
  }

  const rawKya = (args?.kya && typeof args.kya === 'object' ? (args.kya as Record<string, unknown>) : undefined);
  const requestedPassportId =
    (typeof rawKya?.passportId === 'string' && rawKya.passportId.trim()) ||
    (typeof args?.agentPassportId === 'string' && args.agentPassportId.trim()) ||
    (typeof user.agentPassportId === 'string' && user.agentPassportId.trim()) ||
    '';

  const requestedAgentId =
    (typeof rawKya?.agentId === 'string' && rawKya.agentId.trim()) || '';

  if (requestedAgentId && requestedAgentId !== boundAgentId) {
    return kyaFail(
      'agent_id_mismatch',
      `KYA agentId "${requestedAgentId}" does not match AgentApiKey.agentId "${boundAgentId}".`,
    );
  }

  let passport: {
    passportId: string;
    agentId: string;
    ownerUserId?: string | null;
    capabilities: string[];
    riskBand: string;
    expiresAt: Date | null;
    revokedAt: Date | null;
    credential?: unknown;
  } | null = null;

  try {
    if (requestedPassportId) {
      passport = await prisma.agentPassport.findUnique({
        where: { passportId: requestedPassportId },
        select: {
          passportId: true,
          agentId: true,
          ownerUserId: true,
          capabilities: true,
          riskBand: true,
          expiresAt: true,
          revokedAt: true,
          credential: true,
        },
      });
    } else {
      passport = await prisma.agentPassport.findFirst({
        where: { agentId: boundAgentId },
        orderBy: { createdAt: 'desc' },
        select: {
          passportId: true,
          agentId: true,
          ownerUserId: true,
          capabilities: true,
          riskBand: true,
          expiresAt: true,
          revokedAt: true,
          credential: true,
        },
      });
    }
  } catch (err: any) {
    logger.warn(`[KYA] AgentPassport lookup failed: ${err?.message || err}`);
    return kyaFail('passport_lookup_failed', 'Unable to verify AgentPassport status.');
  }

  if (!passport) {
    return kyaFail('passport_not_found', `No AgentPassport found for agent "${boundAgentId}".`);
  }

  // Identity binding check: passport.agentId (or credential.subject.id / did) must match AgentApiKey.agentId
  const credSubjectId = (passport.credential as any)?.subject?.id;
  const identityMatches =
    passport.agentId === boundAgentId ||
    (typeof credSubjectId === 'string' && credSubjectId === boundAgentId);

  if (!identityMatches) {
    return kyaFail(
      'passport_identity_mismatch',
      `AgentPassport "${passport.passportId}" is bound to "${passport.agentId}", not "${boundAgentId}".`,
    );
  }

  if (passport.revokedAt) {
    return kyaFail('passport_revoked', `AgentPassport "${passport.passportId}" has been revoked.`);
  }

  if (passport.expiresAt && new Date(passport.expiresAt).getTime() <= Date.now()) {
    return kyaFail('passport_expired', `AgentPassport "${passport.passportId}" has expired.`);
  }

  return {
    valid: true,
    passportId: passport.passportId,
    agentId: passport.agentId,
    riskBand: passport.riskBand,
    capabilities: passport.capabilities ?? [],
  };
}

export interface CreateMandateInput {
  agentKeyId: string;
  userId: string;
  maxTotalUsd: number;
  allowedShopIds?: string[];
  expiresAt: Date;
  nonce?: string;
}

export async function createAgentMandate(input: CreateMandateInput) {
  if (!input.agentKeyId || !input.userId) {
    throw new MandateError('INVALID_MANDATE', 'agentKeyId and userId are required', 400);
  }
  if (!Number.isFinite(input.maxTotalUsd) || input.maxTotalUsd <= 0) {
    throw new MandateError('INVALID_MANDATE', 'maxTotalUsd must be a positive number', 400);
  }
  if (!(input.expiresAt instanceof Date) || Number.isNaN(input.expiresAt.getTime()) || input.expiresAt.getTime() <= Date.now()) {
    throw new MandateError('INVALID_MANDATE', 'expiresAt must be a valid future timestamp', 400);
  }

  return prisma.agentMandate.create({
    data: {
      agentKeyId: input.agentKeyId,
      userId: input.userId,
      maxTotalUsd: input.maxTotalUsd,
      spentUsd: 0,
      allowedShopIds: input.allowedShopIds ?? [],
      expiresAt: input.expiresAt,
      nonce: input.nonce || crypto.randomBytes(16).toString('hex'),
      revoked: false,
    },
  });
}

export async function revokeAgentMandate(mandateId: string, userId: string) {
  const updated = await prisma.agentMandate.updateMany({
    where: { id: mandateId, userId },
    data: { revoked: true },
  });
  if (updated.count === 0) {
    throw new MandateError('MANDATE_NOT_FOUND', 'Agent mandate not found', 404);
  }
  return { revoked: true, mandateId };
}

export interface ReserveMandateSpendInput {
  mandateId?: string;
  agentKeyId: string;
  userId: string;
  shopId?: string;
  amountUsd: number;
}

export interface ReserveMandateSpendResult {
  mandateId: string;
  maxTotalUsd: number;
  spentUsd: number;
  remainingUsd: number;
}

/**
 * Atomically validates and reserves spend against an AgentMandate inside a single
 * Prisma transaction. Uses a conditional `updateMany` with `spentUsd <= maxTotalUsd - amountUsd`
 * so concurrent requests cannot race past the mandate cap.
 *
 * Returns `null` if no mandate is specified AND no active mandate exists for the key
 * (preserving backward compatibility when an agent operates solely under key-level caps).
 * If `mandateId` IS specified, missing/revoked/expired/over-limit mandates throw `MandateError`.
 */
export async function reserveMandateSpend(
  input: ReserveMandateSpendInput,
): Promise<ReserveMandateSpendResult | null> {
  if (!Number.isFinite(input.amountUsd) || input.amountUsd <= 0) {
    throw new MandateError('INVALID_AMOUNT', 'Mandate spend amount must be a positive number', 400);
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const mandate = input.mandateId
      ? await tx.agentMandate.findUnique({ where: { id: input.mandateId } })
      : await tx.agentMandate.findFirst({
          where: {
            agentKeyId: input.agentKeyId,
            userId: input.userId,
            revoked: false,
            expiresAt: { gt: now },
          },
          orderBy: { createdAt: 'desc' },
        });

    if (!mandate) {
      if (input.mandateId) {
        throw new MandateError('MANDATE_NOT_FOUND', `AgentMandate "${input.mandateId}" not found`, 403);
      }
      return null;
    }

    if (mandate.agentKeyId !== input.agentKeyId || mandate.userId !== input.userId) {
      throw new MandateError('MANDATE_OWNER_MISMATCH', 'AgentMandate does not belong to this agent key or user', 403);
    }

    if (mandate.revoked) {
      throw new MandateError('MANDATE_REVOKED', `AgentMandate "${mandate.id}" has been revoked`, 403);
    }

    if (new Date(mandate.expiresAt).getTime() <= now.getTime()) {
      throw new MandateError('MANDATE_EXPIRED', `AgentMandate "${mandate.id}" has expired`, 403);
    }

    if (
      Array.isArray(mandate.allowedShopIds) &&
      mandate.allowedShopIds.length > 0 &&
      (!input.shopId || !mandate.allowedShopIds.includes(input.shopId))
    ) {
      throw new MandateError(
        'MANDATE_SHOP_NOT_ALLOWED',
        `Shop "${input.shopId || 'unspecified'}" is not in AgentMandate allowedShopIds`,
        403,
      );
    }

    const maxAllowedPriorSpend = Number((mandate.maxTotalUsd - input.amountUsd).toFixed(6));
    const updated = await tx.agentMandate.updateMany({
      where: {
        id: mandate.id,
        revoked: false,
        expiresAt: { gt: now },
        spentUsd: { lte: maxAllowedPriorSpend },
      },
      data: {
        spentUsd: { increment: input.amountUsd },
      },
    });

    if (updated.count === 0) {
      throw new MandateError(
        'MANDATE_LIMIT_EXCEEDED',
        `AgentMandate spend limit exceeded (maxTotalUsd=${mandate.maxTotalUsd}, requested=${input.amountUsd})`,
        403,
      );
    }

    const refreshed = await tx.agentMandate.findUnique({
      where: { id: mandate.id },
      select: { id: true, maxTotalUsd: true, spentUsd: true },
    });
    const newSpent = refreshed?.spentUsd ?? Number((mandate.spentUsd + input.amountUsd).toFixed(2));
    return {
      mandateId: mandate.id,
      maxTotalUsd: mandate.maxTotalUsd,
      spentUsd: newSpent,
      remainingUsd: Math.max(0, Number((mandate.maxTotalUsd - newSpent).toFixed(2))),
    };
  });
}

export async function releaseMandateSpend(mandateId: string, amountUsd: number): Promise<void> {
  if (!mandateId || !Number.isFinite(amountUsd) || amountUsd <= 0) return;
  await prisma.agentMandate
    .update({
      where: { id: mandateId },
      data: { spentUsd: { decrement: amountUsd } },
    })
    .catch((err) => {
      logger.error(`[AgentMandate] Failed to release reserved spend for ${mandateId}: ${err?.message || err}`);
    });
}
