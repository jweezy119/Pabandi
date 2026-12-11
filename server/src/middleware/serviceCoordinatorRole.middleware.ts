import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';
import { prisma } from '../lib/prisma';
import { logger } from '../utils/logger';

export type CoordinatorRole = 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';

/**
 * Normalize system roles into the 3 Service Coordinator roles:
 * OWNER, COORDINATOR, TECHNICIAN.
 */
export function resolveCoordinatorRole(userRole?: string): CoordinatorRole | null {
  const norm = String(userRole || '').toUpperCase();
  if (norm === 'TECHNICIAN') return 'TECHNICIAN';
  if (norm === 'COORDINATOR' || norm === 'DISPATCHER' || norm === 'STAFF') return 'COORDINATOR';
  if (norm === 'BUSINESS_OWNER' || norm === 'ADMIN' || norm === 'OWNER') return 'OWNER';
  return null;
}

/**
 * Route-level role enforcement middleware.
 */
export function requireCoordinatorRole(allowedRoles: CoordinatorRole[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    if (!req.user.businessId) {
      // Fallback: resolve user's owned business from DB if session token lacked businessId
      const biz = await prisma.business.findFirst({
        where: { ownerId: req.user.id },
        select: { id: true },
      });
      if (biz) {
        req.user.businessId = biz.id;
      }
    }

    if (!req.user.businessId) {
      return res.status(403).json({ success: false, error: 'Tenant isolation error: No active businessId found in session' });
    }

    const effectiveRole = resolveCoordinatorRole(req.user.role);

    if (!effectiveRole || !allowedRoles.includes(effectiveRole)) {
      logger.warn(`[RBAC] Access denied for user ${req.user.id} with role ${effectiveRole ?? 'NONE'} on ${req.method} ${req.originalUrl}`);
      return res.status(403).json({
        success: false,
        error: `Insufficient permissions. Role '${effectiveRole ?? 'NONE'}' cannot perform this action.`,
      });
    }

    // Role-specific granular checks:
    // If TECHNICIAN is accessing a specific work order, verify assignment
    if (effectiveRole === 'TECHNICIAN' && req.params.id) {
      const workOrderId = req.params.id;
      const technician = await prisma.technician.findFirst({
        where: {
          businessId: req.user.businessId,
          id: req.user.id,
        },
      });

      if (!technician) {
        return res.status(403).json({
          success: false,
          error: 'Technician profile not found for this account',
        });
      }

      const assignment = await prisma.workOrderAssignment.findFirst({
        where: {
          workOrderId,
          technicianId: technician.id,
        },
      });

      if (!assignment) {
        return res.status(403).json({
          success: false,
          error: 'Access denied: You are not assigned to this work order',
        });
      }

      // Attach technician context to request
      (req as any).technician = technician;
    }

    // Non-OWNER restrictions: cannot delete customers or mark invoices PAID
    if (effectiveRole !== 'OWNER') {
      if (req.method === 'DELETE' && req.originalUrl.includes('/customers')) {
        return res.status(403).json({
          success: false,
          error: 'Only owners can delete customers.',
        });
      }
      if (req.body && req.body.invoiceStatus && String(req.body.invoiceStatus).toUpperCase() === 'PAID') {
        return res.status(403).json({
          success: false,
          error: 'Only owners can mark invoices as PAID.',
        });
      }
    }

    (req as any).coordinatorRole = effectiveRole;
    next();
  };
}

