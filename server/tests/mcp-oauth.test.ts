import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

const clients = new Map<string, any>();
const codes = new Map<string, any>();
const tokens = new Map<string, any>();
const keys = new Map<string, any>();

vi.mock('../src/utils/database', () => ({
  prisma: {
    mcpOAuthClient: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `row_${clients.size + 1}`, createdAt: new Date(), updatedAt: new Date(), ...data };
        clients.set(row.clientId, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: any) => clients.get(where.clientId) ?? null),
    },
    mcpOAuthCode: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `code_${codes.size + 1}`, consumedAt: null, createdAt: new Date(), ...data };
        codes.set(row.codeHash, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: any) => codes.get(where.codeHash) ?? null),
      updateMany: vi.fn(async ({ where, data }: any) => {
        for (const row of codes.values()) {
          if (row.id === where.id && row.consumedAt === null) {
            row.consumedAt = data.consumedAt;
            return { count: 1 };
          }
        }
        return { count: 0 };
      }),
    },
    mcpOAuthToken: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `tok_${tokens.size + 1}`, revokedAt: null, createdAt: new Date(), ...data };
        tokens.set(row.id, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        for (const row of tokens.values()) {
          if (where.accessTokenHash && row.accessTokenHash === where.accessTokenHash) return row;
          if (where.refreshTokenHash && row.refreshTokenHash === where.refreshTokenHash) return row;
        }
        return null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        for (const row of tokens.values()) {
          for (const cond of where.OR || []) {
            if (cond.accessTokenHash && row.accessTokenHash === cond.accessTokenHash) return row;
            if (cond.refreshTokenHash && row.refreshTokenHash === cond.refreshTokenHash) return row;
          }
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = tokens.get(where.id);
        if (!row) throw new Error('Not found');
        Object.assign(row, data);
        return row;
      }),
    },
    agentApiKey: {
      findFirst: vi.fn(async ({ where }: any) => {
        const row = keys.get(where.id);
        if (!row) return null;
        if (where.revokedAt === null && row.revokedAt !== null) return null;
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = keys.get(where.id);
        if (row) Object.assign(row, data);
        return row;
      }),
    },
    user: {
      findUnique: vi.fn(async ({ where }: any) => ({
        id: where.id,
        email: 'owner@pabandi.com',
        role: 'BUSINESS',
        firstName: 'Amina',
        lastName: 'Khan',
        phone: '+15551234567',
        business: { id: 'biz_1' },
      })),
    },
  },
}));

vi.mock('../src/services/agentKeys.service', () => ({
  createAgentKey: vi.fn(async (ownerUserId: string, input: any) => {
    const row = {
      id: `key_${keys.size + 1}`,
      ownerUserId,
      name: input.name,
      scopes: input.scopes || [],
      spendLimitUsd: input.spendLimitUsd ?? null,
      spendUsedUsd: 0,
      agentId: null,
      revokedAt: null,
    };
    keys.set(row.id, row);
    return row;
  }),
  revokeAgentKey: vi.fn(async (_ownerUserId: string, id: string) => {
    const row = keys.get(id);
    if (row) row.revokedAt = new Date();
    return row;
  }),
}));

import {
  createAuthorizationCode,
  exchangeCodeForTokens,
  getAuthorizationServerMetadata,
  getProtectedResourceMetadata,
  refreshAccessToken,
  registerDynamicClient,
  resolveOAuthAccessToken,
  revokeOAuthToken,
} from '../src/services/mcpOAuth.service';

function makePkcePair() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

describe('MCP OAuth 2.1 Authorization Server', () => {
  beforeEach(() => {
    clients.clear();
    codes.clear();
    tokens.clear();
    keys.clear();
  });

  it('publishes RFC 9728 Protected Resource & RFC 8414 Auth Server metadata', () => {
    const resourceMeta = getProtectedResourceMetadata('https://pabandi-mcp.workers.dev');
    expect(resourceMeta.resource).toBe('https://pabandi-mcp.workers.dev/mcp');
    expect(resourceMeta.authorization_servers).toEqual(['https://pabandi-mcp.workers.dev']);
    expect(resourceMeta.scopes_supported).toContain('crm_write');

    const authMeta = getAuthorizationServerMetadata('https://pabandi-mcp.workers.dev');
    expect(authMeta.issuer).toBe('https://pabandi-mcp.workers.dev');
    expect(authMeta.registration_endpoint).toBe('https://pabandi-mcp.workers.dev/oauth/register');
    expect(authMeta.code_challenge_methods_supported).toEqual(['S256']);
  });

  it('completes DCR -> PKCE authorize -> token exchange -> resolve -> refresh -> revoke', async () => {
    const client = await registerDynamicClient({
      client_name: 'Meta Muse',
      redirect_uris: ['https://muse.meta.com/oauth/callback'],
    });
    expect(client.client_id).toMatch(/^pab_cli_/);

    const { verifier, challenge } = makePkcePair();
    const { code } = await createAuthorizationCode('usr_1', {
      clientId: client.client_id,
      redirectUri: 'https://muse.meta.com/oauth/callback',
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      presetId: 'crm_trust_assistant',
    });

    // Wrong PKCE verifier fails
    await expect(
      exchangeCodeForTokens({
        code,
        clientId: client.client_id,
        redirectUri: 'https://muse.meta.com/oauth/callback',
        codeVerifier: 'wrong_verifier_value_00000000000000000000',
      }),
    ).rejects.toThrow(/PKCE/);

    // Valid exchange succeeds and issues pab_oauth_ access token
    const issued = await exchangeCodeForTokens({
      code,
      clientId: client.client_id,
      redirectUri: 'https://muse.meta.com/oauth/callback',
      codeVerifier: verifier,
    });
    expect(issued.access_token).toMatch(/^pab_oauth_/);
    expect(issued.refresh_token).toMatch(/^pab_rt_/);

    // Replay of consumed code is rejected
    await expect(
      exchangeCodeForTokens({
        code,
        clientId: client.client_id,
        redirectUri: 'https://muse.meta.com/oauth/callback',
        codeVerifier: verifier,
      }),
    ).rejects.toThrow(/already been used/);

    // Access token resolves to scoped AgentToolUser with authMethod=oauth
    const resolved = await resolveOAuthAccessToken(issued.access_token);
    expect(resolved).not.toBeNull();
    expect(resolved!.businessId).toBe('biz_1');
    expect(resolved!.authMethod).toBe('oauth');
    expect(resolved!.scopes).toContain('crm_write');

    // Refresh rotates tokens
    const refreshed = await refreshAccessToken({
      refreshToken: issued.refresh_token,
      clientId: client.client_id,
    });
    expect(refreshed.access_token).not.toBe(issued.access_token);

    // Revocation invalidates access token & backing key
    await revokeOAuthToken(refreshed.access_token);
    expect(await resolveOAuthAccessToken(refreshed.access_token)).toBeNull();
  });

  it('rejects non-HTTPS non-localhost redirect URIs during DCR', async () => {
    await expect(
      registerDynamicClient({
        client_name: 'Bad Client',
        redirect_uris: ['http://evil.example.com/cb'],
      }),
    ).rejects.toThrow(/Invalid redirect_uri/);
  });
});
