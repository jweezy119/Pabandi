import type { NavGroup, NavItem } from '../components/DashboardLayout';
import { getVerticalPersona } from './verticalPersonas';

export type BusinessRole = 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';

export interface ContactNavSettings {
  vertical?: string;
  activeVertical?: string | null;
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

/**
 * Build the Contact OS navigation as collapsible groups.
 *
 * Labels come from the vertical persona so a repair business sees "Repair
 * Orders" and a salon sees "Appointments" while the routes and the underlying
 * CRM states stay identical. Items are filtered by enabled feature and role;
 * groups that end up empty are omitted rather than rendered as headings.
 */
export function buildContactNavGroups(
  settings?: ContactNavSettings | null,
  roleOverride?: BusinessRole | null,
): NavGroup[] {
  const persona = getVerticalPersona(settings?.vertical);
  const L = persona.navLabels;
  const enabled = new Set(settings?.enabledFeatures?.contact ?? []);
  const role = resolveContactRole(settings, roleOverride);
  // A salon is not an auto-repair vertical. Keep the same CRM data model, but
  // do not surface repair bays, technician bays or repair-order navigation on a
  // salon desk. Auto Repair remains available to its own accounts and roles.
  const isSalon = settings?.vertical === 'salon' || persona.id === 'salon';

  const visible = (feature: string | null) => feature === null || enabled.has(feature);
  const def = (
    path: string,
    text: string,
    icon: string,
    feature: string | null = null,
    roles?: readonly BusinessRole[],
  ): NavDef => ({ item: { path, label: text, icon }, feature, roles });

  const workspace: NavDef[] = [
    def('/contact', 'Dashboard', 'dashboard', null, ['OWNER', 'COORDINATOR', 'TECHNICIAN']),
    def('/contact/clients', label(L.clients, 'Clients'), 'verified_user', 'clients'),
    def('/contact/companies', 'Companies', 'business', 'clients'),
    def('/contact/deals', label(L.deals, 'Deals'), 'workspace_premium', 'deals'),
    def('/contact/jobs', label(L.jobs, 'Jobs'), 'work', 'jobs'),
  ];

  if (settings?.vertical === 'salon') {
    workspace.push(def('/contact/salon', 'Salon Suite', 'spa', null, ['OWNER', 'COORDINATOR', 'TECHNICIAN']));
  }

  if (role !== 'TECHNICIAN') {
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

  workspace.push(
    def('/contact/activities', label(L.activities, 'Activity'), 'notifications', 'activities'),
    def('/contact/tasks', label(L.tasks, 'Tasks'), 'check', 'tasks'),
    def('/contact/team', label(L.team, 'Team'), 'users', 'team'),
  );

  const money: NavDef[] = [
    def('/contact/invoices', label(L.invoices, 'Invoices'), 'lock', 'invoices'),
    def('/contact/money-flow', 'Money Flow', 'account_balance_wallet', 'invoices'),
    def('/contact/trust-passport', 'Trust Passport', 'shield_check'),
  ];

  const grow: NavDef[] = [
    def('/outreach', 'Reach Customers', 'campaign'),
    def('/contact/reports', 'Reports', 'analytics'),
  ];

  const build: NavDef[] = [
    def('/contact/builder', 'Build your CRM', 'auto_awesome'),
    def('/contact/settings/automations', 'Automations', 'bolt'),
    def('/contact/settings/channels', 'Email & Calendar', 'mail'),
    def('/contact/settings/tags', 'Tags & Lists', 'sell'),
    def('/contact/settings', 'Settings', 'settings'),
  ];

  const active = (settings?.activeVertical ?? settings?.vertical ?? '').toLowerCase();
  const enabled = new Set(settings?.enabledBlueprintIds ?? []);
  const salonActive =
    active.includes('salon') ||
    active.includes('beauty') ||
    enabled.has('salon') ||
    enabled.has('salon_beauty');
  const repairActive =
    active.includes('repair') || enabled.has('auto_repair') || enabled.has('repair');

  const toItems = (defs: NavDef[]) =>
    defs
      .filter((d) => visible(d.feature) && (!d.roles || d.roles.includes(role)))
      .filter((d) => !(isSalon && d.item.path === '/auto-repair'))
      .filter((d) => {
        if (salonActive && ['/auto-repair', '/coordinator/dispatch', '/coordinator'].includes(d.item.path)) return false;
        if (repairActive && d.item.path.startsWith('/contact/salon')) return false;
        return true;
      })
      .filter((d) => {
        if (role !== 'TECHNICIAN') return true;
        return ['/contact', '/contact/clients', '/contact/jobs', '/contact/salon', '/contact/activities', '/contact/tasks'].includes(d.item.path);
      })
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