import { describe, it, expect, vi, beforeEach } from 'vitest';
import { extractAgentApiKey } from '../src/middleware/agentAuth.middleware';
import { handleRpc, callTool, TOOLS, initializeResult } from '../src/mcp/pabandiMcpServer';
import { requireScopes } from '../src/services/agentScopes.service';
import { reserveAgentSpend } from '../src/services/agentKeys.service';
import { prisma } from '../src/utils/database';

describe('Layer 1 & 2 — Agent Auth Consistency & MCP Ergonomics', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts agent API key from x-api-key and Authorization: Bearer pab_live_... without hijacking JWTs', () => {
    const makeReq = (headers: Record<string, string>) =>
      ({
        header: (name: string) => headers[name.toLowerCase()],
      }) as any;

    expect(extractAgentApiKey(makeReq({ 'x-api-key': 'pab_live_abc123' }))).toBe('pab_live_abc123');
    expect(extractAgentApiKey(makeReq({ authorization: 'Bearer pab_live_xyz789' }))).toBe('pab_live_xyz789');
    expect(extractAgentApiKey(makeReq({ authorization: 'bearer pab_live_lower' }))).toBe('pab_live_lower');
    expect(extractAgentApiKey(makeReq({ authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig' }))).toBeNull();
    expect(extractAgentApiKey(makeReq({}))).toBeNull();
  });

  it('initialize instructions instruct agents to use an agent API key, not a Bearer JWT', () => {
    const init = initializeResult('2025-06-18');
    expect(init.instructions).not.toMatch(/Money-moving tools require a Bearer JWT/i);
    expect(init.instructions).toMatch(/pab_live_/);
  });

  it('attaches standard MCP annotations to every tool', () => {
    for (const tool of TOOLS) {
      expect(tool.annotations, `${tool.name} missing annotations`).toBeDefined();
      expect(typeof tool.annotations?.readOnlyHint).toBe('boolean');
      expect(typeof tool.annotations?.destructiveHint).toBe('boolean');
    }

    const checkTrust = TOOLS.find((t) => t.name === 'pabandi_check_shop_trust');
    expect(checkTrust?.annotations?.readOnlyHint).toBe(true);
    expect(checkTrust?.annotations?.destructiveHint).toBe(false);

    const bookAuto = TOOLS.find((t) => t.name === 'pabandi_book_auto_repair');
    expect(bookAuto?.annotations?.readOnlyHint).toBe(false);
    expect(bookAuto?.annotations?.destructiveHint).toBe(true);

    const payout = TOOLS.find((t) => t.name === 'pabandi_request_payout');
    expect(payout?.annotations?.destructiveHint).toBe(true);
  });

  it('filters tools/list by the authenticated agent key scopes', async () => {
    const scopedUser = {
      id: 'user_1',
      email: 'owner@example.com',
      role: 'USER',
      agentKeyId: 'key_1',
      scopes: ['crm_read', 'trust'],
    } as any;

    const res: any = await handleRpc({ jsonrpc: '2.0', id: 7, method: 'tools/list', params: {} }, scopedUser);
    const names = res.result.tools.map((t: any) => t.name);

    expect(names).toContain('pabandi_crm_search');
    expect(names).toContain('pabandi_check_shop_trust');
    expect(names).toContain('pabandi_verify_passport');
    expect(names).not.toContain('pabandi_book_auto_repair');
    expect(names).not.toContain('pabandi_request_payout');
    expect(names).not.toContain('pabandi_crm_upsert_client');
    expect(names).not.toContain('pabandi_crm_accept_quote');
  });

  it('returns structured MISSING_SCOPE error on MCP callTool and REST requireScopes', async () => {
    const weakKey = {
      id: 'user_1',
      email: 'owner@example.com',
      role: 'USER',
      agentKeyId: 'key_1',
      scopes: ['crm_read'],
    } as any;

    const mcpRes: any = await callTool('pabandi_crm_accept_quote', { quoteRef: 'Q-1' }, weakKey);
    expect(mcpRes.isError).toBe(true);
    const body = JSON.parse(mcpRes.content[0].text);
    expect(body.code).toBe('MISSING_SCOPE');
    expect(body.requiredScopes).toEqual(['crm_write']);
    expect(body.currentScopes).toEqual(['crm_read']);
    expect(body.remediation).toMatch(/crm_write/);

    // Also verify REST requireScopes middleware returns the same structured 403 JSON
    let statusCode = 0;
    let jsonPayload: any = null;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: any) {
        jsonPayload = payload;
        return this;
      },
    };
    const next = vi.fn();
    requireScopes('crm_write')({ user: weakKey }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(statusCode).toBe(403);
    expect(jsonPayload.code).toBe('MISSING_SCOPE');
    expect(jsonPayload.requiredScopes).toEqual(['crm_write']);
    expect(jsonPayload.currentScopes).toEqual(['crm_read']);
    expect(jsonPayload.remediation).toMatch(/crm_write/);
  });

  it('requires an agent key for pabandi_crm_accept_quote (rejects bare JWT)', async () => {
    const bareJwtUser = { id: 'user_1', email: 'owner@example.com', role: 'USER' } as any;
    const res: any = await callTool('pabandi_crm_accept_quote', { quoteRef: 'Q-1' }, bareJwtUser);
    expect(res.isError).toBe(true);
    const body = JSON.parse(res.content[0].text);
    expect(body.code).toBe('AGENT_KEY_REQUIRED');
    expect(body.remediation).toBeTruthy();
  });

  it('atomically reserves spend inside prisma.$transaction and rejects over-limit requests', async () => {
    const updateMany = vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const findUnique = vi.fn().mockResolvedValue({
      id: 'key_spend_1',
      revokedAt: null,
      spendLimitUsd: 100,
      spendUsedUsd: 60,
    });

    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn: any) =>
      fn({ agentApiKey: { findUnique, updateMany, update: vi.fn() } })
    );

    const user = { id: 'u1', email: 'u@e.com', role: 'USER', agentKeyId: 'key_spend_1' } as any;
    await expect(reserveAgentSpend(user, 40)).resolves.toBe(true);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'key_spend_1', revokedAt: null, spendUsedUsd: { lte: 60 } },
      data: { spendUsedUsd: { increment: 40 } },
    });

    await expect(reserveAgentSpend(user, 50)).rejects.toThrow(/spend limit exceeded/i);
  });
});
