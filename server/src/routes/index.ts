import { Router } from 'express';
import { logger } from '../utils/logger';

// Direct core routes
import authRoutes from './auth.routes';
import githubAuthRoutes from './githubAuth.routes';
import microsoftAuthRoutes from './microsoftAuth.routes';

export const apiRouter = Router();

// Critical direct routes
apiRouter.use('/auth', authRoutes);
apiRouter.use('/auth/social', githubAuthRoutes);
apiRouter.use('/auth/social', microsoftAuthRoutes);
// Always-on API description; served here so it is not behind a lazy domain import.
// Static ESM import also works under Vitest, where a CommonJS require of a .ts
// route file fails and takes every integration suite down before it starts.
import openapiRoutes from './openapi.routes';
import crmNextRoutes from './crm-next.routes';
import magicLinkRoutes from './magicLink.routes';
apiRouter.use(openapiRoutes);

// Helper for lazy loading domain routes to keep startup memory low (Render 512MB RAM constraint)
function lazyRoute(router: Router, routePath: string, importPath: string) {
  let loadedRouter: any = null;
  router.use(routePath, (req: any, res: any, next: any) => {
    if (loadedRouter) {
      return loadedRouter(req, res, next);
    }
    import(importPath)
      .then((mod) => {
        loadedRouter = mod.default || mod;
        loadedRouter(req, res, next);
      })
      .catch((err) => {
        logger.error(`[RouteBoundary] Failed to load route ${routePath} from ${importPath}:`, err);
        res.status(503).json({
          success: false,
          error: 'Service temporarily unavailable',
          message: 'This feature is currently undergoing maintenance or degraded. Please retry shortly.',
        });
      });
  });
}

// Public & unauthenticated lookup routes
try {
  const invoicePublicRouter = require('./invoicePublic.routes');
  apiRouter.use('/public/invoices', invoicePublicRouter.default || invoicePublicRouter);
} catch {
  // Optional
}

try {
  const publicQuoteRouter = require('./publicQuote.routes');
  apiRouter.use('/public/quotes', publicQuoteRouter.default || publicQuoteRouter);
} catch {
  // Optional
}

try {
  const repairProofRouter = require('./repairProof.routes');
  apiRouter.use('/public/repair', repairProofRouter.default || repairProofRouter);
} catch {
  // Optional
}

apiRouter.use('/public/magic', magicLinkRoutes);

try {
  const statsRoutes = require('./stats.routes');
  apiRouter.use('/users/me/stats', statsRoutes.userStatsRouter);
  apiRouter.use('/business/stats', statsRoutes.businessStatsRouter);
} catch {
  // Optional
}

