import { Router, Request, Response } from 'express';
import {
  requireX402Usdc,
  SOLANA_MAINNET_CAIP2,
  SOLANA_USDC_MINT,
  DEFAULT_TREASURY_WALLET,
} from '../middleware/x402.middleware';
import { webacyRiskService } from '../services/webacyRisk.service';
import { agentTrustTools } from '../services/agentTrustTools.service';

const router = Router();

/**
 * GET /api/v1/agents/x402
 * Public catalog of pay-per-call x402 v2 endpoints on Pabandi (no API key or account needed).
 */
router.get('/', (_req: Request, res: Response) => {
  const payTo = process.env.PABANDI_TREASURY_WALLET || DEFAULT_TREASURY_WALLET;
  res.json({
    x402Version: 2,
    network: SOLANA_MAINNET_CAIP2,
    asset: SOLANA_USDC_MINT,
    payTo,
    endpoints: [
      {
        method: 'GET',
        path: '/api/v1/agents/x402/screen-wallet',
        query: { walletAddress: 'Solana Base58 public key' },
        priceUsd: '0.01',
        priceAtomic: '10000',
        description: 'Screen a Solana wallet for sanctions, drainer exposure, and Webacy risk score.',
      },
      {
        method: 'POST',
        path: '/api/v1/agents/x402/verify-trust',
        body: { identifier: 'Trust Passport handle or passportId' },
        priceUsd: '0.01',
        priceAtomic: '10000',
        description: 'Resolve a counterparty Trust Passport and on-chain Solana attestations.',
      },
    ],
  });
});

router.get(
  '/screen-wallet',
  requireX402Usdc({
    priceAtomic: '10000',
    priceUsd: '0.01',
    description: 'Pabandi Trust OS — Webacy Solana wallet risk screening ($0.01 USDC)',
  }),
  async (req: Request, res: Response) => {
    try {
      const walletAddress = String(req.query.walletAddress || '').trim();
      if (!walletAddress) {
        return res.status(400).json({ success: false, error: 'walletAddress query parameter is required' });
      }
      const risk = await webacyRiskService.screenSolanaWallet(walletAddress);
      return res.json({
        success: true,
        payment: (req as any).x402Payment,
        data: risk,
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'Wallet screening failed' });
    }
  },
);

router.post(
  '/verify-trust',
  requireX402Usdc({
    priceAtomic: '10000',
    priceUsd: '0.01',
    description: 'Pabandi Trust OS — Counterparty Trust Passport & attestation lookup ($0.01 USDC)',
  }),
  async (req: Request, res: Response) => {
    try {
      const identifier = String(req.body?.identifier || req.query.identifier || '').trim();
      if (!identifier) {
        return res.status(400).json({ success: false, error: 'identifier (handle or passportId) is required' });
      }
      const profile = await agentTrustTools.resolveTrustProfile(identifier);
      return res.json({
        success: true,
        payment: (req as any).x402Payment,
        data: profile,
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'Trust lookup failed' });
    }
  },
);

export default router;
