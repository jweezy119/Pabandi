import { prisma } from '../utils/database';
export interface AgentIdentity {
  id: string;
  businessId?: string | null;
  agentKeyId?: string | null;
  agentId?: string | null;
  scopes?: string[];
  spendLimitUsd?: number | null;
  spendUsedUsd?: number;
}
import { CLIENT_STATUSES, DEAL_STAGES, STAGE_PROBABILITY, TASK_STATUSES, TASK_PRIORITIES } from '../domain/crm';
import { logAgentAction } from './agentAudit.service';
import crypto from 'crypto';

/**
 * Tenant-safe CRM adapter for agent tools. The business is always resolved
 * from the key owner — never from an agent-supplied businessId.
 */
function tenantId(user: AgentIdentity): string {
  const id = user.businessId;
  if (!id) throw new Error('This agent key is not linked to a business');
  return String(id);
}

const scope = (id: string) => ({ OR: [{ businessId: id }, { serviceBusinessId: id }] });

async function audit(user: AgentIdentity, action: string, resourceType: string, resourceId?: string) {
  if (!user?.agentKeyId) return;
  await logAgentAction({
    agentKeyId: user.agentKeyId,
    agentId: user.agentId ?? null,
    userId: user.id,
    action,
    resourceType,
    resourceId: resourceId ?? null,
    status: 'success',
  });
}

