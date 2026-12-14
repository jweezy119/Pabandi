import { Router, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthRequest } from '../middleware/auth.middleware';
import { optionalAgentAuth } from '../middleware/agentAuth.middleware';
import { verifyAgentHmac } from '../middleware/agentHmac.middleware';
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

router.post('/', mcpRateLimiter, optionalAgentAuth, enforceMcpHmac, async (req: AuthRequest, res: Response) => {
  const result = await handleRpc(req.body, req.user);
  if (result === null) {
    res.status(202).end();
    return;
  }
  res.setHeader('MCP-Protocol-Version', '2025-06-18');
  // Surface RFC 9728 OAuth discovery metadata when an unauthenticated client hits an auth-gated call
  if (!req.user) {
    res.setHeader('WWW-Authenticate', wwwAuthenticateHeader(req));
  }
  res.json(result);
});

router.get('/', (req: AuthRequest, res: Response) => {
  res.setHeader('Allow', 'POST');
  if (!req.header('authorization') && !req.header('x-api-key')) {
    res.setHeader('WWW-Authenticate', wwwAuthenticateHeader(req));
  }
  res.status(405).json({ error: 'Method not allowed. Use POST with JSON-RPC.' });
});

export default router;
