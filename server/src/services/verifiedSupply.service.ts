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
 * Strict KYB + TrustPassport verification gate.
 * A supplier is eligible ONLY when:
 * 1. Business is active and marked verified (KYB approved)
 * 2. Both licenseOrRegHash and insuranceProofHash are present
 * 3. Owner has an active, verified TrustPassport without fraudFlag
 */
export function isVerifiedSupplier(shop: VerifiedSupplierCandidate): boolean {
  if (!shop || !shop.isActive || !shop.isVerified) return false;
  if (!shop.licenseOrRegHash || !String(shop.licenseOrRegHash).trim()) return false;
  if (!shop.insuranceProofHash || !String(shop.insuranceProofHash).trim()) return false;
  const passport = shop.owner?.trustPassport;
  if (!passport || passport.verified !== true || passport.fraudFlag === true) return false;
  return true;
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
  }) {
    const vertical = String(params.vertical || 'auto_repair').trim().toLowerCase();
    const zip = String(params.zip || '').trim();
    const serviceType = String(params.serviceType || '').trim();

    if (vertical && vertical !== 'auto_repair') {
      return {
        protocol: 'pabandi-supply/1',
        vertical,
        region: 'US-IL',
        query: { vertical, zip: zip || null, serviceType: serviceType || null },
        count: 0,
        shops: [],
      };
    }

    const where: any = {
      isActive: true,
      isVerified: true,
      licenseOrRegHash: { not: null },
      insuranceProofHash: { not: null },
      owner: {
        is: {
          trustPassport: {
            is: {
              verified: true,
              fraudFlag: false,
            },
          },
        },
      },
    };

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

    // Defense-in-depth in-memory filter (also protects when Prisma is mocked in unit tests)
    const verified = rawShops.filter((shop) => {
      if (!isVerifiedSupplier(shop)) return false;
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
      region: 'US-IL',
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

    const kybVerified = isVerifiedSupplier(shop);
    const passport = shop.owner?.trustPassport;
    const trustBand = computeTrustBand(shop.trustScore ?? passport?.score, passport?.riskBand);
    const acceptedRails = buildAcceptedRails(shop);
    const drpeDepositTiers = buildDrpeDepositTiers(shop);

    return {
      protocol: 'pabandi-supply/1',
      shopId: shop.id,
      name: shop.name,
      region: shop.state ? `US-${shop.state.toUpperCase()}` : 'US-IL',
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
    const result = await this.searchVerifiedSupply({ vertical: 'auto_repair' });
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
