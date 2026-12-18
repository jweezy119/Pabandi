import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CircleAlert,
  Copy,
  Lock,
  Play,
  ScrollText,
  Sparkles,
  Terminal,
  Unlock,
} from 'lucide-react';
import { API_HOST } from '../utils/apiHost';
import { useAuthStore } from '../store/authStore';

/**
 * Agent Console — the missing half of the agent story.
 *
 * The server already exposes 73 tools over MCP (`/mcp`) and a universal REST
 * gateway (`/api/v1/agents/invoke/:tool`). What no one could do was *see* the
 * contract and try it from the product. This page does exactly that:
 *
 *  - lists the live tool catalog (name, description, JSON schema, annotations)
 *  - renders the input schema as a real form
 *  - shows the policy for each tool: public read, scoped read, or a
 *    money-moving write that needs a scoped key + HMAC + human approval
 *  - invokes it through the same gateway an agent would use
 *  - shows the raw result and any receipt the server returned
 *
 * Nothing here is mocked. Public tools run against the live API; tools that
 * need a key return the server's 401/403 with its remediation text, which is
 * the honest answer and the same text an agent would get.
 *
 * The natural-language box is deliberately local keyword matching, not a fake
 * LLM call: it suggests a tool and pre-fills arguments, then the user runs the
 * real tool. An LLM should drive this through MCP, not through a text field
 * that pretends to be one.
 */

const MCP_URL = `${API_HOST}/mcp`;
const INVOKE_BASE = `${API_HOST}/api/v1/agents/invoke`;

type JsonSchema = {
  type?: string | string[];
  properties?: Record<string, any>;
  required?: string[];
  enum?: string[];
  items?: any;
  description?: string;
  minimum?: number;
  maximum?: number;
};

type Tool = {
  name: string;
  description?: string;
  inputSchema?: JsonSchema;
  requiresAuth?: boolean;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
  };
};

type Group = { id: string; label: string; tools: Tool[] };

const GROUPS: Group[] = [
  { id: 'directory', label: 'Directory', tools: [] },
  { id: 'booking', label: 'Booking & escrow', tools: [] },
  { id: 'trust', label: 'Trust & screening', tools: [] },
  { id: 'crm', label: 'Contact OS (CRM)', tools: [] },
  { id: 'receipts', label: 'Receipts & audit', tools: [] },
  { id: 'policy', label: 'Policy', tools: [] },
  { id: 'ai', label: 'AI tools', tools: [] },
  { id: 'meta', label: 'Custom objects', tools: [] },
  { id: 'other', label: 'Other', tools: [] },
];

const DOMAIN_RULES: Array<[RegExp, string]> = [
  [/^pabandi_crm_/, 'crm'],
  [/^pabandi_meta_/, 'meta'],
  [/^pabandi_receipt_/, 'receipts'],
  [/^pabandi_policy_/, 'policy'],
  [/^pabandi_ai_/, 'ai'],
  [/^pabandi_dispute_/, 'other'],
  [/^pabandi_trust_/, 'trust'],
  [/^pabandi_agent_/, 'other'],
  [/booking|escrow|checkin|payout/i, 'booking'],
  [/trust|wallet|passport|shop/i, 'trust'],
  [/list_businesses|get_business|search_auto_repair|check_shop_trust|search|^fetch$|^search$/, 'directory'],
];

function groupFor(name: string): string {
  for (const [pattern, id] of DOMAIN_RULES) if (pattern.test(name)) return id;
  return 'other';
}

function groupTools(tools: Tool[]): Group[] {
  const mapped = GROUPS.map((group) => ({ ...group, tools: [] as Tool[] }));
  for (const tool of tools) {
    const id = groupFor(tool.name);
    mapped.find((group) => group.id === id)?.tools.push(tool);
  }
  return mapped.filter((group) => group.tools.length > 0);
}

/** Deterministic intent -> tool. Deliberately small and visible. */
const INTENTS: Array<{ pattern: RegExp; tool: string; label: string; args: Record<string, unknown> }> = [
  {
    pattern: /plumber|electrician|repair|contractor|electric|plumbing/i,
    tool: 'pabandi_search_auto_repair',
    label: 'Find a verified trades provider',
    args: {},
  },
  {
    pattern: /book|appointment|schedule|slot|booking/i,
    tool: 'pabandi_create_booking',
    label: 'Draft a booking (needs a key)',
    args: {},
  },
  {
    pattern: /trust|passport|score|verify|screen|wallet/i,
    tool: 'pabandi_verify_passport',
    label: 'Verify a trust passport',
    args: {},
  },
  {
    pattern: /shop|merchant|seller|fraud|check/i,
    tool: 'pabandi_check_shop_trust',
    label: 'Check a shop’s trust',
    args: {},
  },
  {
    pattern: /receipt|audit|history/i,
    tool: 'pabandi_receipt_list',
    label: 'List receipts (needs a key)',
    args: {},
  },
  {
    pattern: /price|pricing|cost|quote/i,
    tool: 'pabandi_crm_recommend_terms',
    label: 'Recommend terms (needs a key)',
    args: {},
  },
  {
    pattern: /find|search|business|provider|near/i,
    tool: 'pabandi_list_businesses',
    label: 'Search the business directory',
    args: { limit: 10 },
  },
];

