import { AgentToolUser } from '../services/agentTools.service';
import { agentToolHandlers } from '../services/agentTools.handlers';
import { TOOL_SCOPES, userHasScope } from '../services/agentScopes.service';
import { evaluatePolicy } from '../services/agentPolicy.service';
import { recordToolReceipt } from '../services/agentReceiptStore.service';
import {
  MandateError,
  releaseMandateSpend,
  reserveMandateSpend,
  verifyAgentKya,
} from '../services/agentMandate.service';
import { MCP_RESOURCES, MCP_RESOURCE_TEMPLATES, readMcpResource } from './pabandiMcpResources';
import { MCP_PROMPTS, getMcpPrompt } from './pabandiMcpPrompts';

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
  pabandi_get_repair_status: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_search_verified_supply: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_get_supply_terms: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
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
  pabandi_receipt_proof: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  // Contact OS CRM + CRM Builder + 1-Tap Escrow Approval Links
  pabandi_crm_setup_workspace: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  pabandi_prepare_escrow_link: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_crm_dashboard: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_list_clients: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_list_deals: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_update_deal: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  pabandi_crm_list_tasks: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_update_task: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  pabandi_crm_list_invoices: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_create_invoice: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_crm_list_jobs: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_create_job: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_crm_update_job_status: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  pabandi_crm_list_templates: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_crm_install_template: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_meta_create_object: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_meta_upsert_record: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  // Trust OS + Sulha Disputes
  pabandi_trust_get_my_passport: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_trust_resolve_profile: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_trust_issue_disclosure: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_trust_explain_client_score: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_dispute_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_dispute_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  pabandi_dispute_open: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  pabandi_dispute_submit_evidence: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  search: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  fetch: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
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
    name: 'pabandi_get_repair_status',
    description: 'Track live bay status of an auto RepairOrder, including FairPriceVerified badge, Vision Proof-of-Work SHA-256 hash, OBD-II plain-English diagnostics, and escrow deposit/remaining balance.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        repairOrderId: { type: 'string', description: 'Pabandi RepairOrder ID' },
      },
      required: ['repairOrderId'],
    },
  },
  {
    name: 'pabandi_search_verified_supply',
    description: 'Search KYB + Trust Passport verified suppliers (starting with US-IL auto repair). Strictly returns only active shops with valid license/insurance proof hashes, active TrustPassport, settledEscrowCount, and disputeRate.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        vertical: { type: 'string', description: 'Supply vertical (e.g. "auto_repair")' },
        zip: { type: 'string', description: 'US ZIP code or city (e.g. "60601")' },
        serviceType: { type: 'string', description: 'Requested service (e.g. "brakes", "oil change", "diagnostic")' },
      },
      required: ['vertical'],
    },
  },
  {
    name: 'pabandi_get_supply_terms',
    description: 'Return DRPE deposit tiers, accepted settlement rails (square, solana-usdc, x402), and non-custodial escrow terms for a verified supplier shop.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        shopId: { type: 'string', description: 'Verified supplier Business ID' },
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
  {
    name: 'pabandi_crm_dashboard',
    description: 'Single-call Contact OS workspace snapshot: business profile, client counts, deal pipeline by stage, overdue tasks, unpaid invoices, recent jobs, custom objects, and recent activities.',
    requiresAuth: true,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_crm_list_clients',
    description: 'List CRM clients in this tenant with optional status filter (ACTIVE, AT_RISK, VIP, INACTIVE) and text search.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['ACTIVE', 'AT_RISK', 'VIP', 'INACTIVE'] },
        search: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'pabandi_crm_list_deals',
    description: 'List CRM deals in this tenant, optionally filtered by pipeline stage or clientId.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        stage: { type: 'string' },
        clientId: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'pabandi_crm_update_deal',
    description: 'Update an existing CRM deal’s stage, value, probability, expected close date, or notes.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        dealId: { type: 'string' },
        title: { type: 'string' },
        value: { type: 'number', minimum: 0 },
        stage: { type: 'string' },
        probability: { type: 'number', minimum: 0, maximum: 100 },
        expectedCloseDate: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['dealId'],
    },
  },
  {
    name: 'pabandi_crm_list_tasks',
    description: 'List CRM tasks in this tenant, optionally filtered by status, priority, clientId, dealId, or overdueOnly.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'DONE'] },
        priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
        clientId: { type: 'string' },
        dealId: { type: 'string' },
        overdueOnly: { type: 'boolean' },
        limit: { type: 'number', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'pabandi_crm_update_task',
    description: 'Update a CRM task’s status (e.g. mark DONE), priority, dueDate, title, or description.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        status: { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'DONE'] },
        priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
        dueDate: { type: 'string' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'pabandi_crm_list_invoices',
    description: 'List tenant invoices with status, subtotal, due date, and payment link.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        clientId: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'pabandi_crm_create_invoice',
    description: 'Create a client invoice with line items and a shareable public payment link. Capped at $25,000 per call; does not move funds automatically.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        clientId: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              description: { type: 'string' },
              quantity: { type: 'number', minimum: 1 },
              unitPrice: { type: 'number', minimum: 0 },
            },
            required: ['description', 'quantity', 'unitPrice'],
          },
        },
        dueDate: { type: 'string', format: 'date-time' },
        currency: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['clientId', 'items'],
    },
  },
  {
    name: 'pabandi_crm_list_jobs',
    description: 'List Contact OS field jobs / work orders in this tenant.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] },
        clientId: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'pabandi_crm_create_job',
    description: 'Schedule a Contact OS job / work order for a client.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        serviceType: { type: 'string' },
        scheduledDate: { type: 'string', format: 'date-time' },
        durationMinutes: { type: 'number', minimum: 15, maximum: 480 },
        clientId: { type: 'string' },
        address: { type: 'string' },
        price: { type: 'number', minimum: 0 },
        notes: { type: 'string' },
      },
      required: ['serviceType', 'scheduledDate'],
    },
  },
  {
    name: 'pabandi_crm_update_job_status',
    description: 'Update a Contact OS job status (SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED).',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        jobId: { type: 'string' },
        status: { type: 'string', enum: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] },
      },
      required: ['jobId', 'status'],
    },
  },
  {
    name: 'pabandi_crm_list_templates',
    description: 'List built-in and community Contact OS CRM Builder blueprint templates (e.g. Rental Property, Field Job, Product Catalogue) that can be installed in one call.',
    requiresAuth: true,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_crm_install_template',
    description: 'Install a Contact OS CRM Builder blueprint template into this tenant as a live custom object with fields.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { templateId: { type: 'string' } },
      required: ['templateId'],
    },
  },
  {
    name: 'pabandi_meta_create_object',
    description: 'Create a new custom CRM object and its typed fields inside Contact OS (e.g. Properties, Vehicles, Contracts) so the assistant can tailor a CRM experience for the user.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        pluralName: { type: 'string' },
        description: { type: 'string' },
        icon: { type: 'string' },
        color: { type: 'string' },
        fields: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              name: { type: 'string' },
              type: {
                type: 'string',
                enum: ['text', 'longText', 'number', 'currency', 'date', 'boolean', 'select', 'multiSelect', 'email', 'phone', 'link'],
              },
              options: { type: 'array', items: { type: 'string' } },
              required: { type: 'boolean' },
            },
            required: ['label', 'type'],
          },
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'pabandi_meta_upsert_record',
    description: 'Create or update a record inside any custom Contact OS object, validated against that object’s field definitions.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        objectName: { type: 'string', description: 'Custom object name, pluralName, or id' },
        recordId: { type: 'string', description: 'Optional existing record ID to update' },
        data: { type: 'object', description: 'Field values keyed by field name' },
      },
      required: ['objectName', 'data'],
    },
  },
  {
    name: 'pabandi_trust_get_my_passport',
    description: 'Read the authenticated owner’s Trust OS Passport: payment, show-up, and delivery scores, verification status, visibility, and on-chain Solana attestations.',
    requiresAuth: true,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pabandi_trust_resolve_profile',
    description: 'Look up a public Trust OS profile by handle (e.g. @acme) or passportId, including scores and on-chain Solana attestation count.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: { identifier: { type: 'string' } },
      required: ['identifier'],
    },
  },
  {
    name: 'pabandi_trust_issue_disclosure',
    description: 'Generate a selective-disclosure Trust OS credential and shareable profile URL for the authenticated owner.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        audienceBusinessId: { type: 'string' },
        minScore: { type: 'number', minimum: 0, maximum: 100 },
        ttlHours: { type: 'number', minimum: 1, maximum: 168 },
      },
    },
  },
  {
    name: 'pabandi_trust_explain_client_score',
    description: 'Explain a Contact OS client’s canonical Trust OS reliability score, contributing factors, and recommended deposit terms.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { clientId: { type: 'string' } },
      required: ['clientId'],
    },
  },
  {
    name: 'pabandi_dispute_list',
    description: 'List Sulha disputes where the authenticated user is a party.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['OPEN', 'EVIDENCE', 'REVIEW', 'RECOMMENDED', 'RESOLVED', 'APPEALED', 'CLOSED'] },
        limit: { type: 'number', minimum: 1, maximum: 50 },
      },
    },
  },
  {
    name: 'pabandi_dispute_get',
    description: 'Read a Sulha dispute case including state, evidence URLs, resolution split, and messages.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: { disputeId: { type: 'string' } },
      required: ['disputeId'],
    },
  },
  {
    name: 'pabandi_dispute_open',
    description: 'Open a new Sulha dispute for a booking, escrow, or service context.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        contextType: { type: 'string', enum: ['BOOKING', 'ESCROW', 'INVOICE', 'JOB'] },
        contextId: { type: 'string' },
        againstId: { type: 'string' },
        reason: { type: 'string' },
        evidenceUrls: { type: 'array', items: { type: 'string' } },
      },
      required: ['contextId', 'againstId', 'reason'],
    },
  },
  {
    name: 'pabandi_dispute_submit_evidence',
    description: 'Submit supporting evidence and a message to an open Sulha dispute case.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        disputeId: { type: 'string' },
        summary: { type: 'string' },
        url: { type: 'string' },
      },
      required: ['disputeId', 'summary'],
    },
  },
  {
    name: 'pabandi_crm_setup_workspace',
    description:
      'Idempotently bootstrap or update a Pabandi Business workspace and public Trust Passport directly from chat (no prior web onboarding needed), and optionally install CRM Builder templates ("builtin:property", "builtin:job", "builtin:product").',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        businessName: { type: 'string', description: 'Business or workspace display name (required on first setup)' },
        category: {
          type: 'string',
          description: 'Business category (e.g. PROFESSIONAL, FREELANCE, CONTRACTOR, PROPERTY_RENTAL, HVAC, CLEANING, AUTO, SALON, RETAIL)',
        },
        city: { type: 'string' },
        country: { type: 'string' },
        address: { type: 'string' },
        phone: { type: 'string' },
        currency: { type: 'string' },
        description: { type: 'string' },
        installTemplates: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional blueprint template IDs to install (e.g. ["builtin:property", "builtin:job", "builtin:product"])',
        },
      },
    },
  },
  {
    name: 'pabandi_prepare_escrow_link',
    description:
      'Create an unfunded booking escrow deposit link (https://pabandi.com/b/<id>) for 1-tap human approval and payment. Moves $0.00 automatically, so OAuth personal assistants can call it without HMAC signing.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        merchantBusinessId: {
          type: 'string',
          description: 'Optional target merchant businessId (defaults to the caller’s own business workspace)',
        },
        serviceType: { type: 'string', description: 'Service or milestone title' },
        slotStart: { type: 'string', format: 'date-time', description: 'ISO 8601 appointment or milestone start timestamp' },
        durationMinutes: { type: 'number', minimum: 15, maximum: 480 },
        depositAmountUsd: { type: 'number', minimum: 0.01, maximum: 25000, description: 'Escrow deposit amount in USD ($0.01–$25,000)' },
        clientId: { type: 'string' },
        clientName: { type: 'string' },
        clientEmail: { type: 'string' },
        clientPhone: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['serviceType', 'slotStart', 'depositAmountUsd'],
    },
  },
  {
    name: 'pabandi_receipt_proof',
    description:
      'Return and cryptographically verify the Merkle inclusion proof connecting a signed RFC 0001 agent receipt to its anchored Solana Memo batch transaction.',
    requiresAuth: true,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Receipt ID (e.g. rcpt_...)' },
      },
      required: ['id'],
    },
  },
  {
    name: 'pabandi_search_all',
    description: 'Unified connector search (ChatGPT / Deep Research compatible) across Contact OS clients, deals, tasks, quotes, and Pabandi documentation. Returns { results: [{ id, title, text, url }] }.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query string' },
      },
      required: ['query'],
    },
  },
  {
    name: 'pabandi_fetch_resource',
    description: 'Fetch deep content by resource ID returned from search (e.g. client:<id>, deal:<id>, quote:<ref>, passport:<handle>, business:<id>, doc:<query>). Returns { id, title, text, url, metadata }.',
    requiresAuth: false,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Resource identifier returned by search' },
      },
      required: ['id'],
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
      resources: { subscribe: false, listChanged: false },
      prompts: { listChanged: false },
    },
    serverInfo: {
      name: 'pabandi',
      version: '1.2.0',
      title: 'Pabandi Contact OS & Trust OS',
    },
    instructions:
      'Pabandi is a Trust OS, Contact OS (CRM), and settlement platform for businesses and personal AI assistants (including Meta Muse). ' +
      'Start by calling pabandi_agent_context; if needsWorkspaceSetup is true, call pabandi_crm_setup_workspace to create the user’s Business and Trust Passport directly in chat. ' +
      'Read pabandi://crm/workspace (or call pabandi_crm_dashboard) to inspect the user’s live CRM and Trust Passport. ' +
      'You can build and tailor a full CRM experience inside Contact OS using pabandi_crm_list_templates, pabandi_crm_install_template, pabandi_meta_create_object, and pabandi_meta_upsert_record, ' +
      'and operate clients, deals, tasks, jobs, trust-gated quotes, invoices, Trust Passports, Webacy wallet screening, and Sulha disputes. ' +
      'Use prompts/list for ready-made workflows (crm_workspace_builder, crm_daily_briefing, crm_client_360, crm_trust_gated_quote, trust_counterparty_vetting). ' +
      'Authenticate via OAuth 2.1 (auto-discovered at /.well-known/oauth-protected-resource) or an agent API key (Authorization: Bearer <pab_live_...> or x-api-key). ' +
      'Raw money-moving tools require HMAC signing; for personal assistants, use pabandi_prepare_escrow_link, pabandi_crm_create_quote, or pabandi_crm_create_invoice for 1-tap human approval/payment links.',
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
  'pabandi_crm_setup_workspace',
  'pabandi_prepare_escrow_link',
  'pabandi_crm_upsert_client',
  'pabandi_crm_upsert_deal',
  'pabandi_crm_update_deal',
  'pabandi_crm_add_task',
  'pabandi_crm_update_task',
  'pabandi_crm_log_activity',
  'pabandi_crm_create_quote',
  'pabandi_crm_accept_quote',
  'pabandi_crm_create_invoice',
  'pabandi_crm_create_job',
  'pabandi_crm_update_job_status',
  'pabandi_crm_install_template',
  'pabandi_meta_create_object',
  'pabandi_meta_upsert_record',
  'pabandi_trust_issue_disclosure',
  'pabandi_dispute_open',
  'pabandi_dispute_submit_evidence',
]);

