import type { WorkspaceTypeId } from './workspaceTypes';

export type WorkspaceCurrency = 'USD' | 'PKR';
export type WorkspaceCountry = 'US' | 'PK';

export interface WorkspaceDockItem {
  id: string;
  label: string;
  icon: string;
  view: string;
  subTab?: string;
  description?: string;
  module?: string;
  advanced?: boolean;
  path?: string;
  action?: 'toggle-simple' | 'toggle-dock' | 'toggle-theme' | 'add' | 'add-client';
}

export interface WorkspaceDockGroup {
  id: string;
  label: string;
  icon: string;
  items: WorkspaceDockItem[];
}

export interface WorkspaceKpiDef {
  key: string;
  label: string;
  format: 'money' | 'number' | 'percent';
  noteKey?: string;
  subtext?: string;
  advancedOnly?: boolean;
}

export interface WorkspaceStageDef {
  key: string;
  label: string;
  color: string;
  bg: string;
  border: string;
  nextStep?: string;
}

export interface WorkspaceStarterItem {
  name: string;
  category: string;
  priceUsd: number;
  depositUsd: number;
  pricePkr: number;
  depositPkr: number;
  durationMin: number;
}

export interface VerticalWorkspaceConfig {
  id: WorkspaceTypeId;
  label: string;
  shortBadge: string;
  emoji: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  workspacePath: string;
  primaryCtaLabel: string;
  storagePrefix: string;
  labels: {
    clients: string;
    work: string;
    workSingular: string;
    services: string;
    team: string;
    pipeline: string;
    cashModeLabel: string;
  };
  kpis: WorkspaceKpiDef[];
  board: {
    type: 'timeline' | 'stage_kanban' | 'deal_pipeline';
    label: string;
    stages: WorkspaceStageDef[];
  };
  detailActions: Array<{
    key: string;
    label: string;
    variant?: 'primary' | 'secondary' | 'danger';
  }>;
  starterItems: WorkspaceStarterItem[];
  magicLink: {
    mode: 'protected_deposit' | 'repair_tracker' | 'milestone_approval' | 'proposal_approval';
    steps: string[];
    paymentModes: string[];
  };
  mobileShortcuts: {
    primaryView: string;
    primaryLabel: string;
    primaryIcon: string;
    boardView: string;
    boardLabel: string;
    boardIcon: string;
    addLabel: string;
  };
  dockGroups: WorkspaceDockGroup[];
}

