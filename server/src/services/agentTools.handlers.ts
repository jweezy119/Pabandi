import { AgentToolUser, agentTools, assertBookingAccess } from './agentTools.service';
import { getPaidProofByPublicId, listPaidProofsForWorker } from './paidProof.service';
import { webacyRiskService } from './webacyRisk.service';
import { autoRepairService } from './autoRepair.service';
import { verifiedSupplyService } from './verifiedSupply.service';
import { agentCrmTools } from './agentCrmTools.service';
import { aiProviderStatus } from './ai/aiProvider.router';
import { aiNlpService } from './ai.nlp.service';
import { runConcierge } from './concierge.service';
import { jevStatus } from './jev.service';
import { searchAgentDocs } from './agentSearch.service';
import { agentTrustTools } from './agentTrustTools.service';
import { evaluatePolicy, type TrustBand } from './agentPolicy.service';
import {
  getReceiptForActor,
  getReceiptProofForActor,
  listReceiptsForActor,
  verifyStoredReceipt,
} from './agentReceiptStore.service';
import { prisma } from '../utils/database';
import { guardOutput, sanitizeUntrusted } from '../security/aiGuard';

type Handler = (args: any, user?: AgentToolUser) => Promise<any>;

// The REST concierge route applies the same shape check before the address
// reaches a prompt. The MCP surface must not be the soft side of the door.
const SOLANA_WALLET_RE = /^[1-9A-HJ-NP-Za-km-z]{32,64}$/;

