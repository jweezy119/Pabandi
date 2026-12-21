import { Router } from 'express';
import { buildPublicRepairProof } from '../services/repairProof.service';
import { logger } from '../utils/logger';

const router = Router();

/**
 * Public, unguessable proof lookup.
 *
 * Security notes:
 *  - Resolution is by proofId only. There is no VIN or order-id path, so there
 *    is nothing to enumerate and no way to probe the order space.
 *  - Unknown tokens and malformed tokens return the same 404, so the endpoint
 *    does not confirm whether a given order exists.
 *  - The payload is built by buildPublicRepairProof, which excludes names,
 *    phones, addresses, line-item descriptions, photo URLs and the legacy
 *    auditLog blob.
 *  - No cache-control beyond 60s so a corrected record can surface promptly,
 *    and no Set-Cookie or auth behaviour.
 */

router.get('/:proofId', async (req, res) => {
  const proof = await buildPublicRepairProof(req.params.proofId);
  if (!proof) {
    return res.status(404).json({ success: false, error: 'not_found' });
  }
  res.set('Cache-Control', 'public, max-age=60');
  return res.json({ success: true, data: proof });
});

router.use((err: unknown, _req: any, res: any, _next: any) => {
  logger.error('[RepairProof] unhandled error', err);
  // Uniform failure: do not leak whether the token was valid.
  return res.status(404).json({ success: false, error: 'not_found' });
});

export default router;
