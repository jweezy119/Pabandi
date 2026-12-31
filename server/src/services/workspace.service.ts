import { prisma } from '../utils/database';
import {
  normalizeVerticalId,
  resolveServerRegion,
  SERVER_VERTICAL_WORKSPACES,
  type VerticalWorkspaceId,
} from '../config/verticalWorkspaces';
import { resolveSquareCredentials, squareEnvironment } from './square-connection.service';

export interface WorkspacePendingDeposit {
  id: string;
  vertical: VerticalWorkspaceId;
  title: string;
  subtitle?: string;
  clientName: string;
  amount: number;
  currency: 'USD' | 'PKR';
  status: string;
  paymentRail: string;
  refCode?: string;
  magicLinkPath: string;
  createdAt?: string;
}

export interface WorkspaceMetricsPayload {
  vertical: VerticalWorkspaceId;
  country: 'US' | 'PK';
  currency: 'USD' | 'PKR';
  profile: Record<string, any>;
  squareStatus: {
    configured: boolean;
    mode: string;
    env: string;
    webhookSecretConfigured: boolean;
  };
  kpis: Record<string, number>;
  notes: Record<string, string>;
  upcoming: Array<Record<string, any>>;
  activity: Array<Record<string, any>>;
  pendingDeposits: WorkspacePendingDeposit[];
  topItems: Array<{ name: string; count: number; total: number }>;
  topTeam: Array<{ name: string; count: number; total: number }>;
}

async function getBusinessAndProfile(businessId: string, vertical: VerticalWorkspaceId) {
  const [business, settings] = await Promise.all([
    prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true, name: true, currency: true, raastId: true, iban: true, phone: true },
    }),
    prisma.businessSettings.findUnique({
      where: { businessId },
      select: { customFields: true, vertical: true },
    }),
  ]);
  const cf = ((settings?.customFields ?? {}) as Record<string, any>) || {};
  const profile: Record<string, any> = {
    ...(cf.salonProfile || {}),
    ...(cf.workspaceProfile || {}),
    ...(cf[`workspaceProfile_${vertical}`] || {}),
  };
  if (!profile.legalName && business?.name) profile.legalName = business.name;
  if (!profile.raastId && business?.raastId) profile.raastId = business.raastId;
  if (!profile.iban && business?.iban) profile.iban = business.iban;
  if (!profile.phone && business?.phone) profile.phone = business.phone;
  if (!profile.currency && business?.currency && ['USD', 'PKR'].includes(business.currency.toUpperCase())) {
    profile.currency = business.currency.toUpperCase();
  }
  const region = resolveServerRegion(profile, vertical);
  let squareConfigured = false;
  let squareMode = 'none';
  try {
    const creds = await resolveSquareCredentials(businessId);
    if (creds?.accessToken && creds?.locationId) {
      squareConfigured = true;
      squareMode = creds.source === 'merchant' ? 'merchant_oauth' : 'platform';
    }
  } catch {
    squareConfigured = false;
  }
  const squareStatus = {
    configured: squareConfigured,
    mode: squareMode,
    env: squareEnvironment(),
    webhookSecretConfigured: Boolean(process.env.SQUARE_WEBHOOK_SECRET || process.env.SQUARE_WEBHOOK_SIGNATURE_KEY),
  };
  return { business, cf, profile, region, squareStatus };
}

export function isSmsConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    (process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_MESSAGING_SERVICE_SID),
  );
}

export interface WhatsAppShareEvent {
  id: string;
  vertical: VerticalWorkspaceId;
  appointmentId?: string | null;
  guestId?: string | null;
  templateKey: string;
  shareMethod: 'wa_link' | 'wa_share' | 'copy' | 'web_share';
  sharedBy: string;
  sharedViaWhatsAppAt: string;
  linkClickedAt?: string | null;
}

