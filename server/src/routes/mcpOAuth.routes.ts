import { Router, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { SITE_URL, AGENT_MCP_ORIGIN } from '../mcp/agentEndpoint';
import {
  MCP_OAUTH_SCOPE_PRESETS,
  createAuthorizationCode,
  exchangeCodeForTokens,
  getAuthorizationServerMetadata,
  getOAuthClient,
  getOpenIdConfigurationMetadata,
  getProtectedResourceMetadata,
  refreshAccessToken,
  registerDynamicClient,
  resolveOAuthAccessToken,
  revokeOAuthToken,
} from '../services/mcpOAuth.service';

const router = Router();

const oauthRegisterLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

const oauthTokenLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

function resolveOriginHeader(req: Request): string | undefined {
  const forwardedOrigin = req.header('x-pabandi-mcp-origin')?.trim();
  if (forwardedOrigin && /^https?:\/\//i.test(forwardedOrigin)) {
    return forwardedOrigin.replace(/\/+$/, '');
  }
  return undefined;
}

// RFC 9728 Protected Resource Metadata (root and /mcp resource path)
router.get('/.well-known/oauth-protected-resource', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(getProtectedResourceMetadata(resolveOriginHeader(req)));
});

router.get('/.well-known/oauth-protected-resource/mcp', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(getProtectedResourceMetadata(resolveOriginHeader(req)));
});

// RFC 8414 Authorization Server Metadata
router.get('/.well-known/oauth-authorization-server', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(getAuthorizationServerMetadata(resolveOriginHeader(req)));
});

// OpenID Connect Discovery 1.0 (required by ChatGPT Business/Enterprise & OIDC MCP clients)
router.get('/.well-known/openid-configuration', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(getOpenIdConfigurationMetadata(resolveOriginHeader(req)));
});

// RFC 7591 Dynamic Client Registration
router.post('/oauth/register', oauthRegisterLimiter, async (req: Request, res: Response) => {
  try {
    const registration = await registerDynamicClient(req.body || {});
    res.status(201).json(registration);
  } catch (error: any) {
    res.status(400).json({
      error: 'invalid_client_metadata',
      error_description: error?.message || 'Client registration failed',
    });
  }
});

// OAuth 2.1 Authorization Endpoint — redirects browser to Pabandi React consent UI
router.get('/oauth/authorize', async (req: Request, res: Response) => {
  const clientId = String(req.query.client_id || '');
  const redirectUri = String(req.query.redirect_uri || '');
  const responseType = String(req.query.response_type || 'code');
  const codeChallenge = String(req.query.code_challenge || '');
  const codeChallengeMethod = String(req.query.code_challenge_method || 'S256');
  const state = String(req.query.state || '');
  const scope = String(req.query.scope || '');
  const resource = String(req.query.resource || '');

  if (responseType !== 'code') {
    return res.status(400).json({ error: 'unsupported_response_type', error_description: 'Only response_type=code is supported' });
  }
  const client = await getOAuthClient(clientId);
  if (!client || !client.redirectUris.includes(redirectUri)) {
    return res.status(400).json({ error: 'invalid_request', error_description: 'Unknown client_id or unregistered redirect_uri' });
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: codeChallengeMethod,
    ...(state ? { state } : {}),
    ...(scope ? { scope } : {}),
    ...(resource ? { resource } : {}),
  });

  return res.redirect(302, `${SITE_URL}/oauth/consent?${params.toString()}`);
});

// Public client info for the React consent UI
router.get('/oauth/client-info', async (req: Request, res: Response) => {
  const clientId = String(req.query.client_id || '');
  const client = await getOAuthClient(clientId);
  if (!client) {
    return res.status(404).json({ success: false, error: 'OAuth client not found' });
  }
  return res.json({
    success: true,
    data: {
      clientId: client.clientId,
      clientName: client.clientName,
      presets: MCP_OAUTH_SCOPE_PRESETS,
    },
  });
});

