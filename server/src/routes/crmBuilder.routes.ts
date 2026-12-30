import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../utils/database';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { resolveCrmBusiness, requireCrmContext } from '../middleware/crmContext.middleware';
import { CustomError } from '../middleware/errorHandler';
import { assertCrmQuota } from '../services/crmQuota.service';
import { applySalonSuite } from '../services/salonSuite.service';

export const router = Router();
router.use(authenticate, resolveCrmBusiness);

export const FIELD_TYPES = [
  'text', 'longText', 'number', 'currency', 'date', 'boolean',
  'select', 'multiSelect', 'email', 'phone', 'link',
] as const;

const objectScope = (businessId: string) => ({
  OR: [{ businessId }, { serviceBusinessId: businessId }],
});

export type CanonicalPackId = 'salon' | 'auto_repair' | 'property' | 'freight' | 'trades';

export function normalizePackToken(raw?: string | null): CanonicalPackId | null {
  const v = (raw ?? '').toLowerCase().trim();
  if (!v || v === 'general' || v === 'general_crm') return null;
  if (v.includes('salon') || v.includes('beauty')) return 'salon';
  if (v.includes('repair') || v.includes('autoshop')) return 'auto_repair';
  if (v.includes('property') || v.includes('real_estate')) return 'property';
  if (v.includes('freight') || v.includes('logistic')) return 'freight';
  if (v.includes('trade') || v.includes('home_service') || v.includes('home-service')) return 'trades';
  return null;
}

export function inferObjectPack(object: {
  blueprintId?: string | null;
  vertical?: string | null;
  description?: string | null;
  name?: string | null;
  pluralName?: string | null;
}): CanonicalPackId | null {
  const explicit = normalizePackToken(object.blueprintId) ?? normalizePackToken(object.vertical);
  if (explicit) return explicit;
  if (object.description === 'Salon & Beauty vertical object.') return 'salon';
  const names = `${object.name ?? ''}|${object.pluralName ?? ''}`.toLowerCase();
  if (
    names.includes('beauty appointment') ||
    names.includes('bridal & events') ||
    names.includes('stylists & chairs') ||
    names.includes('service menu')
  ) {
    return 'salon';
  }
  if (names.includes('repair order') || names.includes('autoshop')) return 'auto_repair';
  if (names.includes('home service job')) return 'trades';
  return null;
}

function resolveEnabledPacksFromSettings(settings?: {
  vertical?: string | null;
  activeBlueprintId?: string | null;
  enabledBlueprintIds?: string[] | null;
} | null): Set<CanonicalPackId> {
  const packs = new Set<CanonicalPackId>();
  const explicit = settings?.enabledBlueprintIds ?? [];
  if (explicit.length > 0) {
    for (const token of explicit) {
      const normalized = normalizePackToken(token);
      if (normalized) packs.add(normalized);
    }
  }
  const active = normalizePackToken(settings?.activeBlueprintId);
  if (active) packs.add(active);
  if (packs.size === 0) {
    const fallbackVertical = normalizePackToken(settings?.vertical);
    if (fallbackVertical) packs.add(fallbackVertical);
  }
  return packs;
}

async function ownedObject(businessId: string, id: string) {
  return prisma.crmObjectDefinition.findFirst({
    where: { id, ...objectScope(businessId) },
    include: { fields: { orderBy: { position: 'asc' } } },
  });
}

/** Objects with their fields and record counts — everything the builder UI needs. */
router.get('/objects', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const objects = await prisma.crmObjectDefinition.findMany({
      where: objectScope(crm.businessId!),
      include: {
        fields: { orderBy: { position: 'asc' } },
        _count: { select: { records: true } },
      },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
    });
    if (String(req.query.includeInactivePacks || '') === 'true') {
      return ok(res, objects);
    }
    const settings = await (prisma as any).businessSettings?.findUnique?.({
      where: { businessId: crm.businessId! },
      select: { vertical: true, activeBlueprintId: true, enabledBlueprintIds: true },
    });
    const enabledPacks = resolveEnabledPacksFromSettings(settings);
    const visibleObjects =
      enabledPacks.size === 0
        ? objects
        : objects.filter((object) => {
            const pack = inferObjectPack(object as any);
            return pack === null || enabledPacks.has(pack);
          });
    ok(res, visibleObjects);
  } catch (e) {
    next(e);
  }
});

