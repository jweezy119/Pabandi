import { Router } from 'express';
import { prisma } from '../utils/database';
import { AuthRequest, authenticate } from '../middleware/auth.middleware';
import { getActiveBusinessId } from '../services/identity.service';
import { CustomError } from '../middleware/errorHandler';
import {
  Actor,
  SubjectType,
  PipelineError,
  ActionInput,
  buildTimeline,
  createReminder,
  drainDueReminders,
  runAction,
  assertTransition,
  normalizeStage,
} from '../services/crm/crmNext.service';

const router = Router();
router.use(authenticate);

function actorFrom(req: any): Actor {
  const user = req.user ?? {};
  const raw = String(user.role ?? '').toUpperCase();
  const role = raw.includes('TECHNICIAN')
    ? 'TECHNICIAN'
    : raw.includes('COORDINATOR')
      ? 'COORDINATOR'
      : raw.includes('OWNER')
        ? 'OWNER'
        : null;
  if (!role) throw new CustomError('Business role required', 403);
  const businessId = getActiveBusinessId(user);
  if (!businessId) throw new CustomError('No active business', 400);
  return { id: String(user.id), role, businessId };
}

const SUBJECTS = new Set(['client', 'company', 'deal', 'workOrder', 'task']);

function assertSubject(subjectType: string) {
  if (!SUBJECTS.has(subjectType)) throw new CustomError('Unknown subject type', 400);
}

// Unified timeline from existing sources, tenant/role scoped.
router.get('/timeline/:subjectType/:id', async (req: AuthRequest, res, next) => {
  try {
    const actor = actorFrom(req);
    const { subjectType, id } = req.params;
    assertSubject(subjectType);
    const items = await buildTimeline(prisma, { actor, subjectType: subjectType as SubjectType, subjectId: id, limit: req.query.limit ? Number(req.query.limit) : 50 });
    res.json({ success: true, data: items });
  } catch (e) {
    next(e);
  }
});

// Next step on any subject; deals store the fields, all subjects get a reminder.
router.put('/next-step', async (req: AuthRequest, res, next) => {
  try {
    const actor = actorFrom(req);
    const { subjectType, subjectId, nextStepDate, nextStepOwnerId, nextStepText } = req.body ?? {};
    assertSubject(subjectType);
    if (!subjectId || !nextStepDate) throw new CustomError('subjectId and nextStepDate are required', 400);

    if (subjectType === 'deal') {
      const deal = await prisma.crmDeal.findFirst({ where: { id: subjectId, businessId: actor.businessId } });
      if (!deal) throw new CustomError('Deal not found', 404);
      await prisma.crmDeal.update({
        where: { id: deal.id },
        data: { nextStepDate: new Date(nextStepDate), nextStepOwnerId: nextStepOwnerId ?? null, nextStepText: nextStepText ?? null },
      });
    }

    const key = `next-step:${subjectType}:${subjectId}:${new Date(nextStepDate).toISOString()}:${nextStepOwnerId ?? 'me'}`;
    const reminder = await createReminder(prisma, {
      businessId: actor.businessId,
      userId: nextStepOwnerId ?? actor.id,
      subjectType,
      subjectId,
      kind: 'NEXT_STEP',
      channel: 'IN_APP',
      dueAt: new Date(nextStepDate),
      idempotencyKey: key,
    });

    await prisma.crmAuditEntry.create({
      data: {
        businessId: actor.businessId,
        actorId: actor.id,
        action: 'NEXT_STEP_SET',
        subjectType,
        subjectId,
        metadata: { nextStepDate, nextStepOwnerId, nextStepText, reminderId: reminder.id },
      },
    });

    res.json({ success: true, data: { nextStepDate, nextStepOwnerId, nextStepText, reminderId: reminder.id } });
  } catch (e) {
    next(e);
  }
});

// Pipeline transition with explicit validation.
router.post('/deals/:id/stage', async (req: AuthRequest, res, next) => {
  try {
    const actor = actorFrom(req);
    const { id } = req.params;
    const { stage } = req.body ?? {};
    const deal = await prisma.crmDeal.findFirst({ where: { id, businessId: actor.businessId } });
    if (!deal) throw new CustomError('Deal not found', 404);
    assertTransition(deal.stage, String(stage ?? ''));
    const updated = await prisma.crmDeal.update({ where: { id: deal.id }, data: { stage: normalizeStage(stage) } });
    await prisma.crmAuditEntry.create({
      data: {
        businessId: actor.businessId,
        actorId: actor.id,
        action: 'DEAL_STAGE_CHANGED',
        subjectType: 'deal',
        subjectId: deal.id,
        metadata: { from: deal.stage, to: updated.stage },
      },
    });
    res.json({ success: true, data: { id: updated.id, stage: updated.stage } });
  } catch (e) {
    next(e);
  }
});

// Object actions with an Idempotency-Key.
router.post('/actions/:action', async (req: AuthRequest, res, next) => {
  try {
    const actor = actorFrom(req);
    const action = req.params.action;
    if (!['logCall', 'book', 'quote', 'invoice'].includes(action)) throw new CustomError('Unknown action', 400);
    const key = req.header('Idempotency-Key');
    if (!key) throw new CustomError('Idempotency-Key header is required', 400);

    const input: ActionInput = {
      actor,
      action: action as any,
      subjectType: req.body?.subjectType,
      subjectId: req.body?.subjectId,
      body: req.body,
      idempotencyKey: key,
    };
    if (!input.subjectType || !input.subjectId) throw new CustomError('subjectType and subjectId are required', 400);

    const result = await runAction(prisma, input);
    res.status(result.status).json({ success: true, idempotent: result.idempotent, data: result.body });
  } catch (e) {
    next(e);
  }
});

// Manual/ops drain; the scheduled job calls the service directly in production.
router.post('/reminders/drain', async (_req: AuthRequest, res, next) => {
  try {
    const result = await drainDueReminders(prisma);
    res.json({ success: true, data: result });
  } catch (e) {
    next(e);
  }
});

export default router;