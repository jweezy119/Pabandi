import { describe, it, expect, vi, beforeEach } from 'vitest';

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
        }
        return null;
      }),
    },
    agentApiKey: {
      findFirst: vi.fn(async ({ where }: any) => keys.get(where.id) ?? null),
      update: vi.fn(async () => ({})),
    },
    user: {
      findUnique: vi.fn(async ({ where }: any) => ({
        id: where.id,
        email: 'owner@pabandi.com',
        role: 'BUSINESS',
        firstName: 'Zainab',
        lastName: 'Ali',
        business: { id: 'biz_1' },
      })),
    },
    crmClient: {
      findMany: vi.fn(async () => [{ id: 'cli_42', name: 'Apex Logistics', email: 'ops@apex.io', company: 'Apex' }]),
      findFirst: vi.fn(async () => ({ id: 'cli_42', name: 'Apex Logistics', email: 'ops@apex.io', status: 'ACTIVE' })),
    },
    crmDeal: { findMany: vi.fn(async () => []) },
    crmTask: { findMany: vi.fn(async () => []) },
    crmQuote: { findMany: vi.fn(async () => []) },
    invoice: { findMany: vi.fn(async () => []) },
    crmActivity: { findMany: vi.fn(async () => []) },
    channelMessage: { findMany: vi.fn(async () => []) },
    booking: { findMany: vi.fn(async () => []) },
  },
}));

vi.mock('../src/services/agentKeys.service', () => ({
  createAgentKey: vi.fn(async (ownerUserId: string, input: any) => {
    // Assert OIDC scopes (openid/email/profile) were stripped before calling createAgentKey
    for (const s of input.scopes || []) {
      if (['openid', 'email', 'profile'].includes(s)) {
        throw new Error(`Unexpected OIDC scope passed to createAgentKey: ${s}`);
      }
    }
    const row = {
      id: `key_${keys.size + 1}`,
      ownerUserId,
      name: input.name,
      scopes: input.scopes || [],
      spendLimitUsd: input.spendLimitUsd ?? null,
      spendUsedUsd: 0,
      revokedAt: null,
    };
    keys.set(row.id, row);
    return row;
  }),
  revokeAgentKey: vi.fn(async () => ({})),
}));

import {
  createAuthorizationCode,
  exchangeCodeForTokens,
  getOpenIdConfigurationMetadata,
  registerDynamicClient,
} from '../src/services/mcpOAuth.service';
import { callTool } from '../src/mcp/pabandiMcpServer';
import { buildOpenApiActionsSpec } from '../src/routes/openapi.routes';
import { buildA2AAgentCard } from '../src/routes/wellknown.routes';

const userContext: any = {
  id: 'usr_1',
  email: 'owner@pabandi.com',
  role: 'BUSINESS',
  businessId: 'biz_1',
  agentKeyId: 'key_1',
  scopes: ['crm_read', 'directory', 'trust'],
};

describe('Universal AI Agent Compatibility Surface', () => {
  beforeEach(() => {
    clients.clear();
    codes.clear();
    tokens.clear();
    keys.clear();
  });

  it('publishes OIDC metadata and tolerates openid/email/profile scopes + confidential Custom GPT clients without PKCE', async () => {
    const oidc = getOpenIdConfigurationMetadata('https://pabandi.fly.dev');
    expect(oidc.userinfo_endpoint).toBe('https://pabandi.fly.dev/oauth/userinfo');
    expect(oidc.scopes_supported).toEqual(expect.arrayContaining(['openid', 'email', 'profile', 'crm_write']));
    expect(oidc.token_endpoint_auth_methods_supported).toContain('client_secret_basic');

    // Public client still strictly requires PKCE
    const pub = await registerDynamicClient({
      client_name: 'Public MCP Client',
      redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
      token_endpoint_auth_method: 'none',
    });
    await expect(
      createAuthorizationCode('usr_1', {
        clientId: pub.client_id,
        redirectUri: 'https://claude.ai/api/mcp/auth_callback',
        scopes: ['openid', 'email', 'crm_read'],
      }),
    ).rejects.toThrow(/PKCE/);

    // Confidential client (e.g. ChatGPT Custom GPT Action / MS Copilot Studio) succeeds with client_secret
    const conf = await registerDynamicClient({
      client_name: 'ChatGPT Custom GPT',
      redirect_uris: ['https://chat.openai.com/aip/g-123/oauth/callback'],
      token_endpoint_auth_method: 'client_secret_post',
    });
    expect(conf.client_secret).toMatch(/^pab_sec_/);

    const { code } = await createAuthorizationCode('usr_1', {
      clientId: conf.client_id,
      redirectUri: 'https://chat.openai.com/aip/g-123/oauth/callback',
      scopes: ['openid', 'email', 'profile', 'crm_read', 'crm_write'],
    });

    // Missing client_secret is rejected
    await expect(
      exchangeCodeForTokens({
        code,
        clientId: conf.client_id,
        redirectUri: 'https://chat.openai.com/aip/g-123/oauth/callback',
      }),
    ).rejects.toThrow(/client_secret/);

    // Valid client_secret succeeds and strips openid/email/profile before AgentApiKey creation
    const issued = await exchangeCodeForTokens({
      code,
      clientId: conf.client_id,
      clientSecret: conf.client_secret,
      redirectUri: 'https://chat.openai.com/aip/g-123/oauth/callback',
    });
    expect(issued.access_token).toMatch(/^pab_oauth_/);
    expect(issued.scope).toContain('openid');
    expect(issued.scope).toContain('crm_write');
  });

  it('implements ChatGPT canonical search and fetch MCP tools with citations', async () => {
    const searchRes = await callTool('pabandi_search_all', { query: 'Apex' }, userContext);
    expect(searchRes.isError).toBe(false);
    const searchBody = JSON.parse((searchRes.content[0] as any).text);
    expect(searchBody.results.length).toBeGreaterThan(0);
    const hit = searchBody.results.find((r: any) => r.id === 'client:cli_42');
    expect(hit).toBeDefined();
    expect(hit.url).toMatch(/^https:\/\//);

    const fetchRes = await callTool('pabandi_fetch_resource', { id: 'client:cli_42' }, userContext);
    expect(fetchRes.isError).toBe(false);
    const fetchBody = JSON.parse((fetchRes.content[0] as any).text);
    expect(fetchBody.id).toBe('client:cli_42');
    expect(fetchBody.title).toContain('Apex Logistics');
    expect(fetchBody.url).toContain('/contact/clients/cli_42');
  });

  it('builds a valid <30-operation OpenAPI 3.1.0 Actions spec and A2A Agent Card', () => {
    const openapi = buildOpenApiActionsSpec();
    expect(openapi.openapi).toBe('3.1.0');
    const opCount = Object.keys(openapi.paths).length;
    expect(opCount).toBeGreaterThanOrEqual(20);
    expect(opCount).toBeLessThanOrEqual(30);
    expect(openapi.components.securitySchemes.oauth2).toBeDefined();

    const card = buildA2AAgentCard();
    expect(card.endpoints.mcpStreamableHttp).toContain('/mcp');
    expect(card.endpoints.mcpSse).toContain('/mcp/sse');
    expect(card.endpoints.openapiActions).toContain('/openapi-actions.json');
    expect(card.skills.length).toBeGreaterThanOrEqual(4);
  });
});
