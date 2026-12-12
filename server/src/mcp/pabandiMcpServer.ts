import { AgentToolUser } from '../services/agentTools.service';
import { agentToolHandlers } from '../services/agentTools.handlers';
import { TOOL_SCOPES, userHasScope } from '../services/agentScopes.service';
import { evaluatePolicy } from '../services/agentPolicy.service';
import { recordToolReceipt } from '../services/agentReceiptStore.service';

export interface McpToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  requiresAuth: boolean;
  annotations?: McpToolAnnotations;
}

export const MCP_PROTOCOL_VERSION = '2025-06-18';

const TOOL_ANNOTATIONS: Record<string, McpToolAnnotations> = {
  pabandi_list_businesses: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_get_business: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_create_booking: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  pabandi_get_booking: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_mark_checkin: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_release_escrow: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  pabandi_refund_booking: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  pabandi_verify_passport: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_screen_wallet: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  pabandi_request_payout: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  pabandi_get_payout_history: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_get_paid_proof: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_get_my_paid_proofs: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_get_identity: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_search_auto_repair: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_book_auto_repair: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  pabandi_check_shop_trust: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_search: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_ai_status: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_ai_classify: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_ai_concierge: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_get_booking_risk: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_agent_context: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_search: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_get_client: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_upsert_client: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  pabandi_crm_upsert_deal: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_crm_add_task: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_crm_log_activity: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_crm_create_quote: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_crm_report: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_agent_audit: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_client_intelligence: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_recommend_terms: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_get_quote: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_accept_quote: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_meta_objects: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_meta_records: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_wallet_screening_history: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_agent_notifications: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_trust_attestation_verify: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_policy_check: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_receipt_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_receipt_verify: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_receipt_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
};

