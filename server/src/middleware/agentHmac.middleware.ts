import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { prisma } from '../utils/database';
import { CustomError } from './errorHandler';
import { logger } from '../utils/logger';
import { getRedis } from '../lib/redis';

interface AgentUser {
  id: string;
  email: string;
  role: string;
  agentKeyId?: string;
  agentId?: string;
  scopes?: string[];
  spendLimitUsd?: number | null;
  spendUsedUsd?: number;
}

interface SignedRequest extends Request {
  user?: AgentUser;
  hmacVerified?: boolean;
}

/**
 * Signatures are timestamp-bounded (5-minute window) and deduplicated by their
 * canonical expected signature in a TTL-expiring Map (evicting expired entries
 * rather than clearing the entire cache).
 */
const REPLAY_TTL_MS = 360_000; // 6 minutes (> 5 min skew window)
const REPLAY_TTL_SECONDS = Math.ceil(REPLAY_TTL_MS / 1000);
const seenSignatures = new Map<string, number>();
const MAX_SEEN = 10000;

/**
 * Mark a signature as used, returning false if it was already seen.
 *
 * Redis is the shared guard: with two Fly machines (or any horizontally scaled
 * deployment) a per-process Map lets the same signed request be replayed once
 * per instance. The Map stays as a fallback for when Redis is unconfigured or
 * unreachable, because losing replay protection entirely is worse than the
 * single-instance gap it leaves.
 */
async function markSeen(key: string): Promise<boolean> {
  const redis = await getRedis();
  if (redis) {
    try {
      const result = await redis.set(
        `agent:hmac:seen:${key}`,
        '1',
        'EX',
        REPLAY_TTL_SECONDS,
        'NX',
      );
      return result === 'OK';
    } catch {
      // Fall through to the in-memory guard rather than failing the request.
    }
  }

  const now = Date.now();
  const existing = seenSignatures.get(key);
  if (existing && existing > now) return false;
  if (seenSignatures.size >= MAX_SEEN) {
    for (const [k, exp] of seenSignatures) {
      if (exp <= now) seenSignatures.delete(k);
    }
    if (seenSignatures.size >= MAX_SEEN) {
      const oldestKey = seenSignatures.keys().next().value;
      if (oldestKey) seenSignatures.delete(oldestKey);
    }
  }
  seenSignatures.set(key, now + REPLAY_TTL_MS);
  return true;
}

const REQUIRED_HEADERS = [
  'x-pabandi-timestamp',
  'x-pabandi-signature',
  'x-pabandi-signed-headers',
];

function parseSignedHeaders(header: string): string[] {
  return header.split(';').map(h => h.trim().toLowerCase());
}

function buildCanonicalRequest(req: Request, signedHeaders: string[]): string {
  const method = req.method.toUpperCase();
  const rawUrl = req.originalUrl || req.url;
  const path = rawUrl.split('?')[0];

  const headerParts = signedHeaders.map(h => {
    const value = req.headers[h];
    return `${h}:${Array.isArray(value) ? value.join(',') : value || ''}`;
  });

  const queryString = Object.entries(req.query)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.map(String).sort().join(',') : String(v ?? '')}`)
    .join('&');

  const rawBody: Buffer | undefined = Buffer.isBuffer((req as any).rawBody)
    ? (req as any).rawBody
    : Buffer.isBuffer(req.body)
      ? req.body
      : undefined;
  const bodyPayload = rawBody ?? Buffer.from(JSON.stringify(req.body || {}), 'utf8');
  const bodyHash = crypto.createHash('sha256').update(bodyPayload).digest('hex');

  return [
    method,
    path,
    queryString,
    headerParts.join('\n'),
    '',
    signedHeaders.join(';'),
    bodyHash,
  ].join('\n');
}

export const verifyAgentHmac = async (
  req: SignedRequest,
  res: Response,
  next: NextFunction
) => {
  const agentKeyId = req.user?.agentKeyId;
  if (!agentKeyId) {
    return next();
  }

  const missingHeaders = REQUIRED_HEADERS.filter(h => !req.headers[h]);
  if (missingHeaders.length > 0) {
    logger.warn(`[AgentHmac] Missing headers from agent ${agentKeyId}: ${missingHeaders.join(', ')}`);
    return next(new CustomError(`Missing required headers: ${missingHeaders.join(', ')}`, 401));
  }

  const timestamp = req.headers['x-pabandi-timestamp'] as string;
  const now = Math.floor(Date.now() / 1000);
  const requestTime = parseInt(timestamp, 10);
  
  if (isNaN(requestTime) || Math.abs(now - requestTime) > 300) {
    logger.warn(`[AgentHmac] Invalid or stale timestamp from agent ${agentKeyId}: ${timestamp}`);
    return next(new CustomError('Invalid or expired timestamp (max 5 min skew)', 401));
  }

  const providedSignature = req.headers['x-pabandi-signature'] as string;
  const signedHeadersHeader = req.headers['x-pabandi-signed-headers'] as string;
  const signedHeaders = parseSignedHeaders(signedHeadersHeader);

  if (!signedHeaders.includes('x-pabandi-timestamp')) {
    logger.warn(`[AgentHmac] x-pabandi-timestamp not in signed headers for agent ${agentKeyId}`);
    return next(new CustomError('x-pabandi-timestamp must be included in x-pabandi-signed-headers', 401));
  }

  const key = await prisma.agentApiKey.findUnique({
    where: { id: agentKeyId },
    select: { hmacSecret: true, ownerUserId: true },
  });

  if (!key) {
    return next(new CustomError('Agent key not found', 401));
  }
  if (!key.hmacSecret) {
    return next(new CustomError('Agent key must be rotated to enable HMAC signing', 401));
  }

  const canonicalRequest = buildCanonicalRequest(req, signedHeaders);
  const expectedSignature = crypto
    .createHmac('sha256', key.hmacSecret)
    .update(canonicalRequest)
    .digest('hex');

  // Require canonical lowercase 64-hex SHA-256 digest before timingSafeEqual.
  if (!/^[0-9a-f]{64}$/.test(providedSignature)) {
    logger.warn(`[AgentHmac] Malformed signature format from agent ${agentKeyId} (ip: ${req.ip})`);
    return next(new CustomError('Invalid request signature', 401));
  }
  const provided = Buffer.from(providedSignature, 'hex');
  const expected = Buffer.from(expectedSignature, 'hex');
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    logger.warn(`[AgentHmac] Invalid signature from agent ${agentKeyId} (ip: ${req.ip})`);
    return next(new CustomError('Invalid request signature', 401));
  }

  if (!(await markSeen(`${agentKeyId}:${expectedSignature}`))) {
    logger.warn(`[AgentHmac] Replayed signature from agent ${agentKeyId}`);
    return next(new CustomError('Request signature has already been used', 401));
  }

  req.hmacVerified = true;
  next();
};

export const optionalAgentHmac = async (
  req: SignedRequest,
  res: Response,
  next: NextFunction
) => {
  const agentKeyId = req.user?.agentKeyId;
  if (!agentKeyId || !REQUIRED_HEADERS.every(h => req.headers[h])) {
    return next();
  }
  return verifyAgentHmac(req, res, next);
};