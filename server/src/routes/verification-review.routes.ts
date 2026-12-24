import { Router, Response } from 'express';
import { VerificationStatus, VerificationType } from '@prisma/client';
import { authenticate, AuthRequest, authorize } from '../middleware/auth.middleware';
import { getQueue, getEvidenceDetail, revokeEvidence, submitResult } from '../services/passport/verification.service';
import { getRequirements, Vertical } from '../services/passport/requirements';

const router = Router();
const reviewer = authorize('OPERATOR', 'ADMIN');

// GET /api/v1/verification/queue — reviewer work queue.
router.get('/queue', authenticate, reviewer, async (req: AuthRequest, res: Response) => {
  try {
    const status = (req.query.status as VerificationStatus) || undefined;
    const type = (req.query.type as VerificationType) || undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;

    if (status && !Object.values(VerificationStatus).includes(status)) {
      return res.status(400).json({ success: false, error: 'Invalid status' });
    }
    if (type && !Object.values(VerificationType).includes(type)) {
      return res.status(400).json({ success: false, error: 'Invalid type' });
    }

    const data = await getQueue({ status, type, limit });
    res.json({ success: true, data });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// GET /api/v1/verification/evidence/:id — detail + append-only audit.
router.get('/evidence/:id', authenticate, reviewer, async (req: AuthRequest, res: Response) => {
  try {
    const data = await getEvidenceDetail(String(req.params.id));
    res.json({ success: true, data });
  } catch (e: any) {
    res.status(e.statusCode || 500).json({ success: false, error: e.message });
  }
});

// POST /api/v1/verification/evidence/:id/result — record a review result.
router.post('/evidence/:id/result', authenticate, reviewer, async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    const status = body.status as VerificationStatus;

    if (!status || !Object.values(VerificationStatus).includes(status)) {
      return res.status(400).json({ success: false, error: 'Valid status is required' });
    }

    const data = await submitResult(String(req.params.id), {
      status,
      method: body.method ?? null,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
      sourceUrl: body.sourceUrl ?? null,
      sourceSnapshotHash: body.sourceSnapshotHash ?? null,
      sourceStorageKey: body.sourceStorageKey ?? null,
      notes: body.notes ?? null,
      issuer: body.issuer ?? null,
      jurisdiction: body.jurisdiction ?? null,
      identifierNumber: body.identifierNumber ?? null,
      issuedAt: body.issuedAt ? new Date(body.issuedAt) : undefined,
    }, req.user!.id);

    res.json({ success: true, data });
  } catch (e: any) {
    res.status(e.statusCode || 500).json({ success: false, error: e.message });
  }
});

// POST /api/v1/verification/evidence/:id/revoke — reviewer/admin revoke.
router.post('/evidence/:id/revoke', authenticate, reviewer, async (req: AuthRequest, res: Response) => {
  try {
    const reason = String(req.body?.reason || '');
    if (!reason.trim()) return res.status(400).json({ success: false, error: 'reason is required' });

    const data = await revokeEvidence(String(req.params.id), req.user!.id, reason.trim());
    res.json({ success: true, data });
  } catch (e: any) {
    res.status(e.statusCode || 500).json({ success: false, error: e.message });
  }
});

// GET /api/v1/verification/requirements?vertical=&state=&services= — effective rules.
router.get('/requirements', authenticate, reviewer, async (req: AuthRequest, res: Response) => {
  try {
    const vertical = (req.query.vertical as Vertical) || 'auto_repair';
    const state = (req.query.state as string) || null;
    const services = req.query.services
      ? String(req.query.services).split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    const data = { vertical, state, services, requirements: getRequirements(vertical, state, { services }) };
    res.json({ success: true, data });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e.message });
  }
});

export default router;