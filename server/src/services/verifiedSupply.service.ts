/**
 * verifiedSupply.service.ts — Headless Verified Supplier Registry for Pabandi.
 *
 * Powers:
 * - MCP resource: pabandi://supply/auto-repair (free/unauthenticated discovery)
 * - MCP tool: pabandi_search_verified_supply(vertical, zip, serviceType)
 * - MCP tool: pabandi_get_supply_terms(shopId)
 * - REST endpoints: GET /api/v1/supply/search & GET /api/v1/supply/:shopId/terms
 */

import { prisma } from '../utils/database';
import { VerificationEvidence } from '@prisma/client';
import { getRequirements } from './passport/requirements';
import { EligibilityReason, RequirementStatus, evaluateEligibility } from './passport/eligibility';
import { evaluateBookingDepositPolicy, normalizeTrustScore } from './bookingDepositPolicy.service';

export type TrustBand = 'A' | 'B' | 'C' | 'D' | 'E';

export function computeTrustBand(trustScore?: number | null, passportRiskBand?: string | null): TrustBand {
  const normalizedBand = String(passportRiskBand || '').trim().toUpperCase();
  if (normalizedBand === 'A' || normalizedBand === 'B' || normalizedBand === 'C' || normalizedBand === 'D' || normalizedBand === 'E') {
    return normalizedBand;
  }
  const score = normalizeTrustScore(trustScore);
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  return 'E';
}

export interface VerifiedSupplierCandidate {
  id: string;
  name: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  category?: string | null;
  isActive: boolean;
  isVerified: boolean;
  trustScore?: number | null;
  fairPriceScore?: number | null;
  communicationScore?: number | null;
  licenseOrRegHash?: string | null;
  insuranceProofHash?: string | null;
  bayCapacity?: number | null;
  fairPricePolicy?: string | null;
  settledEscrowCount?: number | null;
  disputeRate?: number | null;
  depositPercentage?: number | null;
  depositAmount?: number | null;
  cancellationHours?: number | null;
  owner?: {
    trustPassport?: {
      id: string;
      handle: string;
      verified: boolean | null;
      fraudFlag: boolean;
      riskBand?: string | null;
      score?: number | null;
    } | null;
  } | null;
  services?: Array<{ id: string; name: string; price?: number | null; duration?: number | null }>;
  squareConnection?: { id: string } | null;
  paymentMethods?: Array<{ railId: string; isDefault?: boolean }>;
}

/**
 * Result of the authoritative supplier eligibility check.
 *
 * Eligibility requires the vertical/jurisdiction evidence rows to be VERIFIED
 * and unexpired, plus an active, KYB-verified business with a verified owner
 * passport and no fraud flag. Legacy licenseOrRegHash/insuranceProofHash values
 * are not sufficient on their own.
 */
export interface SupplierEligibilityResult {
  eligible: boolean;
  reasons: EligibilityReason[];
  requirements: RequirementStatus[];
}

/**
 * Authoritative supplier gate. Requires the vertical/jurisdiction evidence rows
 * to be VERIFIED and unexpired, with no fraud flag. Legacy hash-only suppliers
 * have no evidence rows and therefore do not pass.
 */
export async function evaluateSuppliers(
  shops: VerifiedSupplierCandidate[],
): Promise<Map<string, SupplierEligibilityResult>> {
  const ids = shops.map((s) => s.id);
  const evidenceRows = ids.length
    ? await prisma.verificationEvidence.findMany({
        where: { holderType: 'BUSINESS', holderId: { in: ids } },
      })
    : ([] as VerificationEvidence[]);

  const byHolder = new Map<string, VerificationEvidence[]>();
  for (const row of evidenceRows) {
    const list = byHolder.get(row.holderId) ?? [];
    list.push(row);
    byHolder.set(row.holderId, list);
  }

  const result = new Map<string, SupplierEligibilityResult>();
  for (const shop of shops) {
    const requirements = getRequirements('auto_repair', shop.state, {
      services: (shop.services ?? []).map((service) => service.name),
    });
    const reasons: EligibilityReason[] = [];
    if (!shop.isActive) {
      reasons.push({ code: 'SUPPLIER_NOT_ACTIVE', message: 'The business is inactive.' });
    }
    if (!shop.isVerified) {
      reasons.push({ code: 'SUPPLIER_NOT_VERIFIED', message: 'The business is not KYB verified.' });
    }
    if (shop.owner?.trustPassport?.verified !== true) {
      reasons.push({
        code: 'PASSPORT_NOT_VERIFIED',
        message: 'The owner TrustPassport is not verified.',
      });
    }

    const evaluation = evaluateEligibility({
      requirements,
      evidence: byHolder.get(shop.id) ?? [],
      fraudFlag: shop.owner?.trustPassport?.fraudFlag === true,
    });

    const allReasons = [...reasons, ...evaluation.reasons];
    result.set(shop.id, {
      eligible: allReasons.length === 0,
      reasons: allReasons,
      requirements: evaluation.requirements,
    });
  }
  return result;
}