const RAW_TOOLS: McpTool[] = [
  {
    name: 'pabandi_list_businesses',
    description: 'List active businesses for booking, with optional city, category, search, and cursor pagination.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        cursor: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 100 },
        city: { type: 'string' },
        category: { type: 'string' },
        query: { type: 'string' },
        search: { type: 'string' },
        location: { type: 'string' },
      },
    },
  },
  {
    name: 'pabandi_get_business',
    description: 'Get one business by ID.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: { businessId: { type: 'string' } },
      required: ['businessId'],
    },
  },
  {
    name: 'pabandi_create_booking',
    description: 'Create a booking and its escrow record. Requires authentication.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        businessId: { type: 'string' },
        slotStart: { type: 'string', format: 'date-time' },
        slotEnd: { type: 'string', format: 'date-time' },
        serviceType: { type: 'string' },
        numberOfGuests: { type: 'number' },
        depositAmount: { type: 'number' },
      },
      required: ['businessId', 'slotStart', 'slotEnd', 'serviceType'],
    },
  },
  {
    name: 'pabandi_get_booking',
    description: 'Get a booking you are a party to, with its escrow state.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { bookingId: { type: 'string' } },
      required: ['bookingId'],
    },
  },
  {
    name: 'pabandi_mark_checkin',
    description: 'Mark a booking as attended. A verified check-in moves escrow to conditions_met; an overridden check-in opens a dispute.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        bookingId: { type: 'string' },
        locationVerified: { type: 'boolean' },
        distanceMeters: { type: 'number' },
        overrideReason: { type: 'string' },
      },
      required: ['bookingId', 'locationVerified'],
    },
  },
  {
    name: 'pabandi_release_escrow',
    description: 'Release a booking escrow to the business after verified completion. Requires business owner or admin.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        bookingId: { type: 'string' },
        reason: { type: 'string' },
        rail: { type: 'string', enum: ['solana_pay', 'x402', 'stripe_connect', 'circle', 'square', 'raast'] },
        txHash: { type: 'string' },
        receiptRef: { type: 'string' },
      },
      required: ['bookingId'],
    },
  },
  {
    name: 'pabandi_refund_booking',
    description: 'Refund a booking deposit under policy. Requires client, business owner, or admin.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        bookingId: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['bookingId'],
    },
  },
  {
    name: 'pabandi_verify_passport',
    description: 'Verify a Pabandi trust disclosure or passport signature.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        credential: { type: 'string' },
        payload: { type: 'object' },
        audienceBusinessId: { type: 'string' },
        threshold: { type: 'number', minimum: 0, maximum: 100 },
      },
    },
  },
  {
    name: 'pabandi_screen_wallet',
    description:
      'Screen a Solana wallet address for on-chain threat score, drainer activity, and sanctions risk via Webacy Risk Intelligence before funding escrow.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        walletAddress: {
          type: 'string',
          description: 'Base58-encoded Solana wallet address to screen.',
        },
      },
      required: ['walletAddress'],
    },
  },
  {
    name: 'pabandi_request_payout',
    description: 'Request a USDC payout to a local rail, bank, or connected account. Requires authentication.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        amountUsdc: { type: 'number', exclusiveMinimum: 0 },
        method: { type: 'string', enum: ['BANK', 'CONNECT', 'LOCAL', 'CASHAPP'] },
        destinationRef: { type: 'string' },
      },
      required: ['amountUsdc'],
    },
  },
  {
    name: 'pabandi_get_payout_history',
    description: 'Get the authenticated user\'s payout history.',
    requiresAuth: true,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_get_paid_proof',
    description: 'Get a public payment proof by its public ID.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: { publicId: { type: 'string' } },
      required: ['publicId'],
    },
  },
  {
    name: 'pabandi_get_my_paid_proofs',
    description: 'Get the authenticated worker\'s payment proofs.',
    requiresAuth: true,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_get_identity',
    description: 'Return the authenticated agent or user identity.',
    requiresAuth: true,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_search_auto_repair',
    description: 'Search US auto repair shops by zip code / location and service type (e.g. "brakes"). Returns shops, ML Trust Scores (Fair Price & Communication), and next available bay.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        location: { type: 'string', description: 'US zip code, city, or address' },
        serviceType: { type: 'string', description: 'Requested repair service (e.g. "brakes", "oil change", "diagnostic")' },
      },
      required: ['location', 'serviceType'],
    },
  },
  {
    name: 'pabandi_book_auto_repair',
    description: 'Book an auto repair order on behalf of a car owner. Decodes the vehicle VIN via NHTSA, creates a RepairOrder (isBookedByAgent: true), runs the AI Fair-Price Guardrail, and triggers an SMS Magic Link for the owner to approve & fund the deposit. Requires an agent API key with booking scope.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        shopId: { type: 'string', description: 'Target auto repair shop Business ID' },
        vehicleVin: { type: 'string', description: 'Vehicle Identification Number (VIN)' },
        serviceType: { type: 'string', description: 'Repair service requested (e.g. "brakes")' },
        clientPhone: { type: 'string', description: 'Car owner US phone number for SMS Magic Link' },
        clientName: { type: 'string', description: 'Optional car owner name' },
        licensePlate: { type: 'string', description: 'Optional license plate' },
      },
      required: ['shopId', 'vehicleVin', 'serviceType', 'clientPhone'],
    },
  },
  {
    name: 'pabandi_check_shop_trust',
    description: 'Check an auto repair shop\'s ML-calculated Pabandi Trust Score including Fair Price Score, Communication Score, and verified inspection proof metrics.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        shopId: { type: 'string', description: 'Auto repair shop Business ID' },
      },
      required: ['shopId'],
    },
  },
  {
    name: 'pabandi_search',
    description: 'Search Pabandi public documentation and API surface (Cloudflare Search-for-Agents compatible). Returns Markdown excerpts with source URLs and relevance scores — retrieved content, never a generated answer. Use this before crawling individual pages. The same index is available at /.well-known/search?q=...',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 2, description: 'Keywords or a natural-language question' },
        limit: { type: 'number', minimum: 1, maximum: 10, description: 'Max excerpts to return (default 5)' },
      },
      required: ['query'],
    },
  },
  {
    name: 'pabandi_ai_status',
    description: 'Report which AI providers and the Jev decision engine are configured. Booleans only, never credentials — useful for agents deciding whether to request AI-backed work.',
    requiresAuth: false,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_ai_classify',
    description: 'Classify a customer message into intent, language and confidence using the internal NLP model chain (with deterministic fallback).',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
    },
  },
  {
    name: 'pabandi_ai_concierge',
    description: 'Natural-language business discovery: returns a ranked proposal with trust/escrow framing and alternatives. Read-only — it never books or moves funds.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        city: { type: 'string' },
        walletAddress: { type: 'string' },
      },
      required: ['query'],
    },
  },
  {
    name: 'pabandi_get_booking_risk',
    description: 'Read the latest learned risk assessment (score, band, policy, factors) for a booking.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { bookingId: { type: 'string' } },
      required: ['bookingId'],
    },
  },
  {
    name: 'pabandi_agent_context',
    description: 'Return this agent key\'s identity, resolved business tenant, scopes and remaining spend budget. Call first before CRM tools.',
    requiresAuth: true,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_crm_search',
    description: 'Unified CRM search across clients, deals, tasks and quotes. Tenant is resolved from the API key.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { q: { type: 'string', minLength: 2 } },
      required: ['q'],
    },
  },
  {
    name: 'pabandi_crm_get_client',
    description: 'Full 360-degree client record: deals, invoices, activities and channel history.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { clientId: { type: 'string' } },
      required: ['clientId'],
    },
  },
  {
    name: 'pabandi_crm_upsert_client',
    description: 'Create or update a CRM client by email or phone inside the key\'s tenant. Never accepts a tenant id.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' },
        status: { type: 'string', enum: ['ACTIVE', 'AT_RISK', 'VIP', 'INACTIVE'] },
      },
      required: ['name'],
    },
  },
  {
    name: 'pabandi_crm_upsert_deal',
    description: 'Create a CRM deal with validated stage, value and probability.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' }, value: { type: 'number' }, stage: { type: 'string' },
        clientId: { type: 'string' }, expectedCloseDate: { type: 'string' }, notes: { type: 'string' },
      },
      required: ['title', 'value'],
    },
  },
  {
    name: 'pabandi_crm_add_task',
    description: 'Create a follow-up task linked to a client or deal, with due date and priority.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' }, description: { type: 'string' }, dueDate: { type: 'string' },
        priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
        status: { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'DONE'] },
        clientId: { type: 'string' }, dealId: { type: 'string' }, assignedTo: { type: 'string' },
      },
      required: ['title'],
    },
  },
  {
    name: 'pabandi_crm_log_activity',
    description: 'Log a note, call, email or meeting against a client or deal.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['NOTE', 'CALL', 'EMAIL', 'MEETING'] },
        description: { type: 'string' }, clientId: { type: 'string' }, dealId: { type: 'string' },
      },
      required: ['description'],
    },
  },
  {
    name: 'pabandi_crm_create_quote',
    description: 'Create a milestone quote with a public estimate link. Capped at $25,000 per call.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' }, totalAmount: { type: 'number' }, clientId: { type: 'string' },
        depositPercentage: { type: 'number' }, currency: { type: 'string' },
        milestones: { type: 'array', items: { type: 'object' } },
      },
      required: ['title', 'totalAmount'],
    },
  },
  {
    name: 'pabandi_crm_report',
    description: 'Read tenant-scoped CRM aggregates: pipeline, revenue or activity.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['pipeline', 'revenue', 'activity'] },
        startDate: { type: 'string' }, endDate: { type: 'string' },
      },
      required: ['kind'],
    },
  },
  {
    name: 'pabandi_agent_audit',
    description: 'Read this agent key\'s own action audit log to reconcile spend and refusals.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', maximum: 100 } },
    },
  },
  {
    name: 'pabandi_crm_client_intelligence',
    description: 'Read a client\'s intelligence summary — canonical 0–100 score, band, stage, outstanding invoices, score factors, deal state and next actions. Tenant is resolved from the key owner; no client-supplied business id is accepted.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { clientId: { type: 'string' } },
      required: ['clientId'],
    },
  },
  {
    name: 'pabandi_crm_recommend_terms',
    description: 'Get deposit/terms guidance derived from the canonical reliability score. Read-only recommendation — it does not create or change a quote.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { clientId: { type: 'string' } },
      required: ['clientId'],
    },
  },
  {
    name: 'pabandi_crm_get_quote',
    description: 'Read one quote inside the agent key\'s tenant by its unguessable quoteRef. Includes status, totals, milestones and the public estimate URL.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { quoteRef: { type: 'string' } },
      required: ['quoteRef'],
    },
  },
  {
    name: 'pabandi_crm_accept_quote',
    description: 'Record a client\'s acceptance of a quote in this tenant. Status-only: never moves money. Already-accepted or cancelled quotes are rejected and the action is audited.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { quoteRef: { type: 'string' } },
      required: ['quoteRef'],
    },
  },
  {
    name: 'pabandi_meta_objects',
    description: 'Discover the custom objects and field definitions configured in this tenant. Use before pabandi_meta_records.',
    requiresAuth: true,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_meta_records',
    description: 'List records of a tenant custom object by its name, plural name or id. Maximum 100 records per call.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 100 },
      },
      required: ['name'],
    },
  },
  {
    name: 'pabandi_crm_wallet_screening_history',
    description: 'Read persisted on-chain wallet screening results for a client in this tenant, newest first. Never screens a new wallet — use pabandi_screen_wallet for that.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        clientId: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 50 },
      },
      required: ['clientId'],
    },
  },
  {
    name: 'pabandi_agent_notifications',
    description: 'Read the authenticated agent owner\'s notifications (type, title, action URL, read state). Read-only; marking read stays in the user UI.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', minimum: 1, maximum: 50 } },
    },
  },
  {
    name: 'pabandi_trust_attestation_verify',
    description: 'Verify a PTP trust attestation or agent passport offline using the published protocol rules. Verification only — issuance requires an authenticated owner.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        attestation: { type: 'object' },
        agentAttestation: { type: 'object' },
      },
    },
  },
  {
    name: 'pabandi_policy_check',
    description: 'Evaluate a proposed action against this agent key\'s limits before calling it. Returns allow, deny or require_human with reason codes. Executes nothing.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        tool: { type: 'string' },
        amountUsd: { type: 'number', minimum: 0 },
        counterpartyTrustBand: { type: 'string', enum: ['A', 'B', 'C', 'D', 'E'] },
      },
      required: ['tool'],
    },
  },
  {
    name: 'pabandi_receipt_get',
    description: 'Fetch a signed receipt for one of your agent tool calls by id.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'pabandi_receipt_verify',
    description: 'Verify a stored receipt: its Ed25519 signature and its link to the previous receipt in the chain.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'pabandi_receipt_list',
    description: 'List your recent agent receipts, newest first: tool, policy decision, digest and Merkle batch root.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', minimum: 1, maximum: 100 } },
    },
  },
];

