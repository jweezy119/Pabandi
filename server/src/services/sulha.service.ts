import { DisputeOutcome } from '@prisma/client';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { safeReviewDispute } from './jev.service';
import { buildReceipt, hashPayload, receiptDigest, signReceipt } from './agentReceipts.service';

/**
 * Sulha: the arbitration workflow on top of the durable `Dispute` row.
 *
 * See docs/decisions/0001-dispute-as-sulha-substrate.md: `Dispute` is the
 * primitive and Sulha is the workflow, never a parallel model.
 *
 *   OPEN -> EVIDENCE -> REVIEW -> RECOMMENDED -> RESOLVED -> APPEALED
 *
 * AI only recommends (aiReview/aiConfidence). A human arbiter resolves, and a
 * resolution is sealed with a signed receipt whose hash is stored on the case.
 */

export type SulhaState =
  | 'OPEN'
  | 'EVIDENCE'
  | 'REVIEW'
  | 'RECOMMENDED'
  | 'RESOLVED'
  | 'APPEALED'
  | 'CLOSED';

export class SulhaError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = 'SulhaError';
  }
}

const EVIDENCE_STATES: SulhaState[] = ['OPEN', 'EVIDENCE', 'REVIEW', 'RECOMMENDED'];
const VOTING_STATES: SulhaState[] = ['EVIDENCE', 'REVIEW', 'RECOMMENDED'];

export interface Actor {
  id: string;
  role: string;
}

/**
 * Arbiters are platform staff, an explicit env allowlist, or an onboarded
 * `SulhaArbiter` row. The database check is last so staff and env-listed
 * arbiters keep working if the table is unavailable.
 */
export async function canArbitrate(actor: Actor): Promise<boolean> {
  if (actor.role === 'ADMIN' || actor.role === 'OPERATOR') return true;
  const allowed = (process.env.SULHA_ARBITER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  if (allowed.includes(actor.id)) return true;

  const registered = await prisma.sulhaArbiter.findUnique({
    where: { userId: actor.id },
    select: { active: true },
  });
  return Boolean(registered?.active);
}

function assertState(state: string, allowed: SulhaState[], action: string): void {
  if (!allowed.includes(state as SulhaState)) {
    throw new SulhaError(`${action} is not allowed in state ${state}`, 409);
  }
}

function outcomeFor(businessBps: number): DisputeOutcome {
  if (businessBps <= 0) return DisputeOutcome.REFUNDED;
  if (businessBps >= 10_000) return DisputeOutcome.MERCHANT_FAVORED;
  return DisputeOutcome.SPLIT;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[middle - 1] + sorted[middle]) / 2)
    : sorted[middle];
}

async function loadCase(disputeId: string) {
  const dispute = await prisma.dispute.findUnique({ where: { id: disputeId } });
  if (!dispute) throw new SulhaError('Dispute not found', 404);
  return dispute;
}

