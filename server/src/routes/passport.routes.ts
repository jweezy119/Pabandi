import { Router, Response } from 'express';
import { VerificationHolderType, VerificationType } from '@prisma/client';
import { prisma } from '../utils/database';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import {
  createEvidence,
  getPublicSummaryForHolder,
  listEvidenceForHolder,
} from '../services/passport/verification.service';

const router = Router();

// POST /api/v1/passport/ensure — creates TrustPassport if none exists for this user
router.post('/ensure', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const existing = await prisma.trustPassport.findFirst({ where: { userId } });
    if (existing) {
      return res.json({ success: true, data: existing });
    }

    const handle = `user-${userId.slice(0, 8)}`;
    const passport = await prisma.trustPassport.create({
      data: {
        userId,
        handle,
        displayName: req.user?.firstName || 'User',
        visibility: 'PRIVATE',
      },
    });

    res.json({ success: true, data: passport });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// GET /api/v1/passport/:holderId/summary — public, redacted. Resolves a Business
// or User id. Returns no PII, no documents, no snapshots, no identifiers.
router.get('/:holderId/summary', async (req: AuthRequest, res: Response) => {
  try {
    const holderId = String(req.params.holderId || '');
    if (!holderId) return res.status(400).json({ success: false, error: 'holderId is required' });

    const business = await prisma.business.findUnique({
      where: { id: holderId },
      select: { id: true, name: true, country: true, state: true, isActive: true },
    });

    if (business) {
      if (!business.isActive) {
        return res.status(404).json({ success: false, error: 'Not found' });
      }
      const summary = await getPublicSummaryForHolder({
        holderType: 'BUSINESS',
        holderId: business.id,
        displayName: business.name,
        vertical: null,
                country: business.country,
                state: business.state,
      });
      return res.json({ success: true, data: summary });
    }

    const user = await prisma.user.findUnique({
      where: { id: holderId },
      select: { id: true, firstName: true, lastName: true },
    });

    if (!user) return res.status(404).json({ success: false, error: 'Not found' });

    const summary = await getPublicSummaryForHolder({
      holderType: 'USER',
      holderId: user.id,
      displayName: `${user.firstName} ${user.lastName}`.trim(),
      vertical: null,
      country: null,
      state: null,
    });
    return res.json({ success: true, data: summary });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// GET /api/v1/passport/evidence/mine — owner's own evidence, including identifiers.
router.get('/evidence/mine', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const business = await prisma.business.findFirst({
      where: { ownerId: userId },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });

    const [userEvidence, businessEvidence] = await Promise.all([
      listEvidenceForHolder('USER', userId),
      business ? listEvidenceForHolder('BUSINESS', business.id) : Promise.resolve([]),
    ]);

    res.json({ success: true, data: { user: userEvidence, business: businessEvidence } });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// POST /api/v1/passport/evidence — holder submits an item for review.
router.post('/evidence', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const body = req.body ?? {};
    const type = body.type as VerificationType;
    const holderType = (body.holderType as VerificationHolderType) || 'USER';

    if (!type) return res.status(400).json({ success: false, error: 'type is required' });

    let targetType: VerificationHolderType = 'USER';
    let targetId = userId;

    if (holderType === 'BUSINESS') {
      const business = await prisma.business.findFirst({
        where: { ownerId: userId },
        select: { id: true },
      });
      if (!business) return res.status(404).json({ success: false, error: 'No business found' });
      targetType = 'BUSINESS';
      targetId = business.id;
    }

    const evidence = await createEvidence(
      {
        holderType: targetType,
        holderId: targetId,
        type,
        issuer: body.issuer ?? null,
        jurisdiction: body.jurisdiction ?? null,
        identifierNumber: body.identifierNumber ?? null,
        issuedAt: body.issuedAt ? new Date(body.issuedAt) : null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        notes: body.notes ?? null,
      },
      userId,
    );

    res.status(201).json({ success: true, data: evidence });
  } catch (e: any) {
    res.status(e.statusCode || 500).json({ success: false, error: e.message });
  }
});

export default router;