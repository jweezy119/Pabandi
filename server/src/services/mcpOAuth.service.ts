import crypto from 'crypto';
import { prisma } from '../utils/database';
import { createAgentKey, revokeAgentKey } from './agentKeys.service';
import { AGENT_MCP_ORIGIN, AGENT_MCP_URL, SITE_URL } from '../mcp/agentEndpoint';
import { logger } from '../utils/logger';

export const OAUTH_TOKEN_PREFIX = 'pab_oauth_';
export const OAUTH_REFRESH_PREFIX = 'pab_rt_';

const AUTH_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const ACCESS_TOKEN_TTL_SEC = 3600; // 1 hour

export const MCP_OAUTH_AGENT_SCOPES = [
  'directory',
  'trust',
  'proof',
  'identity',
  'crm_read',
  'crm_write',
  'reports',
  'audit',
  'booking',
  'payout',
] as const;

export const MCP_OAUTH_OIDC_SCOPES = ['openid', 'email', 'profile'] as const;

export const MCP_OAUTH_SUPPORTED_SCOPES = [
  ...MCP_OAUTH_OIDC_SCOPES,
  ...MCP_OAUTH_AGENT_SCOPES,
] as const;

export const MCP_OAUTH_SCOPE_PRESETS: Record<string, { label: string; scopes: string[]; description: string }> = {
  read_only: {
    label: 'Read-Only CRM & Trust',
    description: 'Read Contact OS clients, deals, tasks, custom objects, reports, and Trust OS profiles.',
    scopes: ['directory', 'trust', 'proof', 'identity', 'crm_read', 'reports', 'audit'],
  },
  crm_trust_assistant: {
    label: 'CRM & Trust Assistant (Recommended)',
    description: 'Build and operate your Contact OS CRM, create quotes/invoices/jobs, verify Trust OS passports, and participate in Sulha disputes (no raw money movement).',
    scopes: ['directory', 'trust', 'proof', 'identity', 'crm_read', 'crm_write', 'reports', 'audit'],
  },
  full_assistant: {
    label: 'Full Assistant with Spend Cap',
    description: 'All Contact OS CRM, Trust OS, booking, and audit scopes with an explicit USD spend cap.',
    scopes: ['directory', 'trust', 'proof', 'identity', 'crm_read', 'crm_write', 'reports', 'audit', 'booking'],
  },
};

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function base64UrlSha256(verifier: string): string {
  return crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isValidRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getProtectedResourceMetadata(originOverride?: string) {
  const origin = (originOverride || AGENT_MCP_ORIGIN).replace(/\/+$/, '');
  const resource = originOverride ? `${origin}/mcp` : AGENT_MCP_URL;
  return {
    resource,
    authorization_servers: [origin],
    scopes_supported: [...MCP_OAUTH_SUPPORTED_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'Pabandi Contact OS & Trust OS MCP',
    resource_documentation: `${SITE_URL}/llms.txt`,
  };
}

export function getAuthorizationServerMetadata(originOverride?: string) {
  const origin = (originOverride || AGENT_MCP_ORIGIN).replace(/\/+$/, '');
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    userinfo_endpoint: `${origin}/oauth/userinfo`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    jwks_uri: `${origin}/.well-known/jwks.json`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: [...MCP_OAUTH_SUPPORTED_SCOPES],
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${SITE_URL}/llms.txt`,
  };
}

export function getOpenIdConfigurationMetadata(originOverride?: string) {
  const base = getAuthorizationServerMetadata(originOverride);
  return {
    ...base,
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    claims_supported: ['sub', 'iss', 'email', 'email_verified', 'name', 'business_id'],
  };
}

export async function registerDynamicClient(input: {
  client_name?: string;
  redirect_uris?: unknown;
  grant_types?: unknown;
  token_endpoint_auth_method?: string;
}) {
  const rawUris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
  const redirectUris = rawUris
    .map((u) => String(u || '').trim())
    .filter((u) => u.length > 0);

  if (redirectUris.length === 0) {
    throw new Error('redirect_uris must be a non-empty array');
  }
  for (const uri of redirectUris) {
    if (!isValidRedirectUri(uri)) {
      throw new Error(`Invalid redirect_uri: ${uri}. Must be https:// or http://localhost`);
    }
  }

  const clientName = String(input.client_name || 'Personal Assistant').trim().slice(0, 120) || 'Personal Assistant';
  const authMethod =
    input.token_endpoint_auth_method === 'client_secret_post' ||
    input.token_endpoint_auth_method === 'client_secret_basic'
      ? input.token_endpoint_auth_method
      : 'none';
  const grantTypes = Array.isArray(input.grant_types) && input.grant_types.length > 0
    ? input.grant_types.map((g) => String(g))
    : ['authorization_code', 'refresh_token'];

  const clientId = `pab_cli_${crypto.randomBytes(16).toString('hex')}`;
  let clientSecret: string | undefined;
  let clientSecretHash: string | null = null;
  if (authMethod !== 'none') {
    clientSecret = `pab_sec_${crypto.randomBytes(24).toString('hex')}`;
    clientSecretHash = sha256Hex(clientSecret);
  }

  const client = await prisma.mcpOAuthClient.create({
    data: {
      clientId,
      clientSecretHash,
      clientName,
      redirectUris,
      grantTypes,
      tokenEndpointAuthMethod: authMethod,
    },
  });

  logger.info(`[McpOAuth] Registered dynamic client ${client.clientId} (${client.clientName})`);

  return {
    client_id: client.clientId,
    ...(clientSecret ? { client_secret: clientSecret } : {}),
    client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
    client_name: client.clientName,
    redirect_uris: client.redirectUris,
    grant_types: client.grantTypes,
    response_types: ['code'],
    token_endpoint_auth_method: client.tokenEndpointAuthMethod,
  };
}

