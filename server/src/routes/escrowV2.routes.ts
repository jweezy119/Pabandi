import { Router, Request, Response } from 'express';
import { PublicKey } from '@solana/web3.js';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { apiLimiter, writeLimiter } from '../middleware/rateLimit.middleware';
import { logger } from '../utils/logger';
import { solanaEscrowV2Service } from '../services/solanaEscrowV2.service';
import { ReleaseMode } from '../services/escrowV2.service';

const router = Router();

/**
 * Escrow v2 on-chain routes.
 *
 * Customer/business actions return an UNSIGNED transaction: the on-chain
 * program requires that party's signature, so the server cannot execute them
 * on the caller's behalf. Only oracle-authorized actions (release, resolve)
 * are sent server-side, and those are gated by role here.
 */

const hex32 = z.string().regex(/^[0-9a-fA-F]{64}$/, 'must be 32 bytes of hex');

const OpenSchema = z.object({
  customerWallet: z.string(),
  businessWallet: z.string(),
  mint: z.string(),
  reservationId: hex32,
  policyHash: hex32,
  termsHash: hex32,
  totalAmount: z.union([z.string(), z.number()]),
  platformFeeBps: z.number().int().min(0).max(10_000),
  releaseMode: z.nativeEnum(ReleaseMode).default(ReleaseMode.Optimistic),
  challengeWindow: z.union([z.string(), z.number()]).default(0),
  arbitrationWindow: z.union([z.string(), z.number()]).default(0),
  deadline: z.union([z.string(), z.number()]),
  nonce: z.union([z.string(), z.number()]).default(0),
  milestones: z.array(z.union([z.string(), z.number()])).min(1).max(8),
  fundAmount: z.union([z.string(), z.number()]).optional(),
  tokenProgram: z.string().optional(),
});

function isArbiter(req: AuthRequest): boolean {
  const role = req.user?.role;
  return role === 'ADMIN' || role === 'OPERATOR';
}

function fail(res: Response, error: unknown, status = 400) {
  if (error instanceof z.ZodError) {
    return res.status(400).json({ success: false, error: error.issues });
  }
  const message = error instanceof Error ? error.message : String(error);
  logger.warn(`[EscrowV2] ${message}`);
  return res.status(status).json({ success: false, error: message });
}

router.get('/program', (_req: Request, res: Response) => {
  return res.json({ success: true, data: solanaEscrowV2Service.getProgramInfo() });
});

router.post('/open', authenticate, writeLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const body = OpenSchema.parse(req.body);
    const data = await solanaEscrowV2Service.openEscrow({
      customer: new PublicKey(body.customerWallet),
      business: new PublicKey(body.businessWallet),
      mint: new PublicKey(body.mint),
      reservationId: Buffer.from(body.reservationId, 'hex'),
      policyHash: Buffer.from(body.policyHash, 'hex'),
      termsHash: Buffer.from(body.termsHash, 'hex'),
      totalAmount: BigInt(body.totalAmount),
      platformFeeBps: body.platformFeeBps,
      releaseMode: body.releaseMode,
      challengeWindow: BigInt(body.challengeWindow),
      arbitrationWindow: BigInt(body.arbitrationWindow),
      deadline: BigInt(body.deadline),
      nonce: BigInt(body.nonce),
      milestones: body.milestones.map((m) => BigInt(m)),
      fundAmount: body.fundAmount === undefined ? undefined : BigInt(body.fundAmount),
      tokenProgram: body.tokenProgram,
    });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return fail(res, error);
  }
});

router.get('/:escrowState', authenticate, apiLimiter, async (req: Request, res: Response) => {
  try {
    const data = await solanaEscrowV2Service.getEscrow(req.params.escrowState);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 404);
  }
});

router.post('/:escrowState/evidence', authenticate, writeLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const body = z
      .object({ submitter: z.string(), index: z.number().int().min(0).max(7), evidenceHash: hex32 })
      .parse(req.body);
    const data = await solanaEscrowV2Service.buildEvidenceTx({
      submitter: new PublicKey(body.submitter),
      escrowState: new PublicKey(req.params.escrowState),
      index: body.index,
      evidenceHash: Buffer.from(body.evidenceHash, 'hex'),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/:escrowState/request-release', authenticate, writeLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const body = z
      .object({
        business: z.string(),
        index: z.number().int().min(0).max(7),
        bondAmount: z.union([z.string(), z.number()]).default(0),
        tokenProgram: z.string().optional(),
      })
      .parse(req.body);
    const data = await solanaEscrowV2Service.buildRequestReleaseTx({
      business: new PublicKey(body.business),
      escrowState: new PublicKey(req.params.escrowState),
      index: body.index,
      bondAmount: BigInt(body.bondAmount),
      tokenProgram: body.tokenProgram,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/:escrowState/challenge', authenticate, writeLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const body = z
      .object({
        customer: z.string(),
        index: z.number().int().min(0).max(7),
        reasonHash: hex32,
        bondAmount: z.union([z.string(), z.number()]),
        tokenProgram: z.string().optional(),
      })
      .parse(req.body);
    const data = await solanaEscrowV2Service.buildChallengeTx({
      customer: new PublicKey(body.customer),
      escrowState: new PublicKey(req.params.escrowState),
      index: body.index,
      reasonHash: Buffer.from(body.reasonHash, 'hex'),
      bondAmount: BigInt(body.bondAmount),
      tokenProgram: body.tokenProgram,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/:escrowState/refund', authenticate, writeLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const body = z
      .object({ customer: z.string(), tokenProgram: z.string().optional() })
      .parse(req.body);
    const data = await solanaEscrowV2Service.buildRefundTx({
      customer: new PublicKey(body.customer),
      escrowState: new PublicKey(req.params.escrowState),
      tokenProgram: body.tokenProgram,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/:escrowState/release', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!isArbiter(req)) return res.status(403).json({ success: false, error: 'Arbiter access required' });
    const body = z
      .object({ index: z.number().int().min(0).max(7), tokenProgram: z.string().optional() })
      .parse(req.body);
    const data = await solanaEscrowV2Service.triggerRelease({
      escrowState: new PublicKey(req.params.escrowState),
      index: body.index,
      tokenProgram: body.tokenProgram,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/:escrowState/resolve', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!isArbiter(req)) return res.status(403).json({ success: false, error: 'Arbiter access required' });
    const body = z
      .object({
        index: z.number().int().min(0).max(7),
        businessBps: z.number().int().min(0).max(10_000),
        resolutionHash: hex32,
        tokenProgram: z.string().optional(),
      })
      .parse(req.body);
    const data = await solanaEscrowV2Service.triggerResolve({
      escrowState: new PublicKey(req.params.escrowState),
      index: body.index,
      businessBps: body.businessBps,
      resolutionHash: Buffer.from(body.resolutionHash, 'hex'),
      tokenProgram: body.tokenProgram,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error);
  }
});

export default router;
