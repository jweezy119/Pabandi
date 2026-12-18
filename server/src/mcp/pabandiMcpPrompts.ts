export interface McpPromptArgument {
  name: string;
  description: string;
  required?: boolean;
}

export interface McpPrompt {
  name: string;
  description: string;
  arguments?: McpPromptArgument[];
}

export const MCP_PROMPTS: McpPrompt[] = [
  {
    name: 'crm_workspace_builder',
    description: 'Create or tailor a live CRM experience for the user inside Pabandi Contact OS using blueprint templates and custom objects.',
    arguments: [
      {
        name: 'businessType',
        description: 'Optional description of the user’s business (e.g. "property management", "auto repair", "freelance agency").',
        required: false,
      },
    ],
  },
  {
    name: 'crm_daily_briefing',
    description: 'Generate a morning Contact OS & Trust OS briefing: pipeline health, overdue tasks, unpaid invoices, at-risk clients, and trust alerts.',
  },
  {
    name: 'crm_client_360',
    description: 'Build a 360-degree client briefing combining Contact OS history, Trust OS reliability score, wallet screening, and recommended deposit terms.',
    arguments: [
      {
        name: 'clientNameOrId',
        description: 'Client name, email, or Contact OS clientId.',
        required: true,
      },
    ],
  },
  {
    name: 'crm_trust_gated_quote',
    description: 'Check a client’s Trust OS reliability score, recommend fair deposit terms, and create a milestone quote with a public estimate link.',
    arguments: [
      { name: 'clientId', description: 'Contact OS clientId', required: true },
      { name: 'projectTitle', description: 'Title of the quote or project', required: true },
      { name: 'amount', description: 'Total quote amount in USD', required: true },
    ],
  },
  {
    name: 'crm_pipeline_review',
    description: 'Review active Contact OS deals, highlight stalled opportunities, and propose concrete stage updates and follow-up tasks.',
  },
  {
    name: 'trust_counterparty_vetting',
    description: 'Vet a counterparty before booking or sending funds using Pabandi Trust OS Passport, on-chain attestations, and Webacy wallet screening.',
    arguments: [
      { name: 'identifier', description: 'Trust Passport handle, passportId, or business name', required: true },
      { name: 'walletAddress', description: 'Optional Solana wallet address to screen via Webacy', required: false },
    ],
  },
  {
    name: 'book_verified_auto_repair',
    description: 'End-to-end verified US auto repair booking flow: search verified KYB supply -> verify Trust Passport & terms -> check bay availability -> lock escrow booking -> deliver 1-tap Magic Link.',
    arguments: [
      { name: 'zip', description: 'US ZIP code (e.g. "60601" in Illinois)', required: true },
      { name: 'serviceType', description: 'Requested auto repair service (e.g. "brakes", "oil change", "diagnostic")', required: true },
      { name: 'vehicleVin', description: 'Optional 17-character Vehicle Identification Number (VIN)', required: false },
      { name: 'clientPhone', description: 'Optional car owner US phone number for the 1-tap Magic Link', required: false },
    ],
  },
];