function suggestIntent(text: string) {
  return INTENTS.find((intent) => intent.pattern.test(text)) ?? null;
}

type Field = { key: string; schema: JsonSchema; required: boolean };

function fieldsFor(schema: JsonSchema | undefined): Field[] {
  const properties = schema?.properties ?? {};
  const required = new Set(schema?.required ?? []);
  return Object.entries(properties).map(([key, schema]) => ({
    key,
    schema: schema as JsonSchema,
    required: required.has(key),
  }));
}

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: unknown;
  onChange: (key: string, value: unknown) => void;
}) {
  const { key, schema, required } = field;
  const id = `field-${key}`;
  const label = schema.description?.split('.')[0] || key.replace(/([A-Z])/g, ' $1');
  const common = {
    id,
    value: (value as string) ?? '',
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      onChange(key, event.target.value),
    className:
      'w-full rounded-lg border border-[rgba(191,179,163,0.45)] bg-white px-3 py-2 text-sm text-[var(--warm-ink)] placeholder:text-[var(--soft-stone)] focus:border-[var(--clay)] focus:outline-none focus:ring-2 focus:ring-[rgba(201,123,90,0.25)]',
  };

  if (schema.enum) {
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">
          {label} {required && <span className="text-[var(--clay)]">*</span>}
        </label>
        <select {...common} className={`${common.className} cursor-pointer`}>
          <option value="">Select…</option>
          {schema.enum.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (schema.type === 'boolean') {
    return (
      <label htmlFor={id} className="flex items-center gap-2 py-2 text-sm text-[var(--warm-ink)]">
        <input
          id={id}
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(key, event.target.checked)}
          className="h-4 w-4 accent-[var(--clay)]"
        />
        {label}
        {required && <span className="text-[var(--clay)]">*</span>}
      </label>
    );
  }

  if (schema.type === 'array') {
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">
          {label} (comma-separated) {required && <span className="text-[var(--clay)]">*</span>}
        </label>
        <input
          {...common}
          placeholder="item one, item two"
          onChange={(event) =>
            onChange(key, event.target.value.split(',').map((item) => item.trim()).filter(Boolean))
          }
        />
      </div>
    );
  }

  if (schema.type === 'object') {
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">
          {label} (JSON) {required && <span className="text-[var(--clay)]">*</span>}
        </label>
        <textarea
          id={id}
          value={(value as string) ?? ''}
          onChange={(event) => onChange(key, event.target.value)}
          rows={3}
          className={`${common.className} font-mono text-xs`}
          placeholder='{"key": "value"}'
        />
      </div>
    );
  }

  if (schema.type === 'number' || schema.type === 'integer') {
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">
          {label} {required && <span className="text-[var(--clay)]">*</span>}
        </label>
        <input
          {...common}
          type="number"
          min={schema.minimum}
          max={schema.maximum}
          onChange={(event) => onChange(key, event.target.value === '' ? undefined : Number(event.target.value))}
        />
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">
        {label} {required && <span className="text-[var(--clay)]">*</span>}
      </label>
      <input {...common} />
    </div>
  );
}

