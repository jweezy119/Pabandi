import { Router, Request, Response } from 'express';
import express from 'express';
import { vcJwks } from '../trust/vcKeys';
import { receiptPublicJwk, receiptPublicKeyPem } from '../services/agentReceipts.service';
import { receiptSigningConfigured } from '../services/agentReceiptStore.service';
import { searchAgentDocs, SEARCH_DISCOVERY } from '../services/agentSearch.service';
import { AGENT_API_BASE, AGENT_MCP_ORIGIN, AGENT_MCP_URL, SITE_URL } from '../mcp/agentEndpoint';

const router = Router();

router.get('/pabandi-keys.json', (_req: Request, res: Response) => {
  const keys: unknown[] = [];
  try {
    keys.push(...vcJwks().keys);
  } catch {
    // VC_SIGNING_PRIVATE_KEY may not be set in minimal environments
  }
  if (receiptSigningConfigured()) {
    try {
      keys.push(receiptPublicJwk());
    } catch {
      // Skip malformed receipt key
    }
  }
  if (keys.length === 0) {
    return res.status(503).json({
      error: 'VC_SIGNING_PRIVATE_KEY is not configured',
    });
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.json({ keys });
});

router.get('/agent-receipt-key.pem', (_req: Request, res: Response) => {
  if (!receiptSigningConfigured()) {
    return res.status(503).json({
      error: 'AGENT_RECEIPT_PRIVATE_KEY is not configured',
    });
  }
  res.setHeader('Content-Type', 'application/x-pem-file; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.send(receiptPublicKeyPem());
});

/**
 * Cloudflare "Search for Agents" contract at /.well-known/search.
 * GET ?q=... or the HTTP QUERY method (text/plain or JSON {"q": "..."}).
 * Returns retrieved Markdown excerpts with sources — never a generated answer.
 */
async function handleSearch(req: Request, res: Response) {
  let query: string;
  if (req.method === 'GET') {
    query = String(req.query.q || '');
  } else {
    const body: any = (req as any).body;
    if (typeof body === 'string') query = body;
    else if (body && typeof body.q === 'string') query = body.q;
    else query = String(req.query.q || '');
  }

  query = String(query).trim().slice(0, 500);
  if (!query) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(400).send('Missing query. Use GET ?q=... or QUERY with a text/plain or JSON body.');
  }

  try {
    const result = await searchAgentDocs(query, Number(req.query.limit) || 5);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    // Excerpts come from public docs; a short cache is safe and keeps agents
    // from hammering the endpoint on a single discovery pass.
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Pabandi-Search-Source', result.source);
    return res.send(result.markdown);
  } catch (error: any) {
    return res.status(400).type('text/plain').send(error.message || 'Search failed');
  }
}

const parseQueryBody = [express.json(), express.text({ type: 'text/plain' })];
router.get('/search', handleSearch);
router.all('/search', ...parseQueryBody, handleSearch);

/** Discovery metadata for agents that do not read HTML <meta> tags. */
router.get('/search-metadata.json', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ success: true, data: SEARCH_DISCOVERY });
});

/**
 * Google / Linux Foundation Agent2Agent (A2A) Agent Card + Pabandi Agent Manifest
 * served at /.well-known/agent.json and /.well-known/agent-card.json.
 */