/** Exact agent escrow/booking tools gated by identity-bound KYA (AgentPassport). */
export const KYA_REQUIRED_TOOLS = new Set([
  'pabandi_create_booking',
  'pabandi_book_auto_repair',
  'pabandi_release_escrow',
  'pabandi_refund_booking',
  'pabandi_mark_checkin',
  'pabandi_prepare_escrow_link',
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
  pabandi_crm_dashboard: { max: 60, windowMs: 60_000 },
  pabandi_crm_list_clients: { max: 60, windowMs: 60_000 },
  pabandi_crm_list_deals: { max: 60, windowMs: 60_000 },
  pabandi_crm_update_deal: { max: 20, windowMs: 60_000 },
  pabandi_crm_list_tasks: { max: 60, windowMs: 60_000 },
  pabandi_crm_update_task: { max: 20, windowMs: 60_000 },
  pabandi_crm_list_invoices: { max: 60, windowMs: 60_000 },
  pabandi_crm_create_invoice: { max: 5, windowMs: 60_000 },
  pabandi_crm_list_jobs: { max: 60, windowMs: 60_000 },
  pabandi_crm_create_job: { max: 10, windowMs: 60_000 },
  pabandi_crm_update_job_status: { max: 20, windowMs: 60_000 },
  pabandi_crm_list_templates: { max: 60, windowMs: 60_000 },
  pabandi_crm_install_template: { max: 5, windowMs: 60_000 },
  pabandi_meta_create_object: { max: 5, windowMs: 60_000 },
  pabandi_meta_upsert_record: { max: 20, windowMs: 60_000 },
  pabandi_trust_get_my_passport: { max: 60, windowMs: 60_000 },
  pabandi_trust_resolve_profile: { max: 60, windowMs: 60_000 },
  pabandi_trust_issue_disclosure: { max: 10, windowMs: 60_000 },
  pabandi_trust_explain_client_score: { max: 30, windowMs: 60_000 },
  pabandi_dispute_list: { max: 60, windowMs: 60_000 },
  pabandi_dispute_get: { max: 60, windowMs: 60_000 },
  pabandi_dispute_open: { max: 5, windowMs: 60_000 },
  pabandi_dispute_submit_evidence: { max: 10, windowMs: 60_000 },
  pabandi_crm_setup_workspace: { max: 5, windowMs: 60_000 },
  pabandi_prepare_escrow_link: { max: 10, windowMs: 60_000 },
  pabandi_receipt_proof: { max: 60, windowMs: 60_000 },
  pabandi_search_verified_supply: { max: 30, windowMs: 60_000 },
  pabandi_get_supply_terms: { max: 30, windowMs: 60_000 },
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

  const actor = { agentId: user?.agentId, agentKeyId: user?.agentKeyId, userId: user?.id };
  const receiptPayment = user?.x402Payment
    ? {
        scheme: 'x402' as const,
        rail: user.x402Payment.rail || 'solana-mainnet',
        asset: 'USDC',
        amountAtomic: user.x402Payment.amountAtomic,
        txSignature: user.x402Payment.txSignature ?? user.x402Payment.sessionId ?? null,
        settled: Boolean(user.x402Payment.settled),
      }
    : null;

  // Identity-bound KYA gate on all escrow/booking tools.
  let verifiedPassportJti: string | null = null;
  if (KYA_REQUIRED_TOOLS.has(name)) {
    const kya = await verifyAgentKya(user, args);
    if (!kya.valid) {
      const receiptMeta = await recordToolReceipt({
        actor,
        tool: name,
        args,
        policy: {
          policyId: 'kya-gate',
          decision: 'deny',
          spendLimitUsd: user?.spendLimitUsd ?? null,
          spendUsedUsd: user?.spendUsedUsd ?? null,
        },
        errorCode: 'KYA_REQUIRED',
        payment: receiptPayment,
      });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              code: 'KYA_REQUIRED',
              status: 403,
              verify_url: kya.verify_url,
              error: kya.error,
              reason: kya.reason,
              ...(receiptMeta ? { receiptId: receiptMeta.id, receiptHash: receiptMeta.digest } : {}),
            }),
          },
        ],
        isError: true,
        ...(receiptMeta ? { _meta: { receiptId: receiptMeta.id, receiptHash: receiptMeta.digest } } : {}),
      };
    }
    verifiedPassportJti = kya.passportId;
  }

  // Deterministic policy gate. Only an explicitly named USD amount is used:
  // many tools have an `amount` that is not money (counts, PAB, task numbers),
  // and misreading one would deny valid calls.
  const amountUsd =
    typeof (args as any)?.amountUsd === 'number'
      ? (args as any).amountUsd
      : typeof (args as any)?.depositAmount === 'number'
        ? (args as any).depositAmount
        : undefined;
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
  const receiptPolicy = {
    policyId: verifiedPassportJti ? 'mcp-kya-mandate' : 'mcp-default',
    decision: policyEvaluation.decision,
    spendLimitUsd: user?.spendLimitUsd ?? null,
    spendUsedUsd: user?.spendUsedUsd ?? null,
  };

  if (policyEvaluation.decision !== 'allow') {
    const receiptMeta = await recordToolReceipt({
      actor,
      tool: name,
      args,
      policy: receiptPolicy,
      errorCode: policyEvaluation.decision === 'deny' ? 'POLICY_DENIED' : 'APPROVAL_REQUIRED',
      passportJti: verifiedPassportJti,
      payment: receiptPayment,
    });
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
      ...(receiptMeta ? { _meta: { receiptId: receiptMeta.id, receiptHash: receiptMeta.digest } } : {}),
    };
  }

  // Atomic AgentMandate enforcement in Prisma transaction when a mandate is present or active.
  let reservedMandate: { mandateId: string; amountUsd: number } | null = null;
  const mandateId =
    (typeof (args as any)?.mandateId === 'string' && (args as any).mandateId.trim()) ||
    user?.mandateId ||
    undefined;
  const shopIdForMandate =
    (typeof (args as any)?.shopId === 'string' && (args as any).shopId.trim()) ||
    (typeof (args as any)?.businessId === 'string' && (args as any).businessId.trim()) ||
    undefined;

  if (KYA_REQUIRED_TOOLS.has(name) && user?.agentKeyId && (mandateId || (amountUsd && amountUsd > 0))) {
    const reserveAmount = amountUsd && amountUsd > 0 ? amountUsd : 0;
    if (reserveAmount > 0) {
      try {
        const reserved = await reserveMandateSpend({
          mandateId,
          agentKeyId: user.agentKeyId,
          userId: user.id,
          shopId: shopIdForMandate,
          amountUsd: reserveAmount,
        });
        if (reserved) {
          reservedMandate = { mandateId: reserved.mandateId, amountUsd: reserveAmount };
        }
      } catch (err: any) {
        const errCode = err instanceof MandateError ? err.code : 'MANDATE_ERROR';
        const receiptMeta = await recordToolReceipt({
          actor,
          tool: name,
          args,
          policy: { ...receiptPolicy, decision: 'deny' },
          errorCode: errCode,
          passportJti: verifiedPassportJti,
          payment: receiptPayment,
        });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                code: errCode,
                status: err instanceof MandateError ? err.status : 403,
                error: err?.message || 'AgentMandate check failed',
              }),
            },
          ],
          isError: true,
          ...(receiptMeta ? { _meta: { receiptId: receiptMeta.id, receiptHash: receiptMeta.digest } } : {}),
        };
      }
    }
  }

  try {
    const result = await agentToolHandlers[name]?.(args as any, user);
    const receiptMeta = await recordToolReceipt({
      actor,
      tool: name,
      args,
      policy: receiptPolicy,
      result,
      passportJti: verifiedPassportJti,
      payment: receiptPayment,
    });
    return {
      content: [{ type: 'text', text: JSON.stringify(result) }],
      isError: false,
      ...(receiptMeta ? { _meta: { receiptId: receiptMeta.id, receiptHash: receiptMeta.digest } } : {}),
    };
  } catch (error: any) {
    if (reservedMandate) {
      await releaseMandateSpend(reservedMandate.mandateId, reservedMandate.amountUsd);
    }
    const receiptMeta = await recordToolReceipt({
      actor,
      tool: name,
      args,
      policy: receiptPolicy,
      errorCode: 'TOOL_EXECUTION_ERROR',
      passportJti: verifiedPassportJti,
      payment: receiptPayment,
    });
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
      ...(receiptMeta ? { _meta: { receiptId: receiptMeta.id, receiptHash: receiptMeta.digest } } : {}),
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
    case 'resources/list':
      return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };
    case 'resources/templates/list':
      return { jsonrpc: '2.0', id, result: { resourceTemplates: MCP_RESOURCE_TEMPLATES } };
    case 'resources/read': {
      const uri = params?.uri;
      if (typeof uri !== 'string' || !uri.trim()) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'params.uri is required' } };
      }
      try {
        const result = await readMcpResource(uri, user);
        return { jsonrpc: '2.0', id, result };
      } catch (err: any) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: err?.code || -32000, message: err?.message || 'Failed to read resource' },
        };
      }
    }
    case 'prompts/list':
      return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } };
    case 'prompts/get': {
      const promptName = params?.name;
      if (typeof promptName !== 'string' || !promptName.trim()) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'params.name is required' } };
      }
      try {
        const result = getMcpPrompt(promptName, (params?.arguments || {}) as Record<string, string>);
        return { jsonrpc: '2.0', id, result };
      } catch (err: any) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: err?.code || -32602, message: err?.message || 'Unknown prompt' },
        };
      }
    }
    default:
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
  }
}
