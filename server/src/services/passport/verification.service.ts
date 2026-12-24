import {
  VerificationEvidence,
  VerificationHolderType,
  VerificationMethod,
  VerificationStatus,
  VerificationType,
} from '@prisma/client';
import { prisma } from '../../utils/database';
import { CustomError } from '../../middleware/errorHandler';
import { getRequirements, Vertical } from './requirements';
import { EligibilityReason, evaluateEligibility } from './eligibility';
import { QualitySignals, buildQualitySignals, buildPublicSummary } from './publicSummary';

const TRANSITIONS: Record<VerificationStatus, VerificationStatus[]> = {
  UNVERIFIED: [VerificationStatus.PENDING, VerificationStatus.VERIFIED, VerificationStatus.REJECTED, VerificationStatus.REVOKED],
  PENDING: [VerificationStatus.VERIFIED, VerificationStatus.REJECTED, VerificationStatus.REVOKED],
  VERIFIED: [VerificationStatus.REVOKED],
  EXPIRED: [VerificationStatus.REVOKED],
  REVOKED: [],
  REJECTED: [],
};

const EXPIRY_REQUIRED: VerificationType[] = [
  VerificationType.STATE_LICENSE,
  VerificationType.TRADE_LICENSE,
  VerificationType.INSURANCE_COI,
];

export interface CreateEvidenceInput {
  holderType: VerificationHolderType;
  holderId: string;
  type: VerificationType;
  issuer?: string | null;
  jurisdiction?: string | null;
  identifierNumber?: string | null;
  issuedAt?: Date | null;
  expiresAt?: Date | null;
  notes?: string | null;
}

export interface SubmitResultInput {
  status: VerificationStatus;
  method?: VerificationMethod | null;
  expiresAt?: Date | null;
  sourceUrl?: string | null;
  sourceSnapshotHash?: string | null;
  sourceStorageKey?: string | null;
  notes?: string | null;
  issuer?: string | null;
  jurisdiction?: string | null;
  identifierNumber?: string | null;
  issuedAt?: Date | null;
}

export interface QueueFilter {
  status?: VerificationStatus;
  type?: VerificationType;
  limit?: number;
}

function assertTransition(from: VerificationStatus, to: VerificationStatus): void {
  if (!TRANSITIONS[from]?.includes(to)) {
    throw new CustomError(`Cannot move evidence from ${from} to ${to}`, 409);
  }
}

function requireExpiryOnVerify(
  type: VerificationType,
  expiresAt: Date | null,
  metadata: unknown,
): void {
  if (!EXPIRY_REQUIRED.includes(type) || expiresAt) return;
  const meta = (metadata ?? {}) as { nonExpiring?: boolean };
  if (meta.nonExpiring !== true) {
    throw new CustomError(`${type} must have an expiry date to be verified`, 400);
  }
}

export async function createEvidence(input: CreateEvidenceInput, actorId: string): Promise<VerificationEvidence> {
  const evidence = await prisma.verificationEvidence.create({
    data: {
      holderType: input.holderType,
      holderId: input.holderId,
      type: input.type,
      issuer: input.issuer ?? null,
      jurisdiction: input.jurisdiction ?? null,
      identifierNumber: input.identifierNumber ?? null,
      issuedAt: input.issuedAt ?? null,
      expiresAt: input.expiresAt ?? null,
      status: VerificationStatus.UNVERIFIED,
      method: null,
      sourceUrl: null,
      sourceSnapshotHash: null,
      sourceStorageKey: null,
      checkedBy: null,
      checkedAt: null,
      notes: input.notes ?? null,
      metadataJson: { submittedBy: actorId, submittedAt: new Date().toISOString() },
    },
  });

  await prisma.verificationAudit.create({
    data: {
      evidenceId: evidence.id,
      action: 'CREATED',
      toStatus: VerificationStatus.UNVERIFIED,
      reviewerId: actorId,
      metadataJson: { holderType: input.holderType, holderId: input.holderId, type: input.type },
    },
  });

  return evidence;
}

