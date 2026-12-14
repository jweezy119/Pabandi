import { describe, it, expect, vi, beforeEach } from 'vitest';

const findFirstClientMock = vi.fn();

vi.mock('../src/utils/database', () => ({
  prisma: {
    crmClient: {
      findFirst: (...args: any[]) => findFirstClientMock(...args),
      findMany: vi.fn(async () => [{ id: 'cli_1', name: 'Sara', status: 'ACTIVE' }]),
    },
    crmDeal: {
      findMany: vi.fn(async () => [{ id: 'deal_1', title: 'AC Install', stage: 'PROPOSAL', value: 1200, probability: 60 }]),
    },
    invoice: {
      findMany: vi.fn(async () => []),
    },
    crmActivity: {
      findMany: vi.fn(async () => []),
    },
    channelMessage: {
      findMany: vi.fn(async () => []),
    },
    crmTask: {
      findMany: vi.fn(async () => []),
    },
    crmQuote: {
      findMany: vi.fn(async () => []),
    },
    booking: {
      findMany: vi.fn(async () => []),
    },
    business: {
      findUnique: vi.fn(async () => ({ id: 'biz_1', name: 'Pabandi HVAC', category: 'HVAC', city: 'Austin' })),
    },
    crmObjectDefinition: {
      findMany: vi.fn(async () => []),
    },
    crmBlueprintTemplate: {
      findMany: vi.fn(async () => []),
    },
    trustPassport: {
      findFirst: vi.fn(async () => ({
        id: 'tp_1',
        handle: 'pabandi-hvac',
        displayName: 'Pabandi HVAC',
        category: 'HVAC',
        visibility: 'PUBLIC',
        paymentScore: 910,
        showUpScore: 940,
        deliveryScore: 920,
        verifiedIdentity: true,
        claimsCount: 14,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    },
  },
}));

vi.mock('../src/services/trustOnchain.service', () => ({
  getAttestationsForPassport: vi.fn(async () => []),
}));

import { TOOLS, handleRpc } from '../src/mcp/pabandiMcpServer';
import { agentCrmTools } from '../src/services/agentCrmTools.service';
import type { AgentToolUser } from '../src/services/agentTools.service';

const assistantUser: AgentToolUser = {
  id: 'usr_1',
  email: 'owner@pabandi.com',
  role: 'BUSINESS',
  businessId: 'biz_1',
  agentKeyId: 'key_oauth_1',
  scopes: ['directory', 'trust', 'proof', 'identity', 'crm_read', 'crm_write', 'reports', 'audit'],
  spendLimitUsd: null,
  spendUsedUsd: 0,
};

describe('MCP Contact OS, Trust OS, Resources & Prompts surface', () => {
  beforeEach(() => {
    findFirstClientMock.mockReset();
  });

  it('fixes agentCrmTools.getClient to query by clientId (not businessId)', async () => {
    findFirstClientMock.mockResolvedValue({ id: 'cli_99', name: 'Tariq', email: 'tariq@example.com' });
    const result = await agentCrmTools.getClient(assistantUser as any, 'cli_99');
    expect(result?.client?.id).toBe('cli_99');
    expect(findFirstClientMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'cli_99' }),
      }),
    );
  });

  it('advertises tools, resources, and prompts in initialize', async () => {
    const res: any = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(res.result.capabilities.tools).toBeDefined();
    expect(res.result.capabilities.resources).toBeDefined();
    expect(res.result.capabilities.prompts).toBeDefined();
  });

  it('registers expanded Contact OS, CRM Builder, Trust OS, and Sulha tools with Sentinel annotations', () => {
    const names = new Set(TOOLS.map((t) => t.name));
    for (const expected of [
      'pabandi_crm_dashboard',
      'pabandi_crm_list_clients',
      'pabandi_crm_list_deals',
      'pabandi_crm_update_deal',
      'pabandi_crm_list_tasks',
      'pabandi_crm_update_task',
      'pabandi_crm_list_invoices',
      'pabandi_crm_create_invoice',
      'pabandi_crm_list_jobs',
      'pabandi_crm_create_job',
      'pabandi_crm_update_job_status',
      'pabandi_crm_list_templates',
      'pabandi_crm_install_template',
      'pabandi_meta_create_object',
      'pabandi_meta_upsert_record',
      'pabandi_trust_get_my_passport',
      'pabandi_trust_resolve_profile',
      'pabandi_trust_issue_disclosure',
      'pabandi_trust_explain_client_score',
      'pabandi_dispute_list',
      'pabandi_dispute_get',
      'pabandi_dispute_open',
      'pabandi_dispute_submit_evidence',
    ]) {
      expect(names.has(expected)).toBe(true);
      const tool = TOOLS.find((t) => t.name === expected)!;
      expect(tool.annotations).toBeDefined();
    }
  });

  it('serves resources/list, resources/templates/list, and resources/read for workspace & passport', async () => {
    const listRes: any = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'resources/list' });
    expect(listRes.result.resources.map((r: any) => r.uri)).toContain('pabandi://crm/workspace');

    const tplRes: any = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'resources/templates/list' });
    expect(tplRes.result.resourceTemplates[0].uriTemplate).toBe('pabandi://crm/clients/{clientId}');

    const wsRes: any = await handleRpc(
      { jsonrpc: '2.0', id: 4, method: 'resources/read', params: { uri: 'pabandi://crm/workspace' } },
      assistantUser,
    );
    const parsedWs = JSON.parse(wsRes.result.contents[0].text);
    expect(parsedWs.business.name).toBe('Pabandi HVAC');
    expect(parsedWs.pipeline.totalValue).toBe(1200);

    const tpRes: any = await handleRpc(
      { jsonrpc: '2.0', id: 5, method: 'resources/read', params: { uri: 'pabandi://trust/passport' } },
      assistantUser,
    );
    const parsedTp = JSON.parse(tpRes.result.contents[0].text);
    expect(parsedTp.found).toBe(true);
    expect(parsedTp.passport.handle).toBe('pabandi-hvac');
  });

  it('serves prompts/list and prompts/get for crm_workspace_builder', async () => {
    const listRes: any = await handleRpc({ jsonrpc: '2.0', id: 6, method: 'prompts/list' });
    expect(listRes.result.prompts.map((p: any) => p.name)).toContain('crm_workspace_builder');

    const promptRes: any = await handleRpc({
      jsonrpc: '2.0',
      id: 7,
      method: 'prompts/get',
      params: { name: 'crm_workspace_builder', arguments: { businessType: 'auto repair' } },
    });
    expect(promptRes.result.messages[0].content.text).toContain('auto repair');
    expect(promptRes.result.messages[0].content.text).toContain('pabandi_crm_install_template');
  });
});
