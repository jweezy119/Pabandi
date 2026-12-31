export type VerticalWorkspaceId = 'salon_beauty' | 'auto_repair' | 'home_services' | 'general_crm';

export interface ServerVerticalConfig {
  id: VerticalWorkspaceId;
  label: string;
  defaultCountry: 'US' | 'PK';
  defaultCurrency: 'USD' | 'PKR';
  cashModeLabel: string;
  stages: string[];
  magicLinkMode: 'protected_deposit' | 'repair_tracker' | 'milestone_approval' | 'proposal_approval';
}

export const SERVER_VERTICAL_WORKSPACES: Record<VerticalWorkspaceId, ServerVerticalConfig> = {
  salon_beauty: {
    id: 'salon_beauty',
    label: 'Salon & Beauty',
    defaultCountry: 'PK',
    defaultCurrency: 'PKR',
    cashModeLabel: 'Cash at Salon',
    stages: ['Deposit Pending', 'Confirmed', 'Checked In', 'In Chair', 'Completed'],
    magicLinkMode: 'protected_deposit',
  },
  auto_repair: {
    id: 'auto_repair',
    label: 'Auto Repair',
    defaultCountry: 'US',
    defaultCurrency: 'USD',
    cashModeLabel: 'Cash at Shop',
    stages: ['CHECKED_IN', 'INSPECTING', 'NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW', 'IN_PROGRESS', 'READY', 'PICKED_UP'],
    magicLinkMode: 'repair_tracker',
  },
  home_services: {
    id: 'home_services',
    label: 'Home Services & Trades',
    defaultCountry: 'US',
    defaultCurrency: 'USD',
    cashModeLabel: 'Cash at Property',
    stages: ['Lead', 'Estimate', 'Deposit', 'Scheduled', 'In Progress', 'Walkthrough', 'Completed'],
    magicLinkMode: 'milestone_approval',
  },
  general_crm: {
    id: 'general_crm',
    label: 'General / Full CRM',
    defaultCountry: 'US',
    defaultCurrency: 'USD',
    cashModeLabel: 'Offline / Invoice Transfer',
    stages: ['LEAD', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'],
    magicLinkMode: 'proposal_approval',
  },
};

export function normalizeVerticalId(raw?: string | null): VerticalWorkspaceId {
  const v = String(raw ?? '').toLowerCase().trim();
  if (v.includes('salon') || v.includes('beauty')) return 'salon_beauty';
  if (v.includes('repair') || v.includes('autoshop')) return 'auto_repair';
  if (v.includes('home_service') || v.includes('home-service') || v.includes('trade')) return 'home_services';
  return 'general_crm';
}

export function resolveServerRegion(
  profile?: Record<string, any> | null,
  vertical: VerticalWorkspaceId = 'general_crm',
): { country: 'US' | 'PK'; currency: 'USD' | 'PKR'; isUS: boolean } {
  const cfg = SERVER_VERTICAL_WORKSPACES[vertical];
  const rawCountry = String(profile?.country ?? '').trim().toUpperCase();
  const rawCurrency = String(profile?.currency ?? '').trim().toUpperCase();
  let isUS: boolean;
  if (rawCountry) {
    isUS = rawCountry === 'US' || rawCountry === 'USA' || rawCountry === 'UNITED STATES';
  } else if (rawCurrency) {
    isUS = rawCurrency === 'USD';
  } else {
    isUS = cfg.defaultCountry === 'US';
  }
  return {
    country: isUS ? 'US' : 'PK',
    currency: isUS ? 'USD' : 'PKR',
    isUS,
  };
}
