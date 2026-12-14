import { prisma } from '../utils/database';
import { AgentIdentity } from './agentCrmTools.service';
import { logAgentAction } from './agentAudit.service';
import { getAttestationsForPassport } from './trustOnchain.service';
import { disputeService } from './dispute.service';
import { trustAttestationService } from './trustAttestation.service';
import { ptpEngine } from '../protocol/ptp.spec';

const scope = (id: string) => ({ OR: [{ businessId: id }, { serviceBusinessId: id }] });

async function audit(user: AgentIdentity, action: string, resourceType: string, resourceId?: string) {
  if (!user?.agentKeyId) return;
  await logAgentAction({
    agentKeyId: user.agentKeyId,
    agentId: user.agentId ?? null,
    userId: user.id,
    action,
    resourceType,
    resourceId: resourceId ?? null,
    status: 'success',
  });
}

export const agentTrustTools = {
  verifyAttestation(attestation: unknown) {
    if (!attestation || typeof attestation !== 'object') {
      throw new Error('attestation must be an object');
    }
    return trustAttestationService.verify(attestation as any);
  },

  verifyAgentPassport(attestation: unknown) {
    if (!attestation || typeof attestation !== 'object') {
      throw new Error('agentAttestation must be an object');
    }
    return ptpEngine.verifyAgentPassport(attestation as any);
  },

  async getMyTrustPassport(user: AgentIdentity) {
    const passport = await prisma.trustPassport.findFirst({
      where: { userId: user.id },
      select: {
        id: true,
        handle: true,
        displayName: true,
        category: true,
        visibility: true,
        paymentScore: true,
        showUpScore: true,
        deliveryScore: true,
        verifiedIdentity: true,
        claimsCount: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!passport) {
      return {
        found: false,
        message: 'No Trust Passport exists yet for this account. Create one in Pabandi Trust OS.',
      };
    }
    const attestations = await getAttestationsForPassport(passport.id).catch(() => []);
    return {
      found: true,
      passport,
      onchain: {
        verifiedCount: attestations.length,
        latestExplorerUrl: attestations[0]?.explorerUrl || null,
        attestations: attestations.slice(0, 10),
      },
    };
  },

  async resolveTrustProfile(identifier: string) {
    const clean = String(identifier || '').trim().replace(/^@/, '');
    if (!clean) throw new Error('identifier (passportId or handle) is required');

    const passport = await prisma.trustPassport.findFirst({
      where: {
        visibility: 'PUBLIC',
        OR: [{ id: clean }, { handle: { equals: clean, mode: 'insensitive' } }],
      },
      select: {
        id: true,
        handle: true,
        displayName: true,
        category: true,
        visibility: true,
        paymentScore: true,
        showUpScore: true,
        deliveryScore: true,
        verifiedIdentity: true,
        claimsCount: true,
        createdAt: true,
      },
    });
    if (!passport) {
      return { found: false, identifier: clean };
    }
    const attestations = await getAttestationsForPassport(passport.id).catch(() => []);
    return {
      found: true,
      profile: {
        ...passport,
        onchainVerifiedCount: attestations.length,
        latestExplorerUrl: attestations[0]?.explorerUrl || null,
      },
    };
  },

  async issueTrustDisclosure(
    user: AgentIdentity,
    input: { audienceBusinessId?: string; minScore?: number; ttlHours?: number } = {},
  ) {
    const passport = await prisma.trustPassport.findFirst({
      where: { userId: user.id },
      select: {
        id: true,
        handle: true,
        displayName: true,
        paymentScore: true,
        showUpScore: true,
        deliveryScore: true,
        verifiedIdentity: true,
      },
    });
    if (!passport) throw new Error('No Trust Passport found for this user');

    const { ptpEngine } = await import('../protocol/ptp.spec');
    const avgScore = Math.round(
      ((passport.paymentScore ?? 500) + (passport.showUpScore ?? 500) + (passport.deliveryScore ?? 500)) / 3,
    );
    const normalized100 = Math.min(100, Math.max(0, Math.round(avgScore / 10)));
    const ttlHours = Math.min(Math.max(Number(input.ttlHours || 24), 1), 168);
    const frontend = process.env.FRONTEND_URL || 'https://pabandi.com';

    let signedDisclosure: unknown = null;
    try {
      signedDisclosure = ptpEngine.issueAttestation(
        passport.id,
        user.businessId ? 'BUSINESS' : 'INDIVIDUAL',
        normalized100,
        { direction: 'STEADY', momentum: 0, confidence: passport.verifiedIdentity ? 0.9 : 0.6 },
        undefined,
        input.minScore !== undefined ? Number(input.minScore) : undefined,
      );
    } catch {
      signedDisclosure = {
        passportId: passport.id,
        handle: passport.handle,
        score: normalized100,
        meetsThreshold: input.minScore !== undefined ? normalized100 >= Number(input.minScore) : true,
        expiresAt: new Date(Date.now() + ttlHours * 3600 * 1000).toISOString(),
      };
    }

    await audit(user, 'trust.disclosure.issue', 'trust_passport', passport.id);
    return {
      passportId: passport.id,
      handle: passport.handle,
      publicProfileUrl: `${frontend}/trust/${passport.handle || passport.id}`,
      disclosure: signedDisclosure,
    };
  },

  async explainClientScore(user: AgentIdentity, clientId: string) {
    const businessId = user.businessId;
    if (!businessId) throw new Error('This agent key is not linked to a business');
    const targetId = String(clientId || '').trim();
    const client = await prisma.crmClient.findFirst({
      where: { id: targetId, ...scope(businessId) },
      select: { id: true, name: true, status: true },
    });
    if (!client) return null;
    const { getClientIntelligence, recommendTerms } = await import('./crmIntelligence.service');
    const [intelligence, terms] = await Promise.all([
      getClientIntelligence(targetId, businessId),
      recommendTerms(targetId, businessId),
    ]);
    return {
      client,
      intelligence,
      recommendedTerms: terms,
    };
  },

  async listDisputes(user: AgentIdentity, params: { status?: string; limit?: number } = {}) {
    const take = Math.min(Math.max(Number(params.limit) || 20, 1), 50);
    const where: any = {
      OR: [{ reportedById: user.id }, { userId: user.id }],
    };
    if (params.status) where.sulhaState = String(params.status).toUpperCase();
    return prisma.dispute.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        type: true,
        contextType: true,
        contextId: true,
        description: true,
        outcome: true,
        sulhaState: true,
        resolutionBps: true,
        evidenceUrls: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  },

  async getDispute(user: AgentIdentity, disputeId: string) {
    const id = String(disputeId || '').trim();
    if (!id) throw new Error('disputeId is required');
    const dispute = await prisma.dispute.findFirst({
      where: {
        id,
        OR: [{ reportedById: user.id }, { userId: user.id }],
      },
      include: {
        messages: { orderBy: { createdAt: 'asc' }, take: 50 },
      },
    });
    return dispute;
  },

  async openDispute(
    user: AgentIdentity,
    input: { contextType?: string; contextId: string; againstId: string; reason: string; evidenceUrls?: string[] },
  ) {
    const contextId = String(input.contextId || '').trim();
    const againstId = String(input.againstId || '').trim();
    const reason = String(input.reason || '').trim();
    if (!contextId || !againstId || !reason) {
      throw new Error('contextId, againstId, and reason are required');
    }
    const dispute = await disputeService.fileContextDispute({
      contextType: String(input.contextType || 'BOOKING'),
      contextId,
      filedById: user.id,
      againstId,
      reason,
      evidenceUrls: Array.isArray(input.evidenceUrls) ? input.evidenceUrls.map(String) : [],
      stakedAmount: 0,
    });
    await audit(user, 'sulha.dispute.open', 'dispute', (dispute as any).id);
    return dispute;
  },

  async submitDisputeEvidence(
    user: AgentIdentity,
    input: { disputeId: string; summary: string; url?: string },
  ) {
    const disputeId = String(input.disputeId || '').trim();
    const summary = String(input.summary || '').trim().slice(0, 2000);
    if (!disputeId || !summary) throw new Error('disputeId and summary are required');

    const dispute = await prisma.dispute.findFirst({
      where: {
        id: disputeId,
        OR: [{ reportedById: user.id }, { userId: user.id }],
      },
    });
    if (!dispute) throw new Error('Dispute not found or you are not a party to it');

    const nextEvidenceUrls = input.url
      ? Array.from(new Set([...(dispute.evidenceUrls || []), String(input.url)]))
      : dispute.evidenceUrls;

    const [updated] = await Promise.all([
      prisma.dispute.update({
        where: { id: dispute.id },
        data: {
          evidenceUrls: nextEvidenceUrls,
          sulhaState: dispute.sulhaState === 'OPEN' ? 'EVIDENCE' : dispute.sulhaState,
        },
      }),
      prisma.disputeMessage.create({
        data: {
          disputeId: dispute.id,
          authorId: user.id,
          body: input.url ? `${summary}\nEvidence URL: ${input.url}` : summary,
        },
      }),
    ]);

    await audit(user, 'sulha.dispute.evidence', 'dispute', dispute.id);
    return {
      disputeId: updated.id,
      sulhaState: updated.sulhaState,
      evidenceCount: updated.evidenceUrls.length,
    };
  },
};