export function getMcpPrompt(name: string, args: Record<string, string> = {}) {
  switch (name) {
    case 'crm_workspace_builder': {
      const biz = args.businessType ? ` for a "${args.businessType}" business` : '';
      return {
        description: 'Build a tailored live CRM experience in Pabandi Contact OS.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Act as my personal CRM architect powered by Pabandi Contact OS & Trust OS. ` +
                `First, call pabandi_agent_context; if needsWorkspaceSetup is true (no business workspace linked yet), ask me for my business name if needed and call pabandi_crm_setup_workspace to bootstrap my Business and Trust Passport right here in chat. ` +
                `Next, call pabandi_crm_dashboard and pabandi_crm_list_templates (or read pabandi://crm/workspace and pabandi://crm/schema) to inspect my current Contact OS workspace. ` +
                `Then design and set up a live CRM experience${biz}: install any matching blueprint templates via pabandi_crm_install_template or create custom objects via pabandi_meta_create_object, ` +
                `organize my pipeline stages, and present a clear interactive CRM view (clients, deals, tasks, custom objects, and trust health) that I can manage right from this chat.`,
            },
          },
        ],
      };
    }
    case 'crm_daily_briefing':
      return {
        description: 'Morning Contact OS & Trust OS briefing.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                'Give me my daily Pabandi Contact OS & Trust OS briefing. Call pabandi_crm_dashboard, pabandi_crm_list_tasks (with overdueOnly: true), pabandi_crm_list_invoices, and pabandi_trust_get_my_passport. ' +
                'Summarize: (1) pipeline totals & deals needing attention, (2) overdue & today’s tasks, (3) unpaid invoices, (4) at-risk clients, and (5) my Trust OS passport health. End with the top 3 actions I should approve next.',
            },
          },
        ],
      };
    case 'crm_client_360': {
      const target = args.clientNameOrId || '(unspecified client)';
      return {
        description: `360-degree CRM & Trust briefing for ${target}.`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Build a complete 360-degree CRM & Trust briefing for "${target}". ` +
                'Use pabandi_crm_search if needed to resolve clientId, then call pabandi_crm_get_client, pabandi_trust_explain_client_score, and pabandi_crm_wallet_screening_history. ' +
                'Present their deal history, open tasks, unpaid invoices, canonical reliability score & risk factors, recommended deposit terms, and a ready-to-send follow-up message.',
            },
          },
        ],
      };
    }
    case 'crm_trust_gated_quote': {
      const clientId = args.clientId || '';
      const projectTitle = args.projectTitle || 'Service Estimate';
      const amount = args.amount || '0';
      return {
        description: 'Create a trust-gated milestone quote in Contact OS.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Prepare a trust-gated milestone quote for clientId="${clientId}" titled "${projectTitle}" for $${amount} USD. ` +
                'Step 1: Call pabandi_crm_client_intelligence and pabandi_crm_recommend_terms to determine the safest deposit percentage based on their Trust OS reliability score. ' +
                'Step 2: Call pabandi_crm_create_quote using the recommended deposit percentage and clear milestones. ' +
                'Step 3: Return the shareable public estimate URL and explain why those deposit terms were chosen.',
            },
          },
        ],
      };
    }
    case 'crm_pipeline_review':
      return {
        description: 'Review Contact OS deal pipeline and recommend next actions.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                'Review my Pabandi Contact OS deal pipeline. Call pabandi_crm_list_deals and pabandi_crm_report (kind: "pipeline"). ' +
                'Group deals by stage, highlight high-value or stalled deals, and propose specific stage updates (pabandi_crm_update_deal) and follow-up tasks (pabandi_crm_add_task) for my approval.',
            },
          },
        ],
      };
    case 'trust_counterparty_vetting': {
      const id = args.identifier || '';
      const wallet = args.walletAddress ? ` and screen Solana wallet ${args.walletAddress} via pabandi_screen_wallet` : '';
      return {
        description: `Vet counterparty "${id}" using Pabandi Trust OS.`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Vet counterparty "${id}" using Pabandi Trust OS. Call pabandi_trust_resolve_profile (and pabandi_list_businesses if it is a business name)${wallet}. ` +
                'Report their payment, show-up, and delivery trust scores, on-chain Solana attestations, wallet risk band (if screened), and a clear recommendation on whether to require escrow or upfront deposit.',
            },
          },
        ],
      };
    }
    case 'book_verified_auto_repair': {
      const zip = args.zip || '60601';
      const serviceType = args.serviceType || 'brakes';
      const vin = args.vehicleVin ? ` for VIN ${args.vehicleVin}` : '';
      const phone = args.clientPhone ? ` (owner phone: ${args.clientPhone})` : '';
      return {
        description: `Book verified auto repair (${serviceType}) near ZIP ${zip} using Pabandi Verified Supply.`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Book a verified auto repair service ("${serviceType}") near ZIP ${zip}${vin}${phone} using Pabandi Verified Supply (protocol pabandi-supply/1). Follow this exact 5-step tool chain:\n` +
                `1. Search verified supply: call pabandi_search_verified_supply(vertical: "auto_repair", zip: "${zip}", serviceType: "${serviceType}") (or inspect pabandi://supply/auto-repair) to get only KYB + Trust Passport verified shops.\n` +
                `2. Verify passport & terms: call pabandi_trust_resolve_profile on the top shop's passportHandle and call pabandi_get_supply_terms(shopId) to inspect DRPE deposit tiers, accepted rails (square, solana-usdc, x402), and escrow terms.\n` +
                `3. Check availability & trust: call pabandi_check_shop_trust(shopId) and confirm nextAvailableBay and bayCapacity.\n` +
                `4. Lock escrow & create repair order: ensure your AgentPassport (KYA) and AgentMandate are bound, then call pabandi_book_auto_repair (or pabandi_create_booking) to lock the Fair-Price Verified estimate and escrow.\n` +
                `5. Deliver Magic Link: return the 1-tap approval & deposit funding Magic Link (magicLinkUrl, or create one via pabandi_prepare_escrow_link) along with the Ed25519 receipt hash.`,
            },
          },
        ],
      };
    }
    default:
      throw Object.assign(new Error(`Unknown prompt: ${name}`), { code: -32602 });
  }
}