export function buildA2AAgentCard() {
  return {
    name: 'Pabandi Contact OS & Trust OS',
    description:
      'Live CRM (Contact OS), dynamic CRM Builder, portable Trust Passports (PTP), Webacy Solana wallet screening, non-custodial escrow, and Sulha dispute resolution for personal AI assistants and autonomous agents.',
    url: AGENT_API_BASE,
    version: '1.2.0',
    documentationUrl: `${SITE_URL}/llms.txt`,
    provider: {
      organization: 'Pabandi',
      url: SITE_URL,
    },
    capabilities: {
      streaming: true,
      pushNotifications: false,
      stateTransitionHistory: true,
    },
    authentication: {
      schemes: ['OAuth2', 'Bearer'],
      oauthProtectedResourceMetadata: `${AGENT_MCP_ORIGIN}/.well-known/oauth-protected-resource`,
      oauthAuthorizationServerMetadata: `${AGENT_MCP_ORIGIN}/.well-known/oauth-authorization-server`,
      openidConfiguration: `${AGENT_MCP_ORIGIN}/.well-known/openid-configuration`,
    },
    defaultInputModes: ['application/json', 'text/plain'],
    defaultOutputModes: ['application/json', 'text/markdown'],
    endpoints: {
      mcpStreamableHttp: AGENT_MCP_URL,
      mcpSse: `${AGENT_MCP_ORIGIN}/mcp/sse`,
      openapiActions: `${AGENT_API_BASE}/openapi-actions.json`,
      openapiFull: `${AGENT_API_BASE}/api/v1/openapi.json`,
      restToolInvoke: `${AGENT_API_BASE}/api/v1/agents/invoke/{toolName}`,
      x402Catalog: `${AGENT_API_BASE}/api/v1/agents/x402`,
      jwks: `${AGENT_API_BASE}/.well-known/pabandi-keys.json`,
      receiptPublicKeyPem: `${AGENT_API_BASE}/.well-known/agent-receipt-key.pem`,
      searchForAgents: `${AGENT_API_BASE}/.well-known/search?q={query}`,
    },
    skills: [
      {
        id: 'contact-os-crm',
        name: 'Contact OS CRM Workspace',
        description: 'Manage clients, Client 360 dossiers, deal pipelines, follow-up tasks, jobs, quotes, and invoices.',
        tags: ['crm', 'clients', 'deals', 'quotes', 'invoices', 'jobs'],
        examples: [
          'Show my CRM pipeline and overdue follow-up tasks',
          'Prepare a trust-gated milestone quote for client Sara',
        ],
      },
      {
        id: 'crm-builder',
        name: 'Dynamic CRM Builder & Blueprints',
        description: 'Tailor a custom CRM by installing blueprint templates or creating custom objects and typed fields.',
        tags: ['crm-builder', 'custom-objects', 'templates'],
        examples: [
          'Set up a custom CRM for my property management business',
          'Add a Vehicle custom object with VIN, service due date, and owner fields',
        ],
      },
      {
        id: 'trust-os-passport',
        name: 'Trust OS Passports & Wallet Screening',
        description: 'Read Trust Passports, verify PTP Ed25519 attestations, explain client reliability scores, and screen Solana wallets via Webacy.',
        tags: ['trust', 'passport', 'reputation', 'solana', 'webacy'],
        examples: [
          'Check my Trust OS passport scores and issue a selective disclosure link',
          'Screen Solana wallet address before funding escrow',
        ],
      },
      {
        id: 'sulha-disputes',
        name: 'Sulha Dispute Resolution',
        description: 'List, open, and submit evidence on Sulha arbitration cases.',
        tags: ['disputes', 'arbitration', 'sulha', 'escrow'],
        examples: ['List my open Sulha disputes and submit delivery photo evidence'],
      },
    ],
  };
}

router.get('/agent.json', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(buildA2AAgentCard());
});

router.get('/agent-card.json', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(buildA2AAgentCard());
});

/**
 * Pabandi Verified Supply & Settlement Manifest (RFC 0001).
 * Free and unauthenticated so external agents can discover supply endpoints,
 * supported settlement rails, MCP endpoint, and trust verification URL.
 */
export const PABANDI_SUPPLY_MANIFEST = {
  protocol: 'pabandi-supply/1',
  verticals: ['auto_repair'],
  region: 'US-IL',
  rails: ['square', 'solana-usdc', 'x402'],
  mcp_endpoint: '/mcp',
  trust_verify_url: '/api/v1/trust/verify',
} as const;

router.get('/pabandi-supply.json', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(PABANDI_SUPPLY_MANIFEST);
});

export default router;
