import type { NavGroup, NavItem } from '../components/DashboardLayout';
import { getVerticalPersona } from './verticalPersonas';

export type BusinessRole = 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';

export interface ContactNavSettings {
  vertical?: string | null;
  activeVertical?: string | null;
  activeBlueprintId?: string | null;
  enabledBlueprintIds?: string[] | null;
  enabledFeatures?: Record<string, string[]> | null;
  role?: string | null;
  preferDispatch?: boolean;
}

interface NavDef {
  item: NavItem;
  feature: string | null;
  /** Only this role may see the item. Omitted = every role. */
  roles?: readonly BusinessRole[];
}

const label = (value: string | undefined, fallback: string) => value?.trim() || fallback;

export function resolveContactRole(
  settings?: ContactNavSettings | null,
  userRole?: string | null,
): BusinessRole {
  const raw = (settings?.role ?? userRole ?? 'OWNER').toString().toUpperCase();
  if (raw.includes('TECHNICIAN')) return 'TECHNICIAN';
  if (raw.includes('COORDINATOR')) return 'COORDINATOR';
  return 'OWNER';
}

type CanonicalNavPack = 'salon' | 'auto_repair' | 'home_services' | 'trades' | 'general';

function detectActivePacks(settings?: ContactNavSettings | null): Set<CanonicalNavPack> {
  const packs = new Set<CanonicalNavPack>();
  const parseToken = (raw?: string | null) => {
    const v = (raw ?? '').toLowerCase().trim();
    if (!v) return;
    if (v.includes('salon') || v.includes('beauty')) packs.add('salon');
    else if (v.includes('repair') || v.includes('autoshop')) packs.add('auto_repair');
    else if (v.includes('home_service') || v.includes('home-service')) packs.add('home_services');
    else if (v.includes('trade')) packs.add('trades');
    else if (v.includes('general')) packs.add('general');
  };

  const explicit = settings?.enabledBlueprintIds ?? [];
  if (explicit.length > 0) {
    explicit.forEach(parseToken);
  }
  parseToken(settings?.activeBlueprintId);
  parseToken(settings?.activeVertical);
  if (packs.size === 0) {
    parseToken(settings?.vertical);
  }
  if (packs.size === 0) {
    packs.add('general');
  }
  return packs;
}

/**
 * Build the Contact OS navigation strictly isolated to the active business vertical
 * (Salon & Beauty, Auto Repair, Home Services & Trades, or General / Full CRM).
 * Multi-pack businesses (enabledBlueprintIds with >1 pack) union their active packs
 * without ever leaking unenabled verticals.
 */