function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export default function AgentConsolePage() {
  const [tools, setTools] = useState<Tool[] | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [result, setResult] = useState<{ ok: boolean; status: number; body: any; ms: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied'>('idle');
  const [tab, setTab] = useState<'catalog' | 'connect' | 'audit'>('catalog');
  const [prompt, setPrompt] = useState('');
  const loadedRef = useRef(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setCatalogError(null);
    try {
      const response = await fetch(MCP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      });
      if (!response.ok) throw new Error(`MCP responded ${response.status}`);
      const raw = await response.text();
      let payload: any;
      if (raw.trim().startsWith('{')) {
        payload = JSON.parse(raw);
      } else {
        // Streamable HTTP can answer with SSE. Take the last data frame.
        const frames = raw.split('\n').filter((line) => line.startsWith('data: '));
        const last = frames[frames.length - 1];
        if (!last) throw new Error('Unexpected MCP response shape');
        payload = JSON.parse(last.slice(6));
      }
      const list = payload?.result?.tools;
      if (!Array.isArray(list)) throw new Error('MCP response contained no tools');
      setTools(list as Tool[]);
      setSelected((current) => current ?? list[0]?.name ?? null);
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : String(error));
    } finally {
      loadedRef.current = true;
      setLoading(false);
    }
  }, []);

  // The catalog is the first thing the page needs. If the first request is
  // slow (cold origin, flaky network), retry once rather than leaving the
  // user on a permanent "Loading the catalog" state.
  useEffect(() => {
    void loadCatalog();
    const timer = window.setTimeout(() => {
      if (!loadedRef.current) void loadCatalog();
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [loadCatalog]);

  const visibleGroups = useMemo(() => {
    if (!tools) return [];
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? tools.filter(
          (tool) =>
            tool.name.toLowerCase().includes(needle) ||
            (tool.description ?? '').toLowerCase().includes(needle),
        )
      : tools;
    return groupTools(filtered);
  }, [tools, query]);

  const selectedTool = useMemo(() => tools?.find((tool) => tool.name === selected) ?? null, [tools, selected]);

  const fields = useMemo(() => fieldsFor(selectedTool?.inputSchema), [selectedTool]);

  const choose = (name: string) => {
    setSelected(name);
    setValues({});
    setResult(null);
    setCopyState('idle');
  };

  const update = (key: string, value: unknown) =>
    setValues((current) => ({ ...current, [key]: value }));

  const run = async () => {
    if (!selectedTool) return;
    setRunning(true);
    setResult(null);
    setCopyState('idle');
    const started = performance.now();
    try {
      const response = await fetch(MCP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: selectedTool.name, arguments: values },
        }),
      });
      const ms = Math.round(performance.now() - started);
      const payload = await response.json().catch(() => null);
      if (!payload) {
        setResult({ ok: false, status: 0, body: { success: false, error: 'Non-JSON response from MCP' }, ms });
        return;
      }
      if (payload.error) {
        setResult({ ok: false, status: 502, body: { success: false, error: payload.error.message }, ms });
        return;
      }
      const text = payload.result?.content?.[0]?.text ?? '';
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // Non-JSON tool text is still the result.
      }
      setResult({
        ok: !payload.result?.isError,
        status: payload.result?.isError ? 502 : 200,
        body: parsed,
        ms,
      });
    } catch (error) {
      setResult({
        ok: false,
        status: 0,
        ms: Math.round(performance.now() - started),
        body: { success: false, error: error instanceof Error ? error.message : String(error) },
      });
    } finally {
      setRunning(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 1800);
    } catch {
      setCopyState('idle');
    }
  };

  const useSuggestion = (intent: { tool: string; args: Record<string, unknown> }) => {
    choose(intent.tool);
    setValues(intent.args);
    window.setTimeout(() => {
      document.getElementById('run-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const onPromptSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const intent = suggestIntent(prompt);
    if (intent) useSuggestion(intent);
  };

  const publicCount = tools?.filter((tool) => !tool.requiresAuth).length ?? 0;
  const authCount = (tools?.length ?? 0) - publicCount;

  return (
    <div className="min-h-screen bg-[var(--cream)] text-[var(--warm-ink)] font-body">
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          to="/agents"
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-[var(--soft-stone)] transition-colors hover:text-[var(--clay)]"
        >
          <ArrowLeft size={16} /> Agents
        </Link>

        <header className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[var(--clay)]">
              <Sparkles size={14} /> Agent-native
            </div>
            <h1 className="font-headline text-3xl font-black tracking-tight sm:text-4xl">Agent Console</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--soft-stone)]">
              The live contract for Pabandi’s agents. Browse the tool catalog, read the policy, and run a tool
              through the same gateway your MCP client or LLM would use. Public tools work without a key; the
              rest tell you exactly what they need.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-[rgba(51,122,94,0.25)] bg-[rgba(138,154,123,0.12)] px-3 py-1 text-xs font-bold text-[var(--pab-text-sage)]">
              <Unlock size={13} /> {publicCount} public
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-[rgba(143,74,46,0.25)] bg-[rgba(201,123,90,0.12)] px-3 py-1 text-xs font-bold text-[var(--pab-text-clay)]">
              <Lock size={13} /> {authCount} key-required
            </span>
          </div>
        </header>

        {/* Natural language entry point — local suggestion, explicit about it */}
        <form
          onSubmit={onPromptSubmit}
          className="mb-8 rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-4 shadow-[var(--shadow-soft)]"
        >
          <label htmlFor="agent-prompt" className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">
            <Sparkles size={14} className="text-[var(--clay)]" /> What should the agent do?
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="agent-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="e.g. find an electrician in Karachi"
              className="flex-1 rounded-lg border border-[rgba(191,179,163,0.45)] bg-[var(--cream)] px-3 py-2.5 text-sm text-[var(--warm-ink)] placeholder:text-[var(--soft-stone)] focus:border-[var(--clay)] focus:outline-none focus:ring-2 focus:ring-[rgba(201,123,90,0.25)]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--warm-ink)] px-4 py-2.5 text-sm font-bold text-[var(--warm-sand)] transition-opacity hover:opacity-85"
            >
              <Sparkles size={16} /> Suggest a tool
            </button>
          </div>
          <p className="mt-2 text-xs text-[var(--soft-stone)]">
            Local intent matching suggests a tool and pre-fills arguments. It does not call an LLM — for real
            agentic use, point your MCP client or agent framework at the endpoint below.
          </p>
        </form>

        <div className="mb-6 flex gap-1 border-b border-[rgba(191,179,163,0.35)]">
          {(
            [
              ['catalog', 'Catalog & run'],
              ['connect', 'Connect your agent'],
              ['audit', 'Keys & audit'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-pressed={tab === id}
              className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-bold transition-colors ${
                tab === id
                  ? 'border-[var(--clay)] text-[var(--warm-ink)]'
                  : 'border-transparent text-[var(--soft-stone)] hover:text-[var(--warm-ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'connect' ? (
          <ConnectPanel />
        ) : tab === 'audit' ? (
          <AuditPanel />
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)_minmax(0,1fr)]">
            {/* Catalog */}
            <section className="lg:sticky lg:top-6 lg:self-start">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">Tools</h2>
                <button
                  type="button"
                  onClick={loadCatalog}
                  className="text-xs font-bold text-[var(--clay)] hover:underline"
                >
                  {loading ? 'Loading…' : 'Refresh'}
                </button>
              </div>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter tools…"
                aria-label="Filter tools"
                className="mb-3 w-full rounded-lg border border-[rgba(191,179,163,0.45)] bg-white px-3 py-2 text-sm text-[var(--warm-ink)] placeholder:text-[var(--soft-stone)] focus:border-[var(--clay)] focus:outline-none focus:ring-2 focus:ring-[rgba(201,123,90,0.25)]"
              />
              <div className="max-h-[calc(100vh-16rem)] space-y-4 overflow-y-auto pr-1">
                {loading && !tools && <p className="text-sm text-[var(--soft-stone)]">Loading the catalog…</p>}
                {catalogError && (
                  <div className="rounded-xl border border-[rgba(155,44,60,0.3)] bg-[rgba(155,44,60,0.08)] p-3 text-sm text-[var(--pab-text-danger)]">
                    <p className="flex items-center gap-2 font-bold">
                      <CircleAlert size={16} /> Could not load the tool catalog
                    </p>
                    <p className="mt-1 break-words text-xs">{catalogError}</p>
                    <p className="mt-2 text-xs">
                      Check that <code className="font-mono">{MCP_URL}</code> is reachable, then press Refresh.
                    </p>
                  </div>
                )}
                {visibleGroups.map((group) => (
                  <div key={group.id}>
                    <h3 className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--soft-stone)]">
                      {group.label} <span className="text-[var(--soft-stone)]/70">({group.tools.length})</span>
                    </h3>
                    <div className="space-y-1">
                      {group.tools.map((tool) => {
                        const active = tool.name === selected;
                        return (
                          <button
                            key={tool.name}
                            type="button"
                            onClick={() => choose(tool.name)}
                            aria-pressed={active}
                            className={`block w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                              active
                                ? 'border-[var(--clay)] bg-[rgba(201,123,90,0.08)]'
                                : 'border-transparent hover:bg-[rgba(232,217,197,0.35)]'
                            }`}
                          >
                            <span className="block truncate font-mono text-[13px] font-semibold text-[var(--warm-ink)]">
                              {tool.name}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                  tool.requiresAuth
                                    ? 'bg-[rgba(201,123,90,0.14)] text-[var(--pab-text-clay)]'
                                    : 'bg-[rgba(138,154,123,0.16)] text-[var(--pab-text-sage)]'
                                }`}
                              >
                                {tool.requiresAuth ? 'key' : 'public'}
                              </span>
                              {tool.annotations?.destructiveHint && (
                                <span className="rounded bg-[rgba(155,44,60,0.12)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--pab-text-danger)]">
                                  writes
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Tool detail + form */}
            <section id="run-panel" className="lg:col-span-1">
              {selectedTool ? (
                <div className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-5 shadow-[var(--shadow-soft)]">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <code className="rounded bg-[rgba(10,17,24,0.06)] px-2 py-1 font-mono text-xs font-semibold text-[var(--warm-ink)]">
                      {selectedTool.name}
                    </code>
                    {selectedTool.annotations?.readOnlyHint && (
                      <span className="rounded bg-[rgba(138,154,123,0.16)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--pab-text-sage)]">
                        read-only
                      </span>
                    )}
                    {selectedTool.annotations?.idempotentHint && (
                      <span className="rounded bg-[rgba(90,93,138,0.12)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#3f3f66]">
                        idempotent
                      </span>
                    )}
                  </div>
                  <p className="text-sm leading-6 text-[var(--soft-stone)]">{selectedTool.description}</p>

                  <Policy tool={selectedTool} />

                  <form
                    className="mt-5 space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void run();
                    }}
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">Arguments</h3>
                    {fields.length === 0 ? (
                      <p className="rounded-lg bg-[rgba(232,217,197,0.25)] p-3 text-sm text-[var(--soft-stone)]">
                        This tool takes no arguments.
                      </p>
                    ) : (
                      fields.map((field) => (
                        <FieldControl
                          key={field.key}
                          field={field}
                          value={values[field.key]}
                          onChange={update}
                        />
                      ))
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="submit"
                        disabled={running}
                        className="inline-flex items-center gap-2 rounded-lg bg-[var(--warm-ink)] px-4 py-2.5 text-sm font-bold text-[var(--warm-sand)] transition-opacity disabled:opacity-50"
                      >
                        <Play size={16} /> {running ? 'Running…' : 'Run tool'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setValues({});
                          setResult(null);
                        }}
                        className="rounded-lg border border-[rgba(191,179,163,0.5)] px-3 py-2.5 text-sm font-semibold text-[var(--warm-ink)] hover:bg-[rgba(232,217,197,0.35)]"
                      >
                        Reset
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <div className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-6 text-sm text-[var(--soft-stone)]">
                  Select a tool to see its schema and run it.
                </div>
              )}
            </section>

            {/* Result */}
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">Result</h2>
                {result && (
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-mono font-bold ${
                        result.ok ? 'text-[var(--pab-text-sage)]' : 'text-[var(--pab-text-danger)]'
                      }`}
                    >
                      {result.status || 'NETWORK'} · {result.ms}ms
                    </span>
                    <button
                      type="button"
                      onClick={() => copy(prettyJson(result.body))}
                      className="inline-flex items-center gap-1 rounded border border-[rgba(191,179,163,0.45)] px-2 py-1 font-semibold text-[var(--warm-ink)] hover:bg-[rgba(232,217,197,0.35)]"
                    >
                      {copyState === 'copied' ? <Check size={13} /> : <Copy size={13} />}
                      {copyState === 'copied' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
              <div className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-[#0b1119] p-4 font-mono text-[12px] leading-relaxed text-[#dbe4ec] shadow-[var(--shadow-soft)]">
                {!result && (
                  <div className="py-10 text-center text-[#8a9aa8]">
                    <Terminal size={26} className="mx-auto mb-3 opacity-60" />
                    <p>Output appears here.</p>
                    <p className="mt-1 text-xs text-[#8b9aa8]">Public tools call the live API; key-required tools return their auth error.</p>
                  </div>
                )}
                {result && (
                  <pre className="overflow-x-auto">{prettyJson(result.body)}</pre>
                )}
              </div>
              {result && !result.ok && result.body?.remediation && (
                <div className="mt-3 rounded-xl border border-[rgba(155,44,60,0.3)] bg-[rgba(155,44,60,0.08)] p-3 text-sm text-[var(--pab-text-danger)]">
                  <p className="font-bold">The server refused this call</p>
                  <p className="mt-1">{result.body.remediation}</p>
                </div>
              )}
              {result?.body?.data?.receipt || result?.body?.data?.receiptId ? (
                <div className="mt-3 rounded-xl border border-[rgba(138,154,123,0.35)] bg-[rgba(138,154,123,0.1)] p-3 text-sm text-[var(--pab-text-sage)]">
                  <p className="font-bold">Receipt returned</p>
                  <p className="mt-1 break-all font-mono text-xs">
                    {prettyJson(result.body.data.receipt ?? result.body.data.receiptId)}
                  </p>
                </div>
              ) : null}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

const AUDIT_SCOPES = [
  'directory', 'booking', 'trust', 'payout', 'proof', 'identity',
  'crm_read', 'crm_write', 'reports', 'audit', 'ai_generate', 'outreach',
];

function AuditPanel() {
  const [keys, setKeys] = useState<any[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);
  const [keysError, setKeysError] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState(() => {
    try {
      return window.sessionStorage.getItem('pabandi.agentKey') ?? '';
    } catch {
      return '';
    }
  });
  const [rows, setRows] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [newName, setNewName] = useState('MCP agent');
  const [newScopes, setNewScopes] = useState<string[]>(['crm_read', 'audit']);
  const [newSpend, setNewSpend] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ key: string; name: string; scopes: string[] } | null>(null);
  const [copied, setCopied] = useState(false);

  const token = useAuthStore((state) => state.token);

  const loadKeys = useCallback(async () => {
    if (!token) {
      setKeys([]);
      setKeysError('Sign in to see the keys you have created.');
      return;
    }
    setKeysLoading(true);
    setKeysError(null);
    try {
      const response = await fetch(`${API_HOST}/api/v1/agents/keys`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error || payload?.message || `Could not load keys (${response.status})`);
      }
      setKeys(payload?.data ?? []);
    } catch (error) {
      setKeysError(error instanceof Error ? error.message : String(error));
    } finally {
      setKeysLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const loadAudit = async (key: string) => {
    if (!key) {
      setRows([]);
      setAuditError('Paste an agent key to load its audit log.');
      return;
    }
    setAuditLoading(true);
    setAuditError(null);
    try {
      const response = await fetch(`${API_HOST}/api/v1/agents/audit?limit=50`, {
        headers: { 'X-API-Key': key },
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error || payload?.message || `Could not load audit (${response.status})`);
      }
      setRows(Array.isArray(payload?.data) ? payload.data : []);
    } catch (error) {
      setRows([]);
      setAuditError(error instanceof Error ? error.message : String(error));
    } finally {
      setAuditLoading(false);
    }
  };

  const createKey = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setCreating(true);
    setCreated(null);
    try {
      const response = await fetch(`${API_HOST}/api/v1/agents/keys`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName || 'MCP agent',
          scopes: newScopes,
          ...(newSpend ? { spendLimitUsd: Number(newSpend) } : {}),
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error || payload?.message || `Could not create key (${response.status})`);
      }
      const createdKey = payload.data;
      setCreated({ key: createdKey.key, name: createdKey.name, scopes: createdKey.scopes });
      setKeyInput(createdKey.key);
      try {
        window.sessionStorage.setItem('pabandi.agentKey', createdKey.key);
      } catch {
        // Private mode: the key still works for this session through the input.
      }
      setNewSpend('');
      await loadKeys();
      await loadAudit(createdKey.key);
    } catch (error) {
      setKeysError(error instanceof Error ? error.message : String(error));
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (id: string) => {
    if (!token) return;
    try {
      const response = await fetch(`${API_HOST}/api/v1/agents/keys/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Could not revoke key (${response.status})`);
      await loadKeys();
    } catch (error) {
      setKeysError(error instanceof Error ? error.message : String(error));
    }
  };

  const statusClass = (status: string) =>
    status === 'success'
      ? 'bg-[rgba(138,154,123,0.16)] text-[var(--pab-text-sage)]'
      : status === 'failed'
        ? 'bg-[rgba(155,44,60,0.12)] text-[var(--pab-text-danger)]'
        : 'bg-[rgba(201,123,90,0.14)] text-[var(--pab-text-clay)]';

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-5 shadow-[var(--shadow-soft)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-headline text-lg font-bold">
              <ScrollText size={18} className="text-[var(--clay)]" /> Agent keys
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-[var(--soft-stone)]">
              Each key is one agent’s credential, scoped to what it needs. Create a key per agent or
              integration; revoke it the moment a machine is retired. The full key is shown once at
              creation — store it in your secret manager, not in this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={loadKeys}
            disabled={keysLoading}
            className="rounded-lg border border-[rgba(191,179,163,0.45)] px-3 py-2 text-xs font-bold text-[var(--warm-ink)] hover:bg-[rgba(232,217,197,0.35)] disabled:opacity-50"
          >
            {keysLoading ? 'Loading…' : 'Refresh'}
          </button>
        </div>

        {keysError && (
          <div className="mt-3 rounded-xl border border-[rgba(155,44,60,0.3)] bg-[rgba(155,44,60,0.08)] p-3 text-sm text-[var(--pab-text-danger)]">
            {keysError}
          </div>
        )}

        {!token && (
          <p className="mt-3 text-sm text-[var(--soft-stone)]">
            Sign in to manage keys. You can still paste an existing key into the audit log below.
          </p>
        )}

        {token && keys.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-[rgba(191,179,163,0.35)] text-xs uppercase tracking-wide text-[var(--soft-stone)]">
                  <th className="py-2 pr-3 font-bold">Name</th>
                  <th className="py-2 pr-3 font-bold">Key</th>
                  <th className="py-2 pr-3 font-bold">Scopes</th>
                  <th className="py-2 pr-3 font-bold">Spend</th>
                  <th className="py-2 pr-3 font-bold">Last used</th>
                  <th className="py-2 font-bold"><span className="sr-only">Revoke</span></th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key.id} className="border-b border-[rgba(191,179,163,0.25)]">
                    <td className="py-2.5 pr-3 font-semibold text-[var(--warm-ink)]">{key.name}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-[var(--warm-ink)]/70">{key.keyPrefix}</td>
                    <td className="py-2.5 pr-3 text-xs text-[var(--warm-ink)]/70">{(key.scopes ?? []).join(', ') || '—'}</td>
                    <td className="py-2.5 pr-3 text-xs text-[var(--warm-ink)]/70">
                      {key.spendLimitUsd == null
                        ? 'Unlimited'
                        : `$${Number(key.spendUsedUsd ?? 0).toFixed(2)} / $${Number(key.spendLimitUsd).toFixed(2)}`}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[var(--warm-ink)]/70">
                      {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : 'Never'}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => revoke(key.id)}
                        className="rounded border border-[rgba(155,44,60,0.35)] px-2 py-1 text-xs font-bold text-[var(--pab-text-danger)] hover:bg-[rgba(155,44,60,0.08)]"
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {token && keys.length === 0 && !keysLoading && !keysError && (
          <p className="mt-4 text-sm text-[var(--soft-stone)]">No active keys yet. Create one below.</p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={createKey} className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-5 shadow-[var(--shadow-soft)]">
          <h2 className="font-headline text-lg font-bold">Create a key</h2>
          <p className="mt-1 text-sm text-[var(--soft-stone)]">
            Start read-only. Add money scopes only when the agent must move value, and set a spend cap.
          </p>
          <label htmlFor="key-name" className="mt-4 block text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">
            Name
          </label>
          <input
            id="key-name"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            className="mt-1 w-full rounded-lg border border-[rgba(191,179,163,0.45)] bg-[var(--cream)] px-3 py-2 text-sm text-[var(--warm-ink)] focus:border-[var(--clay)] focus:outline-none focus:ring-2 focus:ring-[rgba(201,123,90,0.25)]"
          />
          <fieldset className="mt-4">
            <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">Scopes</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {AUDIT_SCOPES.map((scope) => (
                <label key={scope} className="flex items-center gap-2 text-sm text-[var(--warm-ink)]">
                  <input
                    type="checkbox"
                    checked={newScopes.includes(scope)}
                    onChange={(event) =>
                      setNewScopes((current) =>
                        event.target.checked ? [...current, scope] : current.filter((item) => item !== scope),
                      )
                    }
                    className="h-4 w-4"
                  />
                  {scope}
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor="key-spend" className="mt-4 block text-xs font-bold uppercase tracking-wide text-[var(--soft-stone)]">
            Spend cap (USD, optional)
          </label>
          <input
            id="key-spend"
            type="number"
            min="0"
            step="1"
            value={newSpend}
            onChange={(event) => setNewSpend(event.target.value)}
            placeholder="No cap"
            className="mt-1 w-full rounded-lg border border-[rgba(191,179,163,0.45)] bg-[var(--cream)] px-3 py-2 text-sm text-[var(--warm-ink)] focus:border-[var(--clay)] focus:outline-none focus:ring-2 focus:ring-[rgba(201,123,90,0.25)]"
          />
          <button
            type="submit"
            disabled={creating}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--warm-ink)] px-4 py-2.5 text-sm font-bold text-[var(--warm-sand)] disabled:opacity-50"
          >
            <Play size={15} /> {creating ? 'Creating…' : 'Create key'}
          </button>
        </form>

        <div className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-5 shadow-[var(--shadow-soft)]">
          <h2 className="flex items-center gap-2 font-headline text-lg font-bold">
            <Terminal size={18} className="text-[var(--clay)]" /> Audit log
          </h2>
          <p className="mt-1 text-sm text-[var(--soft-stone)]">
            Every tool invocation, amount and decision for a key, newest first. This is the same ledger
            the server writes before a call is executed.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              value={keyInput}
              onChange={(event) => setKeyInput(event.target.value)}
              placeholder="pab_live_…"
              autoComplete="off"
              spellCheck={false}
              aria-label="Agent API key"
              className="flex-1 rounded-lg border border-[rgba(191,179,163,0.45)] bg-[var(--cream)] px-3 py-2 font-mono text-xs text-[var(--warm-ink)] placeholder:text-[var(--soft-stone)] focus:border-[var(--clay)] focus:outline-none focus:ring-2 focus:ring-[rgba(201,123,90,0.25)]"
            />
            <button
              type="button"
              onClick={() => loadAudit(keyInput)}
              disabled={auditLoading}
              className="rounded-lg bg-[var(--warm-ink)] px-4 py-2 text-sm font-bold text-[var(--warm-sand)] disabled:opacity-50"
            >
              {auditLoading ? 'Loading…' : 'Load log'}
            </button>
          </div>

          {auditError && (
            <div className="mt-3 rounded-xl border border-[rgba(155,44,60,0.3)] bg-[rgba(155,44,60,0.08)] p-3 text-sm text-[var(--pab-text-danger)]">
              {auditError}
            </div>
          )}

          {auditLoading && <p className="mt-4 text-sm text-[var(--soft-stone)]">Loading actions…</p>}

          {!auditLoading && rows.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[rgba(191,179,163,0.35)] text-xs uppercase tracking-wide text-[var(--soft-stone)]">
                    <th className="py-2 pr-3 font-bold">Time</th>
                    <th className="py-2 pr-3 font-bold">Action</th>
                    <th className="py-2 pr-3 font-bold">Resource</th>
                    <th className="py-2 pr-3 font-bold">Amount</th>
                    <th className="py-2 pr-3 font-bold">Status</th>
                    <th className="py-2 font-bold">Request</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b border-[rgba(191,179,163,0.25)]">
                      <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-[var(--warm-ink)]/70">
                        {new Date(row.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-[var(--warm-ink)]">{row.action}</td>
                      <td className="py-2.5 pr-3 text-xs text-[var(--warm-ink)]/70">
                        {row.resourceType}
                        {row.resourceId ? ` · ${row.resourceId}` : ''}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[var(--warm-ink)]/70">
                        {row.amountUsd == null
                          ? '—'
                          : `$${Number(row.amountUsd).toFixed(2)} ${row.currency ?? 'USD'}`}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${statusClass(row.status)}`}>
                          {row.status}
                        </span>
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-[var(--warm-ink)]/70">{row.requestId ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!auditLoading && !auditError && keyInput && rows.length === 0 && (
            <p className="mt-4 text-sm text-[var(--soft-stone)]">
              No actions logged for this key yet. Invoke a tool with it and the row appears here.
            </p>
          )}
          {!keyInput && (
            <p className="mt-4 text-sm text-[var(--soft-stone)]">
              Paste a key to load its audit trail, or create one above.
            </p>
          )}
        </div>
      </div>

      {created && (
        <div
          role="status"
          className="rounded-xl border border-[rgba(201,123,90,0.45)] bg-[rgba(201,123,90,0.1)] p-4 text-sm text-[var(--pab-text-clay)]"
        >
          <p className="font-bold">Key created — copy it now</p>
          <p className="mt-1 text-xs">
            {created.name} · scopes: {(created.scopes ?? []).join(', ') || 'none'}. It is shown once; anyone
            with this string can act as the agent until you revoke it.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="max-w-full break-all rounded-lg bg-white/70 px-3 py-2 font-mono text-xs text-[var(--warm-ink)]">
              {created.key}
            </code>
            <button
              type="button"
              onClick={() => copy(created.key)}
              className="rounded-lg border border-[rgba(191,179,163,0.5)] px-3 py-2 text-xs font-bold text-[var(--warm-ink)] hover:bg-white/70"
            >
              {copied ? <><Check size={13} className="inline" /> Copied</> : <><Copy size={13} className="inline" /> Copy key</>}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Policy({ tool }: { tool: Tool }) {
  const moneyMoving = /(release_escrow|refund_booking|request_payout|create_booking|book_auto_repair|accept_quote|dispute_open)/.test(tool.name);
  if (!tool.requiresAuth) {
    return (
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-[rgba(138,154,123,0.35)] bg-[rgba(138,154,123,0.1)] p-3 text-sm text-[var(--pab-text-sage)]">
        <Unlock size={16} className="mt-0.5 shrink-0" />
        <p>
          <span className="font-bold">Public read.</span> No key required. This call can run from the browser and
          from any agent without authentication.
        </p>
      </div>
    );
  }
  return (
    <div
      className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-sm ${
        moneyMoving
          ? 'border-[rgba(155,44,60,0.3)] bg-[rgba(155,44,60,0.08)] text-[var(--pab-text-danger)]'
          : 'border-[rgba(143,74,46,0.28)] bg-[rgba(201,123,90,0.09)] text-[var(--pab-text-clay)]'
      }`}
    >
      <Lock size={16} className="mt-0.5 shrink-0" />
      <p>
        <span className="font-bold">
          {moneyMoving ? 'Scoped key + money-moving policy.' : 'Scoped key required.'}
        </span>{' '}
        This tool acts on your account or moves value. An agent key needs the matching scope, and
        money-moving tools also require HMAC signing; the server will return its remediation text if the
        policy is not met. Nothing here executes without that authorization.
      </p>
    </div>
  );
}

function ConnectPanel() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  const mcpConfig = {
    mcpServers: {
      pabandi: {
        type: 'streamable-http',
        url: MCP_URL,
      },
    },
  };

  const snippets: Record<string, string> = {
    mcp: JSON.stringify(mcpConfig, null, 2),
    list: `curl -X POST '${MCP_URL}' \\\n  -H 'Content-Type: application/json' \\\n  -H 'Accept: application/json, text/event-stream' \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`,
    invoke: `curl -X POST '${INVOKE_BASE}/pabandi_list_businesses' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"limit":5}'`,
    scopes: `Scopes used by the catalog:\n  directory, booking_read, booking_write, escrow_settle,\n  trust, crm_read, crm_write, payout, identity, receipts, audit\nRequest only what the agent needs. '*' works but defeats least privilege.`,
  };

  return (
    <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-5 shadow-[var(--shadow-soft)]">
        <h2 className="mb-1 flex items-center gap-2 font-headline text-lg font-bold">
          <Terminal size={18} className="text-[var(--clay)]" /> MCP endpoint
        </h2>
        <p className="mb-4 text-sm text-[var(--soft-stone)]">
          Streamable HTTP at <code className="font-mono text-xs">{MCP_URL}</code>. OAuth 2.1 discovery and the
          agent card are published alongside it; the console uses no auth for the public catalog.
        </p>
        <pre className="overflow-x-auto rounded-xl bg-[#0b1119] p-4 text-[12px] leading-relaxed text-[#dbe4ec]">
          {snippets.mcp}
        </pre>
        <button
          type="button"
          onClick={() => copy('mcp', snippets.mcp)}
          className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[rgba(191,179,163,0.45)] px-3 py-2 text-xs font-bold text-[var(--warm-ink)] hover:bg-[rgba(232,217,197,0.35)]"
        >
          {copied === 'mcp' ? <Check size={14} /> : <Copy size={14} />}
          {copied === 'mcp' ? 'Copied' : 'Copy MCP config'}
        </button>
      </div>

      <div className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-5 shadow-[var(--shadow-soft)]">
        <h2 className="mb-1 flex items-center gap-2 font-headline text-lg font-bold">
          <Terminal size={18} className="text-[var(--clay)]" /> Universal REST gateway
        </h2>
        <p className="mb-4 text-sm text-[var(--soft-stone)]">
          Same tools, no MCP client. Auth with an OAuth token or a scoped API key. Money-moving tools need an{' '}
          <code className="font-mono text-xs">X-Pabandi-Signature</code> HMAC header.
        </p>
        <pre className="overflow-x-auto rounded-xl bg-[#0b1119] p-4 text-[12px] leading-relaxed text-[#dbe4ec]">
          {snippets.invoke}
        </pre>
        <button
          type="button"
          onClick={() => copy('invoke', snippets.invoke)}
          className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[rgba(191,179,163,0.45)] px-3 py-2 text-xs font-bold text-[var(--warm-ink)] hover:bg-[rgba(232,217,197,0.35)]"
        >
          {copied === 'invoke' ? <Check size={14} /> : <Copy size={14} />}
          {copied === 'invoke' ? 'Copied' : 'Copy curl'}
        </button>
      </div>

      <div className="rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white p-5 shadow-[var(--shadow-soft)] lg:col-span-2">
        <h2 className="mb-2 font-headline text-lg font-bold">Least privilege by default</h2>
        <p className="mb-4 max-w-4xl text-sm leading-6 text-[var(--soft-stone)]">
          Each tool declares the scopes it needs. The gateway fails closed: a key missing a scope gets a{' '}
          <code className="font-mono text-xs">403 MISSING_SCOPE</code> with the exact remediation, and an
          unmapped tool is denied rather than allowed. Policy checks run before execution, receipts are
          hash-chained, and money-moving tools require HMAC signatures so a leaked key alone cannot move
          funds.
        </p>
        <pre className="overflow-x-auto rounded-xl bg-[#0b1119] p-4 text-[12px] leading-relaxed text-[#dbe4ec]">
          {snippets.scopes}
        </pre>
      </div>
    </div>
  );
}