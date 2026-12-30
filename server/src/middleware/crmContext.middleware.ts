import { AuthRequest } from './auth.middleware';
import { prisma } from '../utils/database';
import { CustomError } from './errorHandler';
import { LRUCache } from 'lru-cache';

const ownerBusinessCache = new LRUCache<string, { id: string; ownerId: string | null }>({
  max: 2000,
  ttl: 60_000,
});

export function invalidateCrmBusinessCache(userId: string): void {
  ownerBusinessCache.delete(userId);
}

export interface CrmContext {
  userId: string;
  serviceBusinessId: string;
  businessId: string | null;
  platformBusinessId?: string;
  isOwner?: boolean;
  role?: string;
}

/**
 * Resolve the caller's active CRM business workspace onto `req.crm`.
 *
 * Resolution order (all ownership-checked against `ownerId: userId`):
 *   1. Explicit `X-Business-Id` header or `businessId` in body/query.
 *   2. `User.activeBusinessId` persisted across reloads/devices.
 *   3. Most recently created owned `Business`.
 */
export const resolveCrmBusiness = async (
  req: AuthRequest,
  _res: unknown,
  next: (err?: unknown) => void
) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return next(new CustomError('Authentication required', 401));
    }

    const headerBizId =
      typeof req.headers?.['x-business-id'] === 'string' && req.headers['x-business-id'].trim()
        ? req.headers['x-business-id'].trim()
        : undefined;
    // An explicit body/query businessId is an owner-scoped selector: if the caller
    // does not own it we refuse (403) rather than silently falling back to their own
    // business. The X-Business-Id header is a UI hint and may fall back safely.
    const explicitBizId = req.body?.businessId || req.query?.businessId;
    const requested = explicitBizId || headerBizId;

    let biz: { id: string; ownerId: string | null } | null = null;
    if (requested) {
      const targetId = String(requested).trim();
      const cached = ownerBusinessCache.get(userId);
      if (cached && cached.id === targetId) {
        biz = cached;
      } else {
        biz = await prisma.business.findFirst({
          where: { id: targetId, ownerId: userId },
          select: { id: true, ownerId: true },
        });
      }
    }

    if (!biz && explicitBizId) {
      return next(new CustomError('That business is not associated with your account', 403));
    }

    if (!biz) {
      const cached = ownerBusinessCache.get(userId);
      if (cached) {
        biz = cached;
      } else {
        const userRow = await prisma.user
          ?.findUnique?.({
            where: { id: userId },
            select: { activeBusinessId: true },
          })
          .catch(() => null);

        if (userRow?.activeBusinessId) {
          biz = await prisma.business.findFirst({
            where: { id: userRow.activeBusinessId, ownerId: userId },
            select: { id: true, ownerId: true },
          });
        }

        if (!biz) {
          biz = await prisma.business.findFirst({
            where: { ownerId: userId },
            orderBy: { createdAt: 'desc' },
            select: { id: true, ownerId: true },
          });
        }

        if (biz) {
          ownerBusinessCache.set(userId, biz);
        }
      }
    }

    if (!biz) {
      return next(
        new CustomError('No service business enrolled for this account', 403)
      );
    }

    req.crm = {
      userId,
      serviceBusinessId: biz.id,
      platformBusinessId: biz.id,
      isOwner: biz.ownerId === userId,
      role: req.user?.role ?? 'CUSTOMER',
      businessId: biz.id,
    };
    return next();
  } catch (err) {
    return next(err);
  }
};

export function requireCrmContext(req: AuthRequest): CrmContext {
  if (!req.crm) {
    throw new CustomError(
      'Business context not resolved — is resolveCrmBusiness registered on this route?',
      500
    );
  }
  return req.crm;
}
