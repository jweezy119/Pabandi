import { Router } from 'express';
import { SettingsService } from '../services/settings.service';
import { apiKeyAuth, requireApiKeyScopes, ApiKeyRequest } from '../middleware/apiKey.middleware';

const router = Router();

/**
 * Webhook management. Every route is API-key authenticated — previously these
 * were unauthenticated and accepted a caller-supplied businessId, which let
 * anyone read or delete another tenant's delivery configuration.
 *
 * Scope rule: when the key belongs to a business, its own businessId always
 * wins and a body-supplied id is rejected. Agent keys (businessId = null) must
 * pass their own businessId explicitly.
 */
function resolveBusinessId(req: ApiKeyRequest): { businessId?: string; error?: string } {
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

router.get('/', apiKeyAuth, requireApiKeyScopes('webhooks_read', 'webhooks_write'), async (req: ApiKeyRequest, res) => {
  try {
    const { businessId, error } = resolveBusinessId(req);
    if (error) return res.status(400).json({ error });
    const data = await SettingsService.getWebhooks(businessId!);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', apiKeyAuth, requireApiKeyScopes('webhooks_write'), async (req: ApiKeyRequest, res) => {
  try {
    const { businessId, error } = resolveBusinessId(req);
    if (error) return res.status(400).json({ error });
    if (!req.body?.url && !req.body?.targetUrl) {
      return res.status(400).json({
        error: 'url is required',
        example: { businessId: '...', url: 'https://your-agent.com/webhook', events: ['booking.created'] },
      });
    }
    // Map the agent-facing shape (url/events) onto the stored columns. Previously
    // these were passed through raw, so every agent webhook was created with an
    // undefined targetUrl and silently never delivered.
    const data = await SettingsService.createWebhook(businessId!, {
      targetUrl: req.body.url ?? req.body.targetUrl,
      subscribedEvents: req.body.events ?? req.body.subscribedEvents ?? [],
    });
    res.status(201).json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', apiKeyAuth, requireApiKeyScopes('webhooks_write'), async (req: ApiKeyRequest, res) => {
  try {
    if (req.apiClient?.businessId) {
      const rows = await SettingsService.getWebhooks(req.apiClient.businessId);
      if (!rows.some((w: any) => w?.id === req.params.id)) {
        return res.status(404).json({ error: 'Webhook not found for this business' });
      }
    } else if (!req.apiClient?.scopes?.includes('*')) {
      // Otherwise an agent key with no business could delete any tenant's
      // webhook by guessing its id.
      return res.status(403).json({ error: 'API key is not permitted to delete this webhook' });
    }
    const data = await SettingsService.deleteWebhook(req.params.id);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
