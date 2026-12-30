import { getAuthToken } from '../utils/authToken';

export type WorkspaceTypeId = 'salon_beauty' | 'auto_repair' | 'home_services' | 'general_crm';

export interface WorkspaceTypeOption {
  id: WorkspaceTypeId;
  label: string;
  shortBadge: string;
  emoji: string;
  vertical: string;
  activeBlueprintId: string;
  enabledBlueprintIds: string[];
  workspacePath: string;
  description: string;
  highlights: string[];
}

export const WORKSPACE_TYPE_OPTIONS: WorkspaceTypeOption[] = [
  {
    id: 'salon_beauty',
    label: 'Salon & Beauty',
    shortBadge: 'Salon & Beauty',
    emoji: '💇',
    vertical: 'salon',
    activeBlueprintId: 'salon_beauty',
    enabledBlueprintIds: ['salon_beauty'],
    workspacePath: '/contact/salon',
    description: 'Specialized Salon Desk with Chair Board, Bridal Kanban, Waitlist recovery & WhatsApp reminders.',
    highlights: ['Today / Chair Board', 'Appointments & Guests', 'Service Menu & Stylists', 'Bridal, Waitlist & Deposits'],
  },
  {
    id: 'auto_repair',
    label: 'Auto Repair',
    shortBadge: 'Auto Repair',
    emoji: '🔧',
    vertical: 'auto_repair',
    activeBlueprintId: 'auto_repair',
    enabledBlueprintIds: ['auto_repair'],
    workspacePath: '/auto-repair',
    description: 'Specialized Auto Repair Bay OS with VIN decoder, DVI inspections, estimates & protected deposits.',
    highlights: ['Repair Orders & Bays', 'Vehicles (VIN) & DVI Photos', 'Service Dispatch / Coordinator', 'Estimates & Protected Deposits'],
  },
  {
    id: 'home_services',
    label: 'Home Services & Trades',
    shortBadge: 'Home Services',
    emoji: '🏠',
    vertical: 'home_services',
    activeBlueprintId: 'home_services',
    enabledBlueprintIds: ['home_services'],
    workspacePath: '/contact/home-services',
    description: 'Specialized field & property workspace for HVAC, plumbing, roofing & general contractors.',
    highlights: ['Properties & Estimates', 'Jobs, Crew & Arrival Windows', 'Green / Yellow / Red Inspections', 'Milestones & Protected Deposits'],
  },
  {
    id: 'general_crm',
    label: 'General / Full CRM',
    shortBadge: 'General / Full CRM',
    emoji: '📇',
    vertical: 'general',
    activeBlueprintId: 'general_crm',
    enabledBlueprintIds: [],
    workspacePath: '/contact',
    description: 'Complete ContactOS CRM with Command Center, deals pipeline, quotes, custom objects & automations.',
    highlights: ['Command Center & Clients', 'Companies & Deals Pipeline', 'Quotes, Jobs, Tasks & Activities', 'Custom Objects Builder & Automations'],
  },
];

export function resolveClientWorkspaceType(
  vertical?: string | null,
  activeBlueprintId?: string | null,
  enabledBlueprintIds?: string[] | null,
): WorkspaceTypeOption {
  const tokens = [
    activeBlueprintId ?? '',
    vertical ?? '',
    ...(enabledBlueprintIds ?? []),
  ]
    .join('|')
    .toLowerCase();

  if (tokens.includes('salon') || tokens.includes('beauty')) {
    return WORKSPACE_TYPE_OPTIONS[0];
  }
  if (tokens.includes('repair') || tokens.includes('autoshop')) {
    return WORKSPACE_TYPE_OPTIONS[1];
  }
  if (tokens.includes('home_service') || tokens.includes('home-service') || tokens.includes('trade')) {
    return WORKSPACE_TYPE_OPTIONS[2];
  }
  return WORKSPACE_TYPE_OPTIONS[3];
}

export function workspacePathForBusiness(biz?: {
  vertical?: string | null;
  activeBlueprintId?: string | null;
  enabledBlueprintIds?: string[] | null;
  workspacePath?: string | null;
} | null): string {
  if (biz?.workspacePath && biz.workspacePath.startsWith('/')) return biz.workspacePath;
  return resolveClientWorkspaceType(biz?.vertical, biz?.activeBlueprintId, biz?.enabledBlueprintIds).workspacePath;
}

export function getClientApiHost(): string {
  const raw =
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE ||
    (typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'http://localhost:5000'
      : 'https://api.pabandi.com');
  return String(raw).replace(/\/api\/v\d+\/?$/, '').replace(/\/$/, '');
}

export function getStoredActiveBusinessId(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem('business-settings-storage');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const id = parsed?.state?.settings?.businessId;
    return typeof id === 'string' && id.trim() ? id.trim() : null;
  } catch {
    return null;
  }
}

export function buildAuthenticatedHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const bizId = getStoredActiveBusinessId();
  if (bizId) {
    headers['X-Business-Id'] = bizId;
  }
  return headers;
}
