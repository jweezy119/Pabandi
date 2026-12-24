import { prisma } from '../../utils/database';
import { buildPublicSummary } from './publicSummary';

/**
 * Public trust status for a business, derived from evidence (never the legacy
 * Business.isVerified flag). REVOKED/EXPIRED evidence dominates; only a fully
 * verified, unexpired, non-revoked evidence set returns VERIFIED.
 */
export async function getPublicComplianceStatus(businessId: string): Promise<{ status: string; checkedAt: string }> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, name: true, country: true, state: true },
  });
  if (!business) return { status: 'INCOMPLETE', checkedAt: new Date().toISOString() };

  const evidence = await prisma.verificationEvidence.findMany({
    where: { holderType: 'BUSINESS', holderId: business.id },
  });

  const summary = buildPublicSummary({
    holderType: 'BUSINESS',
    holderId: business.id,
    displayName: business.name,
    vertical: null,
    country: business.country,
    state: business.state,
    evidence,
    quality: { trustScore: 0, fairPriceScore: 0, communicationScore: 0 } as any,
  });

  return { status: summary.compliance.status, checkedAt: summary.compliance.checkedAt };
}