async function createObjectForBusiness(businessId: string, input: any) {
  const name = String(input?.name || '').trim();
  if (!name) throw new CustomError('name is required', 400);
  await assertCrmQuota(businessId, 'custom_objects');
  const rawFields = Array.isArray(input?.fields) ? input.fields : [];
  if (rawFields.length > 30) throw new CustomError('maximum 30 fields per object', 400);
  for (const field of rawFields) {
    if (!String(field?.label || '').trim()) throw new CustomError('every field needs a label', 400);
    if (!(FIELD_TYPES as readonly string[]).includes(String(field?.type || 'text'))) {
      throw new CustomError(`field type must be one of ${FIELD_TYPES.join(', ')}`, 400);
    }
  }

  const object = await prisma.crmObjectDefinition.create({
    data: {
      name,
      pluralName: input?.pluralName ? String(input.pluralName) : null,
      icon: String(input?.icon || 'pentagon'),
      color: String(input?.color || '#C97B5A'),
      description: input?.description ? String(input.description) : null,
      position: Number(input?.position || 0),
      ...(input?.blueprintId ? { blueprintId: String(input.blueprintId) } : {}),
      ...(input?.vertical ? { vertical: String(input.vertical) } : {}),
      businessId,
      serviceBusinessId: businessId,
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
  await award(businessId, 50, ['first_object']);
  return object;
}

router.post('/objects', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await createObjectForBusiness(crm.businessId!, req.body);
    res.status(201).json({ success: true, data: object });
  } catch (e) {
    next(e);
  }
});

router.get('/objects/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, req.params.id);
    if (!object) throw new CustomError('Object not found', 404);
    ok(res, object);
  } catch (e) {
    next(e);
  }
});

router.delete('/objects/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, req.params.id);
    if (!object) throw new CustomError('Object not found', 404);
    await prisma.crmObjectDefinition.delete({ where: { id: object.id } });
    ok(res, { deleted: true });
  } catch (e) {
    next(e);
  }
});

router.post('/objects/:id/fields', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, req.params.id);
    if (!object) throw new CustomError('Object not found', 404);
    const label = String(req.body?.label || '').trim();
    const type = String(req.body?.type || 'text');
    if (!label) throw new CustomError('label is required', 400);
    if (!(FIELD_TYPES as readonly string[]).includes(type)) throw new CustomError('invalid field type', 400);
    const field = await prisma.crmFieldDefinition.create({
      data: {
        objectId: object.id,
        name: req.body?.name ? String(req.body.name) : slug(label),
        label,
        type,
        options: Array.isArray(req.body?.options) ? (req.body.options as any) : undefined,
        required: Boolean(req.body?.required),
        position: object.fields.length,
      },
    });
    await award(crm.businessId!, 10, object.fields.length + 1 >= 5 ? ['field_collector'] : []);
    res.status(201).json({ success: true, data: field });
  } catch (e) {
    next(e);
  }
});

router.delete('/objects/:id/fields/:fieldId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, req.params.id);
    if (!object) throw new CustomError('Object not found', 404);
    await prisma.crmFieldDefinition.deleteMany({ where: { id: req.params.fieldId, objectId: object.id } });
    ok(res, { deleted: true });
  } catch (e) {
    next(e);
  }
});

router.get('/objects/:id/records', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, req.params.id);
    if (!object) throw new CustomError('Object not found', 404);
    const records = await prisma.crmCustomRecord.findMany({
      where: { objectId: object.id, ...objectScope(crm.businessId!) },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    ok(res, records);
  } catch (e) {
    next(e);
  }
});