export async function getOAuthClient(clientId: string) {
  if (!clientId) return null;
  return prisma.mcpOAuthClient.findUnique({
    where: { clientId },
    select: {
      clientId: true,
      clientName: true,
      redirectUris: true,
      tokenEndpointAuthMethod: true,
    },
  });
}

export function normalizeScopes(rawScopes?: string[] | string, presetId?: string): string[] {
  const list = Array.isArray(rawScopes)
    ? rawScopes
    : typeof rawScopes === 'string'
      ? rawScopes.split(/[\s,]+/)
      : [];
  const oidcRequested = list
    .map((s) => s.trim())
    .filter((s) => (MCP_OAUTH_OIDC_SCOPES as readonly string[]).includes(s));

  if (presetId && MCP_OAUTH_SCOPE_PRESETS[presetId]) {
    return Array.from(new Set([...oidcRequested, ...MCP_OAUTH_SCOPE_PRESETS[presetId].scopes]));
  }
  const allowed = new Set<string>(MCP_OAUTH_SUPPORTED_SCOPES);
  const filtered = Array.from(new Set(list.map((s) => s.trim()).filter((s) => allowed.has(s))));
  const hasAgentScope = filtered.some((s) => (MCP_OAUTH_AGENT_SCOPES as readonly string[]).includes(s));
  if (!hasAgentScope) {
    return Array.from(new Set([...filtered, ...MCP_OAUTH_SCOPE_PRESETS.crm_trust_assistant.scopes]));
  }
  return filtered;
}

export async function createAuthorizationCode(
  userId: string,
  params: {
    clientId: string;
    redirectUri: string;
    codeChallenge?: string;
    codeChallengeMethod?: string;
    scopes?: string[];
    presetId?: string;
    spendLimitUsd?: number | null;
    resource?: string;
  },
) {
  const client = await prisma.mcpOAuthClient.findUnique({ where: { clientId: params.clientId } });
  if (!client) throw new Error('Unknown OAuth client_id');
  if (!client.redirectUris.includes(params.redirectUri)) {
    throw new Error('redirect_uri does not match registered client');
  }
  const challenge = String(params.codeChallenge || '').trim();
  const isConfidential = client.tokenEndpointAuthMethod !== 'none' && Boolean(client.clientSecretHash);
  if (!isConfidential || challenge.length > 0) {
    const method = (params.codeChallengeMethod || 'S256').toUpperCase();
    if (method !== 'S256') {
      throw new Error('Only PKCE code_challenge_method=S256 is supported');
    }
    if (challenge.length < 32) {
      throw new Error('Valid PKCE code_challenge is required');
    }
  }

  const scopes = normalizeScopes(params.scopes, params.presetId);
  const rawCode = `pab_code_${crypto.randomBytes(24).toString('hex')}`;
  const codeHash = sha256Hex(rawCode);

  await prisma.mcpOAuthCode.create({
    data: {
      codeHash,
      clientId: client.clientId,
      userId,
      redirectUri: params.redirectUri,
      codeChallenge: challenge,
      codeChallengeMethod: challenge ? 'S256' : 'NONE',
      scopes,
      spendLimitUsd:
        params.spendLimitUsd !== undefined && params.spendLimitUsd !== null
          ? Number(params.spendLimitUsd)
          : null,
      resource: params.resource || null,
      expiresAt: new Date(Date.now() + AUTH_CODE_TTL_MS),
    },
  });

  return { code: rawCode, scopes, clientName: client.clientName };
}

