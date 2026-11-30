import { Router } from 'express';

const router = Router();

/**
 * Lightweight, always-available REST description for the surfaces agents and
 * integrations actually use. It is intentionally generated from a constant
 * rather than hand-maintained YAML that drifts away from the router.
 */
const spec = {
  openapi: '3.0.3',
  info: {
    title: 'Pabandi API',
    version: '1.0.0',
    description: 'CRM, bookings, escrow, trust and payouts for AI agents and businesses.',
  },
  servers: [{ url: 'https://pabandi.onrender.com/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      apiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' },
    },
    schemas: {
      Client: {
        type: 'object',
        properties: {
          id: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' },
          phone: { type: 'string' }, company: { type: 'string' }, status: { type: 'string' },
          stage: { type: 'string' }, customData: { type: 'object' },
        },
      },
      Deal: {
        type: 'object',
        properties: {
          id: { type: 'string' }, title: { type: 'string' }, value: { type: 'number' },
          stage: { type: 'string' }, probability: { type: 'number' }, clientId: { type: 'string' },
        },
      },
      Task: {
        type: 'object',
        properties: {
          id: { type: 'string' }, title: { type: 'string' }, status: { type: 'string' },
          priority: { type: 'string' }, dueDate: { type: 'string', format: 'date-time' },
          assignedTo: { type: 'string' },
        },
      },
      SavedView: {
        type: 'object',
        properties: {
          id: { type: 'string' }, objectType: { type: 'string' }, name: { type: 'string' },
          filters: { type: 'object' }, isShared: { type: 'boolean' },
        },
      },
      AutomationRule: {
        type: 'object',
        properties: {
          id: { type: 'string' }, name: { type: 'string' }, triggerObject: { type: 'string' },
          triggerEvent: { type: 'string' }, conditions: { type: 'array', items: { type: 'object' } },
          actions: { type: 'array', items: { type: 'object' } }, enabled: { type: 'boolean' },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/crm/clients': {
      get: {
        summary: 'List clients (paginated, searchable)',
        parameters: [
          { in: 'query', name: 'page', schema: { type: 'integer' } },
          { in: 'query', name: 'limit', schema: { type: 'integer' } },
          { in: 'query', name: 'search', schema: { type: 'string' } },
          { in: 'query', name: 'sortBy', schema: { type: 'string' } },
        ],
        responses: { 200: { description: 'Client list', content: { 'application/json': { schema: { type: 'object' } } } } },
      },
      post: {
        summary: 'Create a client',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Client' } } } },
        responses: { 201: { description: 'Created' } },
      },
    },
    '/crm/clients/{id}': {
      get: { summary: 'Get a client', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Client' } } },
      put: { summary: 'Update a client', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Updated' } } },
      delete: { summary: 'Delete a client (owner/admin)', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Deleted' } } },
    },
    '/crm/clients/bulk': {
      patch: { summary: 'Bulk status change (owner/admin)', responses: { 200: { description: 'Updated count' } } },
    },
    '/crm/deals': {
      get: { summary: 'List deals', responses: { 200: { description: 'Deal list' } } },
      post: { summary: 'Create a deal', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Deal' } } } }, responses: { 201: { description: 'Created' } } },
    },
    '/crm/tasks': {
      get: { summary: 'List tasks', responses: { 200: { description: 'Task list' } } },
      post: { summary: 'Create a task', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Task' } } } }, responses: { 200: { description: 'Created' } } },
    },
    '/crm/companies': {
      get: { summary: 'List companies', responses: { 200: { description: 'Company list' } } },
      post: { summary: 'Create a company', responses: { 201: { description: 'Created' } } },
    },
    '/crm/notes': {
      get: { summary: 'List notes for a client or deal', responses: { 200: { description: 'Notes' } } },
      post: { summary: 'Create a note', responses: { 201: { description: 'Created' } } },
    },
    '/crm/comments': {
      get: { summary: 'List comments for a record', responses: { 200: { description: 'Comments' } } },
      post: { summary: 'Add a comment', responses: { 201: { description: 'Created' } } },
    },
    '/crm/views': {
      get: { summary: 'List saved views for an object', parameters: [{ in: 'query', name: 'objectType', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Views' } } },
      post: { summary: 'Save a view', responses: { 201: { description: 'Created' } } },
    },
    '/crm/automations': {
      get: { summary: 'List automation rules', responses: { 200: { description: 'Rules' } } },
      post: { summary: 'Create an automation rule', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AutomationRule' } } } }, responses: { 201: { description: 'Created' } } },
    },
    '/crm/search': {
      get: { summary: 'Unified search across CRM objects', parameters: [{ in: 'query', name: 'q', required: true, schema: { type: 'string', minLength: 2 } }], responses: { 200: { description: 'Results' } } },
    },
    '/agents/keys': {
      get: { summary: 'List agent API keys', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Keys' } } },
      post: { summary: 'Create an agent API key', responses: { 201: { description: 'Created key (shown once)' } } },
    },
    '/trust/verify-disclosure': {
      post: {
        summary: 'Verify a trust proof. Both legacy ES256 band credentials and SD-JWT presentations (containing ~) are accepted; returns valid/band/meetsThreshold without a generated answer.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['credential'], properties: { credential: { type: 'string' }, audienceBusinessId: { type: 'string' }, threshold: { type: 'number' } } } } } },
        responses: { 200: { description: 'Verification result (valid may be false)' } },
      },
    },
    '/auth/social/microsoft/config': {
      get: { summary: 'Whether Microsoft Entra sign-in is configured (button visibility)', responses: { 200: { description: '{ enabled, provider, tenantConfigured }' } } },
    },
    '/auth/social/microsoft': {
      get: { summary: 'Start Microsoft Entra sign-in (PKCE + signed state)', responses: { 302: { description: 'Redirect to login.microsoftonline.com' }, 503: { description: 'Not configured' } } },
    },
    '/auth/social/microsoft/callback': {
      get: { summary: 'Verify id_token and issue a Pabandi session', responses: { 302: { description: 'Redirect to the SPA callback with tokens' } } },
    },
    '/agents/tools': {
      get: { summary: 'List MCP tools', responses: { 200: { description: 'Tool manifest' } } },
    },
    '/agents/search': {
      get: {
        summary: 'Search Pabandi docs and API surface (Cloudflare Search-for-Agents compatible); returns Markdown excerpts with sources',
        parameters: [
          { in: 'query', name: 'q', required: true, schema: { type: 'string', minLength: 2 } },
          { in: 'query', name: 'limit', required: false, schema: { type: 'integer', minimum: 1, maximum: 10, default: 5 } },
        ],
        responses: { 200: { description: 'Search response with Markdown and source results' }, 400: { description: 'Missing q' } },
      },
    },
    '/.well-known/search': {
      get: {
        summary: 'Cloudflare-compatible Search for Agents endpoint; returns Markdown, not a generated answer',
        parameters: [
          { in: 'query', name: 'q', required: true, schema: { type: 'string', minLength: 2 } },
          { in: 'query', name: 'limit', required: false, schema: { type: 'integer', minimum: 1, maximum: 10, default: 5 } },
        ],
        responses: { 200: { description: 'text/markdown excerpts with sources' }, 400: { description: 'Missing q' } },
      },
    },
    '/agents/context': {
      get: { summary: 'Resolve the agent key tenant, scopes and spend budget', security: [{ apiKey: [] }], responses: { 200: { description: 'Agent context' } } },
    },
    '/agents/crm/search': {
      get: { summary: 'Tenant-scoped CRM search (crm_read)', security: [{ apiKey: [] }], parameters: [{ in: 'query', name: 'q', required: true, schema: { type: 'string', minLength: 2 } }], responses: { 200: { description: 'Results' } } },
    },
    '/agents/crm/clients': {
      post: { summary: 'Create or update a client by email/phone (crm_write)', security: [{ apiKey: [] }], responses: { 201: { description: 'Client' } } },
    },
    '/agents/crm/clients/{id}': {
      get: { summary: 'Full 360-degree client record (crm_read)', security: [{ apiKey: [] }], parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Client record' } } },
    },
    '/agents/crm/tasks': {
      post: { summary: 'Create a follow-up task (crm_write)', security: [{ apiKey: [] }], responses: { 201: { description: 'Task' } } },
    },
    '/agents/crm/reports/{kind}': {
      get: { summary: 'Tenant CRM aggregates (reports)', security: [{ apiKey: [] }], parameters: [{ in: 'path', name: 'kind', required: true, schema: { type: 'string', enum: ['pipeline', 'revenue', 'activity'] } }], responses: { 200: { description: 'Report' } } },
    },
    '/agents/audit': {
      get: { summary: 'Read this key’s own action audit log (audit)', security: [{ apiKey: [] }], responses: { 200: { description: 'Audit rows' } } },
    },
    '/agents/crm/clients/{id}/intelligence': {
      get: { summary: 'Client intelligence from canonical trust signals (crm_read)', security: [{ apiKey: [] }], parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Score, band, factors, recommendations' }, 404: { description: 'Client not found' } } },
    },
    '/agents/crm/clients/{id}/terms-recommendation': {
      get: { summary: 'Score-derived deposit/terms recommendation (crm_read)', security: [{ apiKey: [] }], parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Terms' } } },
    },
    '/agents/crm/clients/{id}/wallet-screenings': {
      get: { summary: 'Persisted wallet screening history for a tenant client (crm_read)', security: [{ apiKey: [] }], parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Screening rows' } } },
    },
    '/agents/crm/quotes/{quoteRef}': {
      get: { summary: 'Read a quote in the key tenant (crm_read)', security: [{ apiKey: [] }], parameters: [{ in: 'path', name: 'quoteRef', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Quote' } } },
    },
    '/agents/crm/quotes/{quoteRef}/accept': {
      post: { summary: 'Record quote acceptance status only — never moves money (crm_write, audited)', security: [{ apiKey: [] }], parameters: [{ in: 'path', name: 'quoteRef', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Accepted status' } } },
    },
    '/agents/meta/objects': {
      get: { summary: 'Discover custom objects and fields in the key tenant (crm_read)', security: [{ apiKey: [] }], responses: { 200: { description: 'Object definitions' } } },
    },
    '/agents/meta/objects/{name}/records': {
      get: { summary: 'List records of a tenant custom object (crm_read)', security: [{ apiKey: [] }], parameters: [{ in: 'path', name: 'name', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Records' } } },
    },
    '/agents/notifications': {
      get: { summary: 'Read the key owner’s notifications (identity)', security: [{ apiKey: [] }], responses: { 200: { description: 'Notifications' } } },
    },
    '/agents/trust/verify-attestation': {
      post: { summary: 'Verify a PTP attestation or agent passport offline. Verification only; no issuance.', responses: { 200: { description: 'Verification result' } } },
    },
    '/meta/objects': {
      get: { summary: 'Discover custom objects and their fields (generated schema)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Object definitions' } } },
    },
    '/meta/objects/{name}/records': {
      get: { summary: 'List records of a custom object', parameters: [{ in: 'path', name: 'name', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Records' } } },
      post: { summary: 'Create a record in a custom object', parameters: [{ in: 'path', name: 'name', required: true, schema: { type: 'string' } }], responses: { 201: { description: 'Record' } } },
    },
  },
};

router.get('/openapi.json', (_req, res) => res.json(spec));

export default router;