function validateData(fields: Array<{ name: string; label: string; required: boolean }>, data: any) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new CustomError('data must be an object', 400);
  for (const field of fields) {
    if (field.required && (data[field.name] === undefined || data[field.name] === '' || data[field.name] === null)) {
      throw new CustomError(`${field.label} is required`, 400);
    }
  }
  const allowed = new Set(fields.map((f) => f.name));
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (allowed.has(key)) clean[key] = value as unknown;
  }
  return clean;
}

router.post('/objects/:id/records', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, req.params.id);
    if (!object) throw new CustomError('Object not found', 404);
    const data = validateData(object.fields, req.body?.data);
    const record = await prisma.crmCustomRecord.create({
      data: {
        objectId: object.id,
        businessId: crm.businessId,
        serviceBusinessId: crm.businessId,
        data: data as any,
      },
    });
    await award(crm.businessId!, 25, ['first_record']);
    res.status(201).json({ success: true, data: record });
  } catch (e) {
    next(e);
  }
});

router.patch('/objects/:id/records/:recordId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, req.params.id);
    if (!object) throw new CustomError('Object not found', 404);
    const existing = await prisma.crmCustomRecord.findFirst({
      where: { id: req.params.recordId, objectId: object.id, ...objectScope(crm.businessId!) },
      select: { id: true, data: true },
    });
    if (!existing) throw new CustomError('Record not found', 404);
    const merged = { ...((existing.data as any) || {}), ...(req.body?.data || {}) };
    const data = validateData(object.fields, merged);
    const record = await prisma.crmCustomRecord.update({ where: { id: existing.id }, data: { data: data as any } });
    ok(res, record);
  } catch (e) {
    next(e);
  }
});

router.delete('/objects/:id/records/:recordId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, req.params.id);
    if (!object) throw new CustomError('Object not found', 404);
    await prisma.crmCustomRecord.deleteMany({
      where: { id: req.params.recordId, objectId: object.id, ...objectScope(crm.businessId!) },
    });
    ok(res, { deleted: true });
  } catch (e) {
    next(e);
  }
});

