import crypto from 'crypto';
import { Router, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthRequest } from '../middleware/auth.middleware';
import { optionalAgentAuth } from '../middleware/agentAuth.middleware';
import { verifyAgentHmac } from '../middleware/agentHmac.middleware';
import { enforceMcpX402 } from '../middleware/x402Supply.middleware';
import { AGENT_MCP_ORIGIN } from '../mcp/agentEndpoint';
import { handleRpc } from '../mcp/pabandiMcpServer';

const router = Router();

const mcpRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

const HMAC_REQUIRED_MCP_TOOLS = new Set([
  'pabandi_create_booking',
  'pabandi_mark_checkin',
  'pabandi_release_escrow',
  'pabandi_refund_booking',
  'pabandi_request_payout',
]);

function wwwAuthenticateHeader(req: AuthRequest): string {
  const origin = req.header('x-pabandi-mcp-origin')?.trim() || AGENT_MCP_ORIGIN;
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `Bearer resource_metadata="${cleanOrigin}/.well-known/oauth-protected-resource"`;
}

const enforceMcpHmac = (req: AuthRequest, res: Response, next: NextFunction) => {
  const rpcMethod = req.body?.method;
  const toolName = req.body?.params?.name;
  if ((req.user as any)?.agentKeyId && rpcMethod === 'tools/call' && HMAC_REQUIRED_MCP_TOOLS.has(toolName)) {
    // OAuth-connected personal assistants (Meta Muse, Claude, etc.) do not compute
    // custom HMAC headers; return a clean, structured JSON-RPC remediation pointing
    // to Pabandi's quote/invoice/approval flows instead of an opaque 401.
    if ((req.user as any)?.authMethod === 'oauth' && !req.header('x-pabandi-signature')) {
      res.setHeader('MCP-Protocol-Version', '2025-06-18');
      return res.json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                code: 'HMAC_REQUIRED',
                error: `${toolName} is a money-moving tool that requires HMAC request signing.`,
                remediation:
                  'Personal assistants connected via OAuth cannot execute raw money-moving tools directly. Instead, create a shareable quote (pabandi_crm_create_quote) or invoice (pabandi_crm_create_invoice) and send the public approval/payment link to the user, or use a server-side agent API key with HMAC signing.',
              }),
            },
          ],
          isError: true,
        },
      });
    }
    return verifyAgentHmac(req as any, res, next);
  }
  return next();
};

function extractKyaErrorPayload(rpcResponse: any): { code: 'KYA_REQUIRED'; verify_url: string; [k: string]: unknown } | null {
  try {
    const text = rpcResponse?.result?.content?.[0]?.text;
    if (typeof text !== 'string') return null;
    const parsed = JSON.parse(text);
    if (parsed && parsed.code === 'KYA_REQUIRED') {
      return parsed;
    }
  } catch {
    // Not a KYA JSON payload
  }
  return null;
}

function attachX402Context(req: AuthRequest, user?: AuthRequest['user']): any {
  const x402Payment = (req as any).x402Payment;
  if (!x402Payment) return user;
  if (user) {
    return { ...user, x402Payment };
  }
  return {
    id: 'x402_external_agent',
    email: 'x402-agent@pabandi.local',
    role: 'USER',
    agentId: x402Payment.payer || 'x402_external_agent',
    x402Payment,
  };
}

router.post('/', mcpRateLimiter, optionalAgentAuth, enforceMcpX402, enforceMcpHmac, async (req: AuthRequest, res: Response) => {
  const effectiveUser = attachX402Context(req, req.user);
  const result = await handleRpc(req.body, effectiveUser);
  if (result === null) {
    res.status(202).end();
    return;
  }
  res.setHeader('MCP-Protocol-Version', '2025-06-18');
  // Surface RFC 9728 OAuth discovery metadata when an unauthenticated client hits an auth-gated call
  if (!req.user) {
    res.setHeader('WWW-Authenticate', wwwAuthenticateHeader(req));
  }
  const kyaErr = extractKyaErrorPayload(result);
  if (kyaErr) {
    return res.status(403).json({
      ...result,
      code: kyaErr.code,
      verify_url: kyaErr.verify_url,
    });
  }
  res.json(result);
});

router.get('/', (req: AuthRequest, res: Response) => {
  res.setHeader('Allow', 'POST');
  if (!req.header('authorization') && !req.header('x-api-key')) {
    res.setHeader('WWW-Authenticate', wwwAuthenticateHeader(req));
  }
  res.status(405).json({
    error: 'Method not allowed on Streamable HTTP /mcp. Use POST /mcp with JSON-RPC, or GET /mcp/sse for legacy MCP HTTP+SSE clients.',
  });
});

// ── Legacy MCP HTTP+SSE Transport (GET /mcp/sse + POST /mcp/messages) ───────
// Supports older MCP clients (Claude Desktop legacy, Cline, Zed, Goose, Raycast, LangChain/CrewAI MCP adapters).
interface SseSession {
  res: Response;
  user?: AuthRequest['user'];
  heartbeat: NodeJS.Timeout;
  lastActiveAt: number;
}

const sseSessions = new Map<string, SseSession>();
const SSE_IDLE_TTL_MS = 30 * 60 * 1000;

function pruneSseSessions() {
  const cutoff = Date.now() - SSE_IDLE_TTL_MS;
  for (const [id, session] of sseSessions.entries()) {
    if (session.lastActiveAt < cutoff) {
      clearInterval(session.heartbeat);
      try {
        session.res.end();
      } catch {
        // Ignore already-closed socket
      }
      sseSessions.delete(id);
    }
  }
}

router.get('/sse', mcpRateLimiter, optionalAgentAuth, (req: AuthRequest, res: Response) => {
  pruneSseSessions();
  const sessionId = crypto.randomBytes(16).toString('hex');

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const endpointPath = `/mcp/messages?sessionId=${sessionId}`;
  res.write(`event: endpoint\ndata: ${endpointPath}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseSessions.delete(sessionId);
    }
  }, 25_000);

  sseSessions.set(sessionId, {
    res,
    user: req.user,
    heartbeat,
    lastActiveAt: Date.now(),
  });

  req.on('close', () => {
    clearInterval(heartbeat);
    sseSessions.delete(sessionId);
  });
});

router.post('/messages', mcpRateLimiter, optionalAgentAuth, enforceMcpX402, enforceMcpHmac, async (req: AuthRequest, res: Response) => {
  const sessionId = String(req.query.sessionId || '');
  const session = sessionId ? sseSessions.get(sessionId) : undefined;
  const effectiveUser = attachX402Context(req, req.user || session?.user);

  const result = await handleRpc(req.body, effectiveUser);
  if (session) {
    session.lastActiveAt = Date.now();
    if (result !== null) {
      try {
        session.res.write(`event: message\ndata: ${JSON.stringify(result)}\n\n`);
      } catch {
        // Socket closed mid-flight; fall back to HTTP body below
      }
    }
    res.status(202).json({ accepted: true });
    return;
  }

  if (result === null) {
    res.status(202).end();
    return;
  }
  res.setHeader('MCP-Protocol-Version', '2025-06-18');
  if (!effectiveUser) {
    res.setHeader('WWW-Authenticate', wwwAuthenticateHeader(req));
  }
  res.json(result);
});

export default router;
