import { BusinessCategory } from '@prisma/client';
import { applySalonSuite } from './salonSuite.service';

export type WorkspaceTypeKey = 'salon_beauty' | 'auto_repair' | 'home_services' | 'general_crm';

export interface WorkspaceTypeSpec {
  typeKey: WorkspaceTypeKey;
  label: string;
  vertical: string;
  activeBlueprintId: string;
  enabledBlueprintIds: string[];
  category: BusinessCategory;
  workspacePath: string;
  builtinTemplateId: string | null;
}

export const WORKSPACE_TYPES: Record<WorkspaceTypeKey, WorkspaceTypeSpec> = {
  salon_beauty: {
    typeKey: 'salon_beauty',
    label: 'Salon & Beauty',
    vertical: 'salon',
    activeBlueprintId: 'salon_beauty',
    enabledBlueprintIds: ['salon_beauty'],
    category: BusinessCategory.SALON,
    workspacePath: '/contact/salon',
    builtinTemplateId: 'builtin:salon-suite',
  },
  auto_repair: {
    typeKey: 'auto_repair',
    label: 'Auto Repair',
    vertical: 'auto_repair',
    activeBlueprintId: 'auto_repair',
    enabledBlueprintIds: ['auto_repair'],
    category: BusinessCategory.AUTO_REPAIR,
    workspacePath: '/auto-repair',
    builtinTemplateId: 'builtin:auto-repair',
  },
  home_services: {
    typeKey: 'home_services',
    label: 'Home Services & Trades',
    vertical: 'home_services',
    activeBlueprintId: 'home_services',
    enabledBlueprintIds: ['home_services'],
    category: BusinessCategory.CONTRACTOR,
    workspacePath: '/contact/home-services',
    builtinTemplateId: 'builtin:home-services',
  },
  general_crm: {
    typeKey: 'general_crm',
    label: 'General / Full CRM',
    vertical: 'general',
    activeBlueprintId: 'general_crm',
    enabledBlueprintIds: [],
    category: BusinessCategory.OTHER,
    workspacePath: '/contact',
    builtinTemplateId: null,
  },
};

export function resolveWorkspaceType(rawVertical?: string | null, rawBlueprint?: string | null): WorkspaceTypeSpec {
  const token = `${rawBlueprint ?? ''}|${rawVertical ?? ''}`.toLowerCase().trim();
  if (token.includes('salon') || token.includes('beauty')) return WORKSPACE_TYPES.salon_beauty;
  if (token.includes('repair') || token.includes('autoshop') || token.includes('auto_repair') || token.includes('auto-repair')) {
    return WORKSPACE_TYPES.auto_repair;
  }
  if (token.includes('home_service') || token.includes('home-service') || token.includes('trade') || token.includes('hvac') || token.includes('plumb')) {
    return WORKSPACE_TYPES.home_services;
  }
  return WORKSPACE_TYPES.general_crm;
}

export function workspacePathForVertical(rawVertical?: string | null, rawBlueprint?: string | null): string {
  return resolveWorkspaceType(rawVertical, rawBlueprint).workspacePath;
}

const AUTO_REPAIR_FIELDS = [
  { label: 'VIN', type: 'text' }, { label: 'Year', type: 'number' }, { label: 'Make', type: 'text' },
  { label: 'Model', type: 'text' }, { label: 'Trim', type: 'text' }, { label: 'License plate', type: 'text' },
  { label: 'Odometer in', type: 'number' }, { label: 'Odometer out', type: 'number' },
  { label: 'Customer / client', type: 'text' }, { label: 'Contact email', type: 'email' }, { label: 'Phone', type: 'phone' },
  { label: 'Repair status', type: 'select', options: ['Checked in', 'Inspecting', 'Needs approval', 'In progress', 'Ready', 'Picked up'] },
  { label: 'Bay / technician', type: 'text' }, { label: 'Parts subtotal', type: 'currency' },
  { label: 'Labor hours', type: 'number' }, { label: 'Labor rate', type: 'currency' },
  { label: 'Shop supplies', type: 'currency' }, { label: 'Tax %', type: 'number' }, { label: 'OBD codes', type: 'text' },
  { label: 'Customer BAR consent', type: 'boolean' }, { label: 'DVI checklist (green / yellow / red)', type: 'longText' },
  { label: 'Before / after photo link', type: 'link' }, { label: 'Invoice number', type: 'text' },
  { label: 'Invoice amount', type: 'currency' }, { label: 'Invoice status', type: 'select', options: ['Draft', 'Sent', 'Paid', 'Overdue'] },
  { label: 'Next step / reminder', type: 'longText' }, { label: 'Magic link / customer note', type: 'longText' },
];

