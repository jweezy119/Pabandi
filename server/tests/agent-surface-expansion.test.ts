import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TOOLS, callTool } from '../src/mcp/pabandiMcpServer';
import { TOOL_SCOPES } from '../src/services/agentScopes.service';

const src = (rel: string) => readFileSync(resolve(__dirname, '../src', rel), 'utf8');

const NEW_TOOLS = [
  'pabandi_crm_client_intelligence', 'pabandi_crm_recommend_terms',
  'pabandi_crm_get_quote', 'pabandi_crm_accept_quote',
  'pabandi_meta_objects', 'pabandi_meta_records',
  'pabandi_crm_wallet_screening_history', 'pabandi_agent_notifications',
  'pabandi_trust_attestation_verify',
];

describe('expanded agent surface', () => {
  it('advertises every new tool with a scope and a handler', () => {
    const names = TOOLS.map((t) => t.name);
    const handlers = src('services/agentTools.handlers.ts');
    for (const name of NEW_TOOLS) {
      expect(names, `${name} must be listed`).toContain(name);
      expect(TOOL_SCOPES[name], `${name} must have a scope`).toBeDefined();
      expect(handlers, `${name} needs a handler`).toContain(`  ${name}:`);
    }
  });

  it('has a REST twin for each stateful tool', () => {
    const routes = src('routes/agent.routes.ts');
    for (const path of [
      '/crm/clients/:id/intelligence',
      '/crm/clients/:id/terms-recommendation',
      '/crm/clients/:id/wallet-screenings',
      '/crm/quotes/:quoteRef',
      '/crm/quotes/:quoteRef/accept',
      '/meta/objects',
      '/meta/objects/:name/records',
      '/notifications',
      '/trust/verify-attestation',
    ]) {
      expect(routes, `${path} must be mounted`).toContain(path);
    }
  });

  it('resolves tenant from the key owner and never from tool arguments', () => {
    const adapter = src('services/agentCrmTools.service.ts');
    for (const method of [
      'clientIntelligence', 'recommendTerms', 'getQuote', 'acceptQuote',
      'metaObjects', 'metaRecords', 'walletScreeningHistory',
    ]) {
      const body = adapter.slice(adapter.indexOf(`async ${method}(`));
      expect(body.slice(0, 400), `${method} must call tenantId(user)`).toMatch(/tenantId\(user\)/);
    }
    // WalletScreening has no tenant columns: only a tenant-verified clientId
    // may be used, never a caller-supplied businessId.
    expect(adapter).toMatch(/WalletScreening has no tenant columns/);
    expect(adapter).toMatch(/where: \{ clientId: String\(clientId\) \}/);
  });

  it('keeps quote acceptance status-only and audited', () => {
    const adapter = src('services/agentCrmTools.service.ts');
    const accept = adapter.slice(adapter.indexOf('async acceptQuote('), adapter.indexOf('async metaObjects('));
    expect(accept).toMatch(/status: 'ACCEPTED', acceptedAt: new Date\(\)/);
    expect(accept).toMatch(/audit\(user, 'crm\.quote\.accept'/);
    expect(accept).not.toMatch(/payment|escrow|transfer/i);
  });

  it('enforces crm_read/crm_write scopes on the new CRM tools', async () => {
    const weak = { id: 'u1', agentKeyId: 'k1', scopes: ['directory'] } as any;
    for (const name of NEW_TOOLS.filter((n) => n !== 'pabandi_trust_attestation_verify')) {
      const result: any = await callTool(name, {}, weak);
      expect(result.isError, `${name} must refuse a key without its scope`).toBe(true);
      expect(result.content[0].text).toMatch(/missing scope/);
    }
  });

  it('rejects malformed attestation verification input without signing anything', async () => {
    const result: any = await callTool('pabandi_trust_attestation_verify', { attestation: null });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/attestation must be an object/);
  });
});
