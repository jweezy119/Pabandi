import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../utils/database';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { CustomError } from '../middleware/errorHandler';
import { ptpEngine } from '../protocol/ptp.spec';

const router = Router();

const capabilitiesFor = (input: unknown): string[] => {
  const list = Array.isArray(input) ? input.map(String) : [];
  if (list.length === 0) throw new CustomError('capabilities must be a non-empty array', 400);
  if (list.length > 20) throw new CustomError('maximum 20 capabilities', 400);
  return list;
};

const baseUrl = () =>
  process.env.API_PUBLIC_URL || process.env.APP_URL || 'https://pabandi.onrender.com';

/** Public discovery document promised by the PTP spec but never mounted. */
router.get('/discovery', (_req: Request, res: Response) => {
  res.json(ptpEngine.getDiscoveryDocument(baseUrl()));
});

router.post('/issue', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const agentId = String(req.body?.agentId || '').trim();
    if (!agentId) throw new CustomError('agentId is required', 400);
    const capabilities = capabilitiesFor(req.body?.capabilities);
    const owner = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { id: true, trustScore: true },
    });
    if (!owner) throw new CustomError('Owner not found', 401);
    const attestation = ptpEngine.issueAgentPassport({
      agentId,
      ownerUserId: owner.id,
      capabilities,
      trustScore: Number(owner.trustScore || 50),
      velocity: { direction: 'STEADY', momentum: 0, confidence: 0.5 },
    });
    await prisma.agentPassport.create({
      data: {
        agentId,
        ownerUserId: owner.id,
        passportId: attestation.subject?.id || agentId,
        capabilities,
        riskBand: attestation.assessment?.riskBand || 'C',
        expiresAt: attestation.expiresAt ? new Date(attestation.expiresAt) : null,
        credential: attestation as any,
      },
    });
    res.status(201).json({ success: true, data: attestation });
  } catch (e) {
    next(e);
  }
});

router.post('/verify', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const attestation = req.body?.attestation || req.body;
    const result = ptpEngine.verifyAgentPassport(attestation, req.body?.capability ? String(req.body.capability) : undefined);
    const passportId = String(attestation?.subject?.id || '');
    const row = passportId
      ? await prisma.agentPassport.findUnique({ where: { passportId }, select: { revokedAt: true } })
      : null;
    res.json({
      success: true,
      data: { ...result, revoked: Boolean(row?.revokedAt) },
    });
  } catch (e) {
    next(e);
  }
});

router.post('/:passportId/revoke', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const row = await prisma.agentPassport.findFirst({
      where: { passportId: req.params.passportId, ownerUserId: req.user!.id },
      select: { id: true },
    });
    if (!row) throw new CustomError('Agent passport not found', 404);
    await prisma.agentPassport.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    res.json({ success: true, data: { revoked: true } });
  } catch (e) {
    next(e);
  }
});

export default router;
