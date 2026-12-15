/**
 * mcp-worker/src/index.ts — Cloudflare Worker edge for Pabandi Contact OS & Trust OS MCP.
 *
 * Single-URL front door for Meta Muse and other MCP personal assistants:
 *   - Proxies /.well-known/oauth-protected-resource*, /.well-known/oauth-authorization-server,
 *     /.well-known/ptp.json, /llms.txt, /openapi.yaml, and /oauth/* to BACKEND_URL.
 *   - Answers `initialize` and `notifications/*` locally for low-latency handshakes.
 *   - Forwards `tools/*`, `resources/*`, `prompts/*`, and `ping` verbatim to BACKEND_URL/mcp.
 *   - Never fabricates data or fallback responses; forwards or fails loudly.
 */

export interface Env {
  BACKEND_URL: string;
  NODE_ENV: string;
  SOLANA_USDC_ADDRESS?: string;
}

const SERVER_NAME = 'pabandi';
const SERVER_VERSION = '1.1.0';
const PROTOCOL_VERSION = '2025-06-18';

const UPSTREAM_TIMEOUT_MS = 30_000;

function jsonRpc(id: any, result?: any, error?: any) {
  return { jsonrpc: '2.0', id, result, error };
}

function rpcError(id: any, code: number, message: string, data?: unknown) {
  return jsonRpc(id, undefined, { code, message, ...(data !== undefined ? { data } : {}) });
}

const RPC_INTERNAL = -32603;
const RPC_UPSTREAM_UNAVAILABLE = -32000;

function corsHeaders(origin?: string) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Payment, X-Api-Key, X-Agent-Passport, X-Pabandi-Timestamp, X-Pabandi-Signature, X-Pabandi-Signed-Headers, Mcp-Session-Id, Mcp-Protocol-Version',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id, WWW-Authenticate, Mcp-Protocol-Version',
    'Access-Control-Max-Age': '86400',
  };
}

function json(body: unknown, status: number, origin: string, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin), ...extra },
  });
}

const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'mcp-session-id',
  'www-authenticate',
  'mcp-protocol-version',
  'cache-control',
  'location',
];

function isPassthroughPath(pathname: string): boolean {
  return (
    pathname.startsWith('/.well-known/') ||
    pathname.startsWith('/oauth/') ||
    pathname === '/mcp/sse' ||
    pathname === '/mcp/messages' ||
    pathname === '/openapi-actions.json' ||
    pathname === '/llms.txt' ||
    pathname === '/openapi.yaml'
  );
}

async function proxyRaw(req: Request, env: Env, origin: string): Promise<Response> {
  const url = new URL(req.url);
  const upstream = `${env.BACKEND_URL.replace(/\/+$/, '')}${url.pathname}${url.search}`;
  const headers: Record<string, string> = {
    'X-Pabandi-Mcp-Origin': url.origin,
  };
  for (const h of ['content-type', 'authorization', 'accept', 'x-api-key']) {
    const v = req.headers.get(h);
    if (v) headers[h] = v;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(upstream, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer(),
      redirect: 'manual',
      signal: controller.signal,
    });
    const passthrough: Record<string, string> = {};
    for (const h of FORWARDED_RESPONSE_HEADERS) {
      const v = res.headers.get(h);
      if (v) passthrough[h] = v;
    }
    return new Response(res.body, {
      status: res.status,
      headers: { ...corsHeaders(origin), ...passthrough },
    });
  } catch (err: any) {
    return json(
      { error: 'upstream_unavailable', error_description: err?.message || 'Pabandi API unreachable' },
      503,
      origin,
      { 'Retry-After': '5' },
    );
  } finally {
    clearTimeout(timer);
  }
}

