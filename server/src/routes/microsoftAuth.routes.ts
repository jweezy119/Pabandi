import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../utils/database';
import { withActiveBusiness } from '../services/identity.service';
import { logger } from '../utils/logger';
import { getActiveBusinessId } from '../services/identity.service';
import { resolveFrontendOrigin } from '../utils/oauthRedirect';
import { safeReturnPath } from '../utils/url';

/**
 * Microsoft Entra ID (OAuth2 / OIDC) sign-in.
 *
 * Deliberately independent of Google, Privy and the Gmail/Calendar connector:
 * those serve different purposes and none of them are required here. Uses the
 * authorization-code flow with PKCE and a signed, expiring state, verifies the
 * id_token signature against Microsoft's published JWKS, then issues the same
 * JWT/refresh pair as every other sign-in route.
 */

const router = Router();

const API_URL = process.env.API_URL || process.env.PUBLIC_API_URL || 'https://api.pabandi.com';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';

// Read at call time, not at module load: env can be set by tests and the
// deployment injects secrets after this module is imported.
const tenant = () => process.env.MICROSOFT_TENANT_ID || 'common';
const clientId = () => process.env.MICROSOFT_CLIENT_ID || '';
const clientSecret = () => process.env.MICROSOFT_CLIENT_SECRET || '';
const jwtSecret = () => process.env.JWT_SECRET;
const jwtRefreshSecret = () => process.env.JWT_REFRESH_SECRET || jwtSecret();
const redirectUri = () =>
  process.env.MICROSOFT_OAUTH_REDIRECT_URI ||
  `${API_URL}/api/v1/auth/social/microsoft/callback`;
const authority = () => `https://login.microsoftonline.com/${encodeURIComponent(tenant())}`;
const authorizeUrl = () => `${authority()}/oauth2/v2.0/authorize`;
const tokenUrl = () => `${authority()}/oauth2/v2.0/token`;
const jwksUrl = () => `${authority()}/discovery/v2.0/keys`;

const STATE_TTL_MS = 10 * 60 * 1000;
const MULTI_TENANT = new Set(['common', 'organizations', 'consumers']);

interface MicrosoftState {
  origin?: string;
  returnTo?: string;
  role?: string;
  nonce: string;
  verifier: string;
  exp: number;
}

interface IdTokenClaims {
  aud?: string;
  iss?: string;
  tid?: string;
  oid?: string;
  sub?: string;
  email?: string;
  preferred_username?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  email_verified?: boolean;
  nonce?: string;
  exp?: number;
  iat?: number;
  [key: string]: unknown;
}

function configured(): boolean {
  return Boolean(clientId() && clientSecret() && jwtSecret());
}

/** HMAC-signed, expiring state — the GitHub flow's unsigned base64 state is not
 *  good enough for an OIDC callback, which is a cross-site GET. */
export function signState(payload: Omit<MicrosoftState, 'exp'>): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + STATE_TTL_MS }),
  ).toString('base64url');
  const secret = process.env.JWT_SECRET || process.env.CHANNEL_INGEST_SECRET || '';
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function readState(raw: unknown): MicrosoftState {
  if (typeof raw !== 'string') throw new Error('Invalid OAuth state');
  const [body, signature] = raw.split('.');
  if (!body || !signature) throw new Error('Invalid OAuth state');
  const secret = process.env.JWT_SECRET || process.env.CHANNEL_INGEST_SECRET || '';
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('Invalid OAuth state signature');
  }
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as MicrosoftState;
  if (!payload.nonce || !payload.verifier || !payload.exp || payload.exp < Date.now()) {
    throw new Error('Expired OAuth state');
  }
  return payload;
}

/** Microsoft rotates signing keys; cache briefly but always allow a fresh fetch
 *  when a kid is unknown. Never cache private material — JWKS is public. */