export const TOOLS: McpTool[] = RAW_TOOLS.map((tool) => ({
  ...tool,
  annotations: TOOL_ANNOTATIONS[tool.name] ?? { readOnlyHint: false, destructiveHint: false },
}));

export function initializeResult(clientProtocolVersion?: string) {
  return {
    protocolVersion: clientProtocolVersion || MCP_PROTOCOL_VERSION,
    capabilities: {
      tools: { listChanged: false },
    },
    serverInfo: {
      name: 'pabandi',
      version: '1.0.0',
      title: 'Pabandi Trust & Settlement',
    },
    instructions:
      'Pabandi is a booking, escrow, trust passport, and payout platform. ' +
      'Call tools/list to see the tools permitted for your API key, or pabandi_search (GET /.well-known/search?q=...) to find documentation before crawling pages. ' +
      'For tenant CRM work use pabandi_crm_client_intelligence, pabandi_crm_recommend_terms, pabandi_meta_objects and pabandi_meta_records — tenant is resolved from your API key. ' +
      'Authenticate with your agent API key via Authorization: Bearer <pab_live_...> or x-api-key: <pab_live_...>. ' +
      'Use pabandi_list_businesses and pabandi_get_business to find supply, ' +
      'pabandi_create_booking to reserve, pabandi_mark_checkin to record verified attendance, ' +
      'pabandi_release_escrow only after completion, pabandi_verify_passport to check behavioral trust, and pabandi_screen_wallet to check on-chain Solana wallet risk via Webacy. ' +
      'Money-moving and CRM write tools require a scoped agent API key with an explicit spend limit — a plain user JWT is not sufficient. Never report simulated escrow as settled.',
  };
}