export const VERTICAL_WORKSPACES: Record<WorkspaceTypeId, VerticalWorkspaceConfig> = {
  salon_beauty: {
    id: 'salon_beauty',
    label: 'Salon & Beauty',
    shortBadge: 'Salon & Beauty',
    emoji: '💇',
    eyebrow: 'Contact OS · Salon & Beauty',
    title: 'Salon studio',
    subtitle: 'Protected deposits, chair time, and the next guest in one calm view.',
    workspacePath: '/contact/salon',
    primaryCtaLabel: '+ New booking',
    storagePrefix: 'pbn-salon',
    labels: {
      clients: 'Guests',
      work: 'Appointments',
      workSingular: 'Appointment',
      services: 'Service Menu',
      team: 'Stylists & Chairs',
      pipeline: 'Bridal & Events',
      cashModeLabel: 'Cash at Salon',
    },
    kpis: [
      { key: 'protectedDepositsTotal', label: 'Protected deposits · 7 days', format: 'money', noteKey: 'appointmentsCountNote' },
      { key: 'pendingDepositsCount', label: 'Pending deposits', format: 'number', noteKey: 'paidDepositsNote' },
      { key: 'chairUtilization', label: 'Chair utilization', format: 'percent', noteKey: 'activeTeamNote' },
      { key: 'bridalPipelineCount', label: 'Bridal pipeline', format: 'number', noteKey: 'bridalPipelineValueNote' },
      { key: 'noShowShield', label: 'No-Show Shield', format: 'percent', subtext: 'Deposit and confirmation protection', advancedOnly: true },
    ],
    board: {
      type: 'timeline',
      label: 'Chair Board',
      stages: [
        { key: 'Deposit Pending', label: 'Deposit Pending', color: '#92400e', bg: '#fffbeb', border: '#fde68a' },
        { key: 'Confirmed', label: 'Confirmed', color: '#065f46', bg: '#ecfdf5', border: '#a7f3d0' },
        { key: 'Checked In', label: 'Checked In', color: '#0b4f6c', bg: '#e6f2ff', border: '#b9d9ee' },
        { key: 'In Chair', label: 'In Chair', color: '#6b21a8', bg: '#faf5ff', border: '#e9d5ff' },
        { key: 'Completed', label: 'Completed', color: '#065f46', bg: '#ecfdf5', border: '#a7f3d0' },
      ],
    },
    detailActions: [
      { key: 'confirm_deposit', label: 'Confirm Deposit Received', variant: 'primary' },
      { key: 'arrived', label: 'Mark Arrived', variant: 'secondary' },
      { key: 'in_chair', label: 'In Chair', variant: 'secondary' },
      { key: 'complete', label: 'Complete & Receipt', variant: 'primary' },
      { key: 'cancel', label: 'Cancel & Release Slot', variant: 'danger' },
    ],
    starterItems: [
      { name: 'Haircut & Blowdry', category: 'Hair', priceUsd: 65, depositUsd: 20, pricePkr: 3500, depositPkr: 1000, durationMin: 60 },
      { name: 'Full Color / Balayage', category: 'Color', priceUsd: 160, depositUsd: 50, pricePkr: 14000, depositPkr: 4000, durationMin: 120 },
      { name: 'Signature Glow Facial', category: 'Facial', priceUsd: 95, depositUsd: 25, pricePkr: 6500, depositPkr: 2000, durationMin: 60 },
      { name: 'Bridal / Party Makeup', category: 'Makeup', priceUsd: 250, depositUsd: 75, pricePkr: 35000, depositPkr: 10000, durationMin: 120 },
    ],
    magicLink: {
      mode: 'protected_deposit',
      steps: ['Requested', 'Deposit Confirmed', 'Arrived', 'In Chair', 'Completed'],
      paymentModes: ['Square Card / Apple Pay', 'Raast / IBAN / JazzCash / EasyPaisa', 'Cash at Salon'],
    },
    mobileShortcuts: {
      primaryView: 'dashboard',
      primaryLabel: 'Dashboard',
      primaryIcon: 'dashboard',
      boardView: 'calendar',
      boardLabel: 'Chair Board',
      boardIcon: 'calendar_month',
      addLabel: 'Add booking',
    },
    dockGroups: [
      {
        id: 'sales',
        label: 'Sales / Money',
        icon: 'point_of_sale',
        items: [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', view: 'dashboard' },
          { id: 'deposits', label: 'Deposits & Invoices', icon: 'receipt_long', view: 'monetization' },
          { id: 'pending-deposits', label: 'Pending Deposits', icon: 'verified', view: 'deposits' },
          { id: 'services', label: 'Service Menu', icon: 'content_cut', view: 'services' },
          { id: 'payouts', label: 'Payments / Payout', icon: 'account_balance', view: 'monetization' },
          { id: 'monetization', label: 'Monetization', icon: 'sell', view: 'monetization' },
          { id: 'billing', label: 'Pabandi Billing', icon: 'payments', view: 'monetization', module: 'pabandi-billing' },
          { id: 'trust-passport', label: 'Trust Passport', icon: 'verified_user', view: 'trust', advanced: true },
        ],
      },
      {
        id: 'calendar',
        label: 'Calendar / Appointments',
        icon: 'calendar_month',
        items: [
          { id: 'today', label: 'Today', icon: 'today', view: 'today' },
          { id: 'board', label: 'Chair Board', icon: 'view_timeline', view: 'calendar' },
          { id: 'bridal', label: 'Bridal & Events', icon: 'favorite', view: 'bridal', module: 'bridal-events', advanced: true },
          { id: 'waitlist', label: 'Waitlist', icon: 'pending', view: 'waitlist', module: 'waitlist-recovery', advanced: true },
        ],
      },
      {
        id: 'clients',
        label: 'Clients / Guests',
        icon: 'group',
        items: [
          { id: 'guests', label: 'Guests list', icon: 'person', view: 'guests' },
          { id: 'add-guest', label: 'Add guest', icon: 'person_add', view: 'guests', action: 'add-client' },
          { id: 'reminders', label: 'Rebook reminders', icon: 'notifications', view: 'reminders' },
        ],
      },
      {
        id: 'team',
        label: 'Team',
        icon: 'groups',
        items: [
          { id: 'team-members', label: 'Team members', icon: 'badge', view: 'team', subTab: 'members', module: 'team-access' },
          { id: 'stylists', label: 'Chairs & Rooms', icon: 'chair', view: 'team', subTab: 'chairs' },
          { id: 'shifts', label: 'Shifts & Hours', icon: 'schedule', view: 'team', subTab: 'shifts' },
          { id: 'time-off', label: 'Time Off / Blocked', icon: 'event_busy', view: 'team', subTab: 'time-off' },
        ],
      },
      {
        id: 'addons',
        label: 'Add-ons',
        icon: 'extension',
        items: [
          { id: 'modules', label: 'Modules & Integrations', icon: 'extension', view: 'addons' },
          { id: 'ai', label: 'AI Concierge (Beta)', icon: 'auto_awesome', view: 'addons', module: 'ai-concierge', advanced: true },
        ],
      },
      {
        id: 'settings',
        label: 'Settings',
        icon: 'settings',
        items: [
          { id: 'profile', label: 'Salon profile', icon: 'store', view: 'settings' },
          { id: 'payout', label: 'Merchant payout', icon: 'account_balance', view: 'settings' },
          { id: 'simple', label: 'Simple / Advanced', icon: 'tune', view: 'settings', action: 'toggle-simple' },
          { id: 'theme', label: 'Theme', icon: 'dark_mode', view: 'settings', action: 'toggle-theme' },
          { id: 'dock', label: 'Dock style', icon: 'view_sidebar', view: 'settings', action: 'toggle-dock' },
        ],
      },
    ],
  },

  auto_repair: {
    id: 'auto_repair',
    label: 'Auto Repair',
    shortBadge: 'Auto Repair',
    emoji: '🔧',
    eyebrow: 'Contact OS · Auto Repair',
    title: 'Auto repair bay',
    subtitle: 'VIN intake, DVI photo proof, estimate approvals, and protected parts deposits in one bay workspace.',
    workspacePath: '/auto-repair',
    primaryCtaLabel: '+ Check in vehicle',
    storagePrefix: 'pbn-autorepair',
    labels: {
      clients: 'Vehicle Owners',
      work: 'Repair Orders',
      workSingular: 'Repair Order',
      services: 'Estimates & Labor',
      team: 'Technicians & Bays',
      pipeline: 'Bay Pipeline',
      cashModeLabel: 'Cash at Shop',
    },
    kpis: [
      { key: 'vehiclesInBay', label: 'Vehicles in bay', format: 'number', noteKey: 'activeOrdersNote' },
      { key: 'pendingApprovals', label: 'Pending estimate approvals', format: 'number', noteKey: 'manualReviewNote' },
      { key: 'protectedDepositsTotal', label: 'Protected deposits', format: 'money', noteKey: 'depositsPaidNote' },
      { key: 'readyForPickup', label: 'Ready for pickup', format: 'number', noteKey: 'pickedUpNote' },
      { key: 'dviCompletionRate', label: 'DVI photo completion', format: 'percent', subtext: 'Orders with before/after inspection proof', advancedOnly: true },
    ],
    board: {
      type: 'stage_kanban',
      label: 'Repair Bays',
      stages: [
        { key: 'CHECKED_IN', label: 'Checked In', color: '#334155', bg: '#f8fafc', border: '#cbd5e1', nextStep: 'Complete DVI inspection' },
        { key: 'INSPECTING', label: 'Inspecting', color: '#0b4f6c', bg: '#e6f2ff', border: '#b9d9ee', nextStep: 'Send estimate for customer approval' },
        { key: 'NEEDS_APPROVAL', label: 'Needs Approval', color: '#92400e', bg: '#fffbeb', border: '#fde68a', nextStep: 'Awaiting customer approval & deposit' },
        { key: 'PENDING_MANUAL_REVIEW', label: 'Manual Review', color: '#9a3412', bg: '#fff7ed', border: '#fed7aa', nextStep: 'Coordinator review before approval' },
        { key: 'IN_PROGRESS', label: 'In Progress', color: '#5b21b6', bg: '#f5f3ff', border: '#ddd6fe', nextStep: 'On lift — upload after photos' },
        { key: 'READY', label: 'Ready', color: '#065f46', bg: '#ecfdf5', border: '#a7f3d0', nextStep: 'Collect pickup balance & sign-off' },
        { key: 'PICKED_UP', label: 'Picked Up', color: '#0f766e', bg: '#f0fdfa', border: '#99f6e4', nextStep: 'Invoiced and archived' },
      ],
    },
    detailActions: [
      { key: 'send_estimate', label: 'Build / Send Estimate', variant: 'primary' },
      { key: 'confirm_deposit', label: 'Confirm Deposit', variant: 'primary' },
      { key: 'change_order', label: 'Request Supplemental Approval', variant: 'secondary' },
      { key: 'start_repair', label: 'Start Repair (In Bay)', variant: 'secondary' },
      { key: 'dvi_photos', label: 'DVI & Photos', variant: 'secondary' },
      { key: 'mark_ready', label: 'Mark Ready for Pickup', variant: 'primary' },
      { key: 'pickup_signoff', label: 'Pickup Sign-Off & Invoice', variant: 'primary' },
      { key: 'cancel', label: 'Cancel Order', variant: 'danger' },
    ],
    starterItems: [
      { name: 'Front Brake Pads & Rotors', category: 'Brakes', priceUsd: 340, depositUsd: 85, pricePkr: 24000, depositPkr: 6000, durationMin: 90 },
      { name: 'Full Synthetic Oil & Filter Service', category: 'Maintenance', priceUsd: 95, depositUsd: 25, pricePkr: 9500, depositPkr: 2500, durationMin: 45 },
      { name: 'OBD-II Diagnostic & Inspection', category: 'Diagnostics', priceUsd: 120, depositUsd: 30, pricePkr: 5000, depositPkr: 1500, durationMin: 60 },
      { name: 'Alternator Replacement', category: 'Electrical', priceUsd: 520, depositUsd: 130, pricePkr: 42000, depositPkr: 12000, durationMin: 120 },
    ],
    magicLink: {
      mode: 'repair_tracker',
      steps: ['Checked In', 'Inspecting', 'Needs Approval', 'In Progress', 'Ready', 'Picked Up'],
      paymentModes: ['Square Card / Apple Pay', 'Raast / IBAN / JazzCash / EasyPaisa', 'Cash at Shop'],
    },
    mobileShortcuts: {
      primaryView: 'dashboard',
      primaryLabel: 'Dashboard',
      primaryIcon: 'dashboard',
      boardView: 'bays',
      boardLabel: 'Repair Bays',
      boardIcon: 'directions_car',
      addLabel: 'Check in vehicle',
    },
    dockGroups: [
      {
        id: 'bays',
        label: 'Repair Bays & Orders',
        icon: 'directions_car',
        items: [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', view: 'dashboard' },
          { id: 'bays', label: 'Repair Bays Board', icon: 'view_kanban', view: 'bays' },
          { id: 'vehicles', label: 'Vehicles (VIN)', icon: 'pin', view: 'vehicles' },
          { id: 'dvi', label: 'DVI & Photos', icon: 'photo_camera', view: 'dvi' },
        ],
      },
      {
        id: 'money',
        label: 'Estimates & Deposits',
        icon: 'receipt_long',
        items: [
          { id: 'deposits', label: 'Pending Approvals & Deposits', icon: 'verified', view: 'deposits' },
          { id: 'estimates', label: 'Estimates & Invoices', icon: 'request_quote', view: 'estimates' },
          { id: 'trust', label: 'Trust Passport', icon: 'verified_user', view: 'trust', advanced: true },
        ],
      },
      {
        id: 'team',
        label: 'Technicians & Dispatch',
        icon: 'engineering',
        items: [
          { id: 'technicians', label: 'Technicians', icon: 'groups', view: 'technicians', path: '/contact/team' },
          { id: 'owners', label: 'Vehicle Owners', icon: 'person', view: 'owners', path: '/contact/clients' },
          { id: 'coordinator', label: 'Service Dispatch', icon: 'local_shipping', view: 'dispatch', path: '/coordinator/dispatch', advanced: true },
        ],
      },
      {
        id: 'settings',
        label: 'Settings',
        icon: 'settings',
        items: [
          { id: 'profile', label: 'Shop & Payout Settings', icon: 'store', view: 'settings' },
          { id: 'simple', label: 'Simple / Advanced', icon: 'tune', view: 'settings', action: 'toggle-simple' },
          { id: 'theme', label: 'Theme', icon: 'dark_mode', view: 'settings', action: 'toggle-theme' },
          { id: 'dock', label: 'Dock style', icon: 'view_sidebar', view: 'settings', action: 'toggle-dock' },
        ],
      },
    ],
  },

  home_services: {
    id: 'home_services',
    label: 'Home Services & Trades',
    shortBadge: 'Home Services',
    emoji: '🏠',
    eyebrow: 'Contact OS · Home Services & Trades',
    title: 'Field & property desk',
    subtitle: 'Properties, crew arrival windows, Green/Yellow/Red inspections, milestones, and protected deposits.',
    workspacePath: '/contact/home-services',
    primaryCtaLabel: '+ New project',
    storagePrefix: 'pbn-homeservices',
    labels: {
      clients: 'Properties',
      work: 'Projects & Jobs',
      workSingular: 'Project',
      services: 'Estimates & Trades',
      team: 'Field Crew',
      pipeline: 'Project Pipeline',
      cashModeLabel: 'Cash at Property',
    },
    kpis: [
      { key: 'activeProjects', label: 'Active projects', format: 'number', noteKey: 'totalPropertiesNote' },
      { key: 'pendingEstimates', label: 'Pending estimates', format: 'number', noteKey: 'redInspectionsNote' },
      { key: 'protectedDepositsTotal', label: 'Protected deposits', format: 'money', noteKey: 'depositsCountNote' },
      { key: 'milestonesDue', label: 'Milestones due', format: 'number', noteKey: 'scheduledCrewNote' },
      { key: 'crewUtilization', label: 'Crew utilization', format: 'percent', subtext: 'Assigned crew across active jobs', advancedOnly: true },
    ],
    board: {
      type: 'stage_kanban',
      label: 'Project Board',
      stages: [
        { key: 'Lead', label: 'Lead', color: '#334155', bg: '#f8fafc', border: '#cbd5e1', nextStep: 'Schedule property site visit' },
        { key: 'Estimate', label: 'Estimate', color: '#0b4f6c', bg: '#e6f2ff', border: '#b9d9ee', nextStep: 'Send estimate & milestone link' },
        { key: 'Deposit', label: 'Deposit', color: '#92400e', bg: '#fffbeb', border: '#fde68a', nextStep: 'Confirm Protected Deposit' },
        { key: 'Scheduled', label: 'Scheduled', color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe', nextStep: 'Dispatch crew in arrival window' },
        { key: 'In Progress', label: 'In Progress', color: '#5b21b6', bg: '#f5f3ff', border: '#ddd6fe', nextStep: 'Log inspection & milestone photos' },
        { key: 'Walkthrough', label: 'Walkthrough', color: '#9a3412', bg: '#fff7ed', border: '#fed7aa', nextStep: 'Final homeowner walkthrough & balance' },
        { key: 'Completed', label: 'Completed', color: '#065f46', bg: '#ecfdf5', border: '#a7f3d0', nextStep: 'Invoice closed' },
      ],
    },
    detailActions: [
      { key: 'send_estimate', label: 'Copy Estimate & Magic Link', variant: 'primary' },
      { key: 'confirm_deposit', label: 'Confirm Protected Deposit', variant: 'primary' },
      { key: 'schedule_crew', label: 'Schedule Crew', variant: 'secondary' },
      { key: 'start_work', label: 'Start Work', variant: 'secondary' },
      { key: 'walkthrough', label: 'Ready for Walkthrough', variant: 'secondary' },
      { key: 'complete', label: 'Complete & Invoice', variant: 'primary' },
      { key: 'cancel', label: 'Cancel Project', variant: 'danger' },
    ],
    starterItems: [
      { name: 'HVAC Seasonal Tune-Up & Inspection', category: 'HVAC', priceUsd: 149, depositUsd: 40, pricePkr: 8500, depositPkr: 2500, durationMin: 90 },
      { name: 'Emergency Plumbing Leak Repair', category: 'Plumbing', priceUsd: 280, depositUsd: 75, pricePkr: 12000, depositPkr: 3500, durationMin: 120 },
      { name: 'Roof Inspection & Shingle Patch', category: 'Roofing', priceUsd: 450, depositUsd: 125, pricePkr: 25000, depositPkr: 7500, durationMin: 150 },
      { name: 'Electrical Panel Upgrade Deposit', category: 'Electrical', priceUsd: 1400, depositUsd: 350, pricePkr: 65000, depositPkr: 15000, durationMin: 240 },
    ],
    magicLink: {
      mode: 'milestone_approval',
      steps: ['Estimate Sent', 'Deposit Protected', 'Crew Scheduled', 'In Progress', 'Walkthrough', 'Completed'],
      paymentModes: ['Square Card / Apple Pay', 'Raast / IBAN / JazzCash / EasyPaisa', 'Cash at Property'],
    },
    mobileShortcuts: {
      primaryView: 'dashboard',
      primaryLabel: 'Dashboard',
      primaryIcon: 'dashboard',
      boardView: 'board',
      boardLabel: 'Project Board',
      boardIcon: 'home_repair_service',
      addLabel: 'New project',
    },
    dockGroups: [
      {
        id: 'projects',
        label: 'Projects & Properties',
        icon: 'home_repair_service',
        items: [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', view: 'dashboard' },
          { id: 'board', label: 'Project & Milestone Board', icon: 'view_kanban', view: 'board' },
          { id: 'properties', label: 'Properties & Access', icon: 'home', view: 'properties' },
          { id: 'inspections', label: 'Inspections (G/Y/R)', icon: 'fact_check', view: 'inspections' },
        ],
      },
      {
        id: 'money',
        label: 'Estimates & Deposits',
        icon: 'receipt_long',
        items: [
          { id: 'deposits', label: 'Pending Deposits & Milestones', icon: 'verified', view: 'deposits' },
          { id: 'estimates', label: 'Estimates', icon: 'request_quote', view: 'estimates', path: '/contact/deals' },
          { id: 'invoices', label: 'Invoices', icon: 'payments', view: 'invoices', path: '/contact/invoices' },
          { id: 'trust', label: 'Trust Passport', icon: 'verified_user', view: 'trust', advanced: true },
        ],
      },
      {
        id: 'crew',
        label: 'Field Crew',
        icon: 'groups',
        items: [
          { id: 'crew-list', label: 'Crew & Dispatch', icon: 'local_shipping', view: 'crew', path: '/contact/team' },
          { id: 'milestones', label: 'Milestones & Tasks', icon: 'flag', view: 'milestones', path: '/contact/tasks' },
        ],
      },
      {
        id: 'settings',
        label: 'Settings',
        icon: 'settings',
        items: [
          { id: 'profile', label: 'Business & Payout Settings', icon: 'store', view: 'settings' },
          { id: 'simple', label: 'Simple / Advanced', icon: 'tune', view: 'settings', action: 'toggle-simple' },
          { id: 'theme', label: 'Theme', icon: 'dark_mode', view: 'settings', action: 'toggle-theme' },
          { id: 'dock', label: 'Dock style', icon: 'view_sidebar', view: 'settings', action: 'toggle-dock' },
        ],
      },
    ],
  },

  general_crm: {
    id: 'general_crm',
    label: 'General / Full CRM',
    shortBadge: 'General / Full CRM',
    emoji: '📇',
    eyebrow: 'Contact OS · General / Full CRM',
    title: 'Command center',
    subtitle: 'Deals pipeline, proposals, tasks, invoices, and protected deposits in one calm workspace.',
    workspacePath: '/contact',
    primaryCtaLabel: '+ New deal',
    storagePrefix: 'pbn-crm',
    labels: {
      clients: 'Clients & Companies',
      work: 'Deals & Projects',
      workSingular: 'Deal',
      services: 'Proposals & Quotes',
      team: 'Team',
      pipeline: 'Deal Pipeline',
      cashModeLabel: 'Offline / Invoice Transfer',
    },
    kpis: [
      { key: 'openDealsValue', label: 'Open deals value', format: 'money', noteKey: 'openDealsCountNote' },
      { key: 'weightedPipeline', label: 'Weighted pipeline', format: 'money', noteKey: 'wonDealsNote' },
      { key: 'tasksOverdue', label: 'Tasks overdue', format: 'number', noteKey: 'openTasksNote' },
      { key: 'unpaidInvoicesTotal', label: 'Unpaid invoices & deposits', format: 'money', noteKey: 'unpaidInvoicesCountNote' },
      { key: 'activeClients', label: 'Active clients', format: 'number', subtext: 'Total CRM contacts', advancedOnly: true },
    ],
    board: {
      type: 'deal_pipeline',
      label: 'Deal Pipeline',
      stages: [
        { key: 'LEAD', label: 'Lead', color: '#334155', bg: '#f8fafc', border: '#cbd5e1', nextStep: 'Qualify needs and budget' },
        { key: 'QUALIFIED', label: 'Qualified', color: '#0b4f6c', bg: '#e6f2ff', border: '#b9d9ee', nextStep: 'Prepare proposal / quote' },
        { key: 'PROPOSAL', label: 'Proposal', color: '#92400e', bg: '#fffbeb', border: '#fde68a', nextStep: 'Send approval & deposit link' },
        { key: 'NEGOTIATION', label: 'Negotiation', color: '#5b21b6', bg: '#f5f3ff', border: '#ddd6fe', nextStep: 'Finalize scope and start date' },
        { key: 'WON', label: 'Won', color: '#065f46', bg: '#ecfdf5', border: '#a7f3d0', nextStep: 'Convert to project & invoice' },
        { key: 'LOST', label: 'Lost', color: '#9f1239', bg: '#fff1f2', border: '#fecdd3', nextStep: 'Log loss reason for follow-up' },
      ],
    },
    detailActions: [
      { key: 'send_quote', label: 'Copy Proposal / Deposit Link', variant: 'primary' },
      { key: 'move_next', label: 'Advance Stage', variant: 'secondary' },
      { key: 'mark_won', label: 'Mark Won', variant: 'primary' },
      { key: 'create_invoice', label: 'Create Invoice', variant: 'secondary' },
      { key: 'log_activity', label: 'Log Activity', variant: 'secondary' },
      { key: 'mark_lost', label: 'Mark Lost', variant: 'danger' },
    ],
    starterItems: [
      { name: 'Discovery & Strategy Sprint', category: 'Consulting', priceUsd: 1200, depositUsd: 400, pricePkr: 95000, depositPkr: 30000, durationMin: 120 },
      { name: 'Monthly Retainer Package', category: 'Agency', priceUsd: 2500, depositUsd: 750, pricePkr: 180000, depositPkr: 50000, durationMin: 60 },
      { name: 'Website & Brand Refresh', category: 'Design', priceUsd: 3500, depositUsd: 1000, pricePkr: 240000, depositPkr: 75000, durationMin: 180 },
    ],
    magicLink: {
      mode: 'proposal_approval',
      steps: ['Proposal Sent', 'Approved', 'Deposit Protected', 'In Delivery', 'Signed Off'],
      paymentModes: ['Square Card / Apple Pay', 'Raast / IBAN / JazzCash / EasyPaisa', 'Offline / Bank Transfer'],
    },
    mobileShortcuts: {
      primaryView: 'dashboard',
      primaryLabel: 'Command Center',
      primaryIcon: 'dashboard',
      boardView: 'pipeline',
      boardLabel: 'Pipeline',
      boardIcon: 'view_kanban',
      addLabel: 'New deal',
    },
    dockGroups: [
      {
        id: 'pipeline',
        label: 'Pipeline & Deals',
        icon: 'workspace_premium',
        items: [
          { id: 'dashboard', label: 'Command Center', icon: 'dashboard', view: 'dashboard' },
          { id: 'pipeline', label: 'Deal Pipeline', icon: 'view_kanban', view: 'pipeline' },
          { id: 'tasks', label: 'Tasks & Activities', icon: 'check_circle', view: 'tasks' },
          { id: 'jobs', label: 'Jobs & Projects', icon: 'work', view: 'jobs', path: '/contact/jobs' },
        ],
      },
      {
        id: 'clients',
        label: 'Clients & Companies',
        icon: 'group',
        items: [
          { id: 'clients-list', label: 'Clients', icon: 'person', view: 'clients', path: '/contact/clients' },
          { id: 'companies', label: 'Companies', icon: 'business', view: 'companies', path: '/contact/companies' },
          { id: 'activities', label: 'Activity Feed', icon: 'notifications', view: 'activities', path: '/contact/activities' },
        ],
      },
      {
        id: 'money',
        label: 'Quotes, Invoices & Deposits',
        icon: 'receipt_long',
        items: [
          { id: 'deposits', label: 'Pending Deposits & Quotes', icon: 'verified', view: 'deposits' },
          { id: 'invoices', label: 'Invoices', icon: 'payments', view: 'invoices', path: '/contact/invoices' },
          { id: 'trust', label: 'Trust Passport', icon: 'verified_user', view: 'trust', advanced: true },
        ],
      },
      {
        id: 'build',
        label: 'Builder & Automations',
        icon: 'extension',
        items: [
          { id: 'builder', label: 'Custom Objects', icon: 'auto_awesome', view: 'builder', path: '/contact/builder', advanced: true },
          { id: 'automations', label: 'Automations', icon: 'bolt', view: 'automations', path: '/contact/settings/automations', advanced: true },
          { id: 'team', label: 'Team', icon: 'groups', view: 'team', path: '/contact/team' },
        ],
      },
      {
        id: 'settings',
        label: 'Settings',
        icon: 'settings',
        items: [
          { id: 'profile', label: 'Business & Payout Settings', icon: 'store', view: 'settings' },
          { id: 'simple', label: 'Simple / Advanced', icon: 'tune', view: 'settings', action: 'toggle-simple' },
          { id: 'theme', label: 'Theme', icon: 'dark_mode', view: 'settings', action: 'toggle-theme' },
          { id: 'dock', label: 'Dock style', icon: 'view_sidebar', view: 'settings', action: 'toggle-dock' },
        ],
      },
    ],
  },
};

export function getVerticalWorkspaceConfig(id?: string | null): VerticalWorkspaceConfig {
  const raw = String(id ?? '').toLowerCase().trim();
  if (raw.includes('salon') || raw.includes('beauty')) return VERTICAL_WORKSPACES.salon_beauty;
  if (raw.includes('repair') || raw.includes('autoshop')) return VERTICAL_WORKSPACES.auto_repair;
  if (raw.includes('home_service') || raw.includes('home-service') || raw.includes('trade')) {
    return VERTICAL_WORKSPACES.home_services;
  }
  return VERTICAL_WORKSPACES.general_crm;
}

export function formatWorkspaceMoney(
  value: number | string | null | undefined,
  currency: WorkspaceCurrency = 'USD',
): string {
  const n = Number(value || 0);
  if (currency === 'USD') {
    const formatted = Number.isInteger(n)
      ? n.toLocaleString('en-US')
      : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `$${formatted}`;
  }
  return `PKR ${Math.round(n).toLocaleString('en-PK')}`;
}

export function resolveWorkspaceRegion(
  profile?: Record<string, any> | null,
  fallbackCountry: WorkspaceCountry = 'US',
): {
  country: WorkspaceCountry;
  currency: WorkspaceCurrency;
  isUS: boolean;
  phonePlaceholder: string;
} {
  const rawCountry = String(profile?.country ?? '').trim().toUpperCase();
  const rawCurrency = String(profile?.currency ?? '').trim().toUpperCase();
  let isUS: boolean;
  if (rawCountry) {
    isUS = rawCountry === 'US' || rawCountry === 'USA' || rawCountry === 'UNITED STATES';
  } else if (rawCurrency) {
    isUS = rawCurrency === 'USD';
  } else {
    isUS = fallbackCountry === 'US';
  }
  return {
    country: isUS ? 'US' : 'PK',
    currency: isUS ? 'USD' : 'PKR',
    isUS,
    phonePlaceholder: isUS ? '+1 (555) 234-5678' : '03001234567',
  };
}