let jwksCache: { at: number; keys: any[] } | null = null;
async function signingKey(kid: string): Promise<crypto.KeyObject> {
  const load = async () => {
    const response = await fetch(jwksUrl(), { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`Microsoft JWKS unavailable (${response.status})`);
    const doc: any = await response.json();
    if (!Array.isArray(doc?.keys)) throw new Error('Microsoft JWKS has no keys');
    jwksCache = { at: Date.now(), keys: doc.keys };
    return doc.keys as any[];
  };
  let keys = jwksCache && Date.now() - jwksCache.at < 60 * 60 * 1000 ? jwksCache.keys : await load();
  let jwk = keys.find((key: any) => key.kid === kid);
  if (!jwk) {
    keys = await load();
    jwk = keys.find((key: any) => key.kid === kid);
  }
  if (!jwk || jwk.kty !== 'RSA' || jwk.use !== 'sig') {
    throw new Error('No matching Microsoft signing key');
  }
  return crypto.createPublicKey({ key: jwk as any, format: 'jwk' });
}

export async function verifyIdToken(idToken: string, nonce: string): Promise<IdTokenClaims> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Malformed id_token');
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported id_token algorithm');

  const key = await signingKey(header.kid);
  const valid = crypto.verify(
    'sha256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    key,
    Buffer.from(parts[2], 'base64url'),
  );
  if (!valid) throw new Error('Invalid id_token signature');

  const claims: IdTokenClaims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (claims.aud !== clientId()) throw new Error('id_token audience does not match this app');
  if (claims.nonce !== nonce) throw new Error('id_token nonce does not match the OAuth state');
  if (!claims.exp || claims.exp * 1000 <= Date.now()) throw new Error('id_token has expired');
  if (claims.iat && claims.iat * 1000 > Date.now() + 5 * 60 * 1000) {
    throw new Error('id_token was issued in the future');
  }

  const tid = claims.tid ? String(claims.tid) : '';
  if (!MULTI_TENANT.has(tenant()) && tid.toLowerCase() !== tenant().toLowerCase()) {
    throw new Error('id_token tenant does not match the configured tenant');
  }
  const issuer = String(claims.iss || '');
  const allowedIssuers = tid
    ? [`https://login.microsoftonline.com/${tid}/v2.0`, `https://sts.windows.net/${tid}/`]
    : [];
  if (allowedIssuers.length && !allowedIssuers.includes(issuer)) {
    throw new Error('id_token issuer is not a Microsoft tenant authority');
  }
  return claims;
}

export function providerIdFor(claims: IdTokenClaims): string {
  const objectId = claims.oid || claims.sub;
  if (!claims.tid || !objectId) throw new Error('id_token has no tenant/object id');
  return `${claims.tid}:${objectId}`;
}

export function emailFrom(claims: IdTokenClaims): string {
  const email = claims.email || claims.preferred_username;
  if (!email || typeof email !== 'string' || !email.includes('@')) {
    throw new Error('Microsoft account returned no usable email address');
  }
  return email.trim().toLowerCase();
}

/**
 * Only auto-link an existing account by email when the identity is trustworthy:
 * either the provider asserts email_verified, or the tenant is pinned by the
 * operator (a managed directory is authoritative for its own members).
 */
export function emailIsTrusted(claims: IdTokenClaims): boolean {
  if (claims.email_verified === true) return true;
  return !MULTI_TENANT.has(tenant()) && Boolean(claims.tid && claims.email);
}

async function resolveUser(
  providerId: string,
  email: string,
  claims: IdTokenClaims,
  trustedEmail: boolean,
) {
  const byProvider = await prisma.user.findFirst({
    where: { microsoftId: providerId },
    include: { businesses: true },
  });
  if (byProvider) return withActiveBusiness(byProvider);

  const byEmail = await prisma.user.findUnique({ where: { email }, include: { businesses: true } });
  if (byEmail) {
    if (!trustedEmail) {
      throw new Error(
        'An account with this email already exists. Sign in with your existing method first, then link Microsoft from settings.',
      );
    }
    const updated = await prisma.user.update({
      where: { id: byEmail.id },
      data: { microsoftId: providerId },
      include: { businesses: true },
    });
    return withActiveBusiness(updated);
  }

  const displayName = String(claims.name || `${claims.given_name || ''} ${claims.family_name || ''}`.trim() || email.split('@')[0]);
  const [givenName, ...rest] = displayName.split(/\s+/);
  const created = await prisma.user.create({
    data: {
      email,
      microsoftId: providerId,
      passwordHash: crypto.randomBytes(32).toString('hex'),
      firstName: givenName?.slice(0, 80) || 'Member',
      lastName: (rest.join(' ') || 'Member').slice(0, 80),
      isEmailVerified: trustedEmail,
      trustScore: 70.0,
      profilePictureUrl: null,
    },
    include: { businesses: true },
  });
  return withActiveBusiness(created);
}