/** Tools that move money, mutate CRM state, or send customer-facing SMS must use a scoped key. */
const KEY_REQUIRED_TOOLS = new Set([
  'pabandi_create_booking',
  'pabandi_mark_checkin',
  'pabandi_release_escrow',
  'pabandi_refund_booking',
  'pabandi_request_payout',
  'pabandi_book_auto_repair',
  'pabandi_crm_upsert_client',
  'pabandi_crm_upsert_deal',
  'pabandi_crm_add_task',
  'pabandi_crm_log_activity',
  'pabandi_crm_create_quote',
  'pabandi_crm_accept_quote',
]);

/** Per-key MCP budgets. /mcp has no Express rate limiter, so enforce here. */
const TOOL_RATE_LIMITS: Record<string, { max: number; windowMs: number }> = {
  // /mcp has no Express rate limiter. Money-moving tools were missing here,
  // leaving the per-key spend cap as the only brake on a runaway agent.
  pabandi_create_booking: { max: 5, windowMs: 60_000 },
  pabandi_mark_checkin: { max: 10, windowMs: 60_000 },
  pabandi_release_escrow: { max: 5, windowMs: 60_000 },
  pabandi_refund_booking: { max: 5, windowMs: 60_000 },
  pabandi_request_payout: { max: 3, windowMs: 60_000 },
  pabandi_book_auto_repair: { max: 5, windowMs: 60_000 },
  pabandi_crm_search: { max: 60, windowMs: 60_000 },
  pabandi_crm_get_client: { max: 60, windowMs: 60_000 },
  pabandi_crm_upsert_client: { max: 10, windowMs: 60_000 },
  pabandi_crm_upsert_deal: { max: 10, windowMs: 60_000 },
  pabandi_crm_add_task: { max: 20, windowMs: 60_000 },
  pabandi_crm_log_activity: { max: 10, windowMs: 60_000 },
  pabandi_crm_create_quote: { max: 5, windowMs: 60_000 },
  pabandi_crm_report: { max: 30, windowMs: 60_000 },
  pabandi_agent_audit: { max: 30, windowMs: 60_000 },
  pabandi_search: { max: 60, windowMs: 60_000 },
  pabandi_crm_client_intelligence: { max: 30, windowMs: 60_000 },
  pabandi_crm_recommend_terms: { max: 30, windowMs: 60_000 },
  pabandi_crm_get_quote: { max: 60, windowMs: 60_000 },
  pabandi_crm_accept_quote: { max: 10, windowMs: 60_000 },
  pabandi_meta_objects: { max: 60, windowMs: 60_000 },
  pabandi_meta_records: { max: 60, windowMs: 60_000 },
  pabandi_crm_wallet_screening_history: { max: 30, windowMs: 60_000 },
  pabandi_agent_notifications: { max: 60, windowMs: 60_000 },
  pabandi_trust_attestation_verify: { max: 60, windowMs: 60_000 },
  pabandi_ai_classify: { max: 10, windowMs: 60_000 },
  pabandi_ai_concierge: { max: 10, windowMs: 60_000 },
};
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function allowToolCall(keyId: string, toolName: string): boolean {
  const limit = TOOL_RATE_LIMITS[toolName];
  if (!limit) return true;
  const bucketKey = `${keyId}:${toolName}`;
  const now = Date.now();
  const bucket = rateBuckets.get(bucketKey);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + limit.windowMs });
    return true;
  }
  if (bucket.count >= limit.max) return false;
  bucket.count += 1;
  return true;
}