const BUILTIN_TEMPLATES = [
  {
    id: 'builtin:property', name: 'Rental Property', description: 'Track addresses, rent and lease dates.', icon: '🏠', color: '#C97B5A',
    data: { name: 'Property', pluralName: 'Properties', icon: '🏠', color: '#C97B5A', fields: [
      { label: 'Address', type: 'text' }, { label: 'Monthly rent', type: 'currency' },
      { label: 'Lease ends', type: 'date' }, { label: 'Tenant', type: 'text' },
      { label: 'Status', type: 'select', options: ['Available', 'Occupied', 'Maintenance'] },
    ] },
  },
  {
    id: 'builtin:job', name: 'Field Job', description: 'Crew, site, value and completion.', icon: '🧰', color: '#D9A854',
    data: { name: 'Job Site', pluralName: 'Job Sites', icon: '🧰', color: '#D9A854', fields: [
      { label: 'Site address', type: 'text' }, { label: 'Job value', type: 'currency' },
      { label: 'Start date', type: 'date' }, { label: 'Crew lead', type: 'text' },
      { label: 'Status', type: 'select', options: ['New', 'In progress', 'Done'] },
    ] },
  },
  {
    id: 'builtin:auto-repair', name: 'Auto Repair', description: 'Vehicles, repair orders and invoices in one object.', icon: '🔧', color: '#C98A5A',
    data: {
      name: 'Repair Order', pluralName: 'Repair Orders', icon: '🔧', color: '#C98A5A',
      fields: [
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
      ],
    },
  },
  {
    id: 'builtin:product', name: 'Product Catalogue', description: 'SKU, price and stock.', icon: '📦', color: '#8A9A7B',
    data: { name: 'Product', pluralName: 'Products', icon: '📦', color: '#8A9A7B', fields: [
      { label: 'SKU', type: 'text' }, { label: 'Price', type: 'currency' },
      { label: 'In stock', type: 'number' }, { label: 'Available', type: 'boolean' },
    ] },
  },
  {
    id: 'builtin:home-services', name: 'Home Services', description: 'HVAC, plumbing and roofing jobs with estimates, inspections and invoices.', icon: '🏠', color: '#7C9A8B',
    data: {
      name: 'Home Service Job', pluralName: 'Home Service Jobs', icon: '🏠', color: '#7C9A8B',
      fields: [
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
      ],
    },
  },
  {
    id: 'builtin:salon', name: 'Salon & Beauty', description: 'Booking-first appointments with stylists, service menu, deposits and rebook reminders.', icon: '💇', color: '#C77B9B',
    data: {
      name: 'Beauty Appointment', pluralName: 'Beauty Appointments', icon: '💇', color: '#C77B9B',
      fields: [
        { label: 'Service menu item', type: 'text' }, { label: 'Stylist', type: 'text' },
        { label: 'Guest / client', type: 'text' }, { label: 'Contact email', type: 'email' }, { label: 'Phone', type: 'phone' },
        { label: 'Appointment date', type: 'date' }, { label: 'Time slot', type: 'text' },
        { label: 'Service duration (min)', type: 'number' }, { label: 'Service price', type: 'currency' },
        { label: 'Deposit amount', type: 'currency' }, { label: 'Deposit paid', type: 'boolean' },
        { label: 'Balance due', type: 'currency' }, { label: 'Style notes', type: 'longText' },
        { label: 'Allergies / preferences', type: 'longText' }, { label: 'Before photo link', type: 'link' },
        { label: 'After photo link', type: 'link' }, { label: 'Rebook reminder', type: 'date' },
        { label: 'Invoice number', type: 'text' }, { label: 'Invoice status', type: 'select', options: ['Draft', 'Sent', 'Paid', 'Overdue'] },
        { label: 'Status', type: 'select', options: ['Booked', 'Confirmed', 'Checked in', 'In progress', 'Ready for pickup', 'Completed', 'Cancelled'] },
        { label: 'Next step / reminder', type: 'longText' }, { label: 'Customer note / magic link', type: 'longText' },
        { label: 'Notes', type: 'longText' },
      ],
    },
  },
  {
    id: 'builtin:salon-suite', name: 'Salon & Beauty Suite', description: 'Seven-object suite: Guests, Service Menu, Appointments, Stylists & Chairs, Bridal & Events, Waitlist and Reminders. Idempotent; safe to re-apply.', icon: '💇', color: '#C77B9B',
    data: {
      name: 'Salon & Beauty Suite', pluralName: 'Salon Suite', icon: '💇', color: '#C77B9B',
      fields: [
        { label: 'Suite object #1 — Guests', type: 'text' },
        { label: 'Suite object #2 — Service Menu', type: 'text' },
        { label: 'Suite object #3 — Appointments', type: 'text' },
        { label: 'Suite object #4 — Stylists & Chairs', type: 'text' },
        { label: 'Suite object #5 — Bridal & Events', type: 'text' },
        { label: 'Suite object #6 — Waitlist', type: 'text' },
        { label: 'Suite object #7 — Reminders', type: 'text' },
      ],
    },
  },
];

/** Built-ins plus templates published by this or other businesses. */
router.get('/templates', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const shared = await prisma.crmBlueprintTemplate.findMany({
      where: { OR: [{ isPublic: true }, { businessId: crm.businessId }] },
      orderBy: [{ isPublic: 'desc' }, { usageCount: 'desc' }],
    });
    ok(res, [
      ...BUILTIN_TEMPLATES.map((t) => ({ ...t, isPublic: true, builtin: true, usageCount: 0 })),
      ...shared,
    ]);
  } catch (e) {
    next(e);
  }
});