export async function submitResult(
  evidenceId: string,
  input: SubmitResultInput,
  reviewerId: string,
): Promise<VerificationEvidence> {
  return prisma.$transaction(async (tx) => {
    const current = await tx.verificationEvidence.findUnique({ where: { id: evidenceId } });
    if (!current) throw new CustomError('Verification evidence not found', 404);

    assertTransition(current.status, input.status);

    if (input.status === VerificationStatus.VERIFIED) {
      requireExpiryOnVerify(current.type, input.expiresAt ?? current.expiresAt, current.metadataJson);
    }

    const updated = await tx.verificationEvidence.update({
      where: { id: evidenceId },
      data: {
        status: input.status,
        method: input.method ?? current.method,
        expiresAt: input.expiresAt !== undefined ? input.expiresAt : current.expiresAt,
        sourceUrl: input.sourceUrl !== undefined ? input.sourceUrl : current.sourceUrl,
        sourceSnapshotHash:
          input.sourceSnapshotHash !== undefined ? input.sourceSnapshotHash : current.sourceSnapshotHash,
        sourceStorageKey:
          input.sourceStorageKey !== undefined ? input.sourceStorageKey : current.sourceStorageKey,
        notes: input.notes !== undefined ? input.notes : current.notes,
        issuer: input.issuer !== undefined ? input.issuer : current.issuer,
        jurisdiction: input.jurisdiction !== undefined ? input.jurisdiction : current.jurisdiction,
        identifierNumber:
          input.identifierNumber !== undefined ? input.identifierNumber : current.identifierNumber,
        issuedAt: input.issuedAt !== undefined ? input.issuedAt : current.issuedAt,
        checkedBy: reviewerId,
        checkedAt: new Date(),
      },
    });

    await tx.verificationAudit.create({
      data: {
        evidenceId,
        action: input.status === VerificationStatus.REVOKED ? 'REVOKED' : 'STATUS_CHANGED',
        fromStatus: current.status,
        toStatus: input.status,
        method: input.method ?? current.method,
        reviewerId,
        notes: input.notes ?? null,
        metadataJson: {
          previousStatus: current.status,
          nextStatus: input.status,
          sourceUrl: updated.sourceUrl,
        },
      },
    });

    return updated;
  });
}

export async function revokeEvidence(
  evidenceId: string,
  reviewerId: string,
  reason: string,
): Promise<VerificationEvidence> {
  return prisma.$transaction(async (tx) => {
    const current = await tx.verificationEvidence.findUnique({ where: { id: evidenceId } });
    if (!current) throw new CustomError('Verification evidence not found', 404);
    assertTransition(current.status, VerificationStatus.REVOKED);

    const updated = await tx.verificationEvidence.update({
      where: { id: evidenceId },
      data: { status: VerificationStatus.REVOKED, notes: reason, checkedBy: reviewerId, checkedAt: new Date() },
    });

    await tx.verificationAudit.create({
      data: {
        evidenceId,
        action: 'REVOKED',
        fromStatus: current.status,
        toStatus: VerificationStatus.REVOKED,
        reviewerId,
        notes: reason,
      },
    });

    return updated;
  });
}

export async function getEvidenceDetail(evidenceId: string) {
  const evidence = await prisma.verificationEvidence.findUnique({ where: { id: evidenceId } });
  if (!evidence) throw new CustomError('Verification evidence not found', 404);
  const audit = await prisma.verificationAudit.findMany({
    where: { evidenceId },
    orderBy: { createdAt: 'asc' },
  });
  return { evidence, audit };
}

export async function getQueue(filter: QueueFilter = {}) {
  const limit = Math.max(1, Math.min(100, filter.limit ?? 50));
  const rows = await prisma.verificationEvidence.findMany({
    where: {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.type ? { type: filter.type } : {}),
    },
    orderBy: { checkedAt: 'asc' },
    take: limit,
  });

  const businessIds = rows.filter((r) => r.holderType === 'BUSINESS').map((r) => r.holderId);
  const userIds = rows.filter((r) => r.holderType !== 'BUSINESS').map((r) => r.holderId);

  const [businesses, users] = await Promise.all([
    businessIds.length
      ? prisma.business.findMany({ where: { id: { in: businessIds } }, select: { id: true, name: true, state: true } })
      : Promise.resolve([]),
    userIds.length
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : Promise.resolve([]),
  ]);

  const businessById = new Map(businesses.map((b) => [b.id, b]));
  const userById = new Map(users.map((u) => [u.id, u]));

  const items = rows.map((row) => {
    const business = row.holderType === 'BUSINESS' ? businessById.get(row.holderId) : null;
    const user = row.holderType !== 'BUSINESS' ? userById.get(row.holderId) : null;
    return {
      ...row,
      holder: business
        ? { name: business.name, state: business.state }
        : user
          ? { name: `${user.firstName} ${user.lastName}`.trim() }
          : null,
    };
  });

  // Hash-only legacy businesses have no evidence rows, so they would never
  // appear in a status-filtered queue. Surface them explicitly as LEGACY_HASH_ONLY
  // so a reviewer can convert them; they remain ineligible in the gate.
  const legacy = await getLegacyHashOnlyBusinesses(limit);
  const legacyItems = legacy.map((business) => ({
    id: `legacy:${business.id}`,
    evidenceId: null,
    holderType: 'BUSINESS',
    holderId: business.id,
    type: 'LEGACY_HASH_ONLY',
    status: 'LEGACY_HASH_ONLY',
    method: null,
    sourceUrl: null,
    sourceSnapshotHash: null,
    sourceStorageKey: null,
    checkedBy: null,
    checkedAt: null,
    notes: 'No verification evidence on file; legacy hash fields only.',
    legacyHashOnly: true,
    holder: { name: business.name, state: business.state },
  }));

  return [...items, ...legacyItems];
}

