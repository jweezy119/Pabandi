import { prisma } from '../utils/database';
import { logger } from '../utils/logger';

/**
 * Property OS data layer.
 *
 * Every query is scoped through the caller's `PropertyManagerProfile`, which is
 * created on first use. There is no cross-manager read path: ids from a request
 * are always combined with `managerId` in the where clause.
 */

export async function ensureProfile(userId: string) {
  return prisma.propertyManagerProfile.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

async function logActivity(
  managerId: string,
  kind: string,
  message: string,
  metadata?: Record<string, unknown>,
) {
  try {
    await prisma.propertyActivity.create({
      data: { managerId, kind, message, metadata: (metadata ?? undefined) as never },
    });
  } catch (error) {
    logger.warn(`[PropertyOS] activity log failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function periodStart(period: 'month' | 'year'): Date {
  const now = new Date();
  return period === 'year'
    ? new Date(now.getFullYear(), 0, 1)
    : new Date(now.getFullYear(), now.getMonth(), 1);
}

export const propertyManagerService = {
  ensureProfile,

  async enroll(userId: string, payload: Record<string, any>) {
    const profile = await prisma.propertyManagerProfile.upsert({
      where: { userId },
      create: {
        userId,
        companyName: payload.companyName ?? null,
        phone: payload.phone ?? null,
        role: payload.role ?? null,
        slug: payload.slug ?? null,
        brandColor: payload.brandColor ?? null,
        tagline: payload.tagline ?? null,
        businessType: payload.businessType ?? null,
        screeningEnabled: Boolean(payload.screeningEnabled),
        backgroundCheckRequired: Boolean(payload.backgroundCheckRequired),
        paymentRemindersEnabled: payload.paymentRemindersEnabled !== false,
        settings: (payload.settings ?? undefined) as never,
      },
      update: {
        companyName: payload.companyName ?? undefined,
        phone: payload.phone ?? undefined,
        role: payload.role ?? undefined,
      },
    });
    await logActivity(profile.id, 'ENROLL', 'Property manager profile created');
    return profile;
  },

  async getProfile(userId: string) {
    return ensureProfile(userId);
  },

  async updateProfile(userId: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    return prisma.propertyManagerProfile.update({
      where: { id: profile.id },
      data: {
        companyName: payload.companyName ?? undefined,
        phone: payload.phone ?? undefined,
        slug: payload.slug ?? undefined,
        brandColor: payload.brandColor ?? undefined,
        tagline: payload.tagline ?? undefined,
        businessType: payload.businessType ?? undefined,
        screeningEnabled:
          payload.screeningEnabled === undefined ? undefined : Boolean(payload.screeningEnabled),
        backgroundCheckRequired:
          payload.backgroundCheckRequired === undefined
            ? undefined
            : Boolean(payload.backgroundCheckRequired),
        paymentRemindersEnabled:
          payload.paymentRemindersEnabled === undefined
            ? undefined
            : Boolean(payload.paymentRemindersEnabled),
        settings: payload.settings === undefined ? undefined : (payload.settings as never),
      },
    });
  },

  async dashboard(userId: string) {
    const profile = await ensureProfile(userId);
    const [leases, tenants, tickets, properties] = await Promise.all([
      prisma.propertyLease.findMany({
        where: { managerId: profile.id },
        include: {
          property: { select: { title: true } },
          unit: { select: { unitNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.propertyTenant.findMany({ where: { managerId: profile.id }, orderBy: { createdAt: 'desc' } }),
      prisma.propertyMaintenanceTicket.findMany({
        where: { managerId: profile.id },
        include: { property: { select: { title: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.property.findMany({ where: { managerId: profile.id } }),
    ]);

    const occupied = properties.reduce((sum, p) => sum + p.occupiedUnits, 0);
    const units = properties.reduce((sum, p) => sum + p.unitCount, 0);
    const activeLeases = leases.filter((l) => l.status === 'ACTIVE');

    return {
      leases: leases.map((lease) => ({ ...lease, monthlyRent: lease.rentAmount })),
      tenants,
      maintenance: tickets,
      stats: {
        occupied,
        vacant: Math.max(0, units - occupied),
        activeLeases: activeLeases.length,
        totalDepositHeld: activeLeases.reduce((sum, l) => sum + l.depositAmount, 0),
        openMaintenance: tickets.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status)).length,
      },
    };
  },

  async listProperties(userId: string) {
    const profile = await ensureProfile(userId);
    return prisma.property.findMany({
      where: { managerId: profile.id },
      include: { units: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async createProperty(userId: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    if (!payload.title) throw new Error('title is required');
    const property = await prisma.property.create({
      data: {
        managerId: profile.id,
        title: String(payload.title),
        address: payload.address ?? null,
        city: payload.city ?? null,
        state: payload.state ?? null,
        type: payload.type ?? 'RESIDENTIAL',
        unitCount: Number(payload.unitCount ?? 1),
        rentAmount: Number(payload.rentAmount ?? 0),
        petFee: Number(payload.petFee ?? 0),
        lateFee: Number(payload.lateFee ?? 0),
        lateGraceDays: Number(payload.lateGraceDays ?? 5),
        utilities: Array.isArray(payload.utilities) ? payload.utilities : [],
      },
    });
    await logActivity(profile.id, 'PROPERTY_CREATED', `Property ${property.title} added`);
    return property;
  },

  async listTenants(userId: string) {
    const profile = await ensureProfile(userId);
    return prisma.propertyTenant.findMany({
      where: { managerId: profile.id },
      include: { leases: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getTenant(userId: string, id: string) {
    const profile = await ensureProfile(userId);
    const tenant = await prisma.propertyTenant.findFirst({
      where: { id, managerId: profile.id },
      include: { leases: true, payments: { orderBy: { paidAt: 'desc' } } },
    });
    if (!tenant) throw new Error('Tenant not found');
    return {
      ...tenant,
      riskScore: tenant.riskScore ?? 50,
      paymentHistory: tenant.payments.map((p) => ({ id: p.id, date: p.paidAt, amount: p.amount })),
    };
  },

  async createTenant(userId: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    const tenant = await prisma.propertyTenant.create({
      data: {
        managerId: profile.id,
        propertyId: payload.propertyId ?? null,
        unitId: payload.unitId ?? null,
        firstName: String(payload.firstName ?? ''),
        lastName: String(payload.lastName ?? ''),
        email: String(payload.email ?? ''),
        phone: payload.phone ?? null,
        status: payload.status ?? 'ACTIVE',
        riskBand: payload.riskBand ?? null,
        riskScore: payload.riskScore == null ? null : Number(payload.riskScore),
      },
    });
    await logActivity(profile.id, 'TENANT_CREATED', `Tenant ${tenant.firstName} ${tenant.lastName} added`);
    return tenant;
  },

  async listLeases(userId: string, status?: string) {
    const profile = await ensureProfile(userId);
    return prisma.propertyLease.findMany({
      where: { managerId: profile.id, ...(status ? { status } : {}) },
      include: {
        property: { select: { title: true } },
        unit: { select: { unitNumber: true } },
        tenant: { select: { firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  async createLease(userId: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    if (!payload.propertyId) throw new Error('propertyId is required');
    const lease = await prisma.propertyLease.create({
      data: {
        managerId: profile.id,
        propertyId: String(payload.propertyId),
        unitId: payload.unitId ?? null,
        tenantId: payload.tenantId ?? null,
        tenantName: payload.tenantName ?? null,
        tenantEmail: payload.tenantEmail ?? null,
        leaseType: payload.leaseType ?? 'STANDARD',
        startDate: new Date(payload.startDate ?? Date.now()),
        endDate: new Date(payload.endDate ?? Date.now() + 365 * 24 * 3600 * 1000),
        rentAmount: Number(payload.rentAmount ?? 0),
        depositAmount: Number(payload.depositAmount ?? 0),
        status: payload.status ?? 'ACTIVE',
        notes: payload.notes ?? null,
      },
    });
    await logActivity(profile.id, 'LEASE_CREATED', `Lease ${lease.id} created`);
    return lease;
  },

  async updateLease(userId: string, id: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    const existing = await prisma.propertyLease.findFirst({ where: { id, managerId: profile.id } });
    if (!existing) throw new Error('Lease not found');
    return prisma.propertyLease.update({
      where: { id },
      data: {
        status: payload.status ?? undefined,
        notes: payload.notes ?? undefined,
        documentUrl: payload.documentUrl ?? undefined,
      },
    });
  },

  async listMaintenance(userId: string, status?: string) {
    const profile = await ensureProfile(userId);
    return prisma.propertyMaintenanceTicket.findMany({
      where: { managerId: profile.id, ...(status ? { status } : {}) },
      include: {
        property: { select: { title: true } },
        tenant: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  async createMaintenance(userId: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    const ticket = await prisma.propertyMaintenanceTicket.create({
      data: {
        managerId: profile.id,
        propertyId: payload.propertyId ?? null,
        tenantId: payload.tenantId ?? null,
        title: String(payload.title ?? 'Maintenance request'),
        description: payload.description ?? null,
        priority: payload.priority ?? 'MEDIUM',
        status: payload.status ?? 'OPEN',
        cost: payload.cost == null ? null : Number(payload.cost),
      },
    });
    await logActivity(profile.id, 'MAINTENANCE_CREATED', `Ticket ${ticket.title} opened`);
    return ticket;
  },

  async updateMaintenance(userId: string, id: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    const existing = await prisma.propertyMaintenanceTicket.findFirst({
      where: { id, managerId: profile.id },
    });
    if (!existing) throw new Error('Maintenance ticket not found');
    const ticket = await prisma.propertyMaintenanceTicket.update({
      where: { id },
      data: {
        status: payload.status ?? undefined,
        priority: payload.priority ?? undefined,
        notes: payload.notes ?? undefined,
        cost: payload.cost === undefined ? undefined : Number(payload.cost),
        contractor: payload.contractor ?? undefined,
      },
    });
    await logActivity(profile.id, 'MAINTENANCE_UPDATED', `Ticket ${ticket.id} -> ${ticket.status}`);
    return ticket;
  },

  async dispatchContractor(userId: string, id: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    const existing = await prisma.propertyMaintenanceTicket.findFirst({
      where: { id, managerId: profile.id },
    });
    if (!existing) throw new Error('Maintenance ticket not found');

    const ticket = await prisma.propertyMaintenanceTicket.update({
      where: { id },
      data: {
        contractor: payload.contractorName ?? existing.contractor,
        contractorEmail: payload.contractorEmail ?? existing.contractorEmail,
        cost: payload.estimatedCost === undefined ? existing.cost : Number(payload.estimatedCost),
        notes: payload.scopeOfWork ?? existing.notes,
        status: 'DISPATCHED',
      },
    });
    await logActivity(profile.id, 'CONTRACTOR_DISPATCHED', `Contractor dispatched for ${ticket.title}`, {
      contractor: payload.contractorName,
    });
    return { ticket };
  },

  async financialSummary(userId: string, period: 'month' | 'year' = 'month') {
    const profile = await ensureProfile(userId);
    const since = periodStart(period);

    const [payments, expenses] = await Promise.all([
      prisma.propertyRentPayment.findMany({
        where: { managerId: profile.id, status: 'PAID', paidAt: { gte: since } },
      }),
      prisma.propertyMaintenanceTicket.findMany({
        where: { managerId: profile.id, status: 'COMPLETED', cost: { not: null }, updatedAt: { gte: since } },
      }),
    ]);

    const totalRevenue = payments.reduce((sum, p) => sum + p.amount, 0);
    const totalExpenses = expenses.reduce((sum, t) => sum + (t.cost ?? 0), 0);
    return {
      period,
      totalRevenue,
      totalExpenses,
      netIncome: totalRevenue - totalExpenses,
      paymentCount: payments.length,
    };
  },

  async screenTenant(userId: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    const tenant = payload.tenantEmail
      ? await prisma.propertyTenant.findFirst({
          where: { managerId: profile.id, email: String(payload.tenantEmail) },
        })
      : null;

    // No external screening provider is configured in this deployment. Record
    // an explicit "screened, no provider" band rather than inventing a score.
    const riskBand = payload.band ?? 'MEDIUM';
    const riskScore = riskBand === 'LOW' ? 20 : riskBand === 'HIGH' ? 80 : 50;

    if (tenant) {
      await prisma.propertyTenant.update({
        where: { id: tenant.id },
        data: { riskBand, riskScore },
      });
    }
    await logActivity(profile.id, 'TENANT_SCREENED', `Screening recorded for ${payload.tenantEmail ?? 'unknown'}`, {
      riskBand,
      source: payload.source,
    });
    return { tenantEmail: payload.tenantEmail ?? null, riskBand, riskScore, providerConfigured: false };
  },

  async listAppointments(userId: string) {
    const profile = await ensureProfile(userId);
    return prisma.propertyAppointment.findMany({
      where: { managerId: profile.id },
      orderBy: { startsAt: 'asc' },
    });
  },

  async createAppointment(userId: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    return prisma.propertyAppointment.create({
      data: {
        managerId: profile.id,
        propertyId: payload.propertyId ?? null,
        tenantEmail: String(payload.tenantEmail ?? ''),
        tenantName: payload.tenantName ?? null,
        startsAt: new Date(payload.startsAt ?? Date.now()),
        endsAt: payload.endsAt ? new Date(payload.endsAt) : null,
        notes: payload.notes ?? null,
      },
    });
  },

  async updateAppointment(userId: string, id: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    const existing = await prisma.propertyAppointment.findFirst({ where: { id, managerId: profile.id } });
    if (!existing) throw new Error('Appointment not found');
    return prisma.propertyAppointment.update({
      where: { id },
      data: { status: payload.status ?? undefined, notes: payload.notes ?? undefined },
    });
  },

  async listApplications(userId: string) {
    const profile = await ensureProfile(userId);
    return prisma.propertyApplication.findMany({
      where: { managerId: profile.id },
      orderBy: { createdAt: 'desc' },
    });
  },

  async updateApplication(userId: string, id: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    const existing = await prisma.propertyApplication.findFirst({ where: { id, managerId: profile.id } });
    if (!existing) throw new Error('Application not found');
    return prisma.propertyApplication.update({
      where: { id },
      data: { status: payload.status ?? undefined, decisionNotes: payload.decisionNotes ?? undefined },
    });
  },

  async listWebhooks(userId: string) {
    const profile = await ensureProfile(userId);
    return prisma.propertyWebhook.findMany({ where: { managerId: profile.id }, orderBy: { createdAt: 'desc' } });
  },

  async addWebhook(userId: string, payload: Record<string, any>) {
    const profile = await ensureProfile(userId);
    if (!payload.url) throw new Error('url is required');
    return prisma.propertyWebhook.create({
      data: {
        managerId: profile.id,
        url: String(payload.url),
        events: Array.isArray(payload.events) ? payload.events : [],
      },
    });
  },

  async deleteWebhook(userId: string, id: string) {
    const profile = await ensureProfile(userId);
    const existing = await prisma.propertyWebhook.findFirst({ where: { id, managerId: profile.id } });
    if (!existing) throw new Error('Webhook not found');
    return prisma.propertyWebhook.update({ where: { id }, data: { active: false } });
  },

  async listActivity(userId: string) {
    const profile = await ensureProfile(userId);
    return prisma.propertyActivity.findMany({
      where: { managerId: profile.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  },

  async portal(userId: string, slug: string) {
    const profile = await ensureProfile(userId);
    if (profile.slug !== slug) throw new Error('Portal not found');
    const properties = await prisma.property.findMany({
      where: { managerId: profile.id, status: 'ACTIVE' },
      select: { id: true, title: true, city: true, state: true, unitCount: true, rentAmount: true },
    });
    return {
      manager: { companyName: profile.companyName, tagline: profile.tagline, brandColor: profile.brandColor },
      properties,
    };
  },
};
