import { Router, Request, Response, NextFunction } from 'express';
import { SettingsService } from '../services/settings.service';
import { apiKeyAuth, requireApiKeyScopes, ApiKeyRequest } from '../middleware/apiKey.middleware';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { resolveCrmBusiness } from '../middleware/crmContext.middleware';

const router = Router();

type WebhookRequest = ApiKeyRequest & AuthRequest;

/**
 * Dual auth middleware: API-key callers (x-api-key header) keep strict scope
 * verification via apiKeyAuth + requireApiKeyScopes; browser CRM users with a
 * Bearer JWT authenticate via authenticate + resolveCrmBusiness so the CRM
 * Webhooks Settings page can manage its own business's endpoints.
 */
function webhookAuth(...scopes: string[]) {
  const scopeGuard = requireApiKeyScopes(...scopes);
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.headers['x-api-key']) {
      return apiKeyAuth(req as ApiKeyRequest, res, (err?: any) => {
        if (err) return next(err);
        return scopeGuard(req as ApiKeyRequest, res, next);
      });
    }
    return authenticate(req as AuthRequest, res, (err?: any) => {
      if (err) return next(err);
      return resolveCrmBusiness(req as AuthRequest, res, next);
    });
  };
}

function resolveBusinessId(req: WebhookRequest): { businessId?: string; error?: string } {
  if (req.crm?.businessId) {
    return { businessId: req.crm.businessId };
  }
  const keyBusinessId = req.apiClient?.businessId ?? null;
  const bodyBusinessId =
    typeof req.body?.businessId === 'string' && req.body.businessId.length > 0
      ? req.body.businessId
      : undefined;
  const queryBusinessId =
    typeof req.query?.businessId === 'string' && req.query.businessId.length > 0
      ? (req.query.businessId as string)
      : undefined;

  if (keyBusinessId) {
    if ((bodyBusinessId || queryBusinessId) && bodyBusinessId !== keyBusinessId && queryBusinessId !== keyBusinessId) {
      return { error: 'API key is not permitted to manage webhooks for another businessId' };
    }
    return { businessId: keyBusinessId };
  }

  const requested = bodyBusinessId || queryBusinessId;
  if (!requested) {
    return { error: 'businessId is required for agent API keys' };
  }
  // A key with no owning business may not pick an arbitrary tenant. Only the
  // admin-only '*' scope (restricted to ADMIN by createAgentKey) may do that.
  if (!req.apiClient?.scopes?.includes('*')) {
    return { error: 'API key is not permitted to manage webhooks for another business' };
  }
  return { businessId: requested };
}

router.get('/', webhookAuth('webhooks_read', 'webhooks_write'), async (req: WebhookRequest, res) => {
  try {
    const { businessId, error } = resolveBusinessId(req);
    if (error) return res.status(400).json({ error });
    const data = await SettingsService.getWebhooks(businessId!);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', webhookAuth('webhooks_write'), async (req: WebhookRequest, res) => {
  try {
    const { businessId, error } = resolveBusinessId(req);
    if (error) return res.status(400).json({ error });
    const payload = req.body?.data ?? req.body ?? {};
    const targetUrl = payload.url ?? payload.targetUrl ?? req.body?.url ?? req.body?.targetUrl;
    if (!targetUrl) {
      return res.status(400).json({
        error: 'url is required',
        example: { businessId: '...', url: 'https://your-agent.com/webhook', events: ['booking.created'] },
      });
    }
    const data = await SettingsService.createWebhook(businessId!, {
      targetUrl,
      subscribedEvents: payload.events ?? payload.subscribedEvents ?? req.body?.events ?? req.body?.subscribedEvents ?? [],
    });
    res.status(201).json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', webhookAuth('webhooks_write'), async (req: WebhookRequest, res) => {
  try {
    const scopedBusinessId = req.crm?.businessId ?? req.apiClient?.businessId ?? null;
    if (scopedBusinessId) {
      const rows = await SettingsService.getWebhooks(scopedBusinessId);
      if (!rows.some((w: any) => w?.id === req.params.id)) {
        return res.status(404).json({ error: 'Webhook not found for this business' });
      }
    } else if (!req.apiClient?.scopes?.includes('*')) {
      return res.status(403).json({ error: 'API key is not permitted to delete this webhook' });
    }
    const data = await SettingsService.deleteWebhook(req.params.id);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
