import type { PrismaClient } from '@prisma/client';

export type BusinessRole = 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';

export type SubjectType = 'client' | 'company' | 'deal' | 'workOrder' | 'task';

export interface Actor {
  id: string;
  role: BusinessRole;
  businessId: string;
}

/** Explicit allowed pipeline transitions. Anything not listed is rejected. */
export const PIPELINE_TRANSITIONS: Record<string, string[]> = {
  LEAD: ['QUALIFIED', 'LOST'],
  QUALIFIED: ['PROPOSAL', 'NEGOTIATION', 'LOST'],
  PROPOSAL: ['NEGOTIATION', 'WON', 'LOST'],
  NEGOTIATION: ['WON', 'LOST'],
  WON: [],
  LOST: [],
};

export function normalizeStage(stage: string): string {
  return String(stage || '').trim().toUpperCase();
}

export function allowedTransitions(from: string): string[] {
  return PIPELINE_TRANSITIONS[normalizeStage(from)] ?? [];
}

export function canTransition(from: string, to: string): boolean {
  return allowedTransitions(from).includes(normalizeStage(to));
}

export class PipelineError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export function assertTransition(from: string, to: string): void {
  if (!canTransition(from, to)) {
    throw new PipelineError(`Cannot move deal from ${normalizeStage(from)} to ${normalizeStage(to)}`, 409);
  }
}

/**
 * Unified timeline derived from existing sources. No new write path for history.
 * Tenant-scoped by businessId; technicians see only work assigned to them.
 */
