export type SalonView =
  | 'dashboard'
  | 'calendar'
  | 'today'
  | 'services'
  | 'deposits'
  | 'bridal'
  | 'waitlist'
  | 'guests'
  | 'reminders'
  | 'team'
  | 'addons'
  | 'settings'
  | 'monetization'
  | 'trust';

export type SalonModuleId =
  | 'protected-deposits'
  | 'whatsapp-booking'
  | 'bridal-events'
  | 'waitlist-recovery'
  | 'team-access'
  | 'ai-concierge'
  | 'public-salon'
  | 'pabandi-billing';

export interface SalonModuleDefinition {
  id: SalonModuleId;
  label: string;
  description: string;
  icon: string;
  tint: string;
  status: 'Included' | 'Beta' | 'Upgrade';
  advanced?: boolean;
}

export const SALON_MODULES: SalonModuleDefinition[] = [
  {
    id: 'protected-deposits',
    label: 'Protected Deposits',
    description: 'Raast, JazzCash and EasyPaisa direct-to-merchant deposits with a verified receipt.',
    icon: 'shield',
    tint: '#DDF7F1',
    status: 'Included',
  },
  {
    id: 'whatsapp-booking',
    label: 'WhatsApp Booking Links & Templates',
    description: 'Share a private booking link and send confirmed reminders without a client app.',
    icon: 'chat',
    tint: '#FFF0DC',
    status: 'Included',
  },
  {
    id: 'bridal-events',
    label: 'Bridal & Events Pipeline',
    description: 'Inquiry, trial, advance deposit, confirmed, event day and completed in one board.',
    icon: 'favorite',
    tint: '#FDE7EF',
    status: 'Included',
  },
  {
    id: 'waitlist-recovery',
    label: 'Waitlist & Slot Recovery',
    description: 'Release a slot, offer it to the first waiting guest, and lock it with one claim.',
    icon: 'pending',
    tint: '#E6F2FF',
    status: 'Included',
  },
  {
    id: 'team-access',
    label: 'Team & Stylist Access',
    description: 'Owners, coordinators, stylists and staff with role-based access and a claim link or PIN.',
    icon: 'groups',
    tint: '#E8EEF4',
    status: 'Included',
  },
  {
    id: 'ai-concierge',
    label: 'AI Concierge / MCP Agent Booking',
    description: 'Let a trusted agent read the schedule and book protected appointments. Beta and advanced.',
    icon: 'auto_awesome',
    tint: '#F3E8FF',
    status: 'Beta',
    advanced: true,
  },
  {
    id: 'public-salon',
    label: 'Smart Salon Page / Public /salon',
    description: 'A light, mobile-first public page with services, booking links and protected deposits.',
    icon: 'public',
    tint: '#DDF7F1',
    status: 'Included',
  },
  {
    id: 'pabandi-billing',
    label: 'Pabandi Billing & Pilot Pack',
    description: 'Pilot limits, prepaid credits and per-booking fees. Pabandi never holds or fronts PKR.',
    icon: 'receipt_long',
    tint: '#FFF0DC',
    status: 'Upgrade',
  },
];

export const DEFAULT_SALON_MODULE_IDS: SalonModuleId[] = [
  'protected-deposits',
  'whatsapp-booking',
  'bridal-events',
  'waitlist-recovery',
  'team-access',
  'public-salon',
  'pabandi-billing',
];

const MODULE_IDS = new Set<string>(SALON_MODULES.map((module) => module.id));

export function normalizeSalonModules(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_SALON_MODULE_IDS];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry === 'string' && MODULE_IDS.has(entry)) seen.add(entry);
  }
  return seen.size > 0 ? Array.from(seen) : [...DEFAULT_SALON_MODULE_IDS];
}

export function salonModulesFromCustomFields(customFields: unknown): string[] {
  if (!customFields || typeof customFields !== 'object' || Array.isArray(customFields)) {
    return [...DEFAULT_SALON_MODULE_IDS];
  }
  return normalizeSalonModules((customFields as Record<string, unknown>).SalonModules);
}

export function withSalonModules(customFields: unknown, modules: string[]): Record<string, unknown> {
  const base = customFields && typeof customFields === 'object' && !Array.isArray(customFields)
    ? { ...(customFields as Record<string, unknown>) }
    : {};
  return { ...base, SalonModules: normalizeSalonModules(modules) };
}

export function isModuleEnabled(modules: string[], id: SalonModuleId): boolean {
  return modules.includes(id);
}