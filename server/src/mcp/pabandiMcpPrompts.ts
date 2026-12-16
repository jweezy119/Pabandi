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
    default:
      throw Object.assign(new Error(`Unknown prompt: ${name}`), { code: -32602 });
  }
}
