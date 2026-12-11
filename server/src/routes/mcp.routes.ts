import { Router, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthRequest } from '../middleware/auth.middleware';
import { optionalAgentAuth } from '../middleware/agentAuth.middleware';
import { verifyAgentHmac } from '../middleware/agentHmac.middleware';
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

const enforceMcpHmac = (req: AuthRequest, res: Response, next: NextFunction) => {
  const rpcMethod = req.body?.method;
  const toolName = req.body?.params?.name;
  if ((req.user as any)?.agentKeyId && rpcMethod === 'tools/call' && HMAC_REQUIRED_MCP_TOOLS.has(toolName)) {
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
  res.json(result);
});

router.get('/', (_req: AuthRequest, res: Response) => {
  res.setHeader('Allow', 'POST');
  res.status(405).json({ error: 'Method not allowed. Use POST with JSON-RPC.' });
});

export default router;