export const sulhaService = {
  /**
   * File a case and move it to EVIDENCE. The AI review is best-effort: with no
   * model configured the case is still valid, just without a recommendation.
   */
  async openCase(params: {
    contextType: string;
    contextId: string;
    filedById: string;
    againstId: string;
    reason: string;
    evidenceUrls?: string[];
    stakedAmount?: number;
  }) {
    if (!params.contextType || !params.contextId || !params.againstId || !params.reason) {
      throw new SulhaError('contextType, contextId, againstId and reason are required');
    }

    const dispute = await prisma.dispute.create({
      data: {
        reportedById: params.filedById,
        userId: params.againstId,
        type: 'POOR_SERVICE',
        description: params.reason,
        evidenceUrls: params.evidenceUrls ?? [],
        outcome: DisputeOutcome.PENDING,
        stakedAmount: params.stakedAmount ?? 0,
        contextType: params.contextType,
        contextId: params.contextId,
        sulhaState: 'EVIDENCE',
      },
    });

    const review = await safeReviewDispute({
      description: params.reason,
      evidenceUrls: params.evidenceUrls,
    });
    if (!review) return dispute;

    return prisma.dispute.update({
      where: { id: dispute.id },
      data: { aiReview: review.raw as never, aiConfidence: review.confidence },
    });
  },

  /** A party or an arbiter adds evidence while the case is still open. */
  async addEvidence(disputeId: string, actor: Actor, evidenceUrls: string[]) {
    if (!Array.isArray(evidenceUrls) || evidenceUrls.length === 0) {
      throw new SulhaError('evidenceUrls must be a non-empty array');
    }
    const dispute = await loadCase(disputeId);
    assertState(dispute.sulhaState, EVIDENCE_STATES, 'Adding evidence');

    const isParty = actor.id === dispute.reportedById || actor.id === dispute.userId;
    if (!isParty && !(await canArbitrate(actor))) {
      throw new SulhaError('Only the parties or an arbiter may add evidence', 403);
    }

    return prisma.dispute.update({
      where: { id: disputeId },
      data: {
        evidenceUrls: { push: evidenceUrls },
        sulhaState: dispute.sulhaState === 'OPEN' ? 'EVIDENCE' : dispute.sulhaState,
      },
    });
  },

  /** Ask the configured model for a recommendation. It never resolves the case. */
  async requestRecommendation(disputeId: string) {
    const dispute = await loadCase(disputeId);
    assertState(dispute.sulhaState, ['EVIDENCE', 'REVIEW'], 'Requesting a recommendation');

    const review = await safeReviewDispute({
      description: dispute.description ?? '',
      evidenceUrls: dispute.evidenceUrls,
    });
    if (!review) {
      throw new SulhaError('AI review is not configured or unavailable', 503);
    }

    return prisma.dispute.update({
      where: { id: disputeId },
      data: {
        aiReview: review.raw as never,
        aiConfidence: review.confidence,
        sulhaState: 'RECOMMENDED',
      },
    });
  },

  /** Record one arbiter's split. One vote per arbiter per case. */
  async castVote(params: {
    disputeId: string;
    arbiter: Actor;
    voteForId: string;
    businessBps?: number;
    reason?: string;
  }) {
    if (!(await canArbitrate(params.arbiter))) {
      throw new SulhaError('Only an arbiter may vote', 403);
    }

    const dispute = await loadCase(params.disputeId);
    assertState(dispute.sulhaState, VOTING_STATES, 'Voting');
    if (params.voteForId !== dispute.userId && params.voteForId !== dispute.reportedById) {
      throw new SulhaError('voteForId must be one of the parties');
    }

    // Backwards-compatible default: voting for the accused merchant means the
    // merchant keeps everything, voting for the reporter means a full refund.
    const businessBps =
      params.businessBps ?? (params.voteForId === dispute.userId ? 10_000 : 0);
    if (!Number.isInteger(businessBps) || businessBps < 0 || businessBps > 10_000) {
      throw new SulhaError('businessBps must be an integer between 0 and 10000');
    }

    const vote = await prisma.sulhaVote.upsert({
      where: { disputeId_arbiterId: { disputeId: params.disputeId, arbiterId: params.arbiter.id } },
      create: {
        disputeId: params.disputeId,
        arbiterId: params.arbiter.id,
        voteForId: params.voteForId,
        businessBps,
        reason: params.reason,
      },
      update: {
        voteForId: params.voteForId,
        businessBps,
        reason: params.reason,
      },
    });

    // The first vote moves the case into review; no AI recommendation needed.
    if (dispute.sulhaState === 'EVIDENCE') {
      await prisma.dispute.update({
        where: { id: params.disputeId },
        data: { sulhaState: 'REVIEW' },
      });
    }
    return vote;
  },

  /**
   * Resolve the case. An explicit split from an arbiter wins; otherwise the
   * median of the recorded votes is used. The resolution is sealed with a
   * signed receipt (unsigned only when no signing key is configured).
   */
  async resolveCase(params: {
    disputeId: string;
    resolver: Actor;
    businessBps?: number;
    reason?: string;
  }) {
    if (!(await canArbitrate(params.resolver))) {
      throw new SulhaError('Only an arbiter may resolve', 403);
    }
    const dispute = await loadCase(params.disputeId);
    assertState(dispute.sulhaState, ['REVIEW', 'RECOMMENDED'], 'Resolving');

    let businessBps = params.businessBps;
    if (businessBps === undefined) {
      const votes = await prisma.sulhaVote.findMany({ where: { disputeId: params.disputeId } });
      if (votes.length === 0) throw new SulhaError('No votes recorded and no split provided', 409);
      businessBps = median(votes.map((vote) => vote.businessBps));
    }
    if (!Number.isInteger(businessBps) || businessBps < 0 || businessBps > 10_000) {
      throw new SulhaError('businessBps must be an integer between 0 and 10000');
    }

    const outcome = outcomeFor(businessBps);
    let receipt = buildReceipt({
      issuer: { id: 'did:web:api.pabandi.com', kid: 'pabandi-harness-1' },
      agent: { id: `sulha:${params.resolver.id}`, owner: params.resolver.id, passportJti: null },
      request: {
        protocol: 'http',
        method: 'sulha/resolve',
        tool: 'sulha.resolve',
        argsHash: hashPayload({ disputeId: params.disputeId, businessBps }),
        nonce: params.disputeId,
        idempotencyKey: params.disputeId,
      },
      policy: { policyId: 'sulha-arbitration', decision: 'allow', requiresHuman: true },
      result: { status: 'ok', outputHash: hashPayload({ outcome }), errorCode: null },
      attestations: [{ type: 'sulha.resolved', reference: params.disputeId }],
      prev: null,
    });
    try {
      receipt = signReceipt(receipt);
    } catch {
      logger.warn('[Sulha] resolution receipt stored unsigned: no AGENT_RECEIPT_PRIVATE_KEY');
    }
    const resolutionHash = receiptDigest(receipt);

    return prisma.dispute.update({
      where: { id: params.disputeId },
      data: {
        sulhaState: 'RESOLVED',
        outcome,
        resolutionBps: businessBps,
        resolutionHash,
        resolutionReceipt: receipt as never,
        resolvedAt: new Date(),
        description: params.reason
          ? `${dispute.description ?? ''}\n\nResolution: ${params.reason}`.trim()
          : dispute.description,
      },
    });
  },

  /** A party may appeal a resolved case once; the appeal is a new linked case. */
  async appealCase(params: { disputeId: string; filedById: string; reason: string }) {
    const dispute = await loadCase(params.disputeId);
    assertState(dispute.sulhaState, ['RESOLVED'], 'Appealing');

    if (params.filedById !== dispute.reportedById && params.filedById !== dispute.userId) {
      throw new SulhaError('Only a party to the case may appeal', 403);
    }
    if (!params.reason?.trim()) throw new SulhaError('A reason is required to appeal');

    const existing = await prisma.dispute.findFirst({ where: { appealedFromId: dispute.id } });
    if (existing) throw new SulhaError('This case has already been appealed', 409);

    const appeal = await prisma.dispute.create({
      data: {
        reportedById: params.filedById,
        userId: params.filedById === dispute.userId ? dispute.reportedById : dispute.userId,
        type: dispute.type,
        description: `APPEAL of ${dispute.id}: ${params.reason}`,
        evidenceUrls: dispute.evidenceUrls,
        outcome: DisputeOutcome.PENDING,
        contextType: dispute.contextType,
        contextId: dispute.contextId,
        sulhaState: 'EVIDENCE',
        appealedFromId: dispute.id,
      },
    });

    await prisma.dispute.update({ where: { id: dispute.id }, data: { sulhaState: 'APPEALED' } });
    return appeal;
  },

  // ── Arbiter onboarding ────────────────────────────────────────────────
  async registerArbiter(params: {
    actor: Actor;
    userId: string;
    expertise?: string[];
    stakePab?: number;
    notes?: string;
  }) {
    if (params.actor.role !== 'ADMIN') {
      throw new SulhaError('Only an admin may onboard an arbiter', 403);
    }
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { id: true },
    });
    if (!user) throw new SulhaError('User not found', 404);

    return prisma.sulhaArbiter.upsert({
      where: { userId: params.userId },
      create: {
        userId: params.userId,
        expertise: params.expertise ?? [],
        stakePab: params.stakePab ?? 0,
        notes: params.notes,
      },
      update: {
        active: true,
        ...(params.expertise ? { expertise: params.expertise } : {}),
        ...(params.stakePab !== undefined ? { stakePab: params.stakePab } : {}),
        ...(params.notes !== undefined ? { notes: params.notes } : {}),
      },
    });
  },

  async deactivateArbiter(params: { actor: Actor; userId: string }) {
    if (params.actor.role !== 'ADMIN') {
      throw new SulhaError('Only an admin may remove an arbiter', 403);
    }
    const existing = await prisma.sulhaArbiter.findUnique({ where: { userId: params.userId } });
    if (!existing) throw new SulhaError('Arbiter not found', 404);
    return prisma.sulhaArbiter.update({
      where: { userId: params.userId },
      data: { active: false },
    });
  },

  async listArbiters() {
    return prisma.sulhaArbiter.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
  },

  /** Open cases for the arbitration queue, oldest first. */
  async listOpenCases(limit = 25) {
    return prisma.dispute.findMany({
      where: { sulhaState: { in: ['EVIDENCE', 'REVIEW', 'RECOMMENDED'] } },
      orderBy: { createdAt: 'asc' },
      take: Math.min(Math.max(Math.trunc(limit) || 25, 1), 100),
      select: {
        id: true,
        contextType: true,
        contextId: true,
        sulhaState: true,
        outcome: true,
        aiConfidence: true,
        description: true,
        createdAt: true,
      },
    });
  },

  async getCase(disputeId: string) {
    const dispute = await prisma.dispute.findUnique({
      where: { id: disputeId },
      include: { sulhaVotes: { orderBy: { createdAt: 'asc' } } },
    });
    if (!dispute) throw new SulhaError('Dispute not found', 404);
    return dispute;
  },
};
