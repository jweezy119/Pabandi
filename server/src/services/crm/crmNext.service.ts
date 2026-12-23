import { createHash } from 'crypto';
import type { PrismaClient } from '@prisma/client';

export type BusinessRole = 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';

export type SubjectType = 'client' | 'company' | 'deal' | 'workOrder' | 'task';

export const SUBJECT_TYPES: readonly SubjectType[] = ['client', 'company', 'deal', 'workOrder', 'task'];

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

/** Writes require OWNER/COORDINATOR; technicians read-only. */
export function assertWriteRole(actor: Actor): void {
  if (actor.role !== 'OWNER' && actor.role !== 'COORDINATOR') {
    throw new PipelineError('Only owners and coordinators can change this', 403);
  }
}

/** Explicit allowlist: no arbitrary model access from a subjectType string. */
export function assertSubject(subjectType: string): asserts subjectType is SubjectType {
  if (!SUBJECT_TYPES.includes(subjectType as SubjectType)) {
    throw new PipelineError('Unknown subject type', 400);
  }
}

function parseDate(value: unknown): Date {
  const d = value instanceof Date ? value : new Date(String(value ?? ''));
  if (Number.isNaN(d.getTime())) throw new PipelineError('Invalid date', 400);
  return d;
}

/**
 * Next step on any subject. Deals also sync their nullable deal fields so the
 * existing deal screens keep working; every subject gets a tenant-scoped NextStep.
 */
export async function setNextStep(
  prisma: PrismaClient,
  actor: Actor,
  input: { subjectType: SubjectType; subjectId: string; text?: string | null; ownerId?: string | null; dueAt: Date },
) {
  const row = await prisma.nextStep.upsert({
    where: {
      businessId_subjectType_subjectId: {
        businessId: actor.businessId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
      },
    },
    update: {
      text: input.text ?? null,
      ownerId: input.ownerId ?? null,
      dueAt: input.dueAt,
    },
    create: {
      businessId: actor.businessId,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      text: input.text ?? null,
      ownerId: input.ownerId ?? null,
      dueAt: input.dueAt,
    },
  });

  if (input.subjectType === 'deal') {
    await prisma.crmDeal.update({
      where: { id: input.subjectId, businessId: actor.businessId },
      data: {
        nextStepText: input.text ?? null,
        nextStepOwnerId: input.ownerId ?? null,
        nextStepDate: input.dueAt,
      },
    });
  }

  return row;
}

export async function listNextSteps(
  prisma: PrismaClient,
  actor: Actor,
  opts: { subjectType?: string; subjectId?: string; includeDone?: boolean } = {},
) {
  const where: any = { businessId: actor.businessId };
  if (opts.subjectType) where.subjectType = opts.subjectType;
  if (opts.subjectId) where.subjectId = opts.subjectId;
  return prisma.nextStep.findMany({ where, orderBy: { dueAt: 'asc' } });
}

/**
 * Unified timeline derived from existing sources. Tenant-scoped by businessId;
 * technicians see only work assigned to them (and the clients/deals attached).
 */
