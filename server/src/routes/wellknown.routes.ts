import { Router, Request, Response } from 'express';
import express from 'express';
import { vcJwks } from '../trust/vcKeys';
import { searchAgentDocs, SEARCH_DISCOVERY } from '../services/agentSearch.service';

const router = Router();

router.get('/pabandi-keys.json', (_req: Request, res: Response) => {
  try {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(vcJwks());
  } catch {
    res.status(503).json({
      error: 'VC_SIGNING_PRIVATE_KEY is not configured',
    });
  }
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

export default router;