async function forwardMcp(req: Request, env: Env, payload: unknown, origin: string): Promise<Response> {
  const url = new URL(req.url);
  const upstream = `${env.BACKEND_URL.replace(/\/+$/, '')}/mcp`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'X-Pabandi-Mcp-Origin': url.origin,
  };
  for (const h of [
    'authorization',
    'x-payment',
    'x-api-key',
    'x-agent-passport',
    'x-pabandi-timestamp',
    'x-pabandi-signature',
    'x-pabandi-signed-headers',
  ]) {
    const v = req.headers.get(h);
    if (v) headers[h] = v;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(upstream, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err: any) {
    const aborted = err?.name === 'AbortError';
    return json(
      rpcError(
        (payload as any)?.id ?? null,
        RPC_UPSTREAM_UNAVAILABLE,
        aborted
          ? `Pabandi API did not respond within ${UPSTREAM_TIMEOUT_MS}ms. No action was taken.`
          : `Pabandi API is unreachable from the edge. No action was taken. (${err?.message ?? 'unknown error'})`,
        { upstream, retryable: true },
      ),
      503,
      origin,
      { 'Retry-After': '5' },
    );
  } finally {
    clearTimeout(timer);
  }

  const passthrough: Record<string, string> = {};
  for (const h of FORWARDED_RESPONSE_HEADERS) {
    const v = res.headers.get(h);
    if (v) passthrough[h] = v;
  }
  return new Response(res.body, {
    status: res.status,
    headers: { ...corsHeaders(origin), ...passthrough },
  });
}

async function handleRequest(req: Request, env: Env): Promise<Response> {
  const origin = req.headers.get('Origin') || '*';
  const url = new URL(req.url);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (isPassthroughPath(url.pathname)) {
    return proxyRaw(req, env, origin);
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/mcp')) {
    return json(
      rpcError(null, -32600, 'Use POST with JSON-RPC 2.0 for MCP requests.'),
      405,
      origin,
      {
        Allow: 'POST',
        'WWW-Authenticate': `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource"`,
      },
    );
  }

  if (req.method !== 'POST') {
    return json(rpcError(null, -32600, 'Invalid Request: this endpoint accepts POST only.'), 405, origin);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json(rpcError(null, -32700, 'Parse error: body is not valid JSON.'), 400, origin);
  }
  if (body?.jsonrpc !== '2.0' || !body.method) {
    return json(rpcError(body?.id ?? null, -32600, 'Invalid Request: expected {"jsonrpc":"2.0","method":...}.'), 400, origin);
  }

  const { id, method, params } = body;

  try {
    switch (method) {
      case 'initialize':
        return json(
          jsonRpc(id, {
            protocolVersion: params?.protocolVersion || PROTOCOL_VERSION,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: {
              name: SERVER_NAME,
              version: SERVER_VERSION,
              title: 'Pabandi Contact OS & Trust OS',
            },
            instructions:
              'Pabandi Contact OS & Trust OS — build and operate a live CRM with verifiable trust. ' +
              'Authenticate via OAuth 2.1 (auto-discovered at /.well-known/oauth-protected-resource) or Bearer <pab_live_...>. ' +
              'Read pabandi://crm/workspace or call pabandi_crm_dashboard to inspect the workspace, use prompts/list for ready-made CRM workflows, and call tools/list for all Contact OS, CRM Builder, Trust OS, and Sulha tools.',
          }),
          200,
          origin,
          { 'MCP-Protocol-Version': PROTOCOL_VERSION },
        );

      case 'notifications/initialized':
      case 'notifications/cancelled':
      case 'initialized':
        return new Response(null, { status: 202, headers: corsHeaders(origin) });

      case 'tools/list':
      case 'tools/call':
      case 'resources/list':
      case 'resources/templates/list':
      case 'resources/read':
      case 'prompts/list':
      case 'prompts/get':
      case 'ping':
        return await forwardMcp(req, env, body, origin);

      default:
        return json(
          rpcError(
            id ?? null,
            -32601,
            `Method not found: ${method}. Supported methods: tools/*, resources/*, prompts/*, ping.`,
          ),
          404,
          origin,
        );
    }
  } catch (err: any) {
    return json(rpcError(id ?? null, RPC_INTERNAL, `Edge handler failed: ${err?.message ?? 'unknown error'}`), 500, origin);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(req, env);
    } catch (err: any) {
      return new Response(
        JSON.stringify(rpcError(null, RPC_INTERNAL, 'Edge error.', { message: err?.message ?? 'unknown' })),
        { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders(req.headers.get('Origin') || '*') } },
      );
    }
  },
};
