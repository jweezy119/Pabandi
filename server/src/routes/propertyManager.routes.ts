import { Router, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { apiLimiter, writeLimiter } from '../middleware/rateLimit.middleware';
import { logger } from '../utils/logger';
import { propertyManagerService } from '../services/propertyManager.service';

const router = Router();

/**
 * Property OS API.
 *
 * Every row is scoped to the caller's manager profile inside the service; this
 * router only authenticates and shapes the response. It returns
 * `{ success, data }` because the Property OS pages read `res.data?.data`.
 */

type Handler = (req: AuthRequest) => Promise<unknown>;

function route(method: 'get' | 'post' | 'patch' | 'delete', path: string, limiter: any, handler: Handler) {
  router[method](path, authenticate, limiter, async (req: AuthRequest, res: Response) => {
    try {
      const data = await handler(req);
      return res.json({ success: true, data });
    } catch (error: any) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`[PropertyOS] ${req.method} ${req.path}: ${message}`);
      return res.status(/not found/i.test(message) ? 404 : 400).json({ success: false, error: message });
    }
  });
}

route('post', '/enroll', writeLimiter, (req) =>
  propertyManagerService.enroll(req.user!.id, req.body ?? {}),
);
route('get', '/me', apiLimiter, (req) => propertyManagerService.getProfile(req.user!.id));
route('patch', '/profile', writeLimiter, (req) =>
  propertyManagerService.updateProfile(req.user!.id, req.body ?? {}),
);

route('get', '/dashboard', apiLimiter, (req) => propertyManagerService.dashboard(req.user!.id));

route('get', '/properties', apiLimiter, (req) => propertyManagerService.listProperties(req.user!.id));
route('post', '/properties', writeLimiter, (req) =>
  propertyManagerService.createProperty(req.user!.id, req.body ?? {}),
);

route('get', '/tenants', apiLimiter, (req) => propertyManagerService.listTenants(req.user!.id));
route('post', '/tenants', writeLimiter, (req) =>
  propertyManagerService.createTenant(req.user!.id, req.body ?? {}),
);
route('get', '/tenants/:id', apiLimiter, (req) =>
  propertyManagerService.getTenant(req.user!.id, String(req.params.id)),
);

route('get', '/leases', apiLimiter, (req) =>
  propertyManagerService.listLeases(
    req.user!.id,
    typeof req.query.status === 'string' ? req.query.status : undefined,
  ),
);
route('post', '/leases', writeLimiter, (req) =>
  propertyManagerService.createLease(req.user!.id, req.body ?? {}),
);
route('patch', '/leases/:id', writeLimiter, (req) =>
  propertyManagerService.updateLease(req.user!.id, String(req.params.id), req.body ?? {}),
);

route('get', '/maintenance', apiLimiter, (req) =>
  propertyManagerService.listMaintenance(
    req.user!.id,
    typeof req.query.status === 'string' ? req.query.status : undefined,
  ),
);
route('post', '/maintenance', writeLimiter, (req) =>
  propertyManagerService.createMaintenance(req.user!.id, req.body ?? {}),
);
route('post', '/maintenance/:id/dispatch-contractor', writeLimiter, (req) =>
  propertyManagerService.dispatchContractor(req.user!.id, String(req.params.id), req.body ?? {}),
);
route('patch', '/maintenance/:id', writeLimiter, (req) =>
  propertyManagerService.updateMaintenance(req.user!.id, String(req.params.id), req.body ?? {}),
);

route('get', '/financials/summary', apiLimiter, (req) =>
  propertyManagerService.financialSummary(
    req.user!.id,
    req.query.period === 'year' ? 'year' : 'month',
  ),
);

route('post', '/screen', writeLimiter, (req) =>
  propertyManagerService.screenTenant(req.user!.id, req.body ?? {}),
);

route('get', '/appointments', apiLimiter, (req) => propertyManagerService.listAppointments(req.user!.id));
route('post', '/appointments', writeLimiter, (req) =>
  propertyManagerService.createAppointment(req.user!.id, req.body ?? {}),
);
route('patch', '/appointments/:id', writeLimiter, (req) =>
  propertyManagerService.updateAppointment(req.user!.id, String(req.params.id), req.body ?? {}),
);

route('get', '/applications', apiLimiter, (req) => propertyManagerService.listApplications(req.user!.id));
route('patch', '/applications/:id', writeLimiter, (req) =>
  propertyManagerService.updateApplication(req.user!.id, String(req.params.id), req.body ?? {}),
);

route('get', '/webhooks', apiLimiter, (req) => propertyManagerService.listWebhooks(req.user!.id));
route('post', '/webhooks', writeLimiter, (req) =>
  propertyManagerService.addWebhook(req.user!.id, req.body ?? {}),
);
route('delete', '/webhooks/:id', writeLimiter, (req) =>
  propertyManagerService.deleteWebhook(req.user!.id, String(req.params.id)),
);

route('get', '/activity', apiLimiter, (req) => propertyManagerService.listActivity(req.user!.id));
route('get', '/portal/:slug', apiLimiter, (req) =>
  propertyManagerService.portal(req.user!.id, String(req.params.slug)),
);

export default router;
