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
import { assertCrmQuota } from './crmQuota.service';
import crypto from 'crypto';

const VALID_BUSINESS_CATEGORIES = [
  'SALON', 'BARBERSHOP', 'SPA', 'RESTAURANT', 'CAFE', 'FITNESS', 'FITNESS_CENTER',
  'HEALTHCARE', 'PROFESSIONAL', 'RETAIL', 'FREELANCE', 'CLEANING', 'CLINIC',
  'ROOFING', 'HVAC', 'SECURITY', 'CONTRACTOR', 'HOTEL', 'PROPERTY_RENTAL', 'OTHER',
] as const;

function normalizeBusinessCategory(raw?: string): (typeof VALID_BUSINESS_CATEGORIES)[number] {
  const clean = String(raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if ((VALID_BUSINESS_CATEGORIES as readonly string[]).includes(clean)) {
    return clean as (typeof VALID_BUSINESS_CATEGORIES)[number];
  }
  if (/PROPERTY|REAL_ESTATE|RENTAL|LANDLORD/.test(clean)) return 'PROPERTY_RENTAL';
  if (/AUTO|REPAIR|PLUMB|ELECTR|BUILD|CONSTRUCT/.test(clean)) return 'CONTRACTOR';
  if (/FREELANC|DESIGN|DEV|AGENCY|CONSULT/.test(clean)) return 'FREELANCE';
  if (/CLEAN/.test(clean)) return 'CLEANING';
  if (/HVAC/.test(clean)) return 'HVAC';
  if (/ROOF/.test(clean)) return 'ROOFING';
  if (/SALON|BEAUTY/.test(clean)) return 'SALON';
  if (/BARBER/.test(clean)) return 'BARBERSHOP';
  if (/CLINIC|DENTAL|MEDICAL|HEALTH/.test(clean)) return 'HEALTHCARE';
  if (/RETAIL|SHOP|STORE/.test(clean)) return 'RETAIL';
  return 'PROFESSIONAL';
}

function slugifyHandle(input: string): string {
  return (
    String(input || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'workspace'
  );
}

async function resolveOptionalTenantId(user: AgentIdentity): Promise<string | null> {
  if (user?.businessId) return String(user.businessId);
  if (!user?.id || typeof prisma.business?.findFirst !== 'function') return null;
  const found = await prisma.business.findFirst({
    where: { ownerId: user.id },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (found?.id) {
    user.businessId = found.id;
    return String(found.id);
  }
  return null;
}

/**
 * Tenant-safe CRM adapter for agent tools. The business is always resolved
 * from the key owner — never from an agent-supplied businessId.
 */
async function tenantId(user: AgentIdentity): Promise<string> {
  const id = await resolveOptionalTenantId(user);
  if (!id) {
    throw new Error('This agent key is not linked to a business. Call pabandi_crm_setup_workspace first.');
  }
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
  async context(user: AgentIdentity) {
    const businessId = await resolveOptionalTenantId(user);
    return {
      agentId: user?.agentId ?? null,
      keyId: user?.agentKeyId ?? null,
      ownerUserId: user?.id ?? null,
      businessId,
      needsWorkspaceSetup: !businessId,
      scopes: user?.scopes ?? [],
      spendLimitUsd: user?.spendLimitUsd ?? null,
      spendUsedUsd: user?.spendUsedUsd ?? 0,
    };
  },

  async setupWorkspace(
    user: AgentIdentity,
    input: {
      businessName?: string;
      category?: string;
      city?: string;
      country?: string;
      address?: string;
      phone?: string;
      currency?: string;
      description?: string;
      installTemplates?: string[];
    } = {},
  ) {
    if (!user?.id) throw new Error('Authenticated user identity is required');
    const requestedName = String(input.businessName || '').trim();
    const category = normalizeBusinessCategory(input.category);
    const frontend = (process.env.FRONTEND_URL || 'https://pabandi.com').replace(/\/+$/, '');

    let business = await prisma.business.findFirst({
      where: { ownerId: user.id },
      orderBy: { createdAt: 'asc' },
    });

    const createdBusiness = !business;
    if (!business) {
      if (!requestedName) {
        throw new Error('businessName is required when creating a new workspace');
      }
      const baseSlug = slugifyHandle(requestedName);
      const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
      business = await prisma.business.create({
        data: {
          ownerId: user.id,
          name: requestedName,
          category,
          address: input.address ? String(input.address).trim() : (input.city ? String(input.city).trim() : 'Remote / Online'),
          city: input.city ? String(input.city).trim() : '',
          country: input.country ? String(input.country).trim() : 'United States',
          currency: input.currency ? String(input.currency).trim().toUpperCase() : 'USD',
          phone: input.phone ? String(input.phone).trim() : null,
          description: input.description ? String(input.description).trim().slice(0, 1000) : null,
          slug,
          acceptsAgentBookings: true,
        },
      });
    } else if (requestedName || input.category || input.city || input.address || input.phone || input.description) {
      business = await prisma.business.update({
        where: { id: business.id },
        data: {
          ...(requestedName ? { name: requestedName } : {}),
          ...(input.category ? { category } : {}),
          ...(input.city !== undefined ? { city: String(input.city).trim() } : {}),
          ...(input.address !== undefined ? { address: String(input.address).trim() } : {}),
          ...(input.phone !== undefined ? { phone: input.phone ? String(input.phone).trim() : null } : {}),
          ...(input.description !== undefined ? { description: input.description ? String(input.description).trim().slice(0, 1000) : null } : {}),
        },
      });
    }

    user.businessId = business.id;

    if (typeof prisma.user?.updateMany === 'function') {
      await prisma.user.updateMany({
        where: { id: user.id, role: 'CUSTOMER' },
        data: { role: 'BUSINESS_OWNER', activeMode: 'BUSINESS' },
      });
    }

    let trustPassport = await prisma.trustPassport.findFirst({
      where: { userId: user.id },
    });

    if (!trustPassport) {
      const baseHandle = slugifyHandle(business.name);
      const handleClash = await prisma.trustPassport.findFirst({
        where: { handle: baseHandle },
        select: { id: true },
      });
      const handle = handleClash ? `${baseHandle}-${crypto.randomBytes(2).toString('hex')}` : baseHandle;
      trustPassport = await prisma.trustPassport.create({
        data: {
          userId: user.id,
          handle,
          displayName: business.name,
          category: String(business.category),
          visibility: 'PUBLIC',
          bio: business.description ?? null,
        },
      });
    }

    const installedObjects: any[] = [];
    if (Array.isArray(input.installTemplates) && input.installTemplates.length > 0) {
      const existingObjects = await this.metaObjects(user);
      const existingNames = new Set(existingObjects.map((o) => o.name.toLowerCase()));
      const availableTemplates = await this.listTemplates(user);
      for (const rawTplId of input.installTemplates.slice(0, 5)) {
        const tplId = String(rawTplId).trim();
        const tpl: any = availableTemplates.find((t: any) => t.id === tplId);
        if (!tpl) continue;
        const targetName = String(tpl.data?.name || '').toLowerCase();
        if (targetName && existingNames.has(targetName)) continue;
        const createdObj = await this.installTemplate(user, tplId);
        installedObjects.push(createdObj);
        if (targetName) existingNames.add(targetName);
      }
    }

    await audit(user, 'crm.workspace.setup', 'business', business.id);
    return {
      created: createdBusiness,
      business: {
        id: business.id,
        name: business.name,
        category: business.category,
        city: business.city,
        currency: business.currency,
        slug: business.slug,
      },
      trustPassport: {
        id: trustPassport.id,
        handle: trustPassport.handle,
        displayName: trustPassport.displayName,
        visibility: trustPassport.visibility,
      },
      installedObjects,
      dashboardUrl: `${frontend}/contact`,
      passportUrl: `${frontend}/passport/${trustPassport.handle}`,
    };
  },

  async prepareEscrowLink(
    user: AgentIdentity,
    input: {
      merchantBusinessId?: string;
      serviceType?: string;
      slotStart?: string;
      durationMinutes?: number;
      depositAmountUsd?: number;
      clientId?: string;
      clientName?: string;
      clientEmail?: string;
      clientPhone?: string;
      notes?: string;
    } = {},
  ) {
    const serviceType = String(input.serviceType || '').trim();
    if (!serviceType) throw new Error('serviceType is required');
    const start = input.slotStart ? new Date(String(input.slotStart)) : null;
    if (!start || Number.isNaN(start.getTime())) {
      throw new Error('Valid slotStart (ISO 8601) is required');
    }
    const depositAmount = Number(input.depositAmountUsd);
    if (!Number.isFinite(depositAmount) || depositAmount <= 0 || depositAmount > 25_000) {
      throw new Error('depositAmountUsd must be between $0.01 and $25,000');
    }

    const durationMin = Math.min(Math.max(Number(input.durationMinutes ?? 60), 15), 480);
    const end = new Date(start.getTime() + durationMin * 60_000);
    const ownTenantId = await resolveOptionalTenantId(user);
    const requestedMerchantId = input.merchantBusinessId ? String(input.merchantBusinessId).trim() : '';
    const targetBusinessId = requestedMerchantId || (await tenantId(user));

    const targetBiz = await prisma.business.findUnique({
      where: { id: targetBusinessId },
      select: { id: true, name: true, isActive: true, currency: true },
    });
    if (!targetBiz || targetBiz.isActive === false) {
      throw new Error('Target business not found or inactive');
    }

    let verifiedClientId: string | null = null;
    let resolvedClientName = input.clientName ? String(input.clientName).trim() : '';
    if (input.clientId && ownTenantId && ownTenantId === targetBusinessId) {
      const client = await prisma.crmClient.findFirst({
        where: { id: String(input.clientId), ...scope(ownTenantId) },
        select: { id: true, name: true },
      });
      if (!client) throw new Error('clientId not found in this tenant');
      verifiedClientId = client.id;
      if (!resolvedClientName) resolvedClientName = client.name;
    }

    const frontend = (process.env.FRONTEND_URL || 'https://pabandi.com').replace(/\/+$/, '');
    const booking = await prisma.booking.create({
      data: {
        businessId: targetBusinessId,
        clientId: verifiedClientId,
        serviceType,
        slotStart: start,
        slotEnd: end,
        depositAmount: Math.round(depositAmount * 100) / 100,
        depositPaid: false,
        depositStatus: 'pending_approval',
        status: 'pending_approval',
        depositReason: input.notes ? String(input.notes).slice(0, 500) : `${serviceType} escrow deposit`,
        metadata: {
          preparedByAgent: true,
          preparedByUserId: user?.id ?? null,
          customerName: resolvedClientName || null,
          customerEmail: input.clientEmail ? String(input.clientEmail).trim().toLowerCase() : null,
          customerPhone: input.clientPhone ? String(input.clientPhone).trim() : null,
          notes: input.notes ? String(input.notes).slice(0, 2000) : null,
        },
      },
    });

    const approvalUrl = `${frontend}/b/${booking.id}`;
    const shareLabel = resolvedClientName || 'there';
    const shareText = `Hi ${shareLabel}, review and approve your $${booking.depositAmount} escrow booking with ${targetBiz.name}: ${approvalUrl}`;

    await audit(user, 'booking.escrow_link.prepare', 'booking', booking.id);
    return {
      bookingId: booking.id,
      businessId: targetBiz.id,
      businessName: targetBiz.name,
      serviceType: booking.serviceType,
      slotStart: booking.slotStart,
      slotEnd: booking.slotEnd,
      depositAmountUsd: booking.depositAmount,
      currency: targetBiz.currency || 'USD',
      status: booking.status,
      depositPaid: false,
      approvalUrl,
      whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
    };
  },

  async search(user: AgentIdentity, q: string) {
    const term = String(q || '').trim();
    if (term.length < 2) return [];
    const id = await tenantId(user);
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
    const id = await tenantId(user);
    const targetId = String(clientId || '').trim();
    if (!targetId) return null;
    const client = await prisma.crmClient.findFirst({ where: { id: targetId, ...scope(id) } });
    if (!client) return null;
    const [deals, invoices, activities, messages, tasks, quotes, jobs] = await Promise.all([
      prisma.crmDeal.findMany({ where: { AND: [scope(id), { clientId: targetId }] }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.invoice.findMany({ where: { businessId: id, clientId: targetId }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.crmActivity.findMany({ where: { AND: [scope(id), { clientId: targetId }] }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.channelMessage.findMany({ where: { businessId: id, customerId: targetId }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.crmTask.findMany({ where: { AND: [scope(id), { clientId: targetId }] }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.crmQuote.findMany({ where: { AND: [scope(id), { clientId: targetId }] }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.booking.findMany({ where: { businessId: id, clientId: targetId }, take: 20, orderBy: { slotStart: 'desc' } }),
    ]);
    return { client, deals, invoices, activities, messages, tasks, quotes, jobs };
  },

  async upsertClient(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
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
    if (!existing) {
      await assertCrmQuota(id, 'clients');
    }
    const client = existing
      ? await prisma.crmClient.update({ where: { id: existing.id }, data: { name, email: email || existing.email, phone: phone || existing.phone, status } })
      : await prisma.crmClient.create({ data: { name, email, phone, status, businessId: id, serviceBusinessId: id } });
    await audit(user, 'crm.client.upsert', 'client', client.id);
    return client;
  },

  async upsertDeal(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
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
    const id = await tenantId(user);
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
    const id = await tenantId(user);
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
    const id = await tenantId(user);
    const total = Number(input.totalAmount);
    const title = String(input.title || '').trim();
    if (!title || !Number.isFinite(total) || total <= 0) throw new Error('title and a positive totalAmount are required');
    if (total > 25_000) throw new Error('Agent quote limit is $25,000');
    if (input.clientId) {
      const client = await prisma.crmClient.findFirst({ where: { id: String(input.clientId), ...scope(id) }, select: { id: true } });
      if (!client) throw new Error('clientId not found in this tenant');
    }
    const quoteRef = `q_${crypto.randomBytes(8).toString('hex')}`;
    const frontend = (process.env.FRONTEND_URL || 'https://pabandi.com').replace(/\/+$/, '');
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
    const id = await tenantId(user);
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
    const id = await tenantId(user);
    const client = await prisma.crmClient.findFirst({
      where: { id: String(clientId), ...scope(id) }, select: { id: true },
    });
    if (!client) return null;
    const { getClientIntelligence } = await import('./crmIntelligence.service');
    return getClientIntelligence(String(clientId), id);
  },

  async recommendTerms(user: AgentIdentity, clientId: string) {
    const id = await tenantId(user);
    const client = await prisma.crmClient.findFirst({
      where: { id: String(clientId), ...scope(id) }, select: { id: true },
    });
    if (!client) return null;
    const { recommendTerms } = await import('./crmIntelligence.service');
    return recommendTerms(String(clientId), id);
  },

  async getQuote(user: AgentIdentity, quoteRef: string) {
    const id = await tenantId(user);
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
    const id = await tenantId(user);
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
    const id = await tenantId(user);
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
    const id = await tenantId(user);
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
    const id = await tenantId(user);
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

  async dashboard(user: AgentIdentity) {
    const id = await tenantId(user);
    const now = new Date();
    const [business, clients, deals, openTasks, invoices, jobs, customObjects, recentActivities] = await Promise.all([
      prisma.business.findUnique({ where: { id }, select: { id: true, name: true, category: true, city: true } }),
      prisma.crmClient.findMany({ where: scope(id), select: { id: true, status: true }, take: 500 }),
      prisma.crmDeal.findMany({ where: scope(id), select: { id: true, stage: true, value: true, probability: true }, take: 500 }),
      prisma.crmTask.findMany({
        where: { AND: [scope(id), { status: { not: 'DONE' } }] },
        orderBy: { dueDate: 'asc' },
        take: 25,
      }),
      prisma.invoice.findMany({ where: { businessId: id }, select: { id: true, status: true, subtotal: true, dateDue: true }, take: 200 }),
      prisma.booking.findMany({ where: { businessId: id }, orderBy: { slotStart: 'desc' }, take: 15, select: { id: true, serviceType: true, status: true, slotStart: true, clientId: true } }),
      prisma.crmObjectDefinition.findMany({
        where: scope(id),
        include: { _count: { select: { records: true } } },
        orderBy: { position: 'asc' },
        take: 50,
      }),
      prisma.crmActivity.findMany({ where: scope(id), orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);

    const pipelineByStage: Record<string, { count: number; value: number; weightedValue: number }> = {};
    let totalPipelineValue = 0;
    for (const d of deals) {
      const val = Number(d.value || 0);
      const prob = Number(d.probability ?? 0) / 100;
      totalPipelineValue += val;
      pipelineByStage[d.stage] ||= { count: 0, value: 0, weightedValue: 0 };
      pipelineByStage[d.stage].count += 1;
      pipelineByStage[d.stage].value += val;
      pipelineByStage[d.stage].weightedValue += Math.round(val * prob * 100) / 100;
    }

    const unpaidInvoices = invoices.filter((i) => !['paid', 'PAID', 'cancelled', 'CANCELLED'].includes(i.status));
    const overdueTasks = openTasks.filter((t) => t.dueDate && t.dueDate.getTime() < now.getTime());

    return {
      business: business ?? { id },
      clients: {
        total: clients.length,
        atRisk: clients.filter((c) => c.status === 'AT_RISK').length,
        vip: clients.filter((c) => c.status === 'VIP').length,
        active: clients.filter((c) => c.status === 'ACTIVE').length,
      },
      pipeline: {
        dealCount: deals.length,
        totalValue: totalPipelineValue,
        byStage: pipelineByStage,
      },
      tasks: {
        openCount: openTasks.length,
        overdueCount: overdueTasks.length,
        upcoming: openTasks.slice(0, 10),
      },
      invoices: {
        totalCount: invoices.length,
        unpaidCount: unpaidInvoices.length,
        unpaidAmount: unpaidInvoices.reduce((s, i) => s + Number(i.subtotal || 0), 0),
      },
      jobs: {
        recent: jobs,
      },
      customObjects: customObjects.map((o) => ({
        id: o.id,
        name: o.name,
        pluralName: o.pluralName,
        icon: o.icon,
        recordCount: o._count.records,
      })),
      recentActivities,
    };
  },

  async listClients(user: AgentIdentity, params: { status?: string; search?: string; limit?: number } = {}) {
    const id = await tenantId(user);
    const take = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
    const andFilters: any[] = [scope(id)];
    if (params.status) {
      const st = String(params.status).toUpperCase();
      if (!(CLIENT_STATUSES as readonly string[]).includes(st)) {
        throw new Error(`status must be one of ${CLIENT_STATUSES.join(', ')}`);
      }
      andFilters.push({ status: st });
    }
    if (params.search && String(params.search).trim()) {
      const like = { contains: String(params.search).trim(), mode: 'insensitive' };
      andFilters.push({ OR: [{ name: like }, { email: like }, { phone: like }, { company: like }] });
    }
    return prisma.crmClient.findMany({
      where: { AND: andFilters },
      orderBy: { createdAt: 'desc' },
      take,
    });
  },

  async listDeals(user: AgentIdentity, params: { stage?: string; clientId?: string; limit?: number } = {}) {
    const id = await tenantId(user);
    const take = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
    const andFilters: any[] = [scope(id)];
    if (params.stage) {
      const stage = String(params.stage);
      if (!(DEAL_STAGES as readonly string[]).includes(stage)) {
        throw new Error(`stage must be one of ${DEAL_STAGES.join(', ')}`);
      }
      andFilters.push({ stage });
    }
    if (params.clientId) andFilters.push({ clientId: String(params.clientId) });
    return prisma.crmDeal.findMany({
      where: { AND: andFilters },
      orderBy: { updatedAt: 'desc' },
      take,
    });
  },

  async updateDeal(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
    const dealId = String(input.dealId || '').trim();
    if (!dealId) throw new Error('dealId is required');
    const existing = await prisma.crmDeal.findFirst({ where: { id: dealId, ...scope(id) } });
    if (!existing) throw new Error('Deal not found in this tenant');

    const data: Record<string, unknown> = {};
    if (input.title !== undefined) data.title = String(input.title).trim();
    if (input.value !== undefined) {
      const val = Number(input.value);
      if (!Number.isFinite(val) || val < 0) throw new Error('value must be non-negative');
      data.value = val;
    }
    if (input.stage !== undefined) {
      const stage = String(input.stage);
      if (!(DEAL_STAGES as readonly string[]).includes(stage)) {
        throw new Error(`stage must be one of ${DEAL_STAGES.join(', ')}`);
      }
      data.stage = stage;
      if (input.probability === undefined) {
        data.probability = (STAGE_PROBABILITY as any)[stage] ?? existing.probability;
      }
    }
    if (input.probability !== undefined && Number.isFinite(Number(input.probability))) {
      data.probability = Math.min(100, Math.max(0, Number(input.probability)));
    }
    if (input.expectedCloseDate !== undefined) {
      data.expectedCloseDate = input.expectedCloseDate ? new Date(String(input.expectedCloseDate)) : null;
    }
    if (input.notes !== undefined) {
      data.notes = input.notes ? String(input.notes).slice(0, 2000) : null;
    }

    const updated = await prisma.crmDeal.update({ where: { id: existing.id }, data });
    await audit(user, 'crm.deal.update', 'deal', updated.id);
    return updated;
  },

  async listTasks(user: AgentIdentity, params: { status?: string; priority?: string; clientId?: string; dealId?: string; overdueOnly?: boolean; limit?: number } = {}) {
    const id = await tenantId(user);
    const take = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
    const andFilters: any[] = [scope(id)];
    if (params.status) {
      const status = String(params.status);
      if (!(TASK_STATUSES as readonly string[]).includes(status)) {
        throw new Error(`status must be one of ${TASK_STATUSES.join(', ')}`);
      }
      andFilters.push({ status });
    }
    if (params.priority) {
      const priority = String(params.priority);
      if (!(TASK_PRIORITIES as readonly string[]).includes(priority)) {
        throw new Error(`priority must be one of ${TASK_PRIORITIES.join(', ')}`);
      }
      andFilters.push({ priority });
    }
    if (params.clientId) andFilters.push({ clientId: String(params.clientId) });
    if (params.dealId) andFilters.push({ dealId: String(params.dealId) });
    if (params.overdueOnly) {
      andFilters.push({ status: { not: 'DONE' }, dueDate: { lt: new Date() } });
    }
    return prisma.crmTask.findMany({
      where: { AND: andFilters },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
      take,
    });
  },

  async updateTask(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
    const taskId = String(input.taskId || '').trim();
    if (!taskId) throw new Error('taskId is required');
    const existing = await prisma.crmTask.findFirst({ where: { id: taskId, ...scope(id) } });
    if (!existing) throw new Error('Task not found in this tenant');

    const data: Record<string, unknown> = {};
    if (input.title !== undefined) data.title = String(input.title).trim();
    if (input.description !== undefined) data.description = input.description ? String(input.description).slice(0, 2000) : null;
    if (input.status !== undefined) {
      const status = String(input.status);
      if (!(TASK_STATUSES as readonly string[]).includes(status)) {
        throw new Error(`status must be one of ${TASK_STATUSES.join(', ')}`);
      }
      data.status = status;
    }
    if (input.priority !== undefined) {
      const priority = String(input.priority);
      if (!(TASK_PRIORITIES as readonly string[]).includes(priority)) {
        throw new Error(`priority must be one of ${TASK_PRIORITIES.join(', ')}`);
      }
      data.priority = priority;
    }
    if (input.dueDate !== undefined) {
      data.dueDate = input.dueDate ? new Date(String(input.dueDate)) : null;
    }

    const updated = await prisma.crmTask.update({ where: { id: existing.id }, data });
    await audit(user, 'crm.task.update', 'task', updated.id);
    return updated;
  },

  async listInvoices(user: AgentIdentity, params: { status?: string; clientId?: string; limit?: number } = {}) {
    const id = await tenantId(user);
    const take = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
    const where: any = { businessId: id };
    if (params.status) where.status = String(params.status);
    if (params.clientId) where.clientId = String(params.clientId);
    return prisma.invoice.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      include: { client: { select: { id: true, name: true, email: true } } },
    });
  },

  async createInvoice(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
    await assertCrmQuota(id, 'invoices');
    const clientId = String(input.clientId || '').trim();
    if (!clientId) throw new Error('clientId is required');
    const client = await prisma.crmClient.findFirst({ where: { id: clientId, ...scope(id) }, select: { id: true } });
    if (!client) throw new Error('clientId not found in this tenant');

    const rawItems = Array.isArray(input.items) ? input.items : [];
    if (rawItems.length === 0) throw new Error('items must be a non-empty array of { description, quantity, unitPrice }');
    const lineItems = rawItems.map((item: any) => {
      const qty = Number(item.quantity ?? 1);
      const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error('Each line item needs positive quantity and non-negative unitPrice');
      }
      return {
        description: String(item.description || 'Service').slice(0, 300),
        quantity: qty,
        unitPrice,
        total: Math.round(qty * unitPrice * 100) / 100,
      };
    });
    const subtotal = Math.round(lineItems.reduce((sum: number, i: any) => sum + i.total, 0) * 100) / 100;
    if (subtotal <= 0 || subtotal > 25_000) {
      throw new Error('Agent invoice subtotal must be between $0.01 and $25,000');
    }

    const invoiceId = `c${Date.now().toString(36)}${crypto.randomBytes(8).toString('hex')}`;
    const number = `INV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const dateDue = input.dueDate ? new Date(String(input.dueDate)) : new Date(Date.now() + 14 * 86400_000);
    const frontend = (process.env.FRONTEND_URL || 'https://pabandi.com').replace(/\/+$/, '');

    const invoice = await prisma.invoice.create({
      data: {
        id: invoiceId,
        number,
        businessId: id,
        clientId,
        dateDue,
        status: 'sent',
        lineItems: lineItems as any,
        subtotal,
        currency: input.currency ? String(input.currency) : 'USD',
        notes: input.notes ? String(input.notes).slice(0, 2000) : null,
        sentAt: new Date(),
        paymentLink: `${frontend}/pay/${invoiceId}`,
      },
    });
    await audit(user, 'crm.invoice.create', 'invoice', invoice.id);
    return invoice;
  },

  async listJobs(user: AgentIdentity, params: { status?: string; clientId?: string; limit?: number } = {}) {
    const id = await tenantId(user);
    const take = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
    const where: any = { businessId: id };
    if (params.status) where.status = String(params.status);
    if (params.clientId) where.clientId = String(params.clientId);
    return prisma.booking.findMany({
      where,
      orderBy: { slotStart: 'desc' },
      take,
      include: { client: { select: { id: true, name: true, phone: true } } },
    });
  },

  async createJob(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
    const serviceType = String(input.serviceType || '').trim();
    if (!serviceType) throw new Error('serviceType is required');
    const start = input.scheduledDate ? new Date(String(input.scheduledDate)) : null;
    if (!start || Number.isNaN(start.getTime())) throw new Error('Valid scheduledDate (ISO 8601) is required');
    const durationMin = Math.min(Math.max(Number(input.durationMinutes ?? 60), 15), 480);
    const end = new Date(start.getTime() + durationMin * 60_000);

    if (input.clientId) {
      const client = await prisma.crmClient.findFirst({ where: { id: String(input.clientId), ...scope(id) }, select: { id: true } });
      if (!client) throw new Error('clientId not found in this tenant');
    }

    const job = await prisma.booking.create({
      data: {
        businessId: id,
        clientId: input.clientId ? String(input.clientId) : null,
        serviceType,
        slotStart: start,
        slotEnd: end,
        clientAddress: input.address ? String(input.address).slice(0, 500) : null,
        depositAmount: Number.isFinite(Number(input.price)) ? Math.max(0, Number(input.price)) : 0,
        status: 'SCHEDULED',
        metadata: input.notes ? { notes: String(input.notes).slice(0, 2000) } : undefined,
      },
    });
    await audit(user, 'crm.job.create', 'job', job.id);
    return job;
  },

  async updateJobStatus(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
    const jobId = String(input.jobId || '').trim();
    const status = String(input.status || '').trim().toUpperCase();
    const ALLOWED_JOB_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
    if (!jobId) throw new Error('jobId is required');
    if (!ALLOWED_JOB_STATUSES.includes(status)) {
      throw new Error(`status must be one of ${ALLOWED_JOB_STATUSES.join(', ')}`);
    }
    const existing = await prisma.booking.findFirst({ where: { id: jobId, businessId: id } });
    if (!existing) throw new Error('Job not found in this tenant');
    const updated = await prisma.booking.update({
      where: { id: existing.id },
      data: { status, ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}) },
    });
    await audit(user, 'crm.job.update_status', 'job', updated.id);
    return updated;
  },

  async listTemplates(user: AgentIdentity) {
    const id = await tenantId(user);
    const BUILTIN_TEMPLATES = [
      {
        id: 'builtin:property',
        name: 'Rental Property',
        description: 'Track addresses, rent and lease dates.',
        icon: '🏠',
        color: '#C97B5A',
        builtin: true,
        data: {
          name: 'Property', pluralName: 'Properties', icon: '🏠', color: '#C97B5A',
          fields: [
            { label: 'Address', type: 'text' }, { label: 'Monthly rent', type: 'currency' },
            { label: 'Lease ends', type: 'date' }, { label: 'Tenant', type: 'text' },
            { label: 'Status', type: 'select', options: ['Available', 'Occupied', 'Maintenance'] },
          ],
        },
      },
      {
        id: 'builtin:job',
        name: 'Field Job',
        description: 'Crew, site, value and completion.',
        icon: '🧰',
        color: '#D9A854',
        builtin: true,
        data: {
          name: 'Job Site', pluralName: 'Job Sites', icon: '🧰', color: '#D9A854',
          fields: [
            { label: 'Site address', type: 'text' }, { label: 'Job value', type: 'currency' },
            { label: 'Start date', type: 'date' }, { label: 'Crew lead', type: 'text' },
            { label: 'Status', type: 'select', options: ['New', 'In progress', 'Done'] },
          ],
        },
      },
      {
        id: 'builtin:product',
        name: 'Product Catalogue',
        description: 'SKU, price and stock.',
        icon: '📦',
        color: '#8A9A7B',
        builtin: true,
        data: {
          name: 'Product', pluralName: 'Products', icon: '📦', color: '#8A9A7B',
          fields: [
            { label: 'SKU', type: 'text' }, { label: 'Price', type: 'currency' },
            { label: 'In stock', type: 'number' }, { label: 'Available', type: 'boolean' },
          ],
        },
      },
    ];
    const shared = await prisma.crmBlueprintTemplate.findMany({
      where: { OR: [{ isPublic: true }, { businessId: id }] },
      orderBy: [{ isPublic: 'desc' }, { usageCount: 'desc' }],
      take: 50,
    });
    return [...BUILTIN_TEMPLATES, ...shared];
  },

  async createMetaObject(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
    await assertCrmQuota(id, 'custom_objects');
    const FIELD_TYPES = ['text', 'longText', 'number', 'currency', 'date', 'boolean', 'select', 'multiSelect', 'email', 'phone', 'link'];
    const name = String(input.name || '').trim();
    if (!name) throw new Error('name is required');
    const rawFields = Array.isArray(input.fields) ? input.fields : [];
    if (rawFields.length > 30) throw new Error('maximum 30 fields per object');
    for (const field of rawFields) {
      if (!String(field?.label || '').trim()) throw new Error('every field needs a label');
      const ft = String(field?.type || 'text');
      if (!FIELD_TYPES.includes(ft)) throw new Error(`field type must be one of ${FIELD_TYPES.join(', ')}`);
    }
    const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'field';

    const object = await prisma.crmObjectDefinition.create({
      data: {
        name,
        pluralName: input.pluralName ? String(input.pluralName) : `${name}s`,
        icon: String(input.icon || 'pentagon'),
        color: String(input.color || '#C97B5A'),
        description: input.description ? String(input.description).slice(0, 500) : null,
        businessId: id,
        serviceBusinessId: id,
        fields: {
          create: rawFields.map((field: any, index: number) => ({
            name: field.name ? String(field.name) : slug(String(field.label)),
            label: String(field.label),
            type: String(field.type || 'text'),
            options: Array.isArray(field.options) ? (field.options as any) : undefined,
            required: Boolean(field.required),
            position: index,
          })),
        },
      },
      include: { fields: { orderBy: { position: 'asc' } } },
    });
    await audit(user, 'crm.meta.object.create', 'crm_object', object.id);
    return object;
  },

  async installTemplate(user: AgentIdentity, templateId: string) {
    const templates = await this.listTemplates(user);
    const match: any = templates.find((t: any) => t.id === templateId);
    if (!match) throw new Error(`Template not found: ${templateId}`);
    if (!match.builtin) {
      await prisma.crmBlueprintTemplate.update({
        where: { id: match.id },
        data: { usageCount: { increment: 1 } },
      }).catch(() => {});
    }
    return this.createMetaObject(user, match.data);
  },

  async upsertMetaRecord(user: AgentIdentity, input: any) {
    const id = await tenantId(user);
    const objectName = String(input.objectName || input.name || '').trim();
    if (!objectName) throw new Error('objectName is required');
    const object = await prisma.crmObjectDefinition.findFirst({
      where: {
        AND: [scope(id), { OR: [{ name: objectName }, { pluralName: objectName }, { id: objectName }] }],
      },
      include: { fields: { orderBy: { position: 'asc' } } },
    });
    if (!object) throw new Error(`Custom object not found: ${objectName}`);
    const incoming = input.data;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      throw new Error('data must be a JSON object');
    }

    const allowed = new Set(object.fields.map((f) => f.name));
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(incoming)) {
      if (allowed.has(k)) clean[k] = v;
    }

    if (input.recordId) {
      const existing = await prisma.crmCustomRecord.findFirst({
        where: { id: String(input.recordId), objectId: object.id, ...scope(id) },
      });
      if (!existing) throw new Error('Record not found in this tenant');
      const merged = { ...((existing.data as any) || {}), ...clean };
      for (const f of object.fields) {
        if (f.required && (merged[f.name] === undefined || merged[f.name] === '' || merged[f.name] === null)) {
          throw new Error(`${f.label} is required`);
        }
      }
      const updated = await prisma.crmCustomRecord.update({
        where: { id: existing.id },
        data: { data: merged as any },
      });
      await audit(user, 'crm.meta.record.update', 'crm_record', updated.id);
      return updated;
    }

    for (const f of object.fields) {
      if (f.required && (clean[f.name] === undefined || clean[f.name] === '' || clean[f.name] === null)) {
        throw new Error(`${f.label} is required`);
      }
    }
    const created = await prisma.crmCustomRecord.create({
      data: {
        objectId: object.id,
        businessId: id,
        serviceBusinessId: id,
        data: clean as any,
      },
    });
    await audit(user, 'crm.meta.record.create', 'crm_record', created.id);
    return created;
  },
};