function buildAcceptedRails(shop: VerifiedSupplierCandidate): string[] {
  const rails = new Set<string>(['solana-usdc', 'x402']);
  if (shop.squareConnection || shop.paymentMethods?.some((m) => m.railId?.toLowerCase().includes('square'))) {
    rails.add('square');
  } else {
    // US auto repair default fiat rail is Square via Pabandi checkout
    rails.add('square');
  }
  return ['square', 'solana-usdc', 'x402'].filter((r) => rails.has(r));
}

function buildDrpeDepositTiers(shop: VerifiedSupplierCandidate, referenceServiceValue = 250) {
  const bandA = evaluateBookingDepositPolicy({ trustScore: 95, serviceValue: referenceServiceValue });
  const bandB = evaluateBookingDepositPolicy({ trustScore: 82, serviceValue: referenceServiceValue });
  const bandC = evaluateBookingDepositPolicy({ trustScore: 68, serviceValue: referenceServiceValue });
  const highRisk = evaluateBookingDepositPolicy({ trustScore: 40, serviceValue: referenceServiceValue });

  return [
    {
      tier: 'TRUST_BAND_A',
      minTrustScore: 90,
      riskLevel: bandA.riskLevel,
      depositPercent: bandA.depositPercent,
      summary: bandA.clientMessage,
    },
    {
      tier: 'TRUST_BAND_B_C',
      minTrustScore: 50,
      maxTrustScore: 89,
      riskLevel: bandB.riskLevel,
      depositPercent: bandB.depositPercent,
      summary: bandC.clientMessage,
    },
    {
      tier: 'TRUST_BAND_D_E',
      minTrustScore: 0,
      maxTrustScore: 49,
      riskLevel: highRisk.riskLevel,
      depositPercent: highRisk.depositPercent,
      summary: highRisk.clientMessage,
    },
  ];
}

export function matchesRegion(
  shop: { country?: string | null; state?: string | null },
  country: string | null | undefined,
  state: string | null | undefined,
): boolean {
  if (country) {
    if (String(shop.country ?? '').toLowerCase() !== country.toLowerCase()) return false;
  }
  if (state) {
    if (String(shop.state ?? '').toUpperCase() !== state.toUpperCase()) return false;
  }
  return true;
}

export function regionFor(country: string | null | undefined, state: string | null | undefined): string | null {
  const c = (country ?? '').trim();
  const s = (state ?? '').trim();
  if (!c) return null;
  return s ? `${c.toUpperCase()}-${s.toUpperCase()}` : c.toUpperCase();
}

function formatVerifiedShop(shop: VerifiedSupplierCandidate, slotOffsetIndex = 0) {
  const passport = shop.owner?.trustPassport;
  const trustBand = computeTrustBand(shop.trustScore ?? passport?.score, passport?.riskBand);
  const nextBay = new Date(Date.now() + (2 + slotOffsetIndex) * 3600 * 1000);
  nextBay.setMinutes(0, 0, 0);

  return {
    shopId: shop.id,
    name: shop.name,
    address: shop.address ?? '',
    city: shop.city ?? '',
    state: shop.state ?? '',
    zip: shop.postalCode ?? '',
    vertical: 'auto_repair',
    kybVerified: true,
    licenseOrRegHash: shop.licenseOrRegHash,
    insuranceProofHash: shop.insuranceProofHash,
    passportId: passport?.id ?? null,
    passportHandle: passport?.handle ?? null,
    trustBand,
    trustScore: normalizeTrustScore(shop.trustScore ?? passport?.score),
    fairPriceScore: shop.fairPriceScore ?? 85,
    communicationScore: shop.communicationScore ?? 85,
    bayCapacity: shop.bayCapacity ?? 2,
    fairPricePolicy: shop.fairPricePolicy || 'FAIR_PRICE_GUARDRAIL_V1',
    settledEscrowCount: shop.settledEscrowCount ?? 0,
    disputeRate: shop.disputeRate ?? 0,
    capabilities: (shop.services ?? []).map((s) => ({
      serviceId: s.id,
      name: s.name,
      priceUsd: s.price ?? null,
      durationMinutes: s.duration ?? null,
    })),
    acceptedRails: buildAcceptedRails(shop),
    nextAvailableBay: nextBay.toISOString(),
  };
}