export const agentCrmTools = {
  context(user: AgentIdentity) {
    return {
      agentId: user?.agentId ?? null,
      keyId: user?.agentKeyId ?? null,
      ownerUserId: user?.id ?? null,
      businessId: tenantId(user),
      scopes: user?.scopes ?? [],
      spendLimitUsd: user?.spendLimitUsd ?? null,
      spendUsedUsd: user?.spendUsedUsd ?? 0,
    };
  },

  async search(user: AgentIdentity, q: string) {
    const term = String(q || '').trim();
    if (term.length < 2) return [];
    const id = tenantId(user);
    const like = { contains: term, mode: 'insensitive' } as any;
    const [clients, deals, tasks, quotes] = await Promise.all([
      prisma.crmClient.findMany({ where: { AND: [scope(id), { OR: [{ name: like }, { email: like }, { company: like }] }] }, take: 10, select: { id: true, name: true, email: true, company: true } }),
      prisma.crmDeal.findMany({ where: { AND: [scope(id), { title: like }] }, take: 10, select: { id: true, title: true, stage: true, value: true } }),
      prisma.crmTask.findMany({ where: { AND: [scope(id), { title: like }] }, take: 10, select: { id: true, title: true, status: true, dueDate: true } }),
      prisma.crmQuote.findMany({ where: { AND: [scope(id), { title: like }] }, take: 10, select: { id: true, title: true, quoteRef: true, status: true } }),
    ]);
    return [
      ...clients.map((c) => ({ type: 'client', ...c })),
      ...deals.map((d) => ({ type: 'deal', ...d })),
      ...tasks.map((t) => ({ type: 'task', ...t })),
      ...quotes.map((q) => ({ type: 'quote', ...q })),
    ];
  },

  async getClient(user: AgentIdentity, clientId: string) {
    const id = tenantId(user);
    const client = await prisma.crmClient.findFirst({ where: { id, ...scope(id) } });
    if (!client) return null;
    const [deals, invoices, activities, messages] = await Promise.all([
      prisma.crmDeal.findMany({ where: { AND: [scope(id), { clientId }] }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.invoice.findMany({ where: { businessId: id, clientId }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.crmActivity.findMany({ where: { AND: [scope(id), { clientId }] }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.channelMessage.findMany({ where: { businessId: id, customerId: clientId }, take: 20, orderBy: { createdAt: 'desc' } }),
    ]);
    return { client, deals, invoices, activities, messages };
  },

  async upsertClient(user: AgentIdentity, input: any) {
    const id = tenantId(user);
    const name = String(input.name || '').trim();
    if (!name) throw new Error('name is required');
    const email = input.email ? String(input.email).trim().toLowerCase() : '';
    const phone = input.phone ? String(input.phone).trim() : '';
    if (!email && !phone) throw new Error('email or phone is required for agent upsert');
    const status = input.status ? String(input.status) : 'ACTIVE';
    if (!(CLIENT_STATUSES as readonly string[]).includes(status)) throw new Error(`status must be one of ${CLIENT_STATUSES.join(', ')}`);

    const existing = await prisma.crmClient.findFirst({
      where: { AND: [scope(id), { OR: [email ? { email } : { email: '__never__' }, phone ? { phone } : { phone: '__never__' }] }] },
    });
    const client = existing
      ? await prisma.crmClient.update({ where: { id: existing.id }, data: { name, email: email || existing.email, phone: phone || existing.phone, status } })
      : await prisma.crmClient.create({ data: { name, email, phone, status, businessId: id, serviceBusinessId: id } });
    await audit(user, 'crm.client.upsert', 'client', client.id);
    return client;
  },

  async upsertDeal(user: AgentIdentity, input: any) {
    const id = tenantId(user);
    const title = String(input.title || '').trim();
    const value = Number(input.value ?? 0);
    const stage = input.stage ? String(input.stage) : 'LEAD';
    if (!title || !Number.isFinite(value) || value < 0) throw new Error('title and a non-negative value are required');
    if (!(DEAL_STAGES as readonly string[]).includes(stage)) throw new Error(`stage must be one of ${DEAL_STAGES.join(', ')}`);
    if (input.clientId) {
      const client = await prisma.crmClient.findFirst({ where: { id: String(input.clientId), ...scope(id) }, select: { id: true } });
      if (!client) throw new Error('clientId not found in this tenant');
    }
    const deal = await prisma.crmDeal.create({
      data: {
        title, value, stage,
        probability: Number.isFinite(Number(input.probability))
          ? Number(input.probability)
          : (STAGE_PROBABILITY as any)[stage] ?? 10,
        clientId: input.clientId ? String(input.clientId) : null,
        expectedCloseDate: input.expectedCloseDate ? new Date(String(input.expectedCloseDate)) : null,
        notes: input.notes ? String(input.notes).slice(0, 2000) : null,
        businessId: id,
        serviceBusinessId: id,
      },
    });
    await audit(user, 'crm.deal.upsert', 'deal', deal.id);
    return deal;
  },

  async addTask(user: AgentIdentity, input: any) {
    const id = tenantId(user);
    const title = String(input.title || '').trim();
    if (!title) throw new Error('title is required');
    const status = input.status ? String(input.status) : 'TODO';
    const priority = input.priority ? String(input.priority) : 'MEDIUM';
    if (!(TASK_STATUSES as readonly string[]).includes(status)) throw new Error(`status must be one of ${TASK_STATUSES.join(', ')}`);
    if (!(TASK_PRIORITIES as readonly string[]).includes(priority)) throw new Error(`priority must be one of ${TASK_PRIORITIES.join(', ')}`);
    if (input.clientId) {
      const client = await prisma.crmClient.findFirst({ where: { id: String(input.clientId), ...scope(id) }, select: { id: true } });
      if (!client) throw new Error('clientId not found in this tenant');
    }
    if (input.dealId) {
      const deal = await prisma.crmDeal.findFirst({ where: { id: String(input.dealId), ...scope(id) }, select: { id: true } });
      if (!deal) throw new Error('dealId not found in this tenant');
    }
    const task = await prisma.crmTask.create({
      data: {
        title,
        description: input.description ? String(input.description).slice(0, 2000) : null,
        status, priority,
        dueDate: input.dueDate ? new Date(String(input.dueDate)) : null,
        clientId: input.clientId ? String(input.clientId) : null,
        dealId: input.dealId ? String(input.dealId) : null,
        assignedTo: input.assignedTo ? String(input.assignedTo).slice(0, 200) : null,
        serviceBusinessId: id,
      },
    });
    await audit(user, 'crm.task.create', 'task', task.id);
    return task;
  },

  async logActivity(user: AgentIdentity, input: any) {
    const id = tenantId(user);
    const description = String(input.description || '').trim().slice(0, 2000);
    const type = ['NOTE', 'CALL', 'EMAIL', 'MEETING'].includes(String(input.type)) ? String(input.type) : 'NOTE';
    if (!description) throw new Error('description is required');
    if (input.clientId) {
      const client = await prisma.crmClient.findFirst({ where: { id: String(input.clientId), ...scope(id) }, select: { id: true } });
      if (!client) throw new Error('clientId not found in this tenant');
    }
    const activity = await prisma.crmActivity.create({
      data: {
        type, description,
        clientId: input.clientId ? String(input.clientId) : null,
        dealId: input.dealId ? String(input.dealId) : null,
        serviceBusinessId: id,
      },
    });
    await audit(user, 'crm.activity.create', 'activity', activity.id);
    return activity;
  },

  async createQuote(user: AgentIdentity, input: any) {
    const id = tenantId(user);
    const total = Number(input.totalAmount);
    const title = String(input.title || '').trim();
    if (!title || !Number.isFinite(total) || total <= 0) throw new Error('title and a positive totalAmount are required');
    if (total > 25_000) throw new Error('Agent quote limit is $25,000');
    if (input.clientId) {
      const client = await prisma.crmClient.findFirst({ where: { id: String(input.clientId), ...scope(id) }, select: { id: true } });
      if (!client) throw new Error('clientId not found in this tenant');
    }
    const quoteRef = `q_${crypto.randomBytes(8).toString('hex')}`;
    const frontend = process.env.FRONTEND_URL || 'https://pabandi.com';
    const quote = await prisma.crmQuote.create({
      data: {
        quoteRef, title,
        description: input.description ? String(input.description).slice(0, 2000) : null,
        clientId: input.clientId ? String(input.clientId) : null,
        totalAmount: total,
        currency: input.currency ? String(input.currency) : 'USD',
        depositPercentage: Number.isFinite(Number(input.depositPercentage)) ? Number(input.depositPercentage) : 50,
        milestones: Array.isArray(input.milestones) ? input.milestones : undefined,
        publicUrl: `${frontend}/p/quote/${quoteRef}`,
        businessId: id,
        serviceBusinessId: id,
      },
    });
    await audit(user, 'crm.quote.create', 'quote', quote.id);
    return quote;
  },

  async report(user: AgentIdentity, kind: string, start?: string, end?: string) {
    const id = tenantId(user);
    const from = start ? new Date(start) : new Date(Date.now() - 30 * 86400_000);
    const to = end ? new Date(end) : new Date();
    if (from > to) throw new Error('startDate must be before endDate');
    switch (kind) {
      case 'pipeline': {
        const deals = await prisma.crmDeal.findMany({ where: { AND: [scope(id), { createdAt: { gte: from, lte: to } }] } });
        const grouped: Record<string, { count: number; value: number }> = {};
        for (const deal of deals) {
          grouped[deal.stage] ||= { count: 0, value: 0 };
          grouped[deal.stage].count += 1;
          grouped[deal.stage].value += Number(deal.value || 0);
        }
        return { kind, from, to, data: grouped };
      }
      case 'revenue': {
        const invoices = await prisma.invoice.findMany({ where: { businessId: id, createdAt: { gte: from, lte: to } }, select: { subtotal: true, status: true } });
        return {
          kind, from, to,
          data: {
            total: invoices.reduce((sum, i) => sum + Number(i.subtotal || 0), 0),
            paid: invoices.filter((i) => i.status === 'PAID').length,
            count: invoices.length,
          },
        };
      }
      case 'activity': {
        const [activities, tasks] = await Promise.all([
          prisma.crmActivity.count({ where: { AND: [scope(id), { createdAt: { gte: from, lte: to } }] } }),
          prisma.crmTask.count({ where: { AND: [scope(id), { createdAt: { gte: from, lte: to } }] } }),
        ]);
        return { kind, from, to, data: { activities, tasks } };
      }
      default:
        throw new Error('kind must be pipeline, revenue or activity');
    }
  },

  /** Client intelligence is derived from canonical trust signals, not from
   *  anything the agent supplies. Tenant is resolved from the key owner. */
  async clientIntelligence(user: AgentIdentity, clientId: string) {
    const id = tenantId(user);
    const client = await prisma.crmClient.findFirst({
      where: { id: String(clientId), ...scope(id) }, select: { id: true },
    });
    if (!client) return null;
    const { getClientIntelligence } = await import('./crmIntelligence.service');
    return getClientIntelligence(String(clientId), id);
  },

  async recommendTerms(user: AgentIdentity, clientId: string) {
    const id = tenantId(user);
    const client = await prisma.crmClient.findFirst({
      where: { id: String(clientId), ...scope(id) }, select: { id: true },
    });
    if (!client) return null;
    const { recommendTerms } = await import('./crmIntelligence.service');
    return recommendTerms(String(clientId), id);
  },

  async getQuote(user: AgentIdentity, quoteRef: string) {
    const id = tenantId(user);
    return prisma.crmQuote.findFirst({
      where: { quoteRef: String(quoteRef), ...scope(id) },
      select: {
        id: true, quoteRef: true, title: true, description: true,
        totalAmount: true, currency: true, depositPercentage: true,
        milestones: true, status: true, publicUrl: true, acceptedAt: true,
      },
    });
  },

  /** Records acceptance intent only — never moves money. Audited and
   *  tenant-checked, unlike the unauthenticated public quote route. */
  async acceptQuote(user: AgentIdentity, quoteRef: string) {
    const id = tenantId(user);
    const quote = await prisma.crmQuote.findFirst({
      where: { quoteRef: String(quoteRef), ...scope(id) },
      select: { id: true, status: true },
    });
    if (!quote) throw new Error('Quote not found in this tenant');
    if (!['DRAFT', 'SENT'].includes(quote.status)) {
      throw new Error('This quote is no longer open for acceptance');
    }
    const updated = await prisma.crmQuote.update({
      where: { id: quote.id },
      data: { status: 'ACCEPTED', acceptedAt: new Date() },
      select: { status: true, acceptedAt: true, quoteRef: true },
    });
    await audit(user, 'crm.quote.accept', 'quote', quote.id);
    return updated;
  },

  async metaObjects(user: AgentIdentity) {
    const id = tenantId(user);
    const objects = await prisma.crmObjectDefinition.findMany({
      where: scope(id),
      include: { fields: { orderBy: { position: 'asc' } } },
      orderBy: { position: 'asc' },
      take: 100,
    });
    return objects.map((object) => ({
      id: object.id,
      name: object.name,
      pluralName: object.pluralName,
      fields: object.fields.map((field) => ({
        name: field.name, label: field.label, type: field.type,
        required: field.required, options: field.options,
      })),
    }));
  },

  async metaRecords(user: AgentIdentity, name: string, limit = 25) {
    const id = tenantId(user);
    const object = await prisma.crmObjectDefinition.findFirst({
      where: {
        AND: [scope(id), { OR: [{ name: String(name) }, { pluralName: String(name) }, { id: String(name) }] }],
      },
      select: { id: true },
    });
    if (!object) return null;
    return prisma.crmCustomRecord.findMany({
      where: { objectId: object.id, ...scope(id) },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Number(limit) || 25, 1), 100),
    });
  },

  async walletScreeningHistory(user: AgentIdentity, clientId: string, limit = 10) {
    const id = tenantId(user);
    const client = await prisma.crmClient.findFirst({
      where: { id: String(clientId), ...scope(id) }, select: { id: true },
    });
    if (!client) return null;
    // WalletScreening has no tenant columns; the client ownership check above
    // is what makes this scope-safe. Do not add a businessId filter here.
    return prisma.walletScreening.findMany({
      where: { clientId: String(clientId) },
      orderBy: { checkedAt: 'desc' },
      take: Math.min(Math.max(Number(limit) || 10, 1), 50),
      select: {
        id: true, walletAddress: true, riskBand: true, score: true,
        details: true, checkedAt: true,
      },
    });
  },

  async notifications(user: AgentIdentity, limit = 20) {
    return prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Number(limit) || 20, 1), 50),
      select: {
        id: true, type: true, title: true, body: true,
        actionUrl: true, read: true, createdAt: true,
      },
    });
  },

  async audit(user: AgentIdentity, limit = 50) {
    if (!user?.agentKeyId) return [];
    const { getAgentActionAudit } = await import('./agentAudit.service');
    return getAgentActionAudit(user.agentKeyId, { limit: Math.min(100, Math.max(1, limit)) });
  },
};
