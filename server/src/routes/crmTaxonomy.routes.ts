import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../utils/database';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { resolveCrmBusiness, requireCrmContext } from '../middleware/crmContext.middleware';
import { CustomError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate, resolveCrmBusiness);

const scope = (id: string) => ({ OR: [{ businessId: id }, { serviceBusinessId: id }] });

// ── Tags ────────────────────────────────────────────────────────────────────

router.get('/tags', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const tags = await prisma.tag.findMany({
      where: scope(crm.businessId!),
      orderBy: { name: 'asc' },
      include: { _count: { select: { taggings: true } } },
    });
    res.json({ success: true, data: tags });
  } catch (e) { next(e); }
});

router.post('/tags', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const name = String(req.body?.name || '').trim();
    if (!name) throw new CustomError('name is required', 400);
    const tag = await prisma.tag.create({
      data: {
        name,
        color: req.body?.color ? String(req.body.color) : '#C97B5A',
        businessId: crm.businessId,
        serviceBusinessId: crm.businessId,
      },
    });
    res.status(201).json({ success: true, data: tag });
  } catch (e) { next(e); }
});

router.delete('/tags/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    await prisma.tag.deleteMany({ where: { id: req.params.id, ...scope(crm.businessId!) } });
    res.json({ success: true });
  } catch (e) { next(e); }
});

router.get('/tags/:entityType/:entityId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const tags = await prisma.crmTagging.findMany({
      where: {
        entityType: req.params.entityType,
        entityId: req.params.entityId,
        ...scope(crm.businessId!),
      },
      include: { tag: true },
    });
    res.json({ success: true, data: tags.map((t) => t.tag) });
  } catch (e) { next(e); }
});

router.post('/tags/:entityType/:entityId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const tagId = String(req.body?.tagId || '');
    if (!tagId) throw new CustomError('tagId is required', 400);
    const tag = await prisma.tag.findFirst({ where: { id: tagId, ...scope(crm.businessId!) }, select: { id: true } });
    if (!tag) throw new CustomError('Tag not found', 404);
    await prisma.crmTagging.upsert({
      where: {
        tagId_entityType_entityId: { tagId, entityType: req.params.entityType, entityId: req.params.entityId },
      },
      create: { tagId, entityType: req.params.entityType, entityId: req.params.entityId, businessId: crm.businessId },
      update: {},
    });
    res.status(201).json({ success: true });
  } catch (e) { next(e); }
});

router.delete('/tags/:entityType/:entityId/:tagId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    await prisma.crmTagging.deleteMany({
      where: {
        entityType: req.params.entityType,
        entityId: req.params.entityId,
        tagId: req.params.tagId,
        ...scope(crm.businessId!),
      },
    });
    res.json({ success: true });
  } catch (e) { next(e); }
});

/** Attach a tag to many clients at once. */
router.post('/clients/bulk-tag', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const tagId = String(req.body?.tagId || '');
    if (ids.length === 0 || !tagId) throw new CustomError('ids and tagId are required', 400);
    if (ids.length > 200) throw new CustomError('maximum 200 clients per bulk action', 400);
    const tag = await prisma.tag.findFirst({ where: { id: tagId, ...scope(crm.businessId!) }, select: { id: true } });
    if (!tag) throw new CustomError('Tag not found', 404);
    const clients = await prisma.crmClient.findMany({
      where: { id: { in: ids }, ...scope(crm.businessId!) },
      select: { id: true },
    });
    await prisma.crmTagging.createMany({
      data: clients.map((client) => ({
        tagId,
        entityType: 'client',
        entityId: client.id,
        businessId: crm.businessId,
      })),
      skipDuplicates: true,
    });
    res.json({ success: true, data: { tagged: clients.length } });
  } catch (e) { next(e); }
});

// ── Segments (saved filter sets) ────────────────────────────────────────────

router.get('/segments', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const objectType = String(req.query.objectType || 'client');
    const segments = await prisma.segment.findMany({
      where: {
        objectType,
        OR: [{ serviceBusinessId: crm.businessId }, { userId: crm.userId }, { isShared: true }],
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: segments });
  } catch (e) { next(e); }
});

router.post('/segments', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    const name = String(req.body?.name || '').trim();
    const objectType = String(req.body?.objectType || 'client');
    if (!name) throw new CustomError('name is required', 400);
    const segment = await prisma.segment.create({
      data: {
        name, objectType,
        filters: (req.body?.filters || {}) as any,
        isShared: Boolean(req.body?.isShared),
        userId: crm.userId,
        businessId: crm.businessId,
        serviceBusinessId: crm.businessId,
      },
    });
    res.status(201).json({ success: true, data: segment });
  } catch (e) { next(e); }
});

router.delete('/segments/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const crm = requireCrmContext(req);
    await prisma.segment.deleteMany({
      where: {
        id: req.params.id,
        OR: [
          { userId: crm.userId },
          { businessId: crm.businessId },
          { serviceBusinessId: crm.businessId },
        ],
      },
    });
    res.json({ success: true });
  } catch (e) { next(e); }
});

export default router;
