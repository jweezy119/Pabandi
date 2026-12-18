import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, CircleAlert, Copy, Lock, Play, Unlock, Terminal } from 'lucide-react';

const MCP_URL = 'https://pabandi.fly.dev/mcp';

type Tool = {
  name: string;
  description?: string;
  requiresAuth?: boolean;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
};

type Result = { ok: boolean; status: number; body: any; ms: number } | null;

export default function AgentConsoleScreen() {
  const [tools, setTools] = useState<Tool[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [limit, setLimit] = useState(10);
  const [result, setResult] = useState<Result>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch(MCP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      });
      if (!response.ok) throw new Error(`MCP responded ${response.status}`);
      const raw = await response.text();
      const payload = raw.trim().startsWith('{') ? JSON.parse(raw) : JSON.parse(raw.split('\n').filter((l) => l.startsWith('data: ')).pop()?.slice(6) ?? '{}');
      const list = payload?.result?.tools;
      if (!Array.isArray(list)) throw new Error('No tool list returned');
      setTools(list as Tool[]);
      setSelected((current) => current ?? list[0]?.name ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (tools ?? []).filter(
      (tool) =>
        !needle ||
        tool.name.toLowerCase().includes(needle) ||
        (tool.description ?? '').toLowerCase().includes(needle),
    );
  }, [tools, query]);

  const selectedTool = tools?.find((tool) => tool.name === selected) ?? null;
  const publicCount = tools?.filter((tool) => !tool.requiresAuth).length ?? 0;

  const run = async () => {
    setRunning(true);
    setResult(null);
    const started = performance.now();
    try {
      // The MCP streamable endpoint is public-CORS, so this works from the
      // dashboard and any local origin without a gateway preflight.
      const response = await fetch(MCP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'pabandi_list_businesses', arguments: { limit } },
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
    } catch (err) {
      setResult({
        ok: false,
        status: 0,
        ms: Math.round(performance.now() - started),
        body: { success: false, error: err instanceof Error ? err.message : String(err) },
      });
    } finally {
      setRunning(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Agent Console</h2>
        <p className="mt-1 text-sm text-muted">
          The live tool catalog from the Pabandi MCP server. Run a public read call and see the exact payload
          an agent would receive.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Terminal size={16} className="text-accent" /> Tools
            </h3>
            <button
              type="button"
              onClick={() => void load()}
              className="text-xs font-semibold text-accent hover:underline"
            >
              {error ? 'Retry' : 'Refresh'}
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2 text-xs text-muted">
            <span className="rounded-full bg-sage-soft px-2 py-0.5 font-bold text-sage">{publicCount} public</span>
            <span className="rounded-full bg-warning-soft px-2 py-0.5 font-bold text-warning">
              {(tools?.length ?? 0) - publicCount} key
            </span>
          </div>

          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter tools…"
            aria-label="Filter tools"
            className="mt-3 w-full rounded-lg border border-subtle bg-[var(--surface-2)] px-3 py-2 text-sm text-heading placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          />

          <div className="thin-scroll mt-3 max-h-[26rem] space-y-1 overflow-y-auto">
            {error && (
              <div className="rounded-lg border border-danger-soft bg-danger-soft p-3 text-xs text-danger">
                <p className="flex items-center gap-2 font-bold">
                  <CircleAlert size={14} /> Catalog unavailable
                </p>
                <p className="mt-1 break-words">{error}</p>
              </div>
            )}
            {!tools && !error && <p className="p-2 text-sm text-muted">Loading tools…</p>}
            {visible.map((tool) => {
              const active = tool.name === selected;
              return (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => setSelected(tool.name)}
                  aria-pressed={active}
                  className={`block w-full rounded-lg px-3 py-2 text-left transition-colors ${
                    active ? 'bg-accent-soft' : 'hover:bg-[var(--surface-2)]'
                  }`}
                >
                  <span className="block truncate font-mono text-[13px] font-semibold text-heading">{tool.name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5">
                    {tool.requiresAuth ? (
                      <span className="inline-flex items-center gap-1 rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold text-warning">
                        <Lock size={10} /> key
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-sage-soft px-1.5 py-0.5 text-[10px] font-bold text-sage">
                        <Unlock size={10} /> public
                      </span>
                    )}
                    {tool.annotations?.destructiveHint && (
                      <span className="rounded bg-danger-soft px-1.5 py-0.5 text-[10px] font-bold text-danger">writes</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-white/5 px-2 py-1 font-mono text-xs text-accent">{selectedTool?.name ?? 'Select a tool'}</code>
              {selectedTool?.annotations?.readOnlyHint && (
                <span className="rounded bg-sage-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sage">read-only</span>
              )}
              {selectedTool?.annotations?.destructiveHint && (
                <span className="rounded bg-danger-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-danger">destructive</span>
              )}
            </div>
            <p className="mt-3 text-sm leading-6 text-muted">{selectedTool?.description ?? 'Choose a tool from the catalog.'}</p>

            {selectedTool?.name === 'pabandi_list_businesses' && (
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide text-muted">
                  limit
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={limit}
                    onChange={(event) => setLimit(Number(event.target.value) || 1)}
                    className="w-28 rounded-lg border border-subtle bg-[var(--surface-2)] px-3 py-2 text-sm text-heading focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                  />
                </label>
                <button
                  type="button"
                  onClick={run}
                  disabled={running}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-[var(--on-accent,#06231f)] disabled:opacity-50"
                >
                  <Play size={16} /> {running ? 'Running…' : 'Run tool'}
                </button>
              </div>
            )}
            {selectedTool && selectedTool.name !== 'pabandi_list_businesses' && (
              <p className="mt-4 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning">
                <Lock size={16} className="mt-0.5 shrink-0" />
                This tool requires an agent key or OAuth token. It is listed here so you can see the contract;
                the console runs the public directory call instead.
              </p>
            )}
          </div>

          <div className="panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-subtle px-4 py-2">
              <span className="font-mono text-xs text-muted">result</span>
              {result && (
                <div className="flex items-center gap-2 text-xs">
                  <span className={`font-mono font-bold ${result.ok ? 'text-sage' : 'text-danger'}`}>
                    {result.status || 'ERR'} · {result.ms}ms
                  </span>
                  <button
                    type="button"
                    onClick={() => copy(JSON.stringify(result.body, null, 2))}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 font-semibold text-muted hover:bg-[var(--surface-2)] hover:text-heading"
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>
            <pre className="code-block max-h-[24rem] overflow-auto p-4 text-[12px]">
              {result ? JSON.stringify(result.body, null, 2) : 'Output appears here. Pick a public tool and run it.'}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}