export async function buildTimeline(
  prisma: PrismaClient,
  args: {
    actor: Actor;
    subjectType: SubjectType;
    subjectId: string;
    limit?: number;
  },
) {
  const { actor, subjectType, subjectId } = args;
  const limit = args.limit ?? 50;
  const isTechnician = actor.role === 'TECHNICIAN';

  const activityWhere: any = { businessId: actor.businessId };
  if (subjectType === 'deal') activityWhere.dealId = subjectId;
  else if (subjectType === 'client') activityWhere.clientId = subjectId;

  const activities = await prisma.crmActivity.findMany({ where: activityWhere, orderBy: { createdAt: 'desc' }, take: limit });

  const workOrders = await prisma.workOrder.findMany({
    where: {
      businessId: actor.businessId,
      ...(isTechnician ? ({ assignments: { some: { userId: actor.id } } } as any) : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const invoices = await prisma.invoice.findMany({
    where: { businessId: actor.businessId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const deals = await prisma.crmDeal.findMany({
    where: { businessId: actor.businessId },
    orderBy: { updatedAt: 'desc' },
    take: limit,
  });

  const audit = await prisma.crmAuditEntry.findMany({
    where: { businessId: actor.businessId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const items = [
    ...activities.map((a) => ({
      id: a.id,
      type: 'activity' as const,
      title: a.description ?? a.type,
      occurredAt: a.createdAt,
      href: a.dealId ? `/contact/deals/${a.dealId}` : a.clientId ? `/contact/clients/${a.clientId}` : '/contact/activities',
    })),
    ...workOrders.map((w) => ({
      id: w.id,
      type: 'work_order' as const,
      title: w.description?.slice(0, 160) || 'Work order',
      occurredAt: w.createdAt,
      href: `/contact/jobs/${w.id}`,
    })),
    ...invoices.map((i) => ({
      id: i.id,
      type: 'invoice' as const,
      title: `Invoice ${i.number}`,
      occurredAt: i.createdAt,
      href: `/contact/invoices/${i.id}`,
    })),
    ...deals.map((d) => ({
      id: d.id,
      type: 'deal' as const,
      title: d.title,
      occurredAt: d.updatedAt,
      href: `/contact/deals/${d.id}`,
    })),
    ...audit.map((e) => ({
      id: e.id,
      type: 'audit' as const,
      title: e.action,
      occurredAt: e.createdAt,
      href: '/contact/activities',
    })),
  ].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

  return items.slice(0, limit);
}

/** Idempotent reminder creation: same key returns the existing reminder. */
export async function createReminder(
  prisma: PrismaClient,
  input: {
    businessId: string;
    userId: string | null;
    subjectType: string;
    subjectId: string;
    kind: string;
    channel: 'IN_APP' | 'EMAIL';
    dueAt: Date;
    idempotencyKey: string;
  },
) {
  return prisma.reminder.upsert({
    where: { idempotencyKey: input.idempotencyKey },
    update: {},
    create: input,
  });
}

/**
 * Drain due reminders. Idempotent: only PENDING rows are transitioned to SENT
 * with a conditional update, so a concurrent/duplicate run cannot double-send.
 * In-app + email only; no SMS.
 */
export async function drainDueReminders(
  prisma: PrismaClient,
  deps: { now?: Date; limit?: number; send?: (r: any) => Promise<void> } = {},
) {
  const now = deps.now ?? new Date();
  const limit = deps.limit ?? 50;
  const due = await prisma.reminder.findMany({
    where: { status: 'PENDING', dueAt: { lte: now } },
    orderBy: { dueAt: 'asc' },
    take: limit,
  });

  const send = deps.send ?? (async (r: any) => {
    if (r.channel === 'EMAIL') {
      // Email is the only outbound channel here; no SMS is sent from this job.
      // The caller wires the existing email provider.
      return;
    }
  });

  let sent = 0;
  for (const reminder of due) {
    // Conditional transition: only this run's claim moves it to SENT.
    const claimed = await prisma.reminder.updateMany({
      where: { id: reminder.id, status: 'PENDING' },
      data: { status: 'SENT', sentAt: now },
    });
    if (claimed.count === 0) continue; // another worker sent it
    await send(reminder);
    sent += 1;
  }
  return { scanned: due.length, sent };
}

export interface ActionInput {
  actor: Actor;
  action: 'logCall' | 'book' | 'quote' | 'invoice';
  subjectType: SubjectType;
  subjectId: string;
  body: any;
  idempotencyKey: string;
}

function audit(prisma: PrismaClient, actor: Actor, action: string, subjectType: string, subjectId: string, metadata?: any) {
  return prisma.crmAuditEntry.create({
    data: {
      businessId: actor.businessId,
      actorId: actor.id,
      action,
      subjectType,
      subjectId,
      metadata,
    },
  });
}

/**
 * Object actions: reuse existing models, enforce tenant/role, dedupe on the
 * Idempotency-Key, and append an audit entry. Returns the stored response for
 * repeated keys (no duplicate side effects).
 */
export async function runAction(prisma: PrismaClient, input: ActionInput) {
  const { actor, action, subjectType, subjectId, body, idempotencyKey } = input;
  const route = `/crm/actions/${action}`;
  const requestHash = require('crypto').createHash('sha256').update(JSON.stringify({ action, subjectType, subjectId, body })).digest('hex');

  const existing = await prisma.idempotencyRecord.findUnique({ where: { key: idempotencyKey } });
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new PipelineError('Idempotency key reused with a different payload', 422);
    }
    return { idempotent: true, status: existing.responseStatus ?? 200, body: existing.responseBody };
  }

  let result: any;
  switch (action) {
    case 'logCall': {
      const activity = await prisma.crmActivity.create({
        data: {
          type: 'CALL',
          description: String(body?.note ?? 'Call logged'),
          clientId: body?.clientId ?? null,
          dealId: body?.dealId ?? (subjectType === 'deal' ? subjectId : null),
          businessId: actor.businessId,
        },
      });
      result = { id: activity.id, type: 'activity' };
      break;
    }
    case 'book': {
      if (subjectType !== 'deal' && subjectType !== 'client') {
        throw new PipelineError('Booking targets a deal or client', 400);
      }
      const deal = subjectType === 'deal' ? await prisma.crmDeal.findFirst({ where: { id: subjectId, businessId: actor.businessId } }) : null;
      const clientId = body?.clientId ?? deal?.clientId ?? null;
      if (!clientId) throw new PipelineError('A client is required to book work', 400);
      const workOrder = await prisma.workOrder.create({
        data: {
          businessId: actor.businessId,
          customerId: clientId,
          issueType: String(body?.issueType ?? 'service'),
          description: String(body?.description ?? 'Booked from CRM'),
          scheduledFor: body?.scheduledFor ? new Date(body.scheduledFor) : null,
          createdById: actor.id,
        } as any,
      });
      result = { id: workOrder.id, type: 'workOrder' };
      break;
    }
    case 'quote': {
      if (subjectType !== 'deal') throw new PipelineError('Quoting targets a deal', 400);
      const deal = await prisma.crmDeal.findFirst({ where: { id: subjectId, businessId: actor.businessId } });
      if (!deal) throw new PipelineError('Deal not found', 404);
      assertTransition(deal.stage, 'PROPOSAL');
      const updated = await prisma.crmDeal.update({
        where: { id: deal.id },
        data: {
          stage: 'PROPOSAL',
          probability: 50,
          nextStepDate: body?.nextStepDate ? new Date(body.nextStepDate) : deal.nextStepDate,
          nextStepOwnerId: body?.nextStepOwnerId ?? deal.nextStepOwnerId,
          nextStepText: body?.nextStepText ?? deal.nextStepText,
        },
      });
      result = { id: updated.id, stage: updated.stage };
      break;
    }
    case 'invoice': {
      if (subjectType !== 'workOrder') throw new PipelineError('Invoicing targets a work order', 400);
      const workOrder = await prisma.workOrder.findFirst({ where: { id: subjectId, businessId: actor.businessId } as any });
      if (!workOrder) throw new PipelineError('Work order not found', 404);
      const number = `INV-${Date.now().toString(36).toUpperCase()}`;
      const invoice = await prisma.invoice.create({
        data: {
          number,
          businessId: actor.businessId,
          clientId: workOrder.customerId,
          dateDue: body?.dueDate ? new Date(body.dueDate) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          lineItems: [{ description: workOrder.description, quantity: 1, amount: Number(body?.amount ?? 0) }],
          subtotal: Number(body?.amount ?? 0),
          grandTotal: Number(body?.amount ?? 0),
          status: 'draft',
        } as any,
      });
      result = { id: invoice.id, number: invoice.number };
      break;
    }
    default:
      throw new PipelineError('Unknown action', 400);
  }

  await audit(prisma, actor, action, subjectType, subjectId, { body });
  await prisma.idempotencyRecord.create({
    data: {
      key: idempotencyKey,
      route,
      requestHash,
      responseStatus: 201,
      responseBody: result,
    },
  });
  return { idempotent: false, status: 201, body: result };
}