export function buildContactNavGroups(
  settings?: ContactNavSettings | null,
  roleOverride?: BusinessRole | null,
): NavGroup[] {
  const persona = getVerticalPersona(settings?.vertical);
  const L = persona.navLabels;
  const enabled = new Set(settings?.enabledFeatures?.contact ?? []);
  const role = resolveContactRole(settings, roleOverride);
  const packs = detectActivePacks(settings);

  const salonOn = packs.has('salon');
  const repairOn = packs.has('auto_repair');
  const homeOn = packs.has('home_services');
  const tradesOn = packs.has('trades');
  const generalOn = packs.has('general') && !salonOn && !repairOn && !homeOn && !tradesOn;

  const visible = (feature: string | null) => feature === null || enabled.has(feature);
  const def = (
    path: string,
    text: string,
    icon: string,
    feature: string | null = null,
    roles?: readonly BusinessRole[],
  ): NavDef => ({ item: { path, label: text, icon }, feature, roles });

  const workspace: NavDef[] = [];
  const money: NavDef[] = [];
  const grow: NavDef[] = [];
  const build: NavDef[] = [];

  // 1) SALON & BEAUTY — strictly Salon Desk navigation (zero auto-repair or generic B2B clutter)
  if (salonOn && !repairOn && !homeOn && !tradesOn && !generalOn) {
    workspace.push(
      def('/contact/salon', 'Today / Chair Board', 'spa', null, ['OWNER', 'COORDINATOR', 'TECHNICIAN']),
      def('/contact/jobs', label(L.jobs, 'Appointments'), 'event', 'jobs'),
      def('/contact/clients', label(L.clients, 'Guests'), 'person', 'clients'),
      def('/contact/salon/crud?kind=services', 'Service Menu', 'auto_awesome', null),
      def('/contact/team', 'Stylists & Chairs', 'content_cut', 'team'),
      def('/contact/salon?view=bridal', 'Bridal & Events', 'favorite', null, ['OWNER', 'COORDINATOR']),
      def('/contact/salon?view=waitlist', 'Waitlist', 'hourglass_top', null, ['OWNER', 'COORDINATOR']),
      def('/contact/salon?view=reminders', 'Reminders', 'notifications', 'activities'),
    );
    money.push(
      def('/contact/invoices', 'Protected Deposits & Invoices', 'lock', 'invoices'),
      def('/contact/settings/salon-billing', 'Billing', 'receipt_long', 'invoices'),
      def('/contact/trust-passport', 'Trust Passport', 'shield_check'),
    );
    grow.push(
      def('/contact/salon?view=whatsapp', 'WhatsApp Templates', 'chat'),
      def('/contact/reports', 'Reports', 'analytics'),
    );
    build.push(
      def('/contact/settings', 'Settings', 'settings'),
    );
  }
  // 2) AUTO REPAIR — strictly Auto Repair Bay OS navigation (zero Salon/Bridal/Waitlist/Companies clutter)
  else if (repairOn && !salonOn && !homeOn && !tradesOn && !generalOn) {
    workspace.push(
      def('/auto-repair', 'Repair Bays', 'directions_car', 'jobs'),
      def('/contact/jobs', label(L.jobs, 'Repair Orders'), 'build', 'jobs'),
      def('/auto-repair?tab=vehicles', 'Vehicles (VIN)', 'pin', 'clients'),
      def('/contact/clients', label(L.clients, 'Vehicle Owners'), 'verified_user', 'clients'),
    );
    if (role !== 'TECHNICIAN') {
      workspace.push(
        def(
          '/coordinator/dispatch',
          'Service Dispatch',
          'local_shipping',
          'jobs',
          role === 'COORDINATOR' || settings?.preferDispatch ? ['OWNER', 'COORDINATOR'] : undefined,
        ),
        def('/coordinator', 'Coordinator', 'precision_manufacturing', 'jobs'),
      );
    }
    workspace.push(
      def('/auto-repair?tab=dvi', 'DVI & Photos', 'photo_camera', 'jobs'),
      def('/contact/team', 'Technicians', 'engineering', 'team'),
      def('/contact/activities', label(L.activities, 'Activity'), 'notifications', 'activities'),
      def('/contact/tasks', label(L.tasks, 'Tasks'), 'check', 'tasks'),
    );
    money.push(
      def('/contact/deals', 'Estimates & Invoices', 'request_quote', 'deals'),
      def('/contact/invoices', 'Protected Deposits', 'lock', 'invoices'),
      def('/contact/trust-passport', 'Trust Passport', 'shield_check'),
    );
    grow.push(
      def('/outreach', 'Reach Customers', 'campaign'),
      def('/contact/reports', 'Reports', 'analytics'),
    );
    build.push(
      def('/contact/settings/automations', 'Automations', 'bolt'),
      def('/contact/settings', 'Settings', 'settings'),
    );
  }
  // 3) HOME SERVICES & TRADES — Properties, Estimates, Jobs/Projects, Inspections, Milestones, Invoices, Protected Deposits
  else if ((homeOn || tradesOn) && !salonOn && !repairOn) {
    const isHome = homeOn;
    workspace.push(
      def('/contact', 'Dashboard', 'dashboard', null, ['OWNER', 'COORDINATOR', 'TECHNICIAN']),
      ...(isHome ? [def('/contact/home-services', 'Home Services Desk', 'home_repair_service', 'jobs')] : []),
      def('/contact/clients', isHome ? 'Properties' : label(L.clients, 'Properties'), 'home', 'clients'),
      def('/contact/deals', isHome ? 'Estimates' : label(L.deals, 'Estimates'), 'request_quote', 'deals'),
      def('/contact/jobs', isHome ? 'Jobs & Projects' : label(L.jobs, 'Jobs & Dispatch'), 'work', 'jobs'),
    );
    if (role !== 'TECHNICIAN') {
      workspace.push(
        def(
          '/coordinator/dispatch',
          'Service Dispatch',
          'local_shipping',
          'jobs',
          role === 'COORDINATOR' || settings?.preferDispatch ? ['OWNER', 'COORDINATOR'] : undefined,
        ),
      );
    }
    workspace.push(
      def('/contact/home-services?tab=inspections', 'Inspections', 'fact_check', 'jobs'),
      def('/contact/tasks', isHome ? 'Milestones' : label(L.tasks, 'Tasks'), 'flag', 'tasks'),
      def('/contact/activities', label(L.activities, 'Activity'), 'notifications', 'activities'),
      def('/contact/team', label(L.team, 'Field Crew'), 'users', 'team'),
    );
    money.push(
      def('/contact/invoices', 'Invoices', 'receipt_long', 'invoices'),
      def('/contact/money-flow', 'Protected Deposits', 'lock', 'invoices'),
      def('/contact/trust-passport', 'Trust Passport', 'shield_check'),
    );
    grow.push(
      def('/outreach', 'Reach Customers', 'campaign'),
      def('/contact/reports', 'Reports', 'analytics'),
    );
    build.push(
      def('/contact/builder', 'Build your CRM', 'auto_awesome'),
      def('/contact/settings/automations', 'Automations', 'bolt'),
      def('/contact/settings/tags', 'Tags & Lists', 'sell'),
      def('/contact/settings', 'Settings', 'settings'),
    );
  }
  // 4) GENERAL / FULL CRM (or multi-pack union when owner explicitly added multiple packs)
  else {
    workspace.push(
      def('/contact', 'Command Center', 'dashboard', null, ['OWNER', 'COORDINATOR', 'TECHNICIAN']),
      def('/contact/clients', label(L.clients, 'Clients'), 'verified_user', 'clients'),
      def('/contact/companies', 'Companies', 'business', 'clients'),
      def('/contact/deals', 'Deals / Pipeline', 'workspace_premium', 'deals'),
      def('/contact/deals?view=quotes', 'Quotes & Estimates', 'request_quote', 'deals'),
      def('/contact/jobs', label(L.jobs, 'Jobs'), 'work', 'jobs'),
    );
    if (salonOn) {
      workspace.push(def('/contact/salon', 'Salon Suite', 'spa', null, ['OWNER', 'COORDINATOR', 'TECHNICIAN']));
    }
    if (repairOn && role !== 'TECHNICIAN') {
      workspace.push(
        def(
          '/coordinator/dispatch',
          'Service Dispatch',
          'local_shipping',
          'jobs',
          role === 'COORDINATOR' || settings?.preferDispatch ? ['OWNER', 'COORDINATOR'] : undefined,
        ),
        def('/auto-repair', 'Repair Bays', 'directions_car', 'jobs'),
        def('/coordinator', 'Coordinator', 'precision_manufacturing', 'jobs'),
      );
    }
    if (homeOn) {
      workspace.push(def('/contact/home-services', 'Home Services Desk', 'home_repair_service', 'jobs'));
    }
    workspace.push(
      def('/contact/tasks', label(L.tasks, 'Tasks'), 'check', 'tasks'),
      def('/contact/activities', label(L.activities, 'Activities'), 'notifications', 'activities'),
      def('/contact/team', label(L.team, 'Team'), 'users', 'team'),
    );
    money.push(
      def('/contact/invoices', label(L.invoices, 'Invoices'), 'receipt_long', 'invoices'),
      def('/contact/money-flow', 'Protected Deposits', 'lock', 'invoices'),
      def('/contact/trust-passport', 'Trust Passport', 'shield_check'),
    );
    grow.push(
      def('/outreach', 'Reach Customers', 'campaign'),
      def('/contact/reports', 'Reports', 'analytics'),
    );
    build.push(
      def('/contact/builder', 'Custom Objects / Builder', 'auto_awesome'),
      def('/contact/settings/automations', 'Automations', 'bolt'),
      def('/contact/settings/channels', 'Email & Calendar', 'mail'),
      def('/contact/settings/tags', 'Tags & Lists', 'sell'),
      def('/contact/settings', 'Settings', 'settings'),
    );
  }

  const allowedTechPaths = new Set([
    '/contact',
    '/contact/clients',
    '/contact/jobs',
    '/contact/salon',
    '/auto-repair',
    '/auto-repair?tab=dvi',
    '/contact/home-services',
    '/contact/home-services?tab=inspections',
    '/contact/activities',
    '/contact/tasks',
  ]);

  const toItems = (defs: NavDef[]) =>
    defs
      .filter((d) => visible(d.feature) && (!d.roles || d.roles.includes(role)))
      .filter((d) => (role !== 'TECHNICIAN' ? true : allowedTechPaths.has(d.item.path)))
      .map((d) => {
        const item: NavItem = { ...d.item };
        if (item.path === '/coordinator/dispatch' && (role === 'COORDINATOR' || settings?.preferDispatch)) {
          item.pinned = true;
        }
        return item;
      });

  const groups: NavGroup[] = [];
  const workspaceItems = toItems(workspace);
  if (workspaceItems.length > 0) groups.push({ label: 'Workspace', items: workspaceItems });

  if (role !== 'TECHNICIAN') {
    const moneyItems = toItems(money);
    if (moneyItems.length > 0) groups.push({ label: 'Money', items: moneyItems });

    const growItems = toItems(grow);
    if (growItems.length > 0) groups.push({ label: 'Grow', items: growItems });
  }

  if (role === 'OWNER') {
    const buildItems = toItems(build);
    if (buildItems.length > 0) groups.push({ label: 'Build', items: buildItems });
  }

  return groups;
}
