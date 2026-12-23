import { Router } from 'express';
import { prisma } from '../utils/database';
import { AuthRequest, authenticate } from '../middleware/auth.middleware';
import { getActiveBusinessId } from '../services/identity.service';
import { CustomError } from '../middleware/errorHandler';
import {
  Actor,
  SubjectType,
  ActionInput,
  Actor as ActorType,
  SUBJECT_TYPES,
  assertSubject,
  assertWriteRole,
  buildTimeline,
  createReminder,
  drainDueReminders,
  runAction,
  setNextStep,
  assertTransition,
  normalizeStage,
  PipelineError,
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
  return { id: String(user.id), role: role as Actor['role'], businessId };
}

function fail(res: any, e: any) {
  if (e instanceof PipelineError) return res.status(e.status).json({ success: false, message: e.message });
  if (e instanceof CustomError) return res.status(e.statusCode || 500).json({ success: false, message: e.message });
  return res.status(500).json({ success: false, message: 'Internal error' });
}

function requireDate(value: unknown): Date {
  const d = value instanceof Date ? value : new Date(String(value ?? ''));
  if (Number.isNaN(d.getTime())) throw new CustomError('Invalid nextStepDate', 400);
  return d;
}

// Unified timeline from existing sources, tenant/role scoped.
router.get('/timeline/:subjectType/:id', async (req: AuthRequest, res, next) => {
  try {
    const actor = actorFrom(req);
    const { subjectType, id } = req.params;
    assertSubject(subjectType);
    const items = await buildTimeline(prisma, {
      actor,
      subjectType: subjectType as SubjectType,
      subjectId: id,
      limit: req.query.limit ? Number(req.query.limit) : 50,
      type: req.query.type ? String(req.query.type) : undefined,
      from: req.query.from ? new Date(String(req.query.from)) : undefined,
      to: req.query.to ? new Date(String(req.query.to)) : undefined,
    });
    res.json({ success: true, data: items });
  } catch (e) {
    return fail(res, e);
  }
});

// Next step on any subject (OWNER/COORDINATOR only); in-app/email reminders only.
router.put('/next-step', async (req: AuthRequest, res, next) => {
  try {
    const actor = actorFrom(req);
    assertWriteRole(actor);
    const { subjectType, subjectId, nextStepDate, nextStepOwnerId, nextStepText } = req.body ?? {};
    assertSubject(subjectType);
    // Tenant guard before writing: a foreign subject id must 404, not create a row.
    const owned =
      subjectType === 'deal'
        ? await prisma.crmDeal.findFirst({ where: { id: subjectId, OR: [{ businessId: actor.businessId }, { serviceBusinessId: actor.businessId }] } })
        : subjectType === 'client'
          ? await prisma.crmClient.findFirst({ where: { id: subjectId, businessId: actor.businessId } })
          : subjectType === 'workOrder'
            ? await prisma.workOrder.findFirst({ where: { id: subjectId, businessId: actor.businessId } as any })
            : subjectType === 'company'
              ? await prisma.crmCompany.findFirst({ where: { id: subjectId, businessId: actor.businessId } })
              : null; // tasks are tenant-scoped by the caller's business
    if (subjectType !== 'task' && !owned) throw new CustomError('Subject not found', 404);
    if (!subjectId) throw new CustomError('subjectId is required', 400);

    const dueAt = requireDate(nextStepDate);
    const row = await setNextStep(prisma, actor, {
      subjectType: subjectType as SubjectType,
      subjectId,
      text: nextStepText ?? null,
      ownerId: nextStepOwnerId ?? null,
      dueAt,
    });

    const key = `next-step:${subjectType}:${subjectId}:${dueAt.toISOString()}:${nextStepOwnerId ?? 'me'}`;
    const reminder = await createReminder(prisma, {
      businessId: actor.businessId,
      userId: nextStepOwnerId ?? actor.id,
      subjectType,
      subjectId,
      kind: 'NEXT_STEP',
      channel: 'IN_APP',
      dueAt,
      idempotencyKey: key,
    });

    await prisma.crmAuditEntry.create({
      data: {
        businessId: actor.businessId,
        actorId: actor.id,
        action: 'NEXT_STEP_SET',
        subjectType,
        subjectId,
        metadata: { nextStepDate: dueAt.toISOString(), nextStepOwnerId, nextStepText, nextStepId: row.id, reminderId: reminder.id },
      },
    });

    res.json({ success: true, data: { nextStepId: row.id, nextStepDate: dueAt.toISOString(), nextStepOwnerId, nextStepText, reminderId: reminder.id } });
  } catch (e) {
    return fail(res, e);
  }
});

// Pipeline transition with explicit validation (OWNER/COORDINATOR only).
router.post('/deals/:id/stage', async (req: AuthRequest, res, next) => {
  try {
    const actor = actorFrom(req);
    assertWriteRole(actor);
    const { id } = req.params;
    const { stage } = req.body ?? {};
    const deal = await prisma.crmDeal.findFirst({ where: { id, OR: [{ businessId: actor.businessId }, { serviceBusinessId: actor.businessId }] } });
    if (!deal) throw new CustomError('Deal not found', 404);
    assertTransition(deal.stage, String(stage ?? ''));
    const updated = await prisma.crmDeal.update({
      where: { id: deal.id, businessId: actor.businessId },
      data: { stage: normalizeStage(stage) },
    });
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
    return fail(res, e);
  }
});

// Object actions with an Idempotency-Key (OWNER/COORDINATOR only).
router.post('/actions/:action', async (req: AuthRequest, res, next) => {
  try {
    const actor = actorFrom(req);
    assertWriteRole(actor);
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
    return fail(res, e);
  }
});

// Map our typed errors (400/403/404/409/422) so they don't fall through to 500.
router.use((err: any, _req: any, res: any, next: any) => {
  if (err instanceof PipelineError) return res.status(err.status).json({ success: false, message: err.message });
  next(err);
});

// No public drain route: the cron calls the service directly. Any logged-in
// user hitting this path gets a 404 (route not mounted).

export default router;