export async function callTool(name: string, args: Record<string, unknown>, user?: AgentToolUser) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            code: 'UNKNOWN_TOOL',
            error: `Unknown tool: ${name}`,
            remediation: 'Call tools/list to discover available tools.',
          }),
        },
      ],
      isError: true,
    };
  }
  const requiredScopes = TOOL_SCOPES[name] ?? [];
  if (tool.requiresAuth && !user) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            code: 'AUTH_REQUIRED',
            error: 'Authentication required. Send Authorization: Bearer <pab_live_...> or x-api-key: <pab_live_...>.',
            requiredScopes,
            currentScopes: [],
            remediation: 'Provide an agent API key via Authorization: Bearer <pab_live_...> or x-api-key header.',
          }),
        },
      ],
      isError: true,
    };
  }
  // A bare JWT previously passed userHasScope() without any scope or spend cap.
  if (KEY_REQUIRED_TOOLS.has(name) && !user?.agentKeyId) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            code: 'AGENT_KEY_REQUIRED',
            error: 'An agent API key is required for this tool.',
            requiredScopes,
            currentScopes: [],
            remediation: `Generate a scoped agent API key with ${requiredScopes.join(', ') || 'appropriate'} scope via CRM Settings -> API Keys or POST /api/v1/agents/keys.`,
          }),
        },
      ],
      isError: true,
    };
  }
  const rateLimitKey = user?.agentKeyId || user?.id || 'anon';
  if (!allowToolCall(rateLimitKey, name)) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            code: 'RATE_LIMIT_EXCEEDED',
            error: `Rate limit exceeded for ${name}`,
            remediation: 'Wait for the 60-second rate-limit window to reset before retrying.',
          }),
        },
      ],
      isError: true,
    };
  }
  if (user && !userHasScope(user, name)) {
    const currentScopes = user.scopes ?? [];
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            code: 'MISSING_SCOPE',
            error: `Agent key missing scope for ${name}`,
            requiredScopes,
            currentScopes,
            remediation: `Generate a new API key with ${requiredScopes.join(' or ')} scope.`,
          }),
        },
      ],
      isError: true,
    };
  }

  // Deterministic policy gate. Only an explicitly named USD amount is used:
  // many tools have an `amount` that is not money (counts, PAB, task numbers),
  // and misreading one would deny valid calls.
  const amountUsd =
    typeof (args as any)?.amountUsd === 'number' ? (args as any).amountUsd : undefined;
  const policyEvaluation = evaluatePolicy(
    { tool: name, amountUsd },
    {
      spendLimitUsd: user?.spendLimitUsd ?? undefined,
      spendUsedUsd: user?.spendUsedUsd ?? undefined,
      requireHumanAboveUsd: process.env.AGENT_HUMAN_APPROVAL_ABOVE_USD
        ? Number(process.env.AGENT_HUMAN_APPROVAL_ABOVE_USD)
        : undefined,
    },
  );
  const actor = { agentId: user?.agentId, agentKeyId: user?.agentKeyId, userId: user?.id };
  const receiptPolicy = {
    policyId: 'mcp-default',
    decision: policyEvaluation.decision,
    spendLimitUsd: user?.spendLimitUsd ?? null,
    spendUsedUsd: user?.spendUsedUsd ?? null,
  };

  if (policyEvaluation.decision !== 'allow') {
    if (user) {
      await recordToolReceipt({
        actor,
        tool: name,
        args,
        policy: receiptPolicy,
        errorCode: policyEvaluation.decision === 'deny' ? 'POLICY_DENIED' : 'APPROVAL_REQUIRED',
      });
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            code: policyEvaluation.decision === 'deny' ? 'POLICY_DENIED' : 'APPROVAL_REQUIRED',
            error: `Policy ${policyEvaluation.decision} for ${name}`,
            reasons: policyEvaluation.reasons,
            remediation:
              policyEvaluation.decision === 'deny'
                ? 'Reduce the amount or use a key with a higher spend limit.'
                : 'A human must approve this action before it can run.',
          }),
        },
      ],
      isError: true,
    };
  }

  try {
    const result = await agentToolHandlers[name]?.(args as any, user);
    if (user) {
      await recordToolReceipt({ actor, tool: name, args, policy: receiptPolicy, result });
    }
    return { content: [{ type: 'text', text: JSON.stringify(result) }], isError: false };
  } catch (error: any) {
    if (user) {
      await recordToolReceipt({
        actor,
        tool: name,
        args,
        policy: receiptPolicy,
        errorCode: 'TOOL_EXECUTION_ERROR',
      });
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            code: 'TOOL_EXECUTION_ERROR',
            error: error?.message || 'Tool call failed',
          }),
        },
      ],
      isError: true,
    };
  }
}

export async function handleRpc(payload: any, user?: AgentToolUser) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid JSON-RPC request' },
    };
  }

  const { jsonrpc, id, method, params } = payload as any;
  if (jsonrpc !== '2.0' || typeof method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC request' },
    };
  }

  switch (method) {
    case 'initialize':
      return { jsonrpc: '2.0', id, result: initializeResult(params?.protocolVersion) };
    case 'notifications/initialized':
    case 'initialized':
      return null;
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list': {
      const visibleTools = user?.agentKeyId
        ? TOOLS.filter((tool) => userHasScope(user, tool.name))
        : TOOLS;
      return { jsonrpc: '2.0', id, result: { tools: visibleTools } };
    }
    case 'tools/call': {
      const toolName = params?.name;
      const args = params?.arguments || {};
      if (typeof toolName !== 'string') {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'params.name is required' },
        };
      }
      const result = await callTool(toolName, args, user);
      return { jsonrpc: '2.0', id, result };
    }
    default:
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
  }
}
