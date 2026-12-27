import { Router } from 'express';
import { redeemOwnerClaim, redeemOwnerPhonePin } from '../services/salonOwnerClaim.service';

const router = Router();

router.post('/owner-claim/:token/redeem', async (req, res) => {
  try {
    const businessId = String(req.body?.businessId ?? req.query?.businessId ?? '');
    const result = await redeemOwnerClaim({
      token: String(req.params.token ?? ''),
      businessId,
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });
    if (!result.ok) {
      return res.status(400).json({ success: false, code: result.code, error: result.message });
    }
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: 'Could not redeem this claim. Please ask the owner to send a new link.' });
  }
});

router.post('/owner-claim/phone', async (req, res) => {
  try {
    const businessId = String(req.body?.businessId ?? '');
    const result = await redeemOwnerPhonePin({
      businessId,
      phone: String(req.body?.phone ?? ''),
      pin: String(req.body?.pin ?? ''),
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });
    if (!result.ok) {
      return res.status(400).json({ success: false, code: result.code, error: result.message });
    }
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: 'Could not sign in with phone/PIN. Please ask the owner for a new claim.' });
  }
});

export default router;