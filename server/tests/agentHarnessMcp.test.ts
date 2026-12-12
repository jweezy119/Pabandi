import { describe, it, expect, afterEach } from 'vitest';
import { TOOLS, callTool } from '../src/mcp/pabandiMcpServer';
import { receiptSigningConfigured, recordToolReceipt } from '../src/services/agentReceiptStore.service';
import type { AgentToolUser } from '../src/services/agentTools.service';

const user: AgentToolUser = {
  id: 'usr_1',
  email: 'agent@example.com',
  role: 'OPERATOR',
  agentKeyId: 'key_1',
  agentId: 'agt_1',
  // Scoped like a real key: unmapped tools now fail closed, so the harness
  // tools declare trust/identity scopes and the test key must carry them.
  scopes: ['trust', 'identity'],
  spendLimitUsd: 10,
  spendUsedUsd: 2,
};

const originalKey = process.env.AGENT_RECEIPT_PRIVATE_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.AGENT_RECEIPT_PRIVATE_KEY;
  else process.env.AGENT_RECEIPT_PRIVATE_KEY = originalKey;
});

describe('harness MCP surface', () => {
  it('exposes the policy and receipt tools', () => {
    const names = TOOLS.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'pabandi_policy_check',
        'pabandi_receipt_get',
        'pabandi_receipt_verify',
        'pabandi_receipt_list',
      ]),
    );
    const policyTool = TOOLS.find((tool) => tool.name === 'pabandi_policy_check')!;
    expect(policyTool.annotations?.readOnlyHint).toBe(true);
    expect(policyTool.requiresAuth).toBe(true);
  });

  it('returns a policy decision for a proposed action', async () => {
    const result = await callTool(
      'pabandi_policy_check',
      { tool: 'pabandi_create_booking', amountUsd: 5 },
      user,
    );
    expect(result.isError).toBe(false);
    const body = JSON.parse((result.content[0] as { text: string }).text);
    expect(body).toEqual({ decision: 'allow', reasons: ['within_spend_limit'] });
  });

  it('blocks a call the policy denies', async () => {
    const result = await callTool(
      'pabandi_policy_check',
      { tool: 'pabandi_create_booking', amountUsd: 50 },
      user,
    );
    // The dispatch gate refuses before the tool runs.
    expect(result.isError).toBe(true);
    const body = JSON.parse((result.content[0] as { text: string }).text);
    expect(body.code).toBe('POLICY_DENIED');
    expect(body.reasons).toEqual(['spend_limit_exceeded']);
  });

  it('rejects an unknown tool', async () => {
    const result = await callTool('pabandi_does_not_exist', {}, user);
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toMatch(/UNKNOWN_TOOL/);
  });

  it('records no receipt when no signing key is configured', async () => {
    delete process.env.AGENT_RECEIPT_PRIVATE_KEY;
    expect(receiptSigningConfigured()).toBe(false);
    const stored = await recordToolReceipt({
      actor: { agentKeyId: 'key_1', userId: 'usr_1' },
      tool: 'pabandi_policy_check',
      args: {},
      policy: { policyId: 'test', decision: 'allow' },
    });
    expect(stored).toBeNull();
  });
});
