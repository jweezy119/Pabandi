import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger';

/**
 * Cloudflare "Search for Agents" compatible search over Pabandi's public
 * documentation. An agent that lands on the site reads the `<meta name="agent:*">`
 * tags, calls `/.well-known/search?q=...`, and gets Markdown *excerpts with
 * sources* back — never a generated answer it could mistake for fact.
 *
 * When a Cloudflare AI Search public endpoint is configured we proxy to it so
 * the index stays in sync with whatever Cloudflare has crawled. Otherwise we
 * search the canonical files in this repo (llms.txt + openapi.yaml), which are
 * the same bytes we serve at those URLs — no hand-maintained second index.
 */

export interface SearchResult {
  title: string;
  url: string;
  excerpt: string;
  score: number;
}

export interface AgentSearchResponse {
  query: string;
  markdown: string;
  results: SearchResult[];
  /** Which index answered — agents can decide how much to trust freshness. */
  source: 'cloudflare' | 'local-index';
}

interface DocChunk {
  title: string;
  url: string;
  text: string;
}

const API_BASE = process.env.PUBLIC_API_URL || 'https://pabandi.onrender.com';
const SITE_BASE = 'https://pabandi.com';

// The service runs from `server/` under npm, from the repo root under some
// test runners, and `__dirname` is not absolute in every transform. Resolve
// the canonical files from several roots rather than assuming one layout.
const DOC_ROOTS = [
  process.cwd(),
  path.resolve(process.cwd(), 'server'),
  path.resolve(__dirname, '..', '..', '..'),
  path.resolve(__dirname, '..', '..', '..', '..'),
];
const DOC_RELATIVE_PATHS = [
  'src/public/llms.txt',
  'llms.txt',
  '../llms.txt',
  'src/public/openapi.yaml',
  'openapi.yaml',
];
const DOC_PATHS = DOC_ROOTS.flatMap((root) =>
  DOC_RELATIVE_PATHS.map((relative) => path.resolve(root, relative)),
);

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'how',
  'what', 'can', 'are', 'was', 'were', 'but', 'not', 'you', 'your', 'our',
  'into', 'about', 'when', 'where', 'which', 'does', 'do', 'get', 'use',
]);

const CACHE_TTL_MS = 60_000;
let cache: { at: number; chunks: DocChunk[] } | null = null;

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    // Light stemming: "webhooks"/"signatures" should find "webhook"/"signature".
    .map((token) => (token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token))
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function readDocFiles(): Array<{ name: string; body: string }> {
  const seen = new Set<string>();
  const docs: Array<{ name: string; body: string }> = [];
  for (const file of DOC_PATHS) {
    if (seen.has(path.basename(file))) continue;
    seen.add(path.basename(file));
    try {
      docs.push({ name: path.basename(file), body: fs.readFileSync(file, 'utf8') });
    } catch {
      // A missing optional copy is fine — there is always a fallback path.
    }
  }
  return docs;
}

/**
 * Split canonical docs into titled chunks by Markdown heading (llms.txt) or
 * by OpenAPI path + method. Derived at request time, so a newly documented
 * tool becomes searchable on the next deploy without editing this file.
 */