export async function evaluateBusinessEligibility(
  businessId: string,
  vertical: Vertical,
  services: string[] = [],
): Promise<{ eligible: boolean; reasons: EligibilityReason[]; requirements: ReturnType<typeof evaluateEligibility>['requirements'] }> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      id: true,
      state: true,
      owner: { select: { trustPassport: { select: { fraudFlag: true } } } },
    },
  });
  if (!business) throw new CustomError('Business not found', 404);

  return evaluateHolderEligibility({
    holderType: 'BUSINESS',
    holderId: businessId,
    vertical,
    state: business.state,
    services,
    fraudFlag: business.owner?.trustPassport?.fraudFlag === true,
  });
}

export async function evaluateUserEligibility(
  userId: string,
  vertical: Vertical,
  state: string | null,
  services: string[] = [],
): Promise<{ eligible: boolean; reasons: EligibilityReason[]; requirements: ReturnType<typeof evaluateEligibility>['requirements'] }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, trustPassport: { select: { fraudFlag: true } } },
  });
  if (!user) throw new CustomError('User not found', 404);

  return evaluateHolderEligibility({
    holderType: 'USER',
    holderId: userId,
    vertical,
    state,
    services,
    fraudFlag: user.trustPassport?.fraudFlag === true,
  });
}

async function evaluateHolderEligibility(input: {
  holderType: VerificationHolderType;
  holderId: string;
  vertical: Vertical;
  state: string | null;
  services: string[];
  fraudFlag: boolean;
}): Promise<{ eligible: boolean; reasons: EligibilityReason[]; requirements: ReturnType<typeof evaluateEligibility>['requirements'] }> {
  const [evidence, requirements] = await Promise.all([
    prisma.verificationEvidence.findMany({ where: { holderType: input.holderType, holderId: input.holderId } }),
    getRequirements(input.vertical, input.state, { services: input.services }),
  ]);

  const result = evaluateEligibility({
    requirements,
    evidence,
    fraudFlag: input.fraudFlag,
  });

  return { eligible: result.eligible, reasons: result.reasons, requirements: result.requirements };
}

export async function getPublicSummaryForHolder(input: {
  holderType: VerificationHolderType;
  holderId: string;
  displayName: string;
  vertical: string | null;
  country: string | null;
  state: string | null;
  quality?: Partial<QualitySignals>;
  noRecord?: { sources: string[]; onDate: string } | null;
}) {
  const evidence = await prisma.verificationEvidence.findMany({
    where: { holderType: input.holderType, holderId: input.holderId },
  });

  return buildPublicSummary({
    holderType: input.holderType,
    holderId: input.holderId,
    displayName: input.displayName,
    vertical: input.vertical,
    country: input.country ?? null,
    state: input.state,
    evidence,
    quality: buildQualitySignals(input.quality ?? {}),
    noRecord: input.noRecord ?? null,
  });
}

export async function listEvidenceForHolder(holderType: VerificationHolderType, holderId: string) {
  return prisma.verificationEvidence.findMany({
    where: { holderType, holderId },
    orderBy: { createdAt: 'desc' },
  });
}

/** Businesses that carry legacy hashes but no evidence rows: manual conversion. */
export async function getLegacyHashOnlyBusinesses(limit = 100) {
  const candidates = await prisma.business.findMany({
    where: {
      OR: [{ licenseOrRegHash: { not: null } }, { insuranceProofHash: { not: null } }],
    },
    select: { id: true, name: true, state: true, licenseOrRegHash: true, insuranceProofHash: true },
    take: limit,
  });

  const withEvidence = await prisma.verificationEvidence.findMany({
    where: { holderType: 'BUSINESS', holderId: { in: candidates.map((c) => c.id) } },
    select: { holderId: true },
  });

  const evidenced = new Set(withEvidence.map((e) => e.holderId));
  return candidates.filter((c) => !evidenced.has(c.id));
}