// User approval endpoint (called by React /oauth/consent with Pabandi user JWT)
router.post('/oauth/approve', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body || {};
    const { code, scopes, clientName } = await createAuthorizationCode(req.user!.id, {
      clientId: String(body.clientId || body.client_id || ''),
      redirectUri: String(body.redirectUri || body.redirect_uri || ''),
      codeChallenge: String(body.codeChallenge || body.code_challenge || ''),
      codeChallengeMethod: String(body.codeChallengeMethod || body.code_challenge_method || 'S256'),
      scopes: Array.isArray(body.scopes) ? body.scopes : undefined,
      presetId: body.presetId ? String(body.presetId) : undefined,
      spendLimitUsd: body.spendLimitUsd !== undefined && body.spendLimitUsd !== '' ? Number(body.spendLimitUsd) : null,
      resource: body.resource ? String(body.resource) : undefined,
    });

    const redirectUrl = new URL(String(body.redirectUri || body.redirect_uri));
    redirectUrl.searchParams.set('code', code);
    redirectUrl.searchParams.set('iss', (resolveOriginHeader(req) || AGENT_MCP_ORIGIN).replace(/\/+$/, ''));
    if (body.state) redirectUrl.searchParams.set('state', String(body.state));

    return res.json({
      success: true,
      data: {
        redirectUrl: redirectUrl.toString(),
        scopes,
        clientName,
      },
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not approve OAuth request',
    });
  }
});

function extractBasicClientCredentials(req: Request): { clientId?: string; clientSecret?: string } {
  const auth = req.header('authorization');
  if (!auth || !/^basic\s+/i.test(auth)) return {};
  try {
    const decoded = Buffer.from(auth.replace(/^basic\s+/i, '').trim(), 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return {};
    return {
      clientId: decodeURIComponent(decoded.slice(0, idx)),
      clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
    };
  } catch {
    return {};
  }
}

// OAuth 2.1 Token Endpoint (authorization_code & refresh_token; supports none, client_secret_post, client_secret_basic)
router.post('/oauth/token', oauthTokenLimiter, async (req: Request, res: Response) => {
  const body = req.body || {};
  const basic = extractBasicClientCredentials(req);
  const clientId = String(body.client_id || basic.clientId || '');
  const clientSecret = body.client_secret ? String(body.client_secret) : basic.clientSecret;
  const grantType = String(body.grant_type || '');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');

  try {
    if (grantType === 'authorization_code') {
      const tokens = await exchangeCodeForTokens({
        code: String(body.code || ''),
        clientId,
        clientSecret,
        redirectUri: String(body.redirect_uri || ''),
        codeVerifier: body.code_verifier ? String(body.code_verifier) : undefined,
      });
      return res.json(tokens);
    }

    if (grantType === 'refresh_token') {
      const tokens = await refreshAccessToken({
        refreshToken: String(body.refresh_token || ''),
        clientId: clientId || undefined,
      });
      return res.json(tokens);
    }

    return res.status(400).json({
      error: 'unsupported_grant_type',
      error_description: 'Supported grant_types: authorization_code, refresh_token',
    });
  } catch (error: any) {
    return res.status(400).json({
      error: 'invalid_grant',
      error_description: error?.message || 'Token exchange failed',
    });
  }
});

// OIDC UserInfo Endpoint (used by ChatGPT Enterprise workspace checks & OIDC assistants)
const handleUserInfo = async (req: Request, res: Response) => {
  const authHeader = req.header('authorization') || '';
  const rawToken = /^bearer\s+/i.test(authHeader) ? authHeader.replace(/^bearer\s+/i, '').trim() : '';
  const user = rawToken ? await resolveOAuthAccessToken(rawToken) : null;
  if (!user) {
    res.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
    return res.status(401).json({ error: 'invalid_token', error_description: 'Valid OAuth access token required' });
  }
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email;
  return res.json({
    sub: user.id,
    email: user.email,
    email_verified: true,
    name: fullName,
    business_id: user.businessId ?? null,
  });
};

router.get('/oauth/userinfo', oauthTokenLimiter, handleUserInfo);
router.post('/oauth/userinfo', oauthTokenLimiter, handleUserInfo);

// RFC 7009 Token Revocation
router.post('/oauth/revoke', oauthTokenLimiter, async (req: Request, res: Response) => {
  try {
    const rawToken = String(req.body?.token || '');
    await revokeOAuthToken(rawToken);
    return res.status(200).json({ revoked: true });
  } catch {
    return res.status(200).json({ revoked: false });
  }
});

export default router;