const HOME_SERVICES_FIELDS = [
  { label: 'Property address', type: 'text' }, { label: 'Property type', type: 'select', options: ['House', 'Condo', 'Apartment', 'Other'] },
  { label: 'Square feet', type: 'number' }, { label: 'Year built', type: 'number' },
  { label: 'System type', type: 'select', options: ['HVAC', 'Plumbing', 'Roofing', 'Other'] },
  { label: 'Customer / client', type: 'text' }, { label: 'Contact email', type: 'email' }, { label: 'Phone', type: 'phone' },
  { label: 'Estimate description', type: 'text' }, { label: 'Parts / materials', type: 'currency' },
  { label: 'Labor', type: 'currency' }, { label: 'Permit / disposal', type: 'currency' },
  { label: 'Tax %', type: 'number' }, { label: 'Deposit amount', type: 'currency' },
  { label: 'Approved by customer', type: 'boolean' }, { label: 'Job crew', type: 'text' },
  { label: 'Arrival window', type: 'text' }, { label: 'Access notes', type: 'longText' },
  { label: 'Inspection findings', type: 'longText' }, { label: 'Inspection status', type: 'select', options: ['Green', 'Yellow', 'Red'] },
  { label: 'Invoice number', type: 'text' }, { label: 'Invoice amount', type: 'currency' },
  { label: 'Balance due', type: 'currency' }, { label: 'Invoice status', type: 'select', options: ['Draft', 'Sent', 'Paid', 'Overdue'] },
  { label: 'Next step / reminder', type: 'longText' }, { label: 'Customer note / magic link', type: 'longText' },
  { label: 'Before / after photo link', type: 'link' }, { label: 'Status', type: 'select', options: ['New', 'Scheduled', 'Inspecting', 'Estimate', 'Approved', 'In progress', 'Ready', 'Complete'] },
  { label: 'Notes', type: 'longText' },
];

function slug(label: string) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'field';
}

/**
 * Idempotently applies the matching vertical blueprint to `businessId` when a
 * business is created or its pack is switched. Safe to call repeatedly; never
 * creates duplicate object definitions or dummy records.
 */
export async function provisionWorkspaceBlueprint(prisma: any, businessId: string, spec: WorkspaceTypeSpec) {
  if (spec.typeKey === 'salon_beauty') {
    return applySalonSuite(prisma, businessId);
  }

  if (spec.typeKey === 'auto_repair' || spec.typeKey === 'home_services') {
    const isAuto = spec.typeKey === 'auto_repair';
    const name = isAuto ? 'Repair Order' : 'Home Service Job';
    const pluralName = isAuto ? 'Repair Orders' : 'Home Service Jobs';
    const icon = isAuto ? '🔧' : '🏠';
    const color = isAuto ? '#C98A5A' : '#7C9A8B';
    const rawFields = isAuto ? AUTO_REPAIR_FIELDS : HOME_SERVICES_FIELDS;

    const existing = await prisma.crmObjectDefinition?.findFirst?.({
      where: {
        OR: [{ businessId }, { serviceBusinessId: businessId }],
        pluralName,
      },
      include: { fields: { orderBy: { position: 'asc' } } },
    });
    if (existing) {
      return { object: existing, idempotent: true };
    }

    const created = await prisma.crmObjectDefinition?.create?.({
      data: {
        name,
        pluralName,
        icon,
        color,
        description: `${spec.label} vertical object.`,
        position: 10,
        blueprintId: spec.activeBlueprintId,
        vertical: spec.vertical,
        businessId,
        serviceBusinessId: businessId,
        fields: {
          create: rawFields.map((f, index) => ({
            name: slug(f.label),
            label: f.label,
            type: f.type,
            options: Array.isArray((f as any).options) ? (f as any).options : undefined,
            required: false,
            position: index,
          })),
        },
      },
      include: { fields: { orderBy: { position: 'asc' } } },
    });
    return { object: created, idempotent: false };
  }

  return { idempotent: true };
}