export const agentToolHandlers: Record<string, Handler> = {
  pabandi_search: (args) => searchAgentDocs(String(args.query || ''), Number(args.limit || 5)),
  pabandi_list_businesses: (args) => agentTools.listBusinesses(args),
  pabandi_get_business: (args) => agentTools.getBusinessById(String(args.businessId)),
  pabandi_create_booking: (args, user) => agentTools.createBookingForAgent(user as AgentToolUser, args),
  pabandi_get_booking: (args, user) =>
    agentTools.getBookingForAgent(String(args.bookingId), user as AgentToolUser),
  // Pass the raw boolean through: coercing with Boolean() turned the string
  // "false" into a verified check-in. The policy validates the type strictly.
  pabandi_mark_checkin: (args, user) =>
    agentTools.markBookingCheckin(user as AgentToolUser, String(args.bookingId), {
      locationVerified: args.locationVerified,
      distanceMeters: args.distanceMeters,
      overrideReason: args.overrideReason,
    }),
  pabandi_release_escrow: (args, user) =>
    agentTools.releaseBookingEscrow(user as AgentToolUser, String(args.bookingId), {
      reason: args.reason,
      rail: args.rail,
      txHash: args.txHash,
      receiptRef: args.receiptRef,
    }),
  pabandi_refund_booking: (args, user) =>
    agentTools.refundBookingForAgent(user as AgentToolUser, String(args.bookingId), String(args.reason || '')),
  pabandi_verify_passport: (args) =>
    agentTools.verifyPassportProof({
      credential: args.credential,
      payload: args.payload,
      audienceBusinessId: args.audienceBusinessId,
      threshold: args.threshold,
    }),
  pabandi_screen_wallet: (args) => webacyRiskService.screenSolanaWallet(String(args.walletAddress || '')),
  pabandi_request_payout: (args, user) =>
    agentTools.requestPayoutForAgent(user as AgentToolUser, {
      amountUsdc: Number(args.amountUsdc),
      method: args.method,
      destinationRef: args.destinationRef,
    }),
  pabandi_get_payout_history: (_args, user) => agentTools.getPayoutHistoryForAgent(user as AgentToolUser),
  pabandi_get_paid_proof: (args) => getPaidProofByPublicId(String(args.publicId)),
  pabandi_get_my_paid_proofs: (_args, user) => listPaidProofsForWorker((user as AgentToolUser).id),
  pabandi_get_identity: async (_args, user) =>
    user
      ? {
          id: user.id,
          email: user.email,
          role: user.role,
          businessId: user.businessId ?? null,
          firstName: user.firstName ?? null,
          lastName: user.lastName ?? null,
          phone: user.phone ?? null,
        }
      : { error: 'Not authenticated' },
  pabandi_search_auto_repair: (args) =>
    autoRepairService.searchAutoRepair({
      location: args.location ? String(args.location) : undefined,
      serviceType: args.serviceType ? String(args.serviceType) : undefined,
    }),
  pabandi_book_auto_repair: (args) =>
    autoRepairService.bookAutoRepair({
      shopId: String(args.shopId || ''),
      vehicleVin: String(args.vehicleVin || ''),
      serviceType: String(args.serviceType || ''),
      clientPhone: String(args.clientPhone || ''),
      clientName: args.clientName ? String(args.clientName) : undefined,
      licensePlate: args.licensePlate ? String(args.licensePlate) : undefined,
    }),
  pabandi_check_shop_trust: (args) =>
    autoRepairService.checkShopTrust({
      shopId: String(args.shopId || ''),
    }),
  pabandi_get_repair_status: (args) =>
    autoRepairService.getRepairStatus({
      repairOrderId: String(args.repairOrderId || ''),
    }),
  pabandi_search_verified_supply: (args) =>
    verifiedSupplyService.searchVerifiedSupply({
      vertical: args.vertical ? String(args.vertical) : 'auto_repair',
      zip: args.zip ? String(args.zip) : undefined,
      serviceType: args.serviceType ? String(args.serviceType) : undefined,
    }),
  pabandi_get_supply_terms: (args) =>
    verifiedSupplyService.getSupplyTerms(String(args.shopId || '')),
  pabandi_ai_status: async () => ({ providers: aiProviderStatus(), jev: jevStatus() }),
  pabandi_ai_classify: async (args) => {
    const message = sanitizeUntrusted(String(args.message || ''), { label: 'agent-message' });
    if (!message) throw new Error('message is required');
    const result = await aiNlpService.classifyIntentAndLanguage(message);
    return JSON.parse(guardOutput(JSON.stringify(result)));
  },
  pabandi_ai_concierge: async (args) => {
    const query = sanitizeUntrusted(String(args.query || ''), { label: 'agent-concierge-query' });
    if (!query) throw new Error('query is required');
    const walletAddress = args.walletAddress ? String(args.walletAddress).trim() : undefined;
    if (walletAddress && !SOLANA_WALLET_RE.test(walletAddress)) {
      throw new Error('invalid walletAddress');
    }
    const result = await runConcierge({
      query,
      city: args.city ? sanitizeUntrusted(String(args.city), { label: 'agent-concierge-city' }) : undefined,
      walletAddress,
    });
    return {
      message: guardOutput(result.message),
      intent: result.intent,
      proposal: result.proposal,
      alternatives: result.alternatives,
      provider: result.provider,
    };
  },
  pabandi_get_booking_risk: async (args, user) => {
    const bookingId = String(args.bookingId || '');
    if (!bookingId) throw new Error('bookingId is required');
    await assertBookingAccess(user as AgentToolUser, bookingId);
    return prisma.bookingRisk.findMany({
      where: { bookingId },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
  },
  pabandi_agent_context: async (_args, user) => agentCrmTools.context(user as any),
  pabandi_crm_search: async (args, user) => agentCrmTools.search(user as any, String(args.q || '')),
  pabandi_crm_get_client: async (args, user) => agentCrmTools.getClient(user as any, String(args.clientId || '')),
  pabandi_crm_upsert_client: async (args, user) => agentCrmTools.upsertClient(user as any, args),
  pabandi_crm_upsert_deal: async (args, user) => agentCrmTools.upsertDeal(user as any, args),
  pabandi_crm_add_task: async (args, user) => agentCrmTools.addTask(user as any, args),
  pabandi_crm_log_activity: async (args, user) => agentCrmTools.logActivity(user as any, args),
  pabandi_crm_create_quote: async (args, user) => agentCrmTools.createQuote(user as any, args),
  pabandi_crm_report: async (args, user) => agentCrmTools.report(
    user as any,
    String(args.kind || ''),
    args.startDate ? String(args.startDate) : undefined,
    args.endDate ? String(args.endDate) : undefined,
  ),
  pabandi_agent_audit: async (args, user) => agentCrmTools.audit(user as any, Number(args.limit || 50)),
  pabandi_crm_client_intelligence: async (args, user) =>
    agentCrmTools.clientIntelligence(user as any, String(args.clientId || '')),
  pabandi_crm_recommend_terms: async (args, user) =>
    agentCrmTools.recommendTerms(user as any, String(args.clientId || '')),
  pabandi_crm_get_quote: async (args, user) =>
    agentCrmTools.getQuote(user as any, String(args.quoteRef || '')),
  pabandi_crm_accept_quote: async (args, user) =>
    agentCrmTools.acceptQuote(user as any, String(args.quoteRef || '')),
  pabandi_meta_objects: async (_args, user) => agentCrmTools.metaObjects(user as any),
  pabandi_meta_records: async (args, user) =>
    agentCrmTools.metaRecords(user as any, String(args.name || ''), Number(args.limit || 25)),
  pabandi_crm_wallet_screening_history: async (args, user) =>
    agentCrmTools.walletScreeningHistory(user as any, String(args.clientId || ''), Number(args.limit || 10)),
  pabandi_agent_notifications: async (args, user) =>
    agentCrmTools.notifications(user as any, Number(args.limit || 20)),
  pabandi_trust_attestation_verify: async (args) => {
    if (args.agentAttestation) return agentTrustTools.verifyAgentPassport(args.agentAttestation);
    return agentTrustTools.verifyAttestation(args.attestation);
  },
  pabandi_policy_check: async (args, user) =>
    evaluatePolicy(
      {
        tool: String(args.tool || ''),
        amountUsd: typeof args.amountUsd === 'number' ? args.amountUsd : undefined,
        counterpartyTrustBand: args.counterpartyTrustBand as TrustBand | undefined,
      },
      {
        spendLimitUsd: user?.spendLimitUsd ?? undefined,
        spendUsedUsd: user?.spendUsedUsd ?? undefined,
        requireHumanAboveUsd: process.env.AGENT_HUMAN_APPROVAL_ABOVE_USD
          ? Number(process.env.AGENT_HUMAN_APPROVAL_ABOVE_USD)
          : undefined,
      },
    ),
  pabandi_receipt_get: async (args, user) => {
    const row = await getReceiptForActor(String(args.id || ''), {
      agentId: user?.agentId,
      agentKeyId: user?.agentKeyId,
      userId: user?.id,
    });
    if (!row) throw new Error('Receipt not found');
    return {
      id: row.id,
      tool: row.tool,
      decision: row.decision,
      digest: row.digest,
      prev: row.prev,
      createdAt: row.createdAt,
      receipt: row.receipt,
    };
  },
  pabandi_receipt_verify: async (args, user) =>
    verifyStoredReceipt(String(args.id || ''), {
      agentId: user?.agentId,
      agentKeyId: user?.agentKeyId,
      userId: user?.id,
    }),
  pabandi_receipt_list: async (args, user) =>
    listReceiptsForActor(
      { agentId: user?.agentId, agentKeyId: user?.agentKeyId, userId: user?.id },
      Number(args.limit || 20),
    ),
  pabandi_receipt_proof: async (args, user) =>
    getReceiptProofForActor(String(args.id || ''), {
      agentId: user?.agentId,
      agentKeyId: user?.agentKeyId,
      userId: user?.id,
    }),

  // Contact OS CRM workspace bootstrap, 1-tap escrow links, listing, updates, invoices, jobs, and CRM Builder
  pabandi_crm_setup_workspace: async (args, user) => agentCrmTools.setupWorkspace(user as any, args),
  pabandi_prepare_escrow_link: async (args, user) => agentCrmTools.prepareEscrowLink(user as any, args),
  pabandi_crm_dashboard: async (_args, user) => agentCrmTools.dashboard(user as any),
  pabandi_crm_list_clients: async (args, user) => agentCrmTools.listClients(user as any, args),
  pabandi_crm_list_deals: async (args, user) => agentCrmTools.listDeals(user as any, args),
  pabandi_crm_update_deal: async (args, user) => agentCrmTools.updateDeal(user as any, args),
  pabandi_crm_list_tasks: async (args, user) => agentCrmTools.listTasks(user as any, args),
  pabandi_crm_update_task: async (args, user) => agentCrmTools.updateTask(user as any, args),
  pabandi_crm_list_invoices: async (args, user) => agentCrmTools.listInvoices(user as any, args),
  pabandi_crm_create_invoice: async (args, user) => agentCrmTools.createInvoice(user as any, args),
  pabandi_crm_list_jobs: async (args, user) => agentCrmTools.listJobs(user as any, args),
  pabandi_crm_create_job: async (args, user) => agentCrmTools.createJob(user as any, args),
  pabandi_crm_update_job_status: async (args, user) => agentCrmTools.updateJobStatus(user as any, args),
  pabandi_crm_list_templates: async (_args, user) => agentCrmTools.listTemplates(user as any),
  pabandi_crm_install_template: async (args, user) =>
    agentCrmTools.installTemplate(user as any, String(args.templateId || '')),
  pabandi_meta_create_object: async (args, user) => agentCrmTools.createMetaObject(user as any, args),
  pabandi_meta_upsert_record: async (args, user) => agentCrmTools.upsertMetaRecord(user as any, args),

  // Trust OS & Sulha Dispute Resolution
  pabandi_trust_get_my_passport: async (_args, user) => agentTrustTools.getMyTrustPassport(user as any),
  pabandi_trust_resolve_profile: async (args) =>
    agentTrustTools.resolveTrustProfile(String(args.identifier || '')),
  pabandi_trust_issue_disclosure: async (args, user) =>
    agentTrustTools.issueTrustDisclosure(user as any, args),
  pabandi_trust_explain_client_score: async (args, user) =>
    agentTrustTools.explainClientScore(user as any, String(args.clientId || '')),
  pabandi_dispute_list: async (args, user) => agentTrustTools.listDisputes(user as any, args),
  pabandi_dispute_get: async (args, user) =>
    agentTrustTools.getDispute(user as any, String(args.disputeId || '')),
  pabandi_dispute_open: async (args, user) => agentTrustTools.openDispute(user as any, args),
  pabandi_dispute_submit_evidence: async (args, user) =>
    agentTrustTools.submitDisputeEvidence(user as any, args),

  // ChatGPT Remote MCP Connectors / Deep Research canonical `search` and `fetch` tools
  pabandi_search_all: async (args, user) => {
    const query = String(args.query || '').trim();
    const site = (process.env.PUBLIC_SITE_URL || 'https://pabandi.com').replace(/\/+$/, '');
    if (!query) return { results: [] };

    const results: Array<{ id: string; title: string; text: string; url: string }> = [];

    if (user?.businessId) {
      try {
        const crmHits = await agentCrmTools.search(user as any, query);
        for (const hit of crmHits as any[]) {
          if (hit.type === 'client') {
            results.push({
              id: `client:${hit.id}`,
              title: `Client: ${hit.name}`,
              text: [hit.email, hit.company].filter(Boolean).join(' · ') || 'Contact OS client record',
              url: `${site}/contact/clients/${hit.id}`,
            });
          } else if (hit.type === 'deal') {
            results.push({
              id: `deal:${hit.id}`,
              title: `Deal: ${hit.title}`,
              text: `Stage: ${hit.stage} · Value: $${hit.value ?? 0}`,
              url: `${site}/contact/deals/${hit.id}`,
            });
          } else if (hit.type === 'task') {
            results.push({
              id: `task:${hit.id}`,
              title: `Task: ${hit.title}`,
              text: `Status: ${hit.status}${hit.dueDate ? ` · Due: ${new Date(hit.dueDate).toISOString()}` : ''}`,
              url: `${site}/contact/tasks`,
            });
          } else if (hit.type === 'quote') {
            results.push({
              id: `quote:${hit.quoteRef}`,
              title: `Quote: ${hit.title}`,
              text: `Status: ${hit.status} · Ref: ${hit.quoteRef}`,
              url: `${site}/p/quote/${hit.quoteRef}`,
            });
          }
        }
      } catch {
        // Fall through to public search if tenant lookup fails
      }
    }

    try {
      const docHits = await searchAgentDocs(query, 5);
      results.push({
        id: `doc:${encodeURIComponent(query.slice(0, 80))}`,
        title: `Pabandi Documentation & Protocol Search: ${query}`,
        text: String(docHits.markdown || '').slice(0, 600),
        url: `${site}/llms.txt`,
      });
    } catch {
      // Optional
    }

    return { results: results.slice(0, 20) };
  },

  pabandi_fetch_resource: async (args, user) => {
    const rawId = String(args.id || '').trim();
    const site = (process.env.PUBLIC_SITE_URL || 'https://pabandi.com').replace(/\/+$/, '');
    if (!rawId) throw new Error('id is required');

    const [kind, ...rest] = rawId.includes(':') ? rawId.split(':') : ['doc', rawId];
    const target = rest.join(':');

    if (kind === 'client') {
      if (!user?.businessId) throw new Error('Authentication with a Contact OS business tenant is required to fetch client records');
      const [record, intelligence, terms] = await Promise.all([
        agentCrmTools.getClient(user as any, target),
        agentCrmTools.clientIntelligence(user as any, target).catch(() => null),
        agentCrmTools.recommendTerms(user as any, target).catch(() => null),
      ]);
      if (!record) throw new Error(`Client not found: ${target}`);
      return {
        id: rawId,
        title: `Client 360: ${record.client.name}`,
        text: JSON.stringify({ ...record, intelligence, recommendedTerms: terms }, null, 2),
        url: `${site}/contact/clients/${target}`,
        metadata: { type: 'client', status: record.client.status },
      };
    }

    if (kind === 'deal') {
      if (!user?.businessId) throw new Error('Authentication required to fetch deal');
      const deals = await agentCrmTools.listDeals(user as any, { limit: 100 });
      const deal = deals.find((d: any) => d.id === target);
      if (!deal) throw new Error(`Deal not found: ${target}`);
      return {
        id: rawId,
        title: `Deal: ${deal.title}`,
        text: JSON.stringify(deal, null, 2),
        url: `${site}/contact/deals/${deal.id}`,
        metadata: { type: 'deal', stage: deal.stage, value: deal.value },
      };
    }

    if (kind === 'quote') {
      if (!user?.businessId) throw new Error('Authentication required to fetch quote');
      const quote = await agentCrmTools.getQuote(user as any, target);
      if (!quote) throw new Error(`Quote not found: ${target}`);
      return {
        id: rawId,
        title: `Quote: ${quote.title}`,
        text: JSON.stringify(quote, null, 2),
        url: quote.publicUrl || `${site}/p/quote/${target}`,
        metadata: { type: 'quote', status: quote.status },
      };
    }

    if (kind === 'passport') {
      const resolved = await agentTrustTools.resolveTrustProfile(target);
      return {
        id: rawId,
        title: `Trust OS Profile: ${target}`,
        text: JSON.stringify(resolved, null, 2),
        url: `${site}/trust/${target}`,
        metadata: { type: 'trust_passport', found: resolved.found },
      };
    }

    if (kind === 'business') {
      const biz = await agentTools.getBusinessById(target);
      return {
        id: rawId,
        title: `Business: ${(biz as any)?.name || target}`,
        text: JSON.stringify(biz, null, 2),
        url: `${site}/businesses/${target}`,
        metadata: { type: 'business' },
      };
    }

    const q = decodeURIComponent(target || rawId);
    const docs = await searchAgentDocs(q, 5);
    return {
      id: rawId,
      title: `Pabandi Docs: ${q}`,
      text: docs.markdown,
      url: `${site}/llms.txt`,
      metadata: { type: 'documentation', source: docs.source },
    };
  },
};