function redirectToLogin(origin: string, message: string) {
  return `${origin}/login?error=microsoft&message=${encodeURIComponent(message.slice(0, 200))}`;
}

/** Lets the login screens hide the button when no tenant/app is configured. */
router.get('/microsoft/config', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: { enabled: configured(), provider: 'microsoft', tenantConfigured: Boolean(process.env.MICROSOFT_TENANT_ID) },
  });
});

router.get('/microsoft', (req: Request, res: Response) => {
  if (!configured()) {
    return res.status(503).json({
      success: false,
      message: 'Microsoft OAuth is not configured. Set MICROSOFT_TENANT_ID, MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET.',
    });
  }

  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const nonce = crypto.randomBytes(16).toString('base64url');
  const state = signState({
    origin: typeof req.query.origin === 'string' ? req.query.origin : undefined,
    returnTo: safeReturnPath(typeof req.query.return_to === 'string' ? req.query.return_to : null),
    role: typeof req.query.role === 'string' ? req.query.role : undefined,
    nonce,
    verifier,
  });

  const params = new URLSearchParams({
    client_id: clientId(),
    response_type: 'code',
    redirect_uri: redirectUri(),
    response_mode: 'query',
    scope: 'openid profile email User.Read',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  res.redirect(`${authorizeUrl()}?${params.toString()}`);
});

router.get('/microsoft/callback', async (req: Request, res: Response) => {
  let state: MicrosoftState | null = null;
  const origin = resolveFrontendOrigin(null);
  try {
    if (!configured()) throw new Error('Microsoft OAuth is not configured');
    state = readState(req.query.state);
    const resolvedOrigin = resolveFrontendOrigin(state.origin);
    const returnTo = safeReturnPath(state.returnTo);

    if (req.query.error) {
      throw new Error(String(req.query.error_description || req.query.error));
    }
    if (typeof req.query.code !== 'string') throw new Error('Missing authorization code');

    const tokenResponse = await fetch(tokenUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId(),
        client_secret: clientSecret(),
        code: req.query.code,
        redirect_uri: redirectUri(),
        grant_type: 'authorization_code',
        code_verifier: state.verifier,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!tokenResponse.ok) throw new Error(`Microsoft token exchange failed (${tokenResponse.status})`);
    const tokens: any = await tokenResponse.json();
    if (!tokens?.id_token) throw new Error('Microsoft did not return an id_token');

    const claims = await verifyIdToken(tokens.id_token, state.nonce);
    const providerId = providerIdFor(claims);
    const email = emailFrom(claims);
    const trustedEmail = emailIsTrusted(claims);
    const user = await resolveUser(providerId, email, claims, trustedEmail);

    const tokenClaims = {
      id: user.id,
      email: user.email,
      role: user.role,
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      activeBusinessId: getActiveBusinessId(user),
      mode: user.preferredMode || 'personal',
      profileType: user.profileType || null,
      username: user.username || null,
    };
    const token = jwt.sign(tokenClaims, jwtSecret()!, { expiresIn: JWT_EXPIRES_IN as any });
    const refreshToken = jwt.sign({ id: user.id }, jwtRefreshSecret()!, {
      expiresIn: JWT_REFRESH_EXPIRES_IN as any,
    });

    const params = new URLSearchParams({
      token,
      refreshToken,
      role: String(state.role || user.role || 'customer'),
      returnTo,
    });
    // Tokens in the query are scrubbing by AuthCallbackPage; no-store stops
    // intermediaries from keeping this response.
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(`${resolvedOrigin}/auth/callback?${params.toString()}`);
  } catch (error: any) {
    logger.warn('[Microsoft OAuth] callback failed:', error?.message);
    const originForError = state ? resolveFrontendOrigin(state.origin) : origin;
    return res.redirect(redirectToLogin(originForError, error?.message || 'Microsoft sign-in failed'));
  }
});

export default router;
