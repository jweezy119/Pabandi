import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../utils/database';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { resolveCrmBusiness, requireCrmContext } from '../middleware/crmContext.middleware';
import { CustomError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate, resolveCrmBusiness);

const scope = (id: string) => ({ OR: [{ businessId: id }, { serviceBusinessId: id }] });

async function findObject(businessId: string, name: string) {
  const object = await prisma.crmObjectDefinition.findFirst({
    where: {
      AND: [
        scope(businessId),
        { OR: [{ name }, { pluralName: name }, { id: name }] },
      ],
    },
    include: { fields: { orderBy: { position: 'asc' } } },
  });
  if (!object) throw new CustomError(`Unknown object: ${name}`, 404);
  return object;
}

/** Machine-readable schema so agents/SDKs can discover custom objects at runtime. */
router.get('/objects', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const objects = await prisma.crmObjectDefinition.findMany({
      where: scope(crm.businessId!),
      include: { fields: { orderBy: { position: 'asc' } } },
      orderBy: { position: 'asc' },
    });
    res.json({
      success: true,
      data: objects.map((object) => ({
        name: object.name,
        pluralName: object.pluralName,
        icon: object.icon,
        fields: object.fields.map((field) => ({
          name: field.name,
          label: field.label,
          type: field.type,
          required: field.required,
          options: field.options,
        })),
        endpoints: {
          list: `/api/v1/meta/objects/${encodeURIComponent(object.name)}/records`,
          create: `/api/v1/meta/objects/${encodeURIComponent(object.name)}/records`,
        },
      })),
    });
  } catch (e) {
    next(e);
  }
});

router.get('/objects/:name/records', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await findObject(crm.businessId!, req.params.name);
    const records = await prisma.crmCustomRecord.findMany({
      where: { objectId: object.id, ...scope(crm.businessId!) },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({ success: true, data: records });
  } catch (e) {
    next(e);
  }
});

router.post('/objects/:name/records', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await findObject(crm.businessId!, req.params.name);
    const input = req.body?.data ?? req.body ?? {};
    if (typeof input !== 'object' || Array.isArray(input)) throw new CustomError('data must be an object', 400);
    for (const field of object.fields) {
      if (field.required && (input[field.name] === undefined || input[field.name] === '')) {
        throw new CustomError(`${field.label} is required`, 400);
      }
    }
    const allowed = new Set(object.fields.map((f) => f.name));
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) if (allowed.has(key)) data[key] = value;
    const record = await prisma.crmCustomRecord.create({
      data: {
        objectId: object.id,
        businessId: crm.businessId,
        serviceBusinessId: crm.businessId,
        data: data as any,
      },
    });
    res.status(201).json({ success: true, data: record });
  } catch (e) {
    next(e);
  }
});

router.patch('/objects/:name/records/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const object = await findObject(crm.businessId!, req.params.name);
    const existing = await prisma.crmCustomRecord.findFirst({
      where: { id: req.params.id, objectId: object.id, ...scope(crm.businessId!) },
      select: { id: true, data: true },
    });
    if (!existing) throw new CustomError('Record not found', 404);
    const allowed = new Set(object.fields.map((f) => f.name));
    const patch: Record<string, unknown> = { ...((existing.data as any) || {}) };
    for (const [key, value] of Object.entries(req.body?.data ?? {})) if (allowed.has(key)) patch[key] = value;
    const record = await prisma.crmCustomRecord.update({
      where: { id: existing.id },
      data: { data: patch as any },
    });
    res.json({ success: true, data: record });
  } catch (e) {
    next(e);
  }
});

export default router;