// Domain Route Mappings: Core Wedge (Users, Businesses, Freelance Gigs, Escrow, Payments, Coordinator Dispatch) + Platform
const domainRoutes: [string, string][] = [
  // 1. Business Domain
  ['/businesses', './business.routes'],
  ['/dashboard', './dashboard.routes'],
  ['/onboarding', './onboarding.routes'],
  ['/booking', './booking.routes'],
  ['/bookings', './booking.routes'],

  // 2. User & Profile Domain
  ['/users', './user.routes'],
  ['/profile', './profile.routes'],
  ['/consent', './consent.routes'],
  // Privacy-safe product funnel ingest (no PII, hashed user id).
  ['/analytics', './analytics.routes'],

  // 3. Freelance Gigs Domain
  ['/gigs', './gig.routes'],

  // 4. Escrow & Disputes Domain
  ['/escrow', './escrow.routes'],
  ['/property-manager', './propertyManager.routes'],
  ['/escrow-v2', './escrowV2.routes'],
  ['/disputes', './dispute.routes'],

  // 5. Payments & Invoicing Domain
  ['/payments', './payment.routes'],
  ['/payment-methods', './paymentMethods.routes'],
  ['/payments/raast', './raastPayment.routes'],
  ['/solana-usdc', './solanaUsdc.routes'],
  ['/fiat', './fiatPayment.routes'],
  ['/square', './square.routes'],
  ['/square-checkout', './squareCheckout.routes'],
  ['/invoices', './invoice.routes'],
  ['/billing', './billing.routes'],
  ['/subscriptions', './billing.routes'],
  ['/reconciliation', './reconciliation.routes'],
  ['/checkout', './checkout.routes'],
  ['/fees', './fees.routes'],
  ['/payouts', './payout.routes'],
  ['/payout-verification', './payout-verification.routes'],
  ['/offramp', './offramp.routes'],
  ['/offramp/webhook', './offramp-webhook.routes'],

  // 6. Coordinator & Dispatch Domain
  ['/coordinator', './serviceCoordinator.routes'],

  // 7. Trust & Verification Domain
  ['/trust', './trust.routes'],
  ['/agent-passport', './agentPassport.routes'],
  ['/trust-passport', './trustPassport.routes'],
  ['/trust-profile', './trustProfile.routes'],
  ['/passport', './passport.routes'],
  ['/verification', './verification-review.routes'],

  // 8. Integrations & Platform
  ['/telegram', './telegram.routes'],
  // Shared inbox / email + calendar ingest. Provider-agnostic: inbound events
  // are signed with CHANNEL_INGEST_SECRET.
  ['/channels', './channels.routes'],
  ['/whatsapp', './whatsapp.routes'],
  ['/webhooks', './webhook.routes'],
  ['/notifications', './notifications.routes'],
  ['/settings', './settings.routes'],
  ['/ai', './ai.routes'],

  // 8b. Contact OS CRM
  ['/crm', './crm.routes'],
  // Next-step / unified timeline / object actions (draft slice)
  // Guided metadata builder: custom objects, fields, records and the game layer.
  ['/crm/builder', './crmBuilder.routes'],
  ['/crm/taxonomy', './crmTaxonomy.routes'],
  // Generated metadata API: custom objects become REST resources at runtime.
  ['/meta', './meta.routes'],
  // Team and API-key pages previously called endpoints that were never mounted.
  ['/team', './team.routes'],
  ['/api-keys', './apiKeys.routes'],
  // Deleted in the 4e5b9e39 purge while the client still called all six
  // endpoints, so the CRM analytics page had been rendering six 404s.
  ['/reports', './reports.routes'],
  // The whole SMS feature was deleted in the 4e5b9e39 purge while the client
  // still called /api/v1/sms/*. Restored, with its models and a tier gate.
  ['/sms', './sms.routes'],
  // Removed in the 4e5b9e39 purge along with job.service.ts; the assignee
  // endpoint was left behind as a stub reading "employees are not available
  // in this deployment".
  ['/jobs', './job.routes'],
  ['/outreach', './outreach.routes'],
  // Simulator + public landing stats. Both route files existed but were never
  // mounted, so the landing page, module switcher and invoice share links had
  // been calling 404s. Restored and wired.
  ['/simulator', './simulator.routes'],
  // Mounted at the full path, not at '/public': the router inside defines
  // `GET /`, so mounting it at '/public' would only ever serve '/public'.
  ['/public/stats', './publicStats.routes'],

  // 9. Internal support admin (token-protected user management)
  ['/admin/support', './adminSupport.routes'],

  // 10. AI agent surface: REST tools, x402 Solana USDC micropayments + machine-readable manifest
  ['/agents/x402', './x402Agent.routes'],
  ['/agents', './agent.routes'],
  ['/pabandi', './agent.routes'],

  ['/salon', './salon.routes'],
  ['/salon-claim', './salonClaim.routes'],
  ['/workspace', './workspace.routes'],

  // 11. Agentic Auto Repair vertical (NHTSA VIN decoder + RepairOrders + Trust Guardrails)
  ['/vehicles', './vehicles.routes'],
  ['/auto-repair', './autoRepair.routes'],

  // 12. Headless Verified Supply Registry (x402 metered external agent API)
  ['/supply', './supply.routes'],
];

// Static mount: avoids the lazy-loader ESM/CJS interop that returned 503/500.
apiRouter.use('/crm/next', crmNextRoutes);

for (const [subPath, target] of domainRoutes) {
  lazyRoute(apiRouter, subPath, target);
}

export default apiRouter;
