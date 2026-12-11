import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { disputeService } from '../services/dispute.service';
import { canArbitrate, sulhaService } from '../services/sulha.service';
import { prisma } from '../utils/database';

const router = Router();

router.post('/', authenticate, async (req: any, res: Response) => {
  try {
    const { reservationId, contextType, contextId, againstId, reason, evidenceUrls, stakedAmount, escrowId } = req.body;
    const filedById = req.user.id;

    if (!againstId || !reason) {
      return res.status(400).json({ error: 'Missing required fields: againstId and reason' });
    }

    const dispute = await disputeService.fileContextDispute({
      contextType: escrowId ? 'ESCROW' : (contextType || 'BOOKING'),
      contextId: escrowId || contextId || reservationId || 'N/A',
      filedById,
      againstId,
      reason,
      evidenceUrls,
      stakedAmount: stakedAmount || 0,
    });

    return res.status(201).json({ success: true, dispute });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
});

router.post('/context', authenticate, async (req: any, res: Response) => {
  try {
    const { contextType, contextId, againstId, reason, evidenceUrls, stakedAmount } = req.body;
    const filedById = req.user.id;

    if (!contextType || !contextId || !againstId || !reason) {
      return res.status(400).json({ error: 'Missing required fields: contextType, contextId, againstId, reason' });
    }

    const dispute = await disputeService.fileContextDispute({
      contextType,
      contextId,
      filedById,
      againstId,
      reason,
      evidenceUrls,
      stakedAmount,
    });

    return res.status(201).json({ success: true, dispute });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
});

router.get('/:id', async (req: Request, res: Response) => {
  try {
    const dispute = await prisma.dispute.findUnique({
      where: { id: req.params.id },
      include: { reporter: true, user: true, sulhaVotes: { orderBy: { createdAt: 'asc' } } },
    });
    if (!dispute) return res.status(404).json({ error: 'Dispute not found' });
    return res.json({ dispute });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
});

router.post('/:id/vote', authenticate, async (req: any, res: Response) => {
  try {
    const { voteForId, businessBps, reason } = req.body;
    if (!voteForId) {
      return res.status(400).json({ error: 'Must specify voteForId' });
    }

    const vote = await sulhaService.castVote({
      disputeId: req.params.id,
      arbiter: { id: req.user.id, role: req.user.role },
      voteForId,
      businessBps,
      reason,
    });
    return res.status(200).json({ success: true, vote });
  } catch (error: any) {
    return res.status(error.status || 400).json({ error: error.message });
  }
});

router.post('/:id/evidence', authenticate, async (req: any, res: Response) => {
  try {
    const evidenceUrls = req.body.evidenceUrls || (req.body.evidence ? [req.body.evidence] : []);
    const dispute = await sulhaService.addEvidence(
      req.params.id,
      { id: req.user.id, role: req.user.role },
      evidenceUrls,
    );
    return res.status(201).json({ success: true, dispute });
  } catch (error: any) {
    return res.status(error.status || 400).json({ error: error.message });
  }
});

router.post('/:id/recommendation', authenticate, async (req: any, res: Response) => {
  try {
    if (!canArbitrate({ id: req.user.id, role: req.user.role })) {
      return res.status(403).json({ error: 'Only an arbiter may request a recommendation' });
    }
    const dispute = await sulhaService.requestRecommendation(req.params.id);
    return res.json({ success: true, dispute });
  } catch (error: any) {
    return res.status(error.status || 400).json({ error: error.message });
  }
});

router.post('/:id/resolve', authenticate, async (req: any, res: Response) => {
  try {
    const dispute = await sulhaService.resolveCase({
      disputeId: req.params.id,
      resolver: { id: req.user.id, role: req.user.role },
      businessBps: req.body.businessBps,
      reason: req.body.reason,
    });
    return res.json({ success: true, dispute });
  } catch (error: any) {
    return res.status(error.status || 400).json({ error: error.message });
  }
});

router.post('/:id/appeal', authenticate, async (req: any, res: Response) => {
  try {
    const appeal = await sulhaService.appealCase({
      disputeId: req.params.id,
      filedById: req.user.id,
      reason: String(req.body.reason || ''),
    });
    return res.status(201).json({ success: true, dispute: appeal });
  } catch (error: any) {
    return res.status(error.status || 400).json({ error: error.message });
  }
});

export default router;