export async function trackWhatsAppShare(
  businessId: string,
  rawVertical: string,
  actorId: string,
  payload: {
    appointmentId?: string;
    guestId?: string;
    templateKey?: string;
    shareMethod?: string;
  },
): Promise<WhatsAppShareEvent> {
  const vertical = normalizeVerticalId(rawVertical);
  const now = new Date().toISOString();
  const methodRaw = String(payload.shareMethod || 'wa_link');
  const shareMethod: WhatsAppShareEvent['shareMethod'] =
    methodRaw === 'wa_share' || methodRaw === 'copy' || methodRaw === 'web_share' ? methodRaw : 'wa_link';

  const event: WhatsAppShareEvent = {
    id: `wa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    vertical,
    appointmentId: payload.appointmentId || null,
    guestId: payload.guestId || null,
    templateKey: String(payload.templateKey || 'booking_confirmation'),
    shareMethod,
    sharedBy: actorId,
    sharedViaWhatsAppAt: now,
    linkClickedAt: null,
  };

  const existing = await prisma.businessSettings.findUnique({
    where: { businessId },
    select: { customFields: true },
  });
  const cf = ((existing?.customFields ?? {}) as Record<string, any>) || {};
  const prevLog = Array.isArray(cf.whatsappShareLog) ? cf.whatsappShareLog : [];
  const nextLog = [event, ...prevLog].slice(0, 100);

  await prisma.businessSettings.upsert({
    where: { businessId },
    create: { businessId, customFields: { ...cf, whatsappShareLog: nextLog } },
    update: { customFields: { ...cf, whatsappShareLog: nextLog } },
  });

  // Best-effort stamp on appointment custom record if present
  if (payload.appointmentId) {
    try {
      const rec = await prisma.crmCustomRecord.findFirst({
        where: { id: payload.appointmentId, object: { OR: [{ businessId }, { serviceBusinessId: businessId }] } },
      });
      if (rec) {
        const data = { ...((rec.data ?? {}) as Record<string, any>) };
        data.shared_via_whatsapp_at = now;
        data.shared_by = actorId;
        data.last_wa_template = event.templateKey;
        await prisma.crmCustomRecord.update({ where: { id: rec.id }, data: { data } });
      }
    } catch {
      /* non-blocking */
    }
  }

  return event;
}

export async function listWhatsAppShares(businessId: string, rawVertical?: string) {
  const vertical = rawVertical ? normalizeVerticalId(rawVertical) : null;
  const existing = await prisma.businessSettings.findUnique({
    where: { businessId },
    select: { customFields: true },
  });
  const cf = ((existing?.customFields ?? {}) as Record<string, any>) || {};
  const log: WhatsAppShareEvent[] = Array.isArray(cf.whatsappShareLog) ? cf.whatsappShareLog : [];
  const items = vertical ? log.filter((e) => e.vertical === vertical) : log;
  return {
    smsConfigured: isSmsConfigured(),
    shares: items.slice(0, 50),
  };
}

export async function getWorkspaceProfile(businessId: string, rawVertical: string) {
  const vertical = normalizeVerticalId(rawVertical);
  const { profile, region, squareStatus } = await getBusinessAndProfile(businessId, vertical);
  return {
    vertical,
    country: region.country,
    currency: region.currency,
    smsConfigured: isSmsConfigured(),
    profile: {
      ...profile,
      country: profile.country || region.country,
      currency: profile.currency || region.currency,
    },
    squareStatus,
  };
}

export async function saveWorkspaceProfile(
  businessId: string,
  rawVertical: string,
  patch: Record<string, any>,
) {
  const vertical = normalizeVerticalId(rawVertical);
  const { cf, profile } = await getBusinessAndProfile(businessId, vertical);
  const merged = {
    ...profile,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  const nextCustomFields: Record<string, any> = {
    ...cf,
    workspaceProfile: merged,
    [`workspaceProfile_${vertical}`]: merged,
  };
  if (vertical === 'salon_beauty') {
    nextCustomFields.salonProfile = { ...(cf.salonProfile || {}), ...merged };
  }
  await prisma.businessSettings.upsert({
    where: { businessId },
    create: { businessId, customFields: nextCustomFields },
    update: { customFields: nextCustomFields },
  });
  return getWorkspaceProfile(businessId, vertical);
}

export async function getWorkspaceMetrics(
  businessId: string,
  rawVertical: string,
): Promise<WorkspaceMetricsPayload> {
  const vertical = normalizeVerticalId(rawVertical);
  const { profile, region, squareStatus } = await getBusinessAndProfile(businessId, vertical);
  const { country, currency } = region;

  if (vertical === 'auto_repair') {
    const orders = await prisma.repairOrder.findMany({
      where: { businessId },
      include: { vehicle: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const activeStatuses = new Set(['CHECKED_IN', 'INSPECTING', 'NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW', 'IN_PROGRESS']);
    const vehiclesInBay = orders.filter((o) => activeStatuses.has(o.status) && !o.finalPaid).length;
    const pendingApprovals = orders.filter((o) => ['NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW'].includes(o.status)).length;
    const manualReviewCount = orders.filter((o) => o.status === 'PENDING_MANUAL_REVIEW').length;
    const readyForPickup = orders.filter((o) => o.status === 'READY' && !o.finalPaid).length;
    const pickedUp = orders.filter((o) => Boolean(o.finalPaid)).length;
    const protectedDepositsTotal = orders
      .filter((o) => o.depositPaid)
      .reduce((sum, o) => sum + Number(o.depositAmount || 0), 0);
    const depositsPaidCount = orders.filter((o) => o.depositPaid).length;
    const withPhotos = orders.filter((o) => Array.isArray(o.dviPhotos) && (o.dviPhotos as any[]).length > 0).length;
    const dviCompletionRate = orders.length > 0 ? Math.round((withPhotos / orders.length) * 100) : 0;

    const pendingDeposits: WorkspacePendingDeposit[] = orders
      .filter((o) => ['NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW', 'READY'].includes(o.status) && (!o.depositPaid || !o.finalPaid))
      .slice(0, 20)
      .map((o) => {
        const vehicleLabel = o.vehicle
          ? `${o.vehicle.year ?? ''} ${o.vehicle.make ?? ''} ${o.vehicle.model ?? ''}`.trim()
          : 'Vehicle';
        return {
          id: o.id,
          vertical,
          title: vehicleLabel || `Repair Order #${o.id.slice(-6)}`,
          subtitle: o.serviceType || o.status,
          clientName: o.clientName || 'Vehicle Owner',
          amount: o.depositPaid ? Math.max(0, Number(o.totalAmount || 0) - Number(o.depositAmount || 0)) : Number(o.depositAmount || o.totalAmount || 0),
          currency,
          status: o.status,
          paymentRail: country === 'US' ? 'Square' : 'Raast',
          magicLinkPath: `/b/${o.id}`,
          createdAt: o.createdAt.toISOString(),
        };
      });

    const serviceMap = new Map<string, { count: number; total: number }>();
    for (const o of orders) {
      const name = o.serviceType || 'General Repair';
      const entry = serviceMap.get(name) || { count: 0, total: 0 };
      entry.count += 1;
      entry.total += Number(o.totalAmount || 0);
      serviceMap.set(name, entry);
    }
    const topItems = Array.from(serviceMap.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    return {
      vertical,
      country,
      currency,
      profile,
      squareStatus,
      kpis: {
        vehiclesInBay,
        pendingApprovals,
        protectedDepositsTotal,
        readyForPickup,
        dviCompletionRate,
      },
      notes: {
        activeOrdersNote: `${orders.length} total repair orders`,
        manualReviewNote: manualReviewCount > 0 ? `${manualReviewCount} need coordinator review` : 'Estimates ready for approval',
        depositsPaidNote: `${depositsPaidCount} deposits protected`,
        pickedUpNote: `${pickedUp} picked up & closed`,
      },
      upcoming: orders.slice(0, 8).map((o) => ({
        id: o.id,
        title: o.vehicle ? `${o.vehicle.year ?? ''} ${o.vehicle.make ?? ''} ${o.vehicle.model ?? ''}`.trim() : 'Vehicle',
        subtitle: o.serviceType || 'Repair Order',
        clientName: o.clientName || 'Vehicle Owner',
        status: o.finalPaid ? 'PICKED_UP' : o.status,
        amount: Number(o.totalAmount || 0),
      })),
      activity: orders.slice(0, 10).map((o) => ({
        id: o.id,
        title: `${o.clientName || 'Owner'} · ${o.serviceType || 'Repair'}`,
        status: o.finalPaid ? 'PICKED_UP' : o.status,
        at: o.updatedAt.toISOString(),
      })),
      pendingDeposits,
      topItems,
      topTeam: [],
    };
  }

  if (vertical === 'home_services') {
    const homeObjects = await prisma.crmObjectDefinition.findMany({
      where: {
        OR: [{ businessId }, { serviceBusinessId: businessId }],
        AND: [
          {
            OR: [
              { name: { contains: 'Home Service', mode: 'insensitive' } },
              { pluralName: { contains: 'Home Service', mode: 'insensitive' } },
            ],
          },
        ],
      },
      include: { records: { orderBy: { createdAt: 'desc' }, take: 100 } },
    });

    const records = homeObjects.flatMap((o) => o.records);
    let activeProjects = 0;
    let pendingEstimates = 0;
    let protectedDepositsTotal = 0;
    let depositsCount = 0;
    let milestonesDue = 0;
    let redInspections = 0;
    let crewAssigned = 0;

    const pendingDeposits: WorkspacePendingDeposit[] = [];
    const tradeMap = new Map<string, { count: number; total: number }>();
    const crewMap = new Map<string, { count: number; total: number }>();

    for (const r of records) {
      const d = (r.data ?? {}) as Record<string, any>;
      const status = String(d.status || d.stage || 'Lead');
      const insp = String(d.inspection_status || '');
      const dep = Number(d.deposit_amount || 0);
      const total = Number(d.estimate_total || d.total_amount || dep || 0);
      const depositPaid = Boolean(d.deposit_paid || String(d.deposit_status || '').toUpperCase() === 'CONFIRMED');
      const crew = String(d.job_crew || d.crew || '').trim();
      const system = String(d.system_type || 'General Trade').trim();

      if (!['Completed', 'Complete', 'Cancelled'].includes(status)) activeProjects += 1;
      if (['Lead', 'Estimate'].includes(status)) pendingEstimates += 1;
      if (insp === 'Red') redInspections += 1;
      if (crew) crewAssigned += 1;
      if (dep > 0 && depositPaid) {
        protectedDepositsTotal += dep;
        depositsCount += 1;
      }
      if (['Deposit', 'Scheduled', 'In Progress', 'Walkthrough'].includes(status)) milestonesDue += 1;

      if (dep > 0 && !depositPaid && !['Completed', 'Complete', 'Cancelled'].includes(status)) {
        pendingDeposits.push({
          id: r.id,
          vertical,
          title: String(d.property_address || d.customer_client || 'Property Job'),
          subtitle: `${system}${d.arrival_window ? ` · ${d.arrival_window}` : ''}`,
          clientName: String(d.customer_client || 'Homeowner'),
          amount: dep,
          currency,
          status: String(d.deposit_status || status),
          paymentRail: String(d.payment_mode || (country === 'US' ? 'Square' : 'Raast')),
          refCode: d.ref_code ? String(d.ref_code) : undefined,
          magicLinkPath: `/b/${r.id}`,
          createdAt: r.createdAt.toISOString(),
        });
      }

      const tEntry = tradeMap.get(system) || { count: 0, total: 0 };
      tEntry.count += 1;
      tEntry.total += total;
      tradeMap.set(system, tEntry);

      if (crew) {
        const cEntry = crewMap.get(crew) || { count: 0, total: 0 };
        cEntry.count += 1;
        cEntry.total += total;
        crewMap.set(crew, cEntry);
      }
    }

    const crewUtilization = records.length > 0 ? Math.round((crewAssigned / records.length) * 100) : 0;

    return {
      vertical,
      country,
      currency,
      profile,
      squareStatus,
      kpis: {
        activeProjects,
        pendingEstimates,
        protectedDepositsTotal,
        milestonesDue,
        crewUtilization,
      },
      notes: {
        totalPropertiesNote: `${records.length} total properties`,
        redInspectionsNote: redInspections > 0 ? `${redInspections} Red inspection alerts` : 'No Red inspection alerts',
        depositsCountNote: `${depositsCount} protected deposits paid`,
        scheduledCrewNote: `${crewAssigned} crew dispatches assigned`,
      },
      upcoming: records.slice(0, 8).map((r) => {
        const d = (r.data ?? {}) as Record<string, any>;
        return {
          id: r.id,
          title: String(d.property_address || 'Property'),
          subtitle: `${d.system_type || 'Trade'} · ${d.arrival_window || 'Window TBD'}`,
          clientName: String(d.customer_client || 'Homeowner'),
          status: String(d.status || 'Lead'),
          amount: Number(d.estimate_total || d.deposit_amount || 0),
        };
      }),
      activity: records.slice(0, 10).map((r) => {
        const d = (r.data ?? {}) as Record<string, any>;
        return {
          id: r.id,
          title: `${d.property_address || 'Property'} · ${d.system_type || 'Service'}`,
          status: String(d.status || 'Lead'),
          at: r.updatedAt.toISOString(),
        };
      }),
      pendingDeposits: pendingDeposits.slice(0, 20),
      topItems: Array.from(tradeMap.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total).slice(0, 5),
      topTeam: Array.from(crewMap.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total).slice(0, 5),
    };
  }

  if (vertical === 'general_crm') {
    const [deals, tasks, invoices, clientsCount] = await Promise.all([
      prisma.crmDeal.findMany({ where: { OR: [{ businessId }, { serviceBusinessId: businessId }] }, orderBy: { updatedAt: 'desc' }, take: 100 }),
      prisma.crmTask.findMany({ where: { OR: [{ businessId }, { serviceBusinessId: businessId }] }, orderBy: { dueDate: 'asc' }, take: 100 }),
      prisma.invoice.findMany({ where: { businessId }, include: { client: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.crmClient.count({ where: { OR: [{ businessId }, { serviceBusinessId: businessId }] } }),
    ]);

    const stageWeights: Record<string, number> = {
      LEAD: 0.15,
      QUALIFIED: 0.35,
      PROPOSAL: 0.6,
      NEGOTIATION: 0.8,
      WON: 1,
      LOST: 0,
    };

    const openDeals = deals.filter((d) => !['WON', 'LOST'].includes(String(d.stage || '').toUpperCase()));
    const wonDeals = deals.filter((d) => String(d.stage || '').toUpperCase() === 'WON');
    const openDealsValue = openDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);
    const weightedPipeline = Math.round(
      openDeals.reduce((sum, d) => sum + Number(d.value || 0) * (stageWeights[String(d.stage || '').toUpperCase()] ?? 0.25), 0),
    );
    const now = new Date();
    const openTasks = tasks.filter((t) => String(t.status || '').toUpperCase() !== 'COMPLETED');
    const tasksOverdue = openTasks.filter((t) => t.dueDate && new Date(t.dueDate) < now).length;
    const unpaidInvoices = invoices.filter((inv) => !['PAID', 'CANCELLED', 'VOID'].includes(String(inv.status || '').toUpperCase()));
    const unpaidInvoicesTotal = unpaidInvoices.reduce((sum, inv) => sum + Number(inv.grandTotal ?? inv.subtotal ?? 0), 0);

    const pendingDeposits: WorkspacePendingDeposit[] = unpaidInvoices.slice(0, 20).map((inv) => ({
      id: inv.id,
      vertical,
      title: inv.number ? `Invoice #${inv.number}` : `Invoice ${inv.id.slice(-6)}`,
      subtitle: inv.notes || 'Protected deposit / invoice',
      clientName: inv.client?.name || 'Client',
      amount: Number(inv.grandTotal ?? inv.subtotal ?? 0),
      currency,
      status: String(inv.status || 'PENDING'),
      paymentRail: country === 'US' ? 'Square' : 'Raast',
      magicLinkPath: `/invoice/${inv.id}`,
      createdAt: inv.createdAt.toISOString(),
    }));

    return {
      vertical,
      country,
      currency,
      profile,
      squareStatus,
      kpis: {
        openDealsValue,
        weightedPipeline,
        tasksOverdue,
        unpaidInvoicesTotal,
        activeClients: clientsCount,
      },
      notes: {
        openDealsCountNote: `${openDeals.length} open deals`,
        wonDealsNote: `${wonDeals.length} won`,
        openTasksNote: `${openTasks.length} open tasks`,
        unpaidInvoicesCountNote: `${unpaidInvoices.length} unpaid`,
      },
      upcoming: openDeals.slice(0, 8).map((d) => ({
        id: d.id,
        title: d.title,
        subtitle: d.ownerName || 'Unassigned',
        clientName: d.ownerName || 'Client',
        status: d.stage,
        amount: Number(d.value || 0),
      })),
      activity: deals.slice(0, 10).map((d) => ({
        id: d.id,
        title: d.title,
        status: d.stage,
        at: d.updatedAt.toISOString(),
      })),
      pendingDeposits,
      topItems: openDeals.slice(0, 5).map((d) => ({ name: d.title, count: 1, total: Number(d.value || 0) })),
      topTeam: [],
    };
  }

  // salon_beauty fallback summary (Salon Studio also uses /salon/dashboard directly)
  const salonObj = await prisma.crmObjectDefinition.findFirst({
    where: { OR: [{ businessId }, { serviceBusinessId: businessId }], pluralName: 'Appointments' },
    include: { records: { orderBy: { createdAt: 'desc' }, take: 100 } },
  });
  const records = salonObj?.records ?? [];
  const pendingDeposits: WorkspacePendingDeposit[] = [];
  let protectedDepositsTotal = 0;
  let paidCount = 0;

  for (const r of records) {
    const d = (r.data ?? {}) as Record<string, any>;
    const dep = Number(d.deposit_amount || 0);
    const paid = Boolean(d.deposit_paid || String(d.deposit_status || '').toUpperCase() === 'CONFIRMED');
    if (paid) {
      protectedDepositsTotal += dep;
      paidCount += 1;
    } else if (!['Completed', 'Cancelled', 'No-Show'].includes(String(d.status || ''))) {
      pendingDeposits.push({
        id: r.id,
        vertical,
        title: String(d.service || 'Appointment'),
        subtitle: `${d.start_at || ''} ${d.start_time || ''}`.trim(),
        clientName: String(d.guest_name || 'Guest'),
        amount: dep,
        currency,
        status: String(d.deposit_status || 'DEPOSIT_PENDING'),
        paymentRail: String(d.payment_mode || (country === 'US' ? 'Square' : 'Raast')),
        refCode: d.ref_code ? String(d.ref_code) : undefined,
        magicLinkPath: `/b/${r.id}`,
        createdAt: r.createdAt.toISOString(),
      });
    }
  }

  return {
    vertical,
    country,
    currency,
    profile,
    squareStatus,
    kpis: {
      protectedDepositsTotal,
      pendingDepositsCount: pendingDeposits.length,
      chairUtilization: 0,
      bridalPipelineCount: 0,
      noShowShield: 0,
    },
    notes: {
      appointmentsCountNote: `${records.length} appointments`,
      paidDepositsNote: `${paidCount} paid`,
    },
    upcoming: records.slice(0, 8).map((r) => {
      const d = (r.data ?? {}) as Record<string, any>;
      return {
        id: r.id,
        title: String(d.service || 'Appointment'),
        clientName: String(d.guest_name || 'Guest'),
        status: String(d.status || 'Deposit Pending'),
        amount: Number(d.deposit_amount || 0),
      };
    }),
    activity: [],
    pendingDeposits: pendingDeposits.slice(0, 20),
    topItems: [],
    topTeam: [],
  };
}

export async function confirmWorkspaceDeposit(
  businessId: string,
  rawVertical: string,
  itemId: string,
  actorId: string,
  decision: 'confirm' | 'reject',
) {
  const vertical = normalizeVerticalId(rawVertical);
  const now = new Date().toISOString();

  if (vertical === 'auto_repair') {
    const order = await prisma.repairOrder.findFirst({ where: { id: itemId, businessId } });
    if (!order) throw new Error('Repair order not found');
    if (decision === 'confirm') {
      if (order.depositPaid) return { id: order.id, idempotent: true, status: order.status, depositPaid: true };
      const updated = await prisma.repairOrder.update({
        where: { id: order.id },
        data: {
          depositPaid: true,
          status: ['NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW'].includes(order.status) ? 'IN_PROGRESS' : order.status,
        },
      });
      return { id: updated.id, idempotent: false, status: updated.status, depositPaid: true };
    }
    const updated = await prisma.repairOrder.update({
      where: { id: order.id },
      data: { status: 'NEEDS_APPROVAL' },
    });
    return { id: updated.id, idempotent: false, status: updated.status, depositPaid: updated.depositPaid };
  }

  if (vertical === 'general_crm') {
    const inv = await prisma.invoice.findFirst({ where: { id: itemId, businessId } });
    if (!inv) throw new Error('Invoice not found');
    if (decision === 'confirm') {
      if (inv.status === 'PAID') return { id: inv.id, idempotent: true, status: 'PAID' };
      const updated = await prisma.invoice.update({
        where: { id: inv.id },
        data: { status: 'PAID', paidAt: new Date() },
      });
      return { id: updated.id, idempotent: false, status: updated.status };
    }
    const updated = await prisma.invoice.update({
      where: { id: inv.id },
      data: { status: 'SENT' },
    });
    return { id: updated.id, idempotent: false, status: updated.status };
  }

  // home_services or salon_beauty custom record
  const record = await prisma.crmCustomRecord.findFirst({
    where: { id: itemId, object: { businessId } },
  });
  if (!record) throw new Error('Record not found');
  const data = { ...((record.data ?? {}) as Record<string, any>) };
  const audit = Array.isArray(data.audit_log) ? [...data.audit_log] : [];

  if (decision === 'confirm') {
    if (data.deposit_paid === true && data.deposit_status === 'CONFIRMED') {
      return { id: record.id, idempotent: true, status: data.status, depositStatus: 'CONFIRMED' };
    }
    data.deposit_paid = true;
    data.deposit_status = 'CONFIRMED';
    data.deposit_confirmed_at = now;
    data.deposit_confirmed_by = actorId;
    if (vertical === 'home_services' && ['Lead', 'Estimate', 'Deposit'].includes(String(data.status || ''))) {
      data.status = 'Scheduled';
    } else if (vertical === 'salon_beauty' && String(data.status || '') === 'Deposit Pending') {
      data.status = 'Confirmed';
    }
    audit.push({ at: now, actorId, action: 'workspace_deposit_confirmed', vertical });
    data.audit_log = audit;
    await prisma.crmCustomRecord.update({ where: { id: record.id }, data: { data } });
    return { id: record.id, idempotent: false, status: data.status, depositStatus: 'CONFIRMED' };
  }

  data.deposit_status = 'NEEDS_RETRY';
  data.deposit_paid = false;
  audit.push({ at: now, actorId, action: 'workspace_deposit_rejected', vertical });
  data.audit_log = audit;
  await prisma.crmCustomRecord.update({ where: { id: record.id }, data: { data } });
  return { id: record.id, idempotent: false, status: data.status, depositStatus: 'NEEDS_RETRY' };
}

export { SERVER_VERTICAL_WORKSPACES };
