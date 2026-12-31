import { Router, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import {
  confirmWorkspaceDeposit,
  getWorkspaceMetrics,
  getWorkspaceProfile,
  listWhatsAppShares,
  saveWorkspaceProfile,
  trackWhatsAppShare,
} from '../services/workspace.service';

const router = Router();
router.use(authenticate);

function resolveBusinessId(req: AuthRequest): string | null {
  const headerBiz = String(req.headers['x-business-id'] || '').trim();
  const userBiz = String(req.user?.businessId || '').trim();
  return userBiz || headerBiz || null;
}

function canManageDeposits(req: AuthRequest): boolean {
  const role = String(req.user?.role || 'OWNER').toUpperCase();
  return !['STAFF', 'STYLIST', 'TECHNICIAN'].includes(role);
}

router.get('/:vertical/metrics', async (req: AuthRequest, res: Response) => {
  try {
    const businessId = resolveBusinessId(req);
    if (!businessId) return res.status(400).json({ success: false, error: 'Business context required' });
    const data = await getWorkspaceMetrics(businessId, req.params.vertical);
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to load workspace metrics' });
  }
});

router.get('/:vertical/profile', async (req: AuthRequest, res: Response) => {
  try {
    const businessId = resolveBusinessId(req);
    if (!businessId) return res.status(400).json({ success: false, error: 'Business context required' });
    const data = await getWorkspaceProfile(businessId, req.params.vertical);
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to load workspace profile' });
  }
});

router.put('/:vertical/profile', async (req: AuthRequest, res: Response) => {
  try {
    const businessId = resolveBusinessId(req);
    if (!businessId) return res.status(400).json({ success: false, error: 'Business context required' });
    if (!canManageDeposits(req)) {
      return res.status(403).json({ success: false, error: 'Only owners or coordinators can update payout settings' });
    }
    const patch = (req.body?.profile ?? req.body ?? {}) as Record<string, any>;
    const data = await saveWorkspaceProfile(businessId, req.params.vertical, patch);
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to save workspace profile' });
  }
});

router.post('/:vertical/deposits/:id/confirm', async (req: AuthRequest, res: Response) => {
  try {
    const businessId = resolveBusinessId(req);
    if (!businessId) return res.status(400).json({ success: false, error: 'Business context required' });
    if (!canManageDeposits(req)) {
      return res.status(403).json({ success: false, error: 'Only owners or coordinators can confirm deposits' });
    }
    const data = await confirmWorkspaceDeposit(
      businessId,
      req.params.vertical,
      req.params.id,
      req.user?.id || 'owner',
      'confirm',
    );
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Could not confirm deposit' });
  }
});

router.post('/:vertical/deposits/:id/reject', async (req: AuthRequest, res: Response) => {
  try {
    const businessId = resolveBusinessId(req);
    if (!businessId) return res.status(400).json({ success: false, error: 'Business context required' });
    if (!canManageDeposits(req)) {
      return res.status(403).json({ success: false, error: 'Only owners or coordinators can reject deposits' });
    }
    const data = await confirmWorkspaceDeposit(
      businessId,
      req.params.vertical,
      req.params.id,
      req.user?.id || 'owner',
      'reject',
    );
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Could not reject deposit' });
  }
});

router.post('/:vertical/whatsapp/track', async (req: AuthRequest, res: Response) => {
  try {
    const businessId = resolveBusinessId(req);
    if (!businessId) return res.status(400).json({ success: false, error: 'Business context required' });
    const data = await trackWhatsAppShare(businessId, req.params.vertical, req.user?.id || 'user', {
      appointmentId: req.body?.appointmentId ? String(req.body.appointmentId) : undefined,
      guestId: req.body?.guestId ? String(req.body.guestId) : undefined,
      templateKey: req.body?.templateKey ? String(req.body.templateKey) : undefined,
      shareMethod: req.body?.shareMethod ? String(req.body.shareMethod) : undefined,
    });
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Could not record WhatsApp share' });
  }
});

router.get('/:vertical/whatsapp/shares', async (req: AuthRequest, res: Response) => {
  try {
    const businessId = resolveBusinessId(req);
    if (!businessId) return res.status(400).json({ success: false, error: 'Business context required' });
    if (!canManageDeposits(req)) {
      return res.status(403).json({ success: false, error: 'Only owners or coordinators can view WhatsApp share logs' });
    }
    const data = await listWhatsAppShares(businessId, req.params.vertical);
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Could not load WhatsApp shares' });
  }
});

export default router;