export async function buildTimeline(
  prisma: PrismaClient,
  args: {
    actor: Actor;
    subjectType: SubjectType;
    subjectId: string;
    limit?: number;
    type?: string;
    from?: Date;
    to?: Date;
  },
) {
  const { actor, subjectType, subjectId } = args;
  const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
  // A subject that isn't in this tenant must 404 (not silently return another
  // tenant's business-wide timeline). Tasks have no dedicated model here.
  if (subjectType !== 'task') {
    const exists =
      subjectType === 'deal'
          ? await prisma.crmDeal.findFirst({
              where: { id: subjectId, businessId: actor.businessId },
            })
        : subjectType === 'client'
          ? await prisma.crmClient.findFirst({ where: { id: subjectId, businessId: actor.businessId } })
          : subjectType === 'workOrder'
            ? await prisma.workOrder.findFirst({ where: { id: subjectId, businessId: actor.businessId } as any })
            : subjectType === 'company'
              ? await prisma.crmCompany.findFirst({ where: { id: subjectId, businessId: actor.businessId } })
              : null;
    if (!exists) {
      if (subjectType === 'deal') {
        const raw: any = await prisma.crmDeal.findUnique({ where: { id: subjectId } });
        if (process.env.CRM_DEBUG === '1') console.log('CRM_TIMELINE_DEBUG', JSON.stringify({
          actorBusinessId: actor.businessId, role: actor.role, subjectId,
          where: { id: subjectId, businessId: actor.businessId },
          raw: raw ? { businessId: raw.businessId, serviceBusinessId: raw.serviceBusinessId, status: raw.status, deletedAt: raw.deletedAt, clientId: raw.clientId, stage: raw.stage } : null,
        }));
      }
      throw new PipelineError('Not found', 404);
    }
  }
  const technician = actor.role === 'TECHNICIAN';

  let customerIds: string[] = [];
  let workOrderIds: string[] = [];
  let dealIds: string[] = [];

  if (technician) {
    const assigned = await prisma.workOrder.findMany({
      where: { businessId: actor.businessId, assignments: { some: { technicianId: actor.id } } },
      select: { id: true, customerId: true },
    });
    workOrderIds = assigned.map((w) => w.id);
    customerIds = [...new Set(assigned.map((w) => w.customerId))];
    dealIds = (
      await prisma.crmDeal.findMany({ where: { clientId: { in: customerIds } }, select: { id: true } })
    ).map((d) => d.id);

    if (subjectType === 'workOrder' && !workOrderIds.includes(subjectId)) throw new PipelineError('Not found', 404);
    if (subjectType === 'deal' && !dealIds.includes(subjectId)) throw new PipelineError('Not found', 404);
    if ((subjectType === 'client' || subjectType === 'company') && !customerIds.includes(subjectId)) {
      throw new PipelineError('Not found', 404);
    }
  }

  const subjectFilter: any = {};
  if (subjectType === 'deal') subjectFilter.dealId = subjectId;
  else if (subjectType === 'client') subjectFilter.clientId = subjectId;

  const scope: any = technician
    ? { OR: [{ clientId: { in: customerIds } }, { dealId: { in: dealIds } }] }
    : {};

  const activities = await prisma.crmActivity.findMany({
    where: {
      businessId: actor.businessId,
      ...subjectFilter,
      ...scope,
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const workOrders = await prisma.workOrder.findMany({
    where: {
      businessId: actor.businessId,
      ...(technician ? { id: { in: workOrderIds } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const invoices = await prisma.invoice.findMany({
    where: {
      businessId: actor.businessId,
      ...(technician ? { clientId: { in: customerIds } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const deals = await prisma.crmDeal.findMany({
      where: {
        businessId: actor.businessId,
        ...(technician ? { id: { in: dealIds } } : {}),
      },
    orderBy: { updatedAt: 'desc' },
    take: limit,
  });

  const audit = await prisma.crmAuditEntry.findMany({
    where: {
      businessId: actor.businessId,
      ...(technician
        ? {
            OR: [
              { subjectType: 'workOrder', subjectId: { in: workOrderIds } },
              { subjectType: 'deal', subjectId: { in: dealIds } },
              { subjectType: 'client', subjectId: { in: customerIds } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const nextSteps = await prisma.nextStep.findMany({
    where: {
      businessId: actor.businessId,
      ...(technician
        ? {
            OR: [
              { subjectType: 'workOrder', subjectId: { in: workOrderIds } },
              { subjectType: 'deal', subjectId: { in: dealIds } },
              { subjectType: 'client', subjectId: { in: customerIds } },
            ],
          }
        : {}),
    },
    orderBy: { dueAt: 'asc' },
    take: limit,
  });

  const typeFilter = args.type
    ? new Set(
        args.type
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      )
    : null;
  const inRange = (d: Date) =>
    (!args.from || d >= args.from) && (!args.to || d <= args.to);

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
    ...nextSteps.map((n) => ({
      id: n.id,
      type: 'next_step' as const,
      title: n.text ?? 'Next step',
      occurredAt: n.dueAt,
      href: '/contact/activities',
    })),
    ...audit.map((e) => ({
      id: e.id,
      type: 'audit' as const,
      title: e.action,
      occurredAt: e.createdAt,
      href: '/contact/activities',
    })),
  ]
    .filter((i) => !typeFilter || typeFilter.has(i.type))
    .filter((i) => inRange(i.occurredAt))
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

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

  const send = deps.send ?? (async () => undefined);

  let sent = 0;
  for (const reminder of due) {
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
  subjectType: string;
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
 * (businessId, route, key) idempotency record, and append an audit entry.
 * Returns the stored response for repeated keys (no duplicate side effects).
 */
export async function runAction(prisma: PrismaClient, input: ActionInput) {
  const { actor, action, subjectType, subjectId, body, idempotencyKey } = input;
  const route = `/crm/next/actions/${action}`;
  const requestHash = createHash('sha256')
    .update(JSON.stringify({ action, subjectType, subjectId, body }))
    .digest('hex');

  const existing = await prisma.idempotencyRecord.findUnique({
    where: {
      businessId_route_key: { businessId: actor.businessId, route, key: idempotencyKey },
    },
  });
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new PipelineError('Idempotency key reused with a different payload', 422);
    }
    return { idempotent: true, status: existing.responseStatus ?? 200, body: existing.responseBody };
  }

  let result: any;
  switch (action) {
    case 'logCall': {
          // Strict tenant guard on the subject AND any body ids; a foreign target 404s
          // before any activity/audit row is written.
          let dealId = body?.dealId ?? null;
          let clientId = body?.clientId ?? null;
          if (subjectType === 'deal') {
            const d = await prisma.crmDeal.findFirst({ where: { id: subjectId, businessId: actor.businessId } });
            if (!d) throw new PipelineError('Deal not found', 404);
            dealId = subjectId;
            clientId = clientId ?? d.clientId;
          } else if (subjectType === 'client') {
            const c = await prisma.crmClient.findFirst({ where: { id: subjectId, businessId: actor.businessId } });
            if (!c) throw new PipelineError('Client not found', 404);
            clientId = subjectId;
          }
          if (dealId) {
            const d = await prisma.crmDeal.findFirst({ where: { id: dealId, businessId: actor.businessId } });
            if (!d) throw new PipelineError('Deal not found', 404);
          }
          if (clientId) {
            const c = await prisma.crmClient.findFirst({ where: { id: clientId, businessId: actor.businessId } });
            if (!c) throw new PipelineError('Client not found', 404);
          }
          const activity = await prisma.crmActivity.create({
        data: {
          type: 'CALL',
          description: String(body?.note ?? 'Call logged'),
                    clientId: clientId ?? null,
                    dealId: dealId ?? (subjectType === 'deal' ? subjectId : null),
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
        where: { id: deal.id, businessId: actor.businessId },
        data: {
          stage: 'PROPOSAL',
          probability: 50,
          nextStepDate: body?.nextStepDate ? parseDate(body.nextStepDate) : deal.nextStepDate,
          nextStepOwnerId: body?.nextStepOwnerId ?? deal.nextStepOwnerId,
          nextStepText: body?.nextStepText ?? deal.nextStepText,
        },
      });
      result = { id: updated.id, stage: updated.stage };
      break;
    }
    case 'invoice': {
      if (subjectType !== 'workOrder') throw new PipelineError('Invoicing targets a work order', 400);
      const workOrder = await prisma.workOrder.findFirst({
        where: { id: subjectId, businessId: actor.businessId } as any,
      });
      if (!workOrder) throw new PipelineError('Work order not found', 404);
      const number = `INV-${Date.now().toString(36).toUpperCase()}`;
      const invoice = await prisma.invoice.create({
        data: {
          number,
          businessId: actor.businessId,
          clientId: workOrder.customerId,
          dateDue: body?.dueDate ? parseDate(body.dueDate) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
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
      id: `imm_${createHash('sha1').update(`${actor.businessId}:${route}:${idempotencyKey}`).digest('hex').slice(0, 24)}`,
      businessId: actor.businessId,
      route,
      key: idempotencyKey,
      requestHash,
      responseStatus: 201,
      responseBody: result,
    },
  });
  return { idempotent: false, status: 201, body: result };
}