import { Router, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { authenticateAgent, optionalAgentAuth, requireAgentKey, agentRateLimiter, agentMoneyRateLimiter } from '../middleware/agentAuth.middleware';
import { verifyAgentHmac, optionalAgentHmac } from '../middleware/agentHmac.middleware';
import { requireIdempotency } from '../middleware/idempotency.middleware';
import { requireScopes } from '../services/agentScopes.service';
import { TOOLS } from '../mcp/pabandiMcpServer';
import { agentTools } from '../services/agentTools.service';
import { createAgentKey, listAgentKeys, revokeAgentKey } from '../services/agentKeys.service';
import { getPaidProofByPublicId, listPaidProofsForWorker } from '../services/paidProof.service';
import { webacyRiskService } from '../services/webacyRisk.service';
import { agentCrmTools } from '../services/agentCrmTools.service';
import { searchAgentDocs } from '../services/agentSearch.service';
import { agentTrustTools } from '../services/agentTrustTools.service';

const router = Router();

// Public discovery search — mirrors /.well-known/search for agents that only
// know the /api/v1/agents surface.
const searchRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

// Strict rate limit for public wallet screening to protect Webacy free-tier API quota.
const walletScreenRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many wallet screening requests. Rate limit exceeded (30 req/min).',
  },
});

router.get('/search', searchRateLimiter, async (req: Request, res: Response) => {
  try {
    const query = String(req.query.q || '').trim();
    if (!query) return res.status(400).json({ success: false, error: 'q is required' });
    const result = await searchAgentDocs(query, Number(req.query.limit) || 5);
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/tools', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      protocol: 'mcp',
      mcpEndpoint: '/mcp',
      tools: TOOLS,
    },
  });
});

router.post('/keys', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const key = await createAgentKey(req.user!.id, req.body || {});
    res.status(201).json({ success: true, data: key });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/keys', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await listAgentKeys(req.user!.id) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.delete('/keys/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const key = await revokeAgentKey(req.user!.id, req.params.id);
    res.json({ success: true, data: { id: key.id, revokedAt: key.revokedAt } });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/businesses', optionalAgentAuth, requireScopes('directory'), async (req: Request, res: Response) => {
  try {
    const result = await agentTools.listBusinesses({
      cursor: req.query.cursor as string,
      limit: Number(req.query.limit) || undefined,
      city: req.query.city as string,
      category: req.query.category as string,
      query: (req.query.query || req.query.search) as string,
      search: req.query.search as string,
      location: req.query.location as string,
    });
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/businesses/:id', optionalAgentAuth, requireScopes('directory'), async (req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await agentTools.getBusinessById(req.params.id) });
  } catch (error: any) {
    res.status(404).json({ success: false, error: error.message });
  }
});

router.post('/bookings', authenticateAgent, requireAgentKey, verifyAgentHmac, agentMoneyRateLimiter, requireScopes('booking_write', 'booking'), requireIdempotency, async (req: AuthRequest, res: Response) => {
  try {
    const booking = await agentTools.createBookingForAgent(req.user!, req.body || {});
    res.status(201).json({ success: true, data: booking });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/bookings/:id', authenticateAgent, requireAgentKey, requireScopes('booking_read', 'booking'), async (req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await agentTools.getBookingForAgent(req.params.id) });
  } catch (error: any) {
    res.status(404).json({ success: false, error: error.message });
  }
});

router.post('/bookings/:id/checkin', authenticateAgent, requireAgentKey, verifyAgentHmac, agentMoneyRateLimiter, requireScopes('booking_write', 'booking'), async (req: AuthRequest, res: Response) => {
  try {
    const result = await agentTools.markBookingCheckin(req.user!, req.params.id, req.body || {});
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/bookings/:id/release', authenticateAgent, requireAgentKey, verifyAgentHmac, agentMoneyRateLimiter, requireScopes('escrow_settle'), async (req: AuthRequest, res: Response) => {
  try {
    const result = await agentTools.releaseBookingEscrow(req.user!, req.params.id, req.body || {});
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/bookings/:id/refund', authenticateAgent, requireAgentKey, verifyAgentHmac, agentMoneyRateLimiter, requireScopes('escrow_settle'), async (req: AuthRequest, res: Response) => {
  try {
    const result = await agentTools.refundBookingForAgent(req.user!, req.params.id, String(req.body?.reason || ''));
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/passport/verify', authenticateAgent, requireScopes('trust'), async (req: AuthRequest, res: Response) => {
  try {
    const result = await agentTools.verifyPassportProof(req.body || {});
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/wallet/screen', walletScreenRateLimiter, async (req: Request, res: Response) => {
  try {
    const walletAddress = String(req.body?.walletAddress || '');
    const result = await webacyRiskService.screenSolanaWallet(walletAddress);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/wallet/screen/:walletAddress', walletScreenRateLimiter, async (req: Request, res: Response) => {
  try {
    const result = await webacyRiskService.screenSolanaWallet(req.params.walletAddress);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/payouts', authenticateAgent, requireAgentKey, verifyAgentHmac, agentMoneyRateLimiter, requireScopes('payout'), async (req: AuthRequest, res: Response) => {
  try {
    const payout = await agentTools.requestPayoutForAgent(req.user!, req.body || {});
    res.status(201).json({ success: true, data: payout });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/payouts/history', authenticateAgent, requireAgentKey, requireScopes('payout'), async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await agentTools.getPayoutHistoryForAgent(req.user!) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/identity', authenticateAgent, requireScopes('identity'), (req: AuthRequest, res: Response) => {
  res.json({
    success: true,
    data: {
      id: req.user!.id,
      email: req.user!.email,
      role: req.user!.role,
      businessId: req.user!.businessId ?? null,
      firstName: req.user!.firstName ?? null,
      lastName: req.user!.lastName ?? null,
      phone: req.user!.phone ?? null,
    },
  });
});

router.get('/paid/:publicId', optionalAgentAuth, async (req: AuthRequest, res: Response) => {
  try {
    const proof = await getPaidProofByPublicId(req.params.publicId);
    if (!proof) return res.status(404).json({ success: false, error: 'Proof not found' });
    res.json({ success: true, data: proof });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/workers/me/paid', authenticateAgent, requireScopes('proof'), async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await listPaidProofsForWorker(req.user!.id) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

// ── Tenant-safe CRM agent surface ──────────────────────────────────────────
// All routes resolve the business from the key owner; never trust a businessId
// supplied by the agent.

router.get('/context', authenticateAgent, requireAgentKey, requireScopes('identity'), (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: agentCrmTools.context(req.user as any) });
});

router.get('/crm/search', authenticateAgent, requireAgentKey, requireScopes('crm_read'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await agentCrmTools.search(req.user as any, String(req.query.q || '')) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/crm/clients/:id', authenticateAgent, requireAgentKey, requireScopes('crm_read'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const client = await agentCrmTools.getClient(req.user as any, req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Client not found' });
    res.json({ success: true, data: client });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/crm/clients', authenticateAgent, requireAgentKey, requireScopes('crm_write'), optionalAgentHmac, requireIdempotency, async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json({ success: true, data: await agentCrmTools.upsertClient(req.user as any, req.body || {}) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/crm/deals', authenticateAgent, requireAgentKey, requireScopes('crm_write'), optionalAgentHmac, requireIdempotency, async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json({ success: true, data: await agentCrmTools.upsertDeal(req.user as any, req.body || {}) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/crm/tasks', authenticateAgent, requireAgentKey, requireScopes('crm_write'), optionalAgentHmac, requireIdempotency, async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json({ success: true, data: await agentCrmTools.addTask(req.user as any, req.body || {}) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/crm/activities', authenticateAgent, requireAgentKey, requireScopes('crm_write'), optionalAgentHmac, requireIdempotency, async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json({ success: true, data: await agentCrmTools.logActivity(req.user as any, req.body || {}) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/crm/quotes', authenticateAgent, requireAgentKey, requireScopes('crm_write'), optionalAgentHmac, requireIdempotency, async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json({ success: true, data: await agentCrmTools.createQuote(req.user as any, req.body || {}) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/crm/reports/:kind', authenticateAgent, requireAgentKey, requireScopes('reports'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await agentCrmTools.report(
      req.user as any, req.params.kind,
      req.query.startDate ? String(req.query.startDate) : undefined,
      req.query.endDate ? String(req.query.endDate) : undefined,
    ) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/audit', authenticateAgent, requireAgentKey, requireScopes('audit'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await agentCrmTools.audit(req.user as any, Number(req.query.limit || 50)) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

// ── Extended tenant-safe agent surface ────────────────────────────────────
// Every route below resolves the tenant from the key owner. None accepts a
// caller-supplied businessId.

router.get('/crm/clients/:id/intelligence', authenticateAgent, requireAgentKey, requireScopes('crm_read'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const result = await agentCrmTools.clientIntelligence(req.user as any, req.params.id);
    if (!result) return res.status(404).json({ success: false, error: 'Client not found' });
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/crm/clients/:id/terms-recommendation', authenticateAgent, requireAgentKey, requireScopes('crm_read'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const result = await agentCrmTools.recommendTerms(req.user as any, req.params.id);
    if (!result) return res.status(404).json({ success: false, error: 'Client not found' });
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/crm/clients/:id/wallet-screenings', authenticateAgent, requireAgentKey, requireScopes('crm_read'), walletScreenRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const result = await agentCrmTools.walletScreeningHistory(req.user as any, req.params.id, Number(req.query.limit || 10));
    if (!result) return res.status(404).json({ success: false, error: 'Client not found' });
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/crm/quotes/:quoteRef', authenticateAgent, requireAgentKey, requireScopes('crm_read'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const quote = await agentCrmTools.getQuote(req.user as any, req.params.quoteRef);
    if (!quote) return res.status(404).json({ success: false, error: 'Quote not found' });
    res.json({ success: true, data: quote });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/crm/quotes/:quoteRef/accept', authenticateAgent, requireAgentKey, requireScopes('crm_write'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const result = await agentCrmTools.acceptQuote(req.user as any, req.params.quoteRef);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/meta/objects', authenticateAgent, requireAgentKey, requireScopes('crm_read'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await agentCrmTools.metaObjects(req.user as any) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/meta/objects/:name/records', authenticateAgent, requireAgentKey, requireScopes('crm_read'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const records = await agentCrmTools.metaRecords(req.user as any, req.params.name, Number(req.query.limit || 25));
    if (!records) return res.status(404).json({ success: false, error: 'Unknown object' });
    res.json({ success: true, data: records });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/notifications', authenticateAgent, requireAgentKey, requireScopes('identity'), agentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await agentCrmTools.notifications(req.user as any, Number(req.query.limit || 20)) });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

/** Public verification: no tenant data is read, only the supplied proof. */
router.post('/trust/verify-attestation', searchRateLimiter, (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const result = body.agentAttestation
      ? agentTrustTools.verifyAgentPassport(body.agentAttestation)
      : agentTrustTools.verifyAttestation(body.attestation);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

export default router;
