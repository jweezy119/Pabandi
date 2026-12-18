import { AgentToolUser } from '../services/agentTools.service';
import { agentCrmTools } from '../services/agentCrmTools.service';
import { agentTrustTools } from '../services/agentTrustTools.service';
import { userHasScope } from '../services/agentScopes.service';
import { verifiedSupplyService } from '../services/verifiedSupply.service';

export interface McpResource {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpResourceTemplate {
  uriTemplate: string;
  name: string;
  description: string;
  mimeType: string;
}

export const MCP_RESOURCES: McpResource[] = [
  {
    uri: 'pabandi://crm/workspace',
    name: 'Contact OS Workspace Snapshot',
    description: 'Live Contact OS CRM home view: business profile, pipeline totals, client counts, overdue tasks, unpaid invoices, jobs, and custom CRM objects.',
    mimeType: 'application/json',
  },
  {
    uri: 'pabandi://crm/pipeline',
    name: 'Contact OS Deal Pipeline',
    description: 'Open and active CRM deals grouped by stage with totals and weighted values.',
    mimeType: 'application/json',
  },
  {
    uri: 'pabandi://crm/clients',
    name: 'Contact OS Client Roster',
    description: 'Recent and active CRM clients in this tenant.',
    mimeType: 'application/json',
  },
  {
    uri: 'pabandi://crm/schema',
    name: 'Contact OS Custom CRM Schema & Templates',
    description: 'All custom objects, typed field definitions, and installable CRM blueprint templates in this tenant.',
    mimeType: 'application/json',
  },
  {
    uri: 'pabandi://trust/passport',
    name: 'Trust OS Passport & On-Chain Attestations',
    description: 'Authenticated owner Trust OS passport: payment, show-up, and delivery scores, verification state, and Solana attestations.',
    mimeType: 'application/json',
  },
  {
    uri: 'pabandi://supply/auto-repair',
    name: 'Verified Auto Repair Supply (US-IL)',
    description: 'Active KYB + Trust Passport verified US auto repair shops with service capabilities, trustBand, bayCapacity, and Fair-Price / DRPE pricing policy. Public discovery resource.',
    mimeType: 'application/json',
  },
];

export const MCP_RESOURCE_TEMPLATES: McpResourceTemplate[] = [
  {
    uriTemplate: 'pabandi://crm/clients/{clientId}',
    name: 'Contact OS Client 360° Dossier',
    description: 'Full 360-degree client record including deals, invoices, tasks, quotes, jobs, activities, canonical trust intelligence, and recommended deposit terms.',
    mimeType: 'application/json',
  },
];

export async function readMcpResource(uri: string, user?: AgentToolUser) {
  const cleanUri = String(uri || '').trim();

  // Public discovery resource: free and unauthenticated so agents can discover
  // verified supply before paying via x402 for premium catalog/terms/trust queries.
  if (cleanUri === 'pabandi://supply/auto-repair') {
    const supply = await verifiedSupplyService.listAutoRepairSupplyResource();
    return {
      contents: [
        {
          uri: cleanUri,
          mimeType: 'application/json',
          text: JSON.stringify(supply, null, 2),
        },
      ],
    };
  }

  if (!user) {
    throw Object.assign(new Error('Authentication required to read Pabandi workspace resources.'), { code: -32001 });
  }

  if (cleanUri === 'pabandi://crm/workspace') {
    if (!userHasScope(user, 'pabandi_crm_dashboard')) {
      throw Object.assign(new Error('Missing crm_read scope for pabandi://crm/workspace'), { code: -32003 });
    }
    const [dashboard, objects] = await Promise.all([
      agentCrmTools.dashboard(user as any),
      agentCrmTools.metaObjects(user as any),
    ]);
    return {
      contents: [
        {
          uri: cleanUri,
          mimeType: 'application/json',
          text: JSON.stringify({ ...dashboard, customObjectSchemas: objects }, null, 2),
        },
      ],
    };
  }

  if (cleanUri === 'pabandi://crm/pipeline') {
    if (!userHasScope(user, 'pabandi_crm_list_deals')) {
      throw Object.assign(new Error('Missing crm_read scope for pabandi://crm/pipeline'), { code: -32003 });
    }
    const [deals, report] = await Promise.all([
      agentCrmTools.listDeals(user as any, { limit: 100 }),
      agentCrmTools.report(user as any, 'pipeline'),
    ]);
    return {
      contents: [
        {
          uri: cleanUri,
          mimeType: 'application/json',
          text: JSON.stringify({ summary: report, deals }, null, 2),
        },
      ],
    };
  }

  if (cleanUri === 'pabandi://crm/clients') {
    if (!userHasScope(user, 'pabandi_crm_list_clients')) {
      throw Object.assign(new Error('Missing crm_read scope for pabandi://crm/clients'), { code: -32003 });
    }
    const clients = await agentCrmTools.listClients(user as any, { limit: 100 });
    return {
      contents: [
        {
          uri: cleanUri,
          mimeType: 'application/json',
          text: JSON.stringify({ count: clients.length, clients }, null, 2),
        },
      ],
    };
  }

  if (cleanUri === 'pabandi://crm/schema') {
    if (!userHasScope(user, 'pabandi_meta_objects')) {
      throw Object.assign(new Error('Missing crm_read scope for pabandi://crm/schema'), { code: -32003 });
    }
    const [objects, templates] = await Promise.all([
      agentCrmTools.metaObjects(user as any),
      agentCrmTools.listTemplates(user as any),
    ]);
    return {
      contents: [
        {
          uri: cleanUri,
          mimeType: 'application/json',
          text: JSON.stringify({ objects, templates }, null, 2),
        },
      ],
    };
  }

  if (cleanUri === 'pabandi://trust/passport') {
    if (!userHasScope(user, 'pabandi_trust_get_my_passport')) {
      throw Object.assign(new Error('Missing trust scope for pabandi://trust/passport'), { code: -32003 });
    }
    const passport = await agentTrustTools.getMyTrustPassport(user as any);
    return {
      contents: [
        {
          uri: cleanUri,
          mimeType: 'application/json',
          text: JSON.stringify(passport, null, 2),
        },
      ],
    };
  }

  const clientMatch = cleanUri.match(/^pabandi:\/\/crm\/clients\/([^/?#]+)$/);
  if (clientMatch) {
    if (!userHasScope(user, 'pabandi_crm_get_client')) {
      throw Object.assign(new Error('Missing crm_read scope for client dossier'), { code: -32003 });
    }
    const clientId = decodeURIComponent(clientMatch[1]);
    const [record, intelligence, terms] = await Promise.all([
      agentCrmTools.getClient(user as any, clientId),
      agentCrmTools.clientIntelligence(user as any, clientId).catch(() => null),
      agentCrmTools.recommendTerms(user as any, clientId).catch(() => null),
    ]);
    if (!record) {
      throw Object.assign(new Error(`Client not found: ${clientId}`), { code: -32002 });
    }
    return {
      contents: [
        {
          uri: cleanUri,
          mimeType: 'application/json',
          text: JSON.stringify({ ...record, intelligence, recommendedTerms: terms }, null, 2),
        },
      ],
    };
  }

  throw Object.assign(new Error(`Unknown resource URI: ${cleanUri}`), { code: -32002 });
}