function buildChunks(): DocChunk[] {
  const chunks: DocChunk[] = [];
  for (const doc of readDocFiles()) {
    if (doc.name === 'llms.txt') {
      const sections = doc.body.split(/\n(?=##\s)/);
      for (const section of sections) {
        const title = (section.match(/^##\s+(.+)$/m)?.[1] || 'Pabandi').trim();
        const text = section.replace(/^##\s+.+$\n?/m, '').trim();
        if (!text) continue;
        chunks.push({
          title,
          url: `${API_BASE}/llms.txt#${slug(title)}`,
          text: text.slice(0, 3000),
        });
      }
      // The tool table lives inside one section and is long; its rows are the
      // most useful thing to search, so index each as its own tiny chunk.
      for (const row of doc.body.match(/^\| `pabandi_[a-z0-9_]+` \|.*$/gm) ?? []) {
        const name = row.match(/`pabandi_[a-z0-9_]+`/)?.[0] || '';
        if (!name) continue;
        chunks.push({
          title: `MCP tool ${name}`,
          url: `${API_BASE}/llms.txt#mcp-tools`,
          text: row,
        });
      }
      continue;
    }

    if (doc.name === 'openapi.yaml') {
      let pathName = '';
      let method = '';
      let summary = '';
      let description = '';
      const flush = () => {
        if (!pathName) return;
        const text = [summary, description].filter(Boolean).join(' — ').trim();
        if (text) {
          chunks.push({
            title: `${method || 'GET'} ${pathName}${summary ? ` — ${summary}` : ''}`,
            url: `${API_BASE}/openapi.yaml`,
            text: text.slice(0, 2000),
          });
        }
        method = '';
        summary = '';
        description = '';
      };
      for (const line of doc.body.split('\n')) {
        // Both quoted and unquoted OpenAPI path keys occur in the wild.
        const pathMatch = line.match(/^  '([^']*)':\s*$/) || line.match(/^  (\/[^:]+):\s*$/);
        if (pathMatch) {
          flush();
          pathName = pathMatch[1] || '/';
          continue;
        }
        const methodMatch = line.match(/^    (get|post|put|patch|delete):\s*$/);
        if (methodMatch) {
          flush();
          method = methodMatch[1].toUpperCase();
          continue;
        }
        const summaryMatch = line.match(/^\s+summary:\s*(.+)$/);
        if (summaryMatch) summary = summaryMatch[1].trim();
        const descMatch = line.match(/^\s+description:\s*(.+)$/);
        if (descMatch) description = descMatch[1].trim();
      }
      flush();
    }
  }
  return chunks;
}

function getChunks(): DocChunk[] {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.chunks;
  cache = { at: Date.now(), chunks: buildChunks() };
  return cache.chunks;
}

function rank(chunks: DocChunk[], query: string, limit: number): SearchResult[] {
  const tokens = [...new Set(tokenize(query))];
  if (tokens.length === 0) return [];

  return chunks
    .map((chunk) => {
      const titleTokens = tokenize(chunk.title);
      const bodyTokens = tokenize(chunk.text);
      const tokenSet = new Set(bodyTokens);
      let hits = 0;
      for (const token of tokens) {
        if (titleTokens.includes(token)) hits += 3;
        else if (tokenSet.has(token)) hits += 1;
      }
      const score = Number((hits / (tokens.length * 3)).toFixed(3));
      const lower = chunk.text.toLowerCase();
      const firstHit = tokens
        .map((token) => lower.indexOf(token))
        .filter((index) => index >= 0)
        .sort((a, b) => a - b)[0] ?? 0;
      const start = Math.max(0, firstHit - 90);
      const excerpt = `${start > 0 ? '…' : ''}${chunk.text.slice(start, start + 480).trim()}${chunk.text.length > start + 480 ? '…' : ''}`;
      return { title: chunk.title, url: chunk.url, excerpt, score };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function toMarkdown(query: string, results: SearchResult[]): string {
  if (results.length === 0) {
    return `## Search results for "${query}"\n\nNo matching content found. Try different keywords or read ${API_BASE}/llms.txt.\n`;
  }
  const lines = [`## Search results for "${query}"`, ''];
  results.forEach((result, index) => {
    lines.push(`### ${index + 1}. ${result.title}`);
    lines.push(`Source: ${result.url} · relevance ${result.score.toFixed(3)}`);
    lines.push('');
    lines.push(result.excerpt);
    lines.push('');
  });
  lines.push(`> Retrieved documentation excerpts, not a generated answer.`);
  return `${lines.join('\n')}\n`;
}

/** Only ever call an operator-configured, HTTPS Cloudflare endpoint. */
function cloudflareTarget(): string | null {
  const mcp = process.env.CLOUDFLARE_AI_SEARCH_MCP_URL;
  const endpoint = process.env.CLOUDFLARE_SEARCH_ENDPOINT;
  const target = mcp || endpoint;
  if (!target) return null;
  try {
    const url = new URL(target);
    if (url.protocol !== 'https:') throw new Error('endpoint must use HTTPS');
    const trusted = url.hostname === 'pabandi.com' || url.hostname.endsWith('.cloudflare.com');
    if (!trusted && process.env.CLOUDFLARE_SEARCH_ALLOW_ANY_HOST !== 'true') {
      throw new Error('endpoint host is not an allowlisted Cloudflare/Pabandi host');
    }
    return target;
  } catch (error: any) {
    logger.warn(`[AgentSearch] ignoring unsafe CLOUDFLARE_SEARCH_* value: ${error.message}`);
    return null;
  }
}

async function proxyToCloudflare(query: string, limit: number): Promise<AgentSearchResponse | null> {
  const target = cloudflareTarget();
  if (!target) return null;
  const timeoutMs = Number(process.env.CLOUDFLARE_SEARCH_TIMEOUT_MS) || 8000;

  try {
    const isMcp = Boolean(process.env.CLOUDFLARE_AI_SEARCH_MCP_URL);
    const response = await fetch(target, {
      method: isMcp ? 'POST' : 'GET',
      headers: isMcp
        ? {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
          }
        : { Accept: 'text/markdown, text/plain' },
      body: isMcp
        ? JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: 'search', arguments: { query, limit } },
          })
        : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    let markdown: string;
    if (isMcp) {
      const raw = await response.text();
      // Cloudflare MCP may answer as JSON or as an SSE `data:` frame.
      const payload = raw.trim().startsWith('{')
        ? JSON.parse(raw)
        : JSON.parse(raw.split('\n').find((line) => line.startsWith('data:'))?.slice(5).trim() || '{}');
      markdown = String(
        payload?.result?.structuredContent?.markdown
          ?? payload?.result?.content?.find?.((item: any) => item?.type === 'text')?.text
          ?? payload?.result?.content?.[0]?.text
          ?? '',
      );
    } else {
      markdown = await response.text();
    }
    if (!markdown.trim()) throw new Error('empty search response');

    return {
      query,
      markdown: markdown.trim(),
      results: [],
      source: 'cloudflare',
    };
  } catch (error: any) {
    // Search must never take the agent surface down; degrade to local index.
    logger.warn(`[AgentSearch] Cloudflare proxy failed (${error.message}); using local index`);
    return null;
  }
}

/** Exposed for structural tests and diagnostics. */
export function getSearchChunks(): DocChunk[] {
  return getChunks();
}

/** Public entry point used by /.well-known/search, the MCP tool and the REST twin. */
export async function searchAgentDocs(rawQuery: string, limit = 5): Promise<AgentSearchResponse> {
  const query = String(rawQuery || '').trim().slice(0, 500);
  const capped = Math.min(Math.max(Number(limit) || 5, 1), 10);
  if (!query) throw new Error('query is required');

  const remote = await proxyToCloudflare(query, capped);
  if (remote) return remote;

  const results = rank(getChunks(), query, capped);
  return { query, markdown: toMarkdown(query, results), results, source: 'local-index' };
}

/** Discovery metadata shared by the well-known route and the MCP instructions. */
export const SEARCH_DISCOVERY = {
  instructions:
    'Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown.',
  endpoint: `${SITE_BASE}/.well-known/search?q={query}`,
  apiEndpoint: `${API_BASE}/.well-known/search?q={query}`,
  method: 'GET',
  documentation: 'https://developers.cloudflare.com/ai-search/how-to/search-for-agents/',
};