export const verifiedSupplyService = {
  /**
   * Search verified suppliers strictly filtered by KYB proof hashes + active TrustPassport.
   * Never falls back to unverified businesses.
   */
  async searchVerifiedSupply(params: {
    vertical?: string;
    zip?: string;
    serviceType?: string;
    country?: string;
    state?: string;
  }) {
    const vertical = String(params.vertical || 'auto_repair').trim().toLowerCase();
    const zip = String(params.zip || '').trim();
    const serviceType = String(params.serviceType || '').trim();
    const country = params.country ? String(params.country).trim() : null;
    const state = params.state ? String(params.state).trim() : null;

    if (vertical && vertical !== 'auto_repair') {
      return {
        protocol: 'pabandi-supply/1',
        vertical,
        region: regionFor(country, state) ?? 'US-IL',
        query: { vertical, zip: zip || null, serviceType: serviceType || null },
        count: 0,
        shops: [],
      };
    }

    const where: any = {
      isActive: true,
    };

    // Eligibility is evidence-based (see evaluateSuppliers); hash presence and
    // the legacy passport flag must not gate the feed.
    if (country) where.country = { equals: country, mode: 'insensitive' };
    if (state) where.state = { equals: state, mode: 'insensitive' };

    if (zip) {
      where.OR = [
        { postalCode: { startsWith: zip, mode: 'insensitive' } },
        { postalCode: { contains: zip, mode: 'insensitive' } },
        { city: { contains: zip, mode: 'insensitive' } },
      ];
    }

    const rawShops = (await prisma.business.findMany({
      where,
      select: {
        id: true,
        name: true,
        address: true,
        city: true,
        state: true,
        country: true,
        postalCode: true,
        category: true,
        isActive: true,
        isVerified: true,
        trustScore: true,
        fairPriceScore: true,
        communicationScore: true,
        licenseOrRegHash: true,
        insuranceProofHash: true,
        bayCapacity: true,
        fairPricePolicy: true,
        settledEscrowCount: true,
        disputeRate: true,
        depositPercentage: true,
        depositAmount: true,
        cancellationHours: true,
        owner: {
          select: {
            trustPassport: {
              select: {
                id: true,
                handle: true,
                verified: true,
                fraudFlag: true,
                riskBand: true,
                score: true,
              },
            },
          },
        },
        services: {
          where: serviceType
            ? { name: { contains: serviceType, mode: 'insensitive' } }
            : undefined,
          select: { id: true, name: true, price: true, duration: true },
          take: 10,
        },
        squareConnection: { select: { id: true } },
      },
      orderBy: [{ settledEscrowCount: 'desc' }, { trustScore: 'desc' }],
      take: 25,
    })) as unknown as VerifiedSupplierCandidate[];

    // One batched eligibility query for the whole page, then an in-memory filter.
    const eligibilityById = await evaluateSuppliers(rawShops);
    const verified = rawShops.filter((shop) => {
      if (!eligibilityById.get(shop.id)?.eligible) return false;
      if (!matchesRegion(shop, country, state)) return false;
      if (zip) {
        const postal = String(shop.postalCode || '').toLowerCase();
        const city = String(shop.city || '').toLowerCase();
        const z = zip.toLowerCase();
        if (!postal.includes(z) && !city.includes(z)) return false;
      }
      if (serviceType && Array.isArray(shop.services) && shop.services.length > 0) {
        const st = serviceType.toLowerCase();
        const matchesService = shop.services.some((s) => s.name.toLowerCase().includes(st));
        if (!matchesService) return false;
      }
      return true;
    });

    return {
      protocol: 'pabandi-supply/1',
      vertical: 'auto_repair',
      region: regionFor(country, state) ?? 'US-IL',
      query: { vertical: 'auto_repair', zip: zip || null, serviceType: serviceType || null },
      count: verified.length,
      shops: verified.map((shop, idx) => formatVerifiedShop(shop, idx)),
    };
  },

  /**
   * Return DRPE deposit tiers, accepted settlement rails, and escrow terms for a verified shop.
   */
  async getSupplyTerms(shopId: string) {
    const cleanId = String(shopId || '').trim();
    if (!cleanId) {
      throw new Error('shopId is required');
    }

    const shop = (await prisma.business.findUnique({
      where: { id: cleanId },
      select: {
        id: true,
        name: true,
        city: true,
        state: true,
        country: true,
        postalCode: true,
        isActive: true,
        isVerified: true,
        trustScore: true,
        fairPriceScore: true,
        communicationScore: true,
        licenseOrRegHash: true,
        insuranceProofHash: true,
        bayCapacity: true,
        fairPricePolicy: true,
        settledEscrowCount: true,
        disputeRate: true,
        depositPercentage: true,
        depositAmount: true,
        cancellationHours: true,
        owner: {
          select: {
            trustPassport: {
              select: {
                id: true,
                handle: true,
                verified: true,
                fraudFlag: true,
                riskBand: true,
                score: true,
              },
            },
          },
        },
        squareConnection: { select: { id: true } },
        paymentMethods: { select: { railId: true, isDefault: true } },
      },
    })) as unknown as VerifiedSupplierCandidate | null;

    if (!shop) {
      throw new Error(`Supplier "${cleanId}" not found`);
    }

    const eligibility = (await evaluateSuppliers([shop])).get(shop.id);
    const kybVerified = eligibility?.eligible ?? false;
    const passport = shop.owner?.trustPassport;
    const trustBand = computeTrustBand(shop.trustScore ?? passport?.score, passport?.riskBand);
    const acceptedRails = buildAcceptedRails(shop);
    const drpeDepositTiers = buildDrpeDepositTiers(shop);

    return {
      protocol: 'pabandi-supply/1',
      shopId: shop.id,
      name: shop.name,
      region: regionFor((shop as any).country, shop.state),
      kybVerified,
      passportId: passport?.id ?? null,
      passportHandle: passport?.handle ?? null,
      trustBand,
      bayCapacity: shop.bayCapacity ?? 2,
      fairPricePolicy: shop.fairPricePolicy || 'FAIR_PRICE_GUARDRAIL_V1',
      settledEscrowCount: shop.settledEscrowCount ?? 0,
      disputeRate: shop.disputeRate ?? 0,
      acceptedRails,
      drpeDepositTiers,
      escrowTerms: {
        nonCustodial: true,
        releaseMode: 'OPTIMISTIC_OR_VERIFIED_DVI',
        cancellationWindowHours: shop.cancellationHours ?? 24,
        disputeResolution: 'SULHA_ARBITRATION',
        fairPriceVarianceCapPct: 20,
      },
    };
  },

  /**
   * Free/unauthenticated MCP resource payload for pabandi://supply/auto-repair.
   */
  async listAutoRepairSupplyResource() {
    const result = await this.searchVerifiedSupply({ vertical: 'auto_repair', country: 'US', state: 'IL' });
    return {
      uri: 'pabandi://supply/auto-repair',
      protocol: 'pabandi-supply/1',
      vertical: 'auto_repair',
      region: 'US-IL',
      rails: ['square', 'solana-usdc', 'x402'],
      count: result.count,
      shops: result.shops.map((s) => ({
        shopId: s.shopId,
        name: s.name,
        city: s.city,
        state: s.state,
        zip: s.zip,
        capabilities: s.capabilities,
        bayCapacity: s.bayCapacity,
        trustBand: s.trustBand,
        settledEscrowCount: s.settledEscrowCount,
        disputeRate: s.disputeRate,
        pricingPolicy: {
          fairPricePolicy: s.fairPricePolicy,
          drpeZeroDepositMinTrustScore: 90,
          standardDepositPercent: 20,
        },
      })),
    };
  },
};