/** Turn one of the owner's objects into a reusable template. */
router.post('/templates', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await ownedObject(crm.businessId!, String(req.body?.objectId || ''));
    if (!object) throw new CustomError('Object not found', 404);
    const template = await prisma.crmBlueprintTemplate.create({
      data: {
        businessId: crm.businessId,
        name: String(req.body?.name || object.pluralName || object.name),
        description: object.description,
        icon: object.icon,
        color: object.color,
        data: {
          name: object.name,
          pluralName: object.pluralName,
          icon: object.icon,
          color: object.color,
          fields: object.fields.map((f) => ({ label: f.label, name: f.name, type: f.type, options: f.options, required: f.required })),
        } as any,
        isPublic: Boolean(req.body?.isPublic),
      },
    });
    await award(crm.businessId!, 30, ['template_sharer']);
    res.status(201).json({ success: true, data: template });
  } catch (e) {
    next(e);
  }
});

/** Reuse the object a blueprint already installed for this business (ordered fields included). */
async function findReusableObject(businessId: string, data: any) {
  return prisma.crmObjectDefinition.findFirst({
    where: {
      serviceBusinessId: businessId,
      OR: [{ pluralName: data?.pluralName }, { name: data?.name }],
    },
    include: { fields: { orderBy: { position: 'asc' } } },
  });
}

const TEMPLATE_PACK_METADATA: Record<string, { blueprintId: string; vertical: string }> = {
  'builtin:property': { blueprintId: 'property', vertical: 'real_estate' },
  'builtin:job': { blueprintId: 'trades', vertical: 'trades' },
  'builtin:auto-repair': { blueprintId: 'auto_repair', vertical: 'auto_repair' },
  'builtin:home-services': { blueprintId: 'trades', vertical: 'trades' },
  'builtin:salon': { blueprintId: 'salon', vertical: 'salon' },
  'builtin:salon-suite': { blueprintId: 'salon', vertical: 'salon' },
};

/** One-tap install: copy a template's fields into a new object. */
router.post('/templates/:id/use', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    let template: any = null;
    if (req.params.id.startsWith('builtin:')) {
      if (req.params.id === 'builtin:salon-suite') {
        const result = await applySalonSuite(prisma, crm.businessId!);
        return res.json({ success: true, data: result, idempotent: result.idempotent });
      }
      template = BUILTIN_TEMPLATES.find((t) => t.id === req.params.id);
    } else {
      template = await prisma.crmBlueprintTemplate.findFirst({
        where: {
          id: req.params.id,
          OR: [{ isPublic: true }, { businessId: crm.businessId }],
        },
      });
      if (template) {
        await prisma.crmBlueprintTemplate.update({ where: { id: template.id }, data: { usageCount: { increment: 1 } } });
      }
    }
    if (!template) throw new CustomError('Template not found', 404);
    const packMeta = TEMPLATE_PACK_METADATA[req.params.id];
    const data = packMeta ? { ...(template.data as any), ...packMeta } : (template.data as any);
    const existing = await findReusableObject(crm.businessId!, data);
    if (existing) return res.json({ success: true, data: existing, idempotent: true });
    const object = await createObjectForBusiness(crm.businessId!, data);
    res.status(201).json({ success: true, data: object });
  } catch (e) {
    next(e);
  }
});

router.get('/progress', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    let progress = await prisma.crmBuilderProgress.findUnique({ where: { businessId: crm.businessId! } });
    if (!progress) {
      progress = await prisma.crmBuilderProgress.create({ data: { businessId: crm.businessId! } });
    }
    ok(res, progress);
  } catch (e) {
    next(e);
  }
});

async function award(businessId: string, points: number, badges: string[]) {
  const existing = await prisma.crmBuilderProgress.findUnique({ where: { businessId } });
  const current = Array.isArray(existing?.badges) ? (existing!.badges as string[]) : [];
  const merged = Array.from(new Set([...current, ...badges]));
  return prisma.crmBuilderProgress.upsert({
    where: { businessId },
    create: { businessId, xp: points, badges: merged.length ? (merged as any) : undefined },
    update: { xp: { increment: points }, badges: merged as any },
  });
}

function slug(label: string) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'field';
}

function ok(res: Response, data: unknown) {
  res.json({ success: true, data });
}

export default router;
