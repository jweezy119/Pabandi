import { prisma } from '../utils/database';
import { logger } from '../utils/logger';

export interface BusinessTrustMetrics {
  subjectId: string;
  businessName?: string;
  trustScore: number;
  disputeRate: number;
}

/**
 * Fetch live or default trust metrics for a given user or business.
 *
 * This is the metrics half of what used to be `zkTrustProof.service.ts`. The
 * other half generated and "verified" a string prefixed `zkp_bbs_` with a
 * SHA-256 hash and a random nonce — no zero-knowledge proof, no BBS+, and a
 * verifier that accepted any `zkp_` string without checking a key. It had no
 * callers, so it was removed rather than renamed. The real proof path is the
 * ES256-signed VC in `trust.routes.ts` / `trust/sdJwt.service.ts`.
 */
export async function getBusinessTrustMetrics(userId: string): Promise<BusinessTrustMetrics> {
  const [user, business, passport] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, trustScore: true, reliabilityScore: true, role: true },
    }),
    prisma.business.findFirst({
      where: { ownerId: userId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true },
    }),
    prisma.trustPassport.findUnique({
      where: { userId },
      select: { id: true, score: true, showUpScore: true },
    }),
  ]);

  const subjectId = business?.id || passport?.id || userId;
  const businessName = business?.name || 'Verified Business';

  // Determine trust score on a 0-1000 scale:
  // If user has a trust score <= 100, scale it to 0-1000 (e.g. 92.0 -> 920).
  // If passport has a score, use that.
  let calculatedScore = 920; // Reasonable default for verified active businesses
  if (passport?.score && passport.score > 0) {
    calculatedScore = passport.score > 100 ? Math.round(passport.score) : Math.round(passport.score * 10);
  } else if (user?.trustScore && user.trustScore > 0) {
    calculatedScore = user.trustScore > 100 ? Math.round(user.trustScore) : Math.round(user.trustScore * 10);
  }

  // Determine dispute rate:
  // Count disputes against this user / business
  let calculatedDisputeRate = 0.5; // Default 0.5%
  try {
    const [disputeCount, txCount] = await Promise.all([
      prisma.dispute.count({ where: { userId } }),
      business?.id
        ? prisma.invoice.count({ where: { businessId: business.id } })
        : Promise.resolve(0),
    ]);

    if (txCount > 0) {
      calculatedDisputeRate = Math.min(100, Math.round((disputeCount / txCount) * 1000) / 10);
    } else {
      calculatedDisputeRate = disputeCount > 0 ? 2.0 : 0.5;
    }
  } catch (err) {
    logger.warn('[getBusinessTrustMetrics] Error calculating dispute rate, using fallback', err);
  }

  return {
    subjectId,
    businessName,
    trustScore: calculatedScore,
    disputeRate: calculatedDisputeRate,
  };
}
