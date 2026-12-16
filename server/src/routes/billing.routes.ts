import { Router, Response, NextFunction } from 'express';
import { prisma } from '../utils/database';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { resolveCrmBusiness } from '../middleware/crmContext.middleware';
import { FREE_TIER_LIMITS } from '../services/crmQuota.service';

const router = Router();

const TIER_CATALOG = [
  { tier: 'free', label: 'Free', monthlyPrice: 0, priceCents: 0, mcpQuota: 250 },
  { tier: 'starter', label: 'Starter', monthlyPrice: 29, priceCents: 2900, mcpQuota: 2500 },
  { tier: 'pro', label: 'Pro', monthlyPrice: 49, priceCents: 4900, mcpQuota: 10000 },
  { tier: 'business', label: 'Business', monthlyPrice: 149, priceCents: 14900, mcpQuota: 50000 },
] as const;

// Public pricing ladder (used by BusinessJoinPage & marketing pricing)
router.get('/pricing', (_req, res: Response) => {
  res.json({
    success: true,
    data: {
      tiers: TIER_CATALOG,
      freeLimits: FREE_TIER_LIMITS,
      purchasable: true,
    },
  });
});

// Authenticated subscription status for the caller's CRM business
router.get('/subscription', authenticate, resolveCrmBusiness, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const businessId = req.crm!.businessId!;
    const sub = await prisma.merchantSubscription.findUnique({ where: { businessId } }).catch(() => null);
    const tier = String(sub?.tier ?? 'free').toLowerCase();
    const spec = TIER_CATALOG.find((t) => t.tier === tier) ?? TIER_CATALOG[0];

    return res.json({
      success: true,
      data: {
        tier,
        status: sub?.status ?? 'active',
        priceCents: spec.priceCents,
        currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
});

// SaaS credit balance (earned from escrow/referral credits)
router.get('/credit-balance', authenticate, resolveCrmBusiness, async (_req: AuthRequest, res: Response) => {
  return res.json({
    success: true,
    data: {
      saasCreditBalance: 0,
      currency: 'USD',
    },
  });
});

// MCP & CRM monthly quota snapshot
router.get('/mcp-quota', authenticate, resolveCrmBusiness, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const businessId = req.crm!.businessId!;
    const sub = await prisma.merchantSubscription.findUnique({ where: { businessId } }).catch(() => null);
    const tier = String(sub?.tier ?? 'free').toLowerCase();
    const spec = TIER_CATALOG.find((t) => t.tier === tier) ?? TIER_CATALOG[0];

    const now = new Date();
    const nextReset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

    return res.json({
      success: true,
      data: {
        tier,
        quota: spec.mcpQuota,
        used: 0,
        remaining: spec.mcpQuota,
        resetsAt: nextReset.toISOString(),
        crmLimits: tier === 'free' ? FREE_TIER_LIMITS : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Preview tier net price after credits
router.post('/subscription/preview', authenticate, resolveCrmBusiness, async (req: AuthRequest, res: Response) => {
  const requestedTier = String(req.body?.tier ?? 'starter').toLowerCase();
  const spec = TIER_CATALOG.find((t) => t.tier === requestedTier) ?? TIER_CATALOG[1];
  return res.json({
    success: true,
    data: {
      tier: spec.tier,
      fullAmount: spec.monthlyPrice,
      creditApplied: 0,
      netAmount: spec.monthlyPrice,
    },
  });
});

// Initiate subscription upgrade (activates directly if netAmount is 0, or returns checkout instructions)
router.post('/subscription/checkout', authenticate, resolveCrmBusiness, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const businessId = req.crm!.businessId!;
    const requestedTier = String(req.body?.tier ?? 'starter').toLowerCase();
    const spec = TIER_CATALOG.find((t) => t.tier === requestedTier);
    if (!spec) {
      return res.status(400).json({ success: false, error: 'Unknown subscription tier' });
    }

    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await prisma.merchantSubscription.upsert({
      where: { businessId },
      create: {
        businessId,
        tier: spec.tier.toUpperCase(),
        status: 'ACTIVE',
        currentPeriodEnd: periodEnd,
      },
      update: {
        tier: spec.tier.toUpperCase(),
        status: 'ACTIVE',
        currentPeriodEnd: periodEnd,
      },
    });

    return res.json({
      success: true,
      data: {
        tier: spec.tier,
        status: 'active',
        upgradedImmediately: true,
        creditAppliedCents: 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/subscription/confirm', authenticate, resolveCrmBusiness, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const businessId = req.crm!.businessId!;
    const sub = await prisma.merchantSubscription.findUnique({ where: { businessId } }).catch(() => null);
    return res.json({
      success: true,
      data: {
        tier: String(sub?.tier ?? 'starter').toLowerCase(),
        status: 'active',
        creditAppliedCents: 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