export async function exchangeCodeForTokens(params: {
  code: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  codeVerifier?: string;
}) {
  if (!params.code || !params.clientId || !params.redirectUri) {
    throw new Error('code, client_id, and redirect_uri are required');
  }

  const client = await prisma.mcpOAuthClient.findUnique({ where: { clientId: params.clientId } });
  if (!client) throw new Error('Invalid client_id');
  const isConfidential = client.tokenEndpointAuthMethod !== 'none';
  if (isConfidential) {
    if (!params.clientSecret || !client.clientSecretHash) {
      throw new Error('client_secret is required');
    }
    if (!timingSafeEqualStr(sha256Hex(params.clientSecret), client.clientSecretHash)) {
      throw new Error('Invalid client_secret');
    }
  }

  const codeRow = await prisma.mcpOAuthCode.findUnique({
    where: { codeHash: sha256Hex(params.code) },
  });
  if (!codeRow) throw new Error('Invalid authorization code');
  if (codeRow.consumedAt) throw new Error('Authorization code has already been used');
  if (codeRow.expiresAt.getTime() < Date.now()) throw new Error('Authorization code expired');
  if (codeRow.clientId !== params.clientId || codeRow.redirectUri !== params.redirectUri) {
    throw new Error('Authorization code client_id or redirect_uri mismatch');
  }

  // Enforce PKCE strictly for public clients and whenever a code_challenge was bound
  if (!isConfidential || (codeRow.codeChallenge && codeRow.codeChallenge.length > 0)) {
    if (!params.codeVerifier) {
      throw new Error('code_verifier is required');
    }
    const computedChallenge = base64UrlSha256(params.codeVerifier);
    if (!timingSafeEqualStr(computedChallenge, codeRow.codeChallenge)) {
      throw new Error('PKCE code_verifier verification failed');
    }
  }

  // Mark code consumed atomically
  const updated = await prisma.mcpOAuthCode.updateMany({
    where: { id: codeRow.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (updated.count === 0) throw new Error('Authorization code has already been used');

  const agentKeyScopes = codeRow.scopes.filter((s) =>
    (MCP_OAUTH_AGENT_SCOPES as readonly string[]).includes(s),
  );

  // Create a backing scoped AgentApiKey so all policy gates, spend caps, receipts,
  // and one-click revocation in Contact OS Settings work seamlessly.
  const backingKey = await createAgentKey(codeRow.userId, {
    name: `${client.clientName} (OAuth)`,
    scopes: agentKeyScopes.length > 0 ? agentKeyScopes : [...MCP_OAUTH_SCOPE_PRESETS.crm_trust_assistant.scopes],
    ...(codeRow.spendLimitUsd != null ? { spendLimitUsd: codeRow.spendLimitUsd } : {}),
  });

  const rawAccessToken = `${OAUTH_TOKEN_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const rawRefreshToken = `${OAUTH_REFRESH_PREFIX}${crypto.randomBytes(32).toString('hex')}`;

  await prisma.mcpOAuthToken.create({
    data: {
      accessTokenHash: sha256Hex(rawAccessToken),
      refreshTokenHash: sha256Hex(rawRefreshToken),
      clientId: client.clientId,
      userId: codeRow.userId,
      agentKeyId: backingKey.id,
      scopes: codeRow.scopes,
      expiresAt: new Date(Date.now() + ACCESS_TOKEN_TTL_SEC * 1000),
    },
  });

  return {
    access_token: rawAccessToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SEC,
    refresh_token: rawRefreshToken,
    scope: codeRow.scopes.join(' '),
  };
}

export async function refreshAccessToken(params: {
  refreshToken: string;
  clientId?: string;
}) {
  if (!params.refreshToken) throw new Error('refresh_token is required');

  const existing = await prisma.mcpOAuthToken.findUnique({
    where: { refreshTokenHash: sha256Hex(params.refreshToken) },
  });
  if (!existing || existing.revokedAt) throw new Error('Invalid or revoked refresh_token');
  if (params.clientId && existing.clientId !== params.clientId) {
    throw new Error('refresh_token client_id mismatch');
  }

  // Verify the backing AgentApiKey is still active
  const key = await prisma.agentApiKey.findFirst({
    where: { id: existing.agentKeyId, revokedAt: null },
    select: { id: true, scopes: true },
  });
  if (!key) {
    await prisma.mcpOAuthToken.update({ where: { id: existing.id }, data: { revokedAt: new Date() } });
    throw new Error('Backing assistant authorization has been revoked');
  }

  const rawAccessToken = `${OAUTH_TOKEN_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const rawRefreshToken = `${OAUTH_REFRESH_PREFIX}${crypto.randomBytes(32).toString('hex')}`;

  await prisma.mcpOAuthToken.update({
    where: { id: existing.id },
    data: {
      accessTokenHash: sha256Hex(rawAccessToken),
      refreshTokenHash: sha256Hex(rawRefreshToken),
      expiresAt: new Date(Date.now() + ACCESS_TOKEN_TTL_SEC * 1000),
    },
  });

  return {
    access_token: rawAccessToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SEC,
    refresh_token: rawRefreshToken,
    scope: existing.scopes.join(' '),
  };
}

export async function revokeOAuthToken(rawToken: string) {
  if (!rawToken) return { revoked: false };
  const hash = sha256Hex(rawToken);
  const token = await prisma.mcpOAuthToken.findFirst({
    where: { OR: [{ accessTokenHash: hash }, { refreshTokenHash: hash }] },
  });
  if (!token) return { revoked: false };

  await prisma.mcpOAuthToken.update({
    where: { id: token.id },
    data: { revokedAt: new Date() },
  });
  try {
    await revokeAgentKey(token.userId, token.agentKeyId);
  } catch {
    // Key may already be revoked
  }
  return { revoked: true };
}

export async function resolveOAuthAccessToken(rawToken: string) {
  if (!rawToken.startsWith(OAUTH_TOKEN_PREFIX)) return null;
  const token = await prisma.mcpOAuthToken.findUnique({
    where: { accessTokenHash: sha256Hex(rawToken) },
  });
  if (!token || token.revokedAt || token.expiresAt.getTime() < Date.now()) {
    return null;
  }

  const key = await prisma.agentApiKey.findFirst({
    where: { id: token.agentKeyId, revokedAt: null },
  });
  if (!key) return null;

  const owner = await prisma.user.findUnique({
    where: { id: token.userId },
    select: {
      id: true,
      email: true,
      role: true,
      firstName: true,
      lastName: true,
      phone: true,
      businesses: { select: { id: true } },
      activeBusinessId: true,
    },
  });
  if (!owner) return null;

  await prisma.agentApiKey.update({
    where: { id: key.id },
    data: { lastUsedAt: new Date() },
  }).catch(() => {});

  return {
    id: owner.id,
    email: owner.email,
    role: owner.role,
    firstName: owner.firstName,
    lastName: owner.lastName,
    phone: owner.phone ?? undefined,
    businessId: (owner.businesses.find((b) => b.id === owner.activeBusinessId) ?? owner.businesses[0])?.id,
    agentKeyId: key.id,
    agentId: key.agentId ?? undefined,
    scopes: key.scopes,
    spendLimitUsd: key.spendLimitUsd,
    spendUsedUsd: key.spendUsedUsd,
    authMethod: 'oauth' as const,
  };
}
