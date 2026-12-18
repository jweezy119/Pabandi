/**
 * supply.routes.ts — Headless Verified Supply REST API (/api/v1/supply/*).
 *
 * Protected by x402 metered access for external agents.
 * Business-scoped human CRM users may bypass x402 ONLY on their own shop's
 * `/terms` endpoint (never on external `/search` catalog queries).
 */

import { Router, Request, Response } from 'express';
import { optionalAgentAuth } from '../middleware/agentAuth.middleware';
import { requireX402SupplyAccess } from '../middleware/x402Supply.middleware';
import { verifiedSupplyService } from '../services/verifiedSupply.service';

const router = Router();

/**
 * GET /api/v1/supply/search?vertical=auto_repair&zip=60601&serviceType=brakes
 * External catalog query — requires x402 payment or active x402 session
 * (or env-gated pilot bypass key). Arbitrary human JWTs do NOT bypass.
 */
router.get(
  '/search',
  optionalAgentAuth,
  requireX402SupplyAccess({
    priceAtomic: '10000',
    priceUsd: '0.01',
    description: 'Pabandi Verified Supply — KYB & Trust-Passport Supplier Search ($0.01 USDC)',
    allowBusinessScopedBypass: () => false,
  }),
  async (req: Request, res: Response) => {
    try {
      const data = await verifiedSupplyService.searchVerifiedSupply({
        vertical: req.query.vertical ? String(req.query.vertical) : 'auto_repair',
        zip: req.query.zip ? String(req.query.zip) : undefined,
        serviceType: req.query.serviceType ? String(req.query.serviceType) : undefined,
      });
      return res.json({
        success: true,
        payment: (req as any).x402Payment ?? null,
        data,
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'Supply search failed' });
    }
  },
);

/**
 * GET /api/v1/supply/:shopId/terms
 * Returns DRPE deposit tiers, accepted settlement rails, and escrow terms.
 * Human CRM users bypass x402 ONLY when querying their own businessId.
 */
router.get(
  '/:shopId/terms',
  optionalAgentAuth,
  requireX402SupplyAccess({
    priceAtomic: '10000',
    priceUsd: '0.01',
    description: 'Pabandi Verified Supply — Shop DRPE Deposit Tiers & Escrow Terms ($0.01 USDC)',
    allowBusinessScopedBypass: (req) => {
      const user: any = (req as any).user;
      return Boolean(user && !user.agentKeyId && user.businessId && user.businessId === req.params.shopId);
    },
  }),
  async (req: Request, res: Response) => {
    try {
      const data = await verifiedSupplyService.getSupplyTerms(req.params.shopId);
      return res.json({
        success: true,
        payment: (req as any).x402Payment ?? null,
        data,
      });
    } catch (err: any) {
      const status = /not found/i.test(err?.message || '') ? 404 : 400;
      return res.status(status).json({ success: false, error: err?.message || 'Failed to load supply terms' });
    }
  },
);

export default router;
