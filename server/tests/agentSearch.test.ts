import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TOOLS, callTool } from '../src/mcp/pabandiMcpServer';
import { searchAgentDocs, SEARCH_DISCOVERY } from '../src/services/agentSearch.service';

const src = (rel: string) => readFileSync(resolve(__dirname, '../src', rel), 'utf8');
const root = (rel: string) => readFileSync(resolve(__dirname, '../..', rel), 'utf8');

describe('Cloudflare-compatible Search for Agents', () => {
  it('advertises the search tool, MCP instructions and REST/well-known twins', () => {
    expect(TOOLS.map((tool) => tool.name)).toContain('pabandi_search');
    const instructions = src('mcp/pabandiMcpServer.ts');
    expect(instructions).toMatch(/pabandi_search/);
    expect(instructions).toMatch(/\/\.well-known\/search\?q=/);

    const wellknown = src('routes/wellknown.routes.ts');
    expect(wellknown).toMatch(/router\.get\('\/search'/);
    expect(wellknown).toMatch(/text\/markdown/);
    expect(wellknown).toMatch(/router\.all\('\/search'/); // HTTP QUERY method

    const agents = src('routes/agent.routes.ts');
    expect(agents).toMatch(/router\.get\('\/search'/);

    const discovery = src('routes/discovery.routes.ts');
    expect(discovery).toMatch(/search: '\/\.well-known\/search/);

    const html = root('client/index.html');
    expect(html).toMatch(/name="agent:endpoint"/);
    expect(html).toMatch(/name="agent:instructions"/);

    const llms = root('llms.txt');
    expect(llms).toMatch(/## Search for Agents/);
    expect(llms).toMatch(/\.well-known\/search\?q=/);
  });

  it('publishes the Cloudflare discovery contract', () => {
    expect(SEARCH_DISCOVERY.method).toBe('GET');
    expect(SEARCH_DISCOVERY.endpoint).toMatch(/\.well-known\/search\?q=\{query\}/);
    expect(SEARCH_DISCOVERY.instructions).toMatch(/Markdown/);
    expect(SEARCH_DISCOVERY.documentation).toMatch(/cloudflare\.com/);
  });

  it('returns Markdown excerpts with sources from the canonical docs', async () => {
    const result = await searchAgentDocs('webhook signature verification', 3);
    expect(result.query).toBe('webhook signature verification');
    expect(['local-index', 'cloudflare']).toContain(result.source);
    expect(result.markdown).toContain('## Search results for');
    expect(result.markdown).toContain('Source:');
    expect(result.markdown).toContain('not a generated answer');
    expect(result.results.length).toBeGreaterThan(0);
    for (const item of result.results) {
      expect(item.url).toMatch(/^https:\/\//);
      expect(item.score).toBeGreaterThan(0);
    }
  });

  it('ranks relevant results above unrelated docs', async () => {
    const result = await searchAgentDocs('release escrow after verified check-in', 5);
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results[0].score).toBeGreaterThanOrEqual(result.results[result.results.length - 1].score);
  });

  it('rejects an empty query through the MCP tool', async () => {
    const response = await callTool('pabandi_search', { query: '' });
    expect(response.isError).toBe(true);
    expect(JSON.stringify(response.content)).toMatch(/query is required/);
  });

  it('serves the search result through the MCP tool', async () => {
    const response = await callTool('pabandi_search', { query: 'agent passport scopes', limit: 2 });
    expect(response.isError).toBe(false);
    const payload = JSON.parse((response.content[0] as any).text);
    expect(payload.source).toBeDefined();
    expect(payload.markdown).toContain('## Search results for');
  });
});
