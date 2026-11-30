import { Router, Request, Response } from 'express';
import { createHash } from 'crypto';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { optionalAuthenticate, AuthRequest } from '../middleware/auth.middleware';
import { apiLimiter } from '../middleware/rateLimit.middleware';

const router = Router();

/**
 * Privacy-safe product funnel ingest.
 *
 * Only an allowlisted event name and primitive properties are accepted. No
 * email, phone, name, form values or request bodies are stored. The user id is
 * hashed so the table cannot be joined into a person without the signing key.
 */
const EVENT_NAMES = new Set([
  'signup_started',
  'signup_code_sent',
  'account_created',
  'onboarding_started',
  'onboarding_completed',
  'first_booking_started',
  'first_booking_created',
  'deposit_checkout_opened',
  'deposit_paid',
  'booking_error',
]);

const FORBIDDEN_KEYS = /^(email|phone|name|address|password|token|authorization|body|query)$/i;

export function cleanProperties(input: unknown): Record<string, string | number | boolean> | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== 'object' || Array.isArray(input)) return null;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.test(key) || key.length > 40) continue;
    if (typeof value === 'string') out[key] = value.slice(0, 120);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value;
  }
  return Object.keys(out).length ? out : null;
}

router.post('/events', apiLimiter, optionalAuthenticate, async (req: AuthRequest, res: Response) => {
  const body = req.body || {};
  const name = String(body.name || '');
  const sessionId = String(body.sessionId || '');

  if (!EVENT_NAMES.has(name) || !sessionId || sessionId.length > 80) {
    return res.status(400).json({ success: false, error: 'Invalid event' });
  }

  const properties = cleanProperties(body.properties);
  const userId = req.user?.id
    ? createHash('sha256').update(req.user.id).digest('hex').slice(0, 32)
    : null;

  try {
    await prisma.productEvent.create({
      data: { name, sessionId, userId, properties: properties as any },
    });
  } catch (error: any) {
    // Telemetry must never break the customer journey.
    logger.warn(`[Analytics] event write failed: ${error?.message}`);
  }
  res.status(202).json({ success: true });
});

export default router;
