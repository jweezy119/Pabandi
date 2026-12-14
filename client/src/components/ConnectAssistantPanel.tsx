import { useState } from 'react';
import { Card } from './primitives/Card';
import { Button } from './primitives/Button';

const MCP_EDGE_URL =
  import.meta.env.VITE_MCP_URL || 'https://pabandi.fly.dev/mcp';

type TabId = 'muse' | 'muse_prompt' | 'other_mcp';

export function ConnectAssistantPanel() {
  const [tab, setTab] = useState<TabId>('muse');
  const [copied, setCopied] = useState<string | null>(null);

  const musePrompt = `Connect to my Pabandi Contact OS & Trust OS using its remote MCP server: ${MCP_EDGE_URL}. Sign in via OAuth, then read pabandi://crm/workspace and run the crm_workspace_builder prompt to build and manage my live CRM experience (clients, deals, tasks, custom objects, trust-gated quotes, invoices, and Trust OS verification) right from this chat.`;

  const mcpJsonSnippet = JSON.stringify(
    {
      mcpServers: {
        pabandi: {
          type: 'streamable-http',
          url: MCP_EDGE_URL,
        },
      },
    },
    null,
    2,
  );

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <Card className="p-5 space-y-4 border border-[var(--clay)]/30 bg-[var(--clay)]/[0.03]">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--clay)]">
            Direct Assistant Connection · MCP OAuth 2.1
          </div>
          <h2 className="text-lg font-bold" style={{ color: 'var(--warm-ink)' }}>
            Connect Meta Muse &amp; Personal Assistants
          </h2>
          <p className="text-xs text-[var(--soft-stone)] mt-0.5">
            Let Meta Muse, Claude, or ChatGPT read your Contact OS + Trust OS workspace and build a live CRM experience for you.
          </p>
        </div>
        <div className="flex gap-1.5">
          {[
            { id: 'muse' as const, label: 'Meta Muse (OAuth)' },
            { id: 'muse_prompt' as const, label: 'Muse Chat Prompt' },
            { id: 'other_mcp' as const, label: 'Claude / Cursor' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === item.id
                  ? 'bg-[var(--clay)] text-white'
                  : 'bg-black/5 text-[var(--warm-ink)] hover:bg-black/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'muse' && (
        <div className="space-y-3 text-sm">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <code className="flex-1 px-3 py-2 rounded-lg bg-white border border-black/10 text-xs font-mono break-all">
              {MCP_EDGE_URL}
            </code>
            <Button variant="primary" onClick={() => copy('url', MCP_EDGE_URL)}>
              {copied === 'url' ? 'Copied URL' : 'Copy MCP URL'}
            </Button>
          </div>
          <ol className="list-decimal list-inside space-y-1 text-xs text-[var(--soft-stone)]">
            <li>
              In <strong>Meta Muse</strong>, open <strong>Settings → Connectors → Add Remote MCP Server</strong> and paste the URL above.
            </li>
            <li>
              Click <strong>Sign in with Pabandi</strong> — you’ll approve scopes on Pabandi’s OAuth consent screen (no manual API key copying needed).
            </li>
            <li>
              Ask Muse: <em>“Read my Pabandi workspace and set up my live CRM with trust-gated quotes.”</em>
            </li>
          </ol>
        </div>
      )}

      {tab === 'muse_prompt' && (
        <div className="space-y-2.5">
          <p className="text-xs text-[var(--soft-stone)]">
            Paste this directly into a Meta Muse chat to create a Custom Connector and launch your live CRM space:
          </p>
          <pre className="p-3 rounded-lg bg-white border border-black/10 text-xs whitespace-pre-wrap font-mono">
            {musePrompt}
          </pre>
          <Button variant="primary" onClick={() => copy('prompt', musePrompt)}>
            {copied === 'prompt' ? 'Copied Muse Prompt' : 'Copy Meta Muse Prompt'}
          </Button>
        </div>
      )}

      {tab === 'other_mcp' && (
        <div className="space-y-2.5">
          <p className="text-xs text-[var(--soft-stone)]">
            Works with any Streamable HTTP MCP client (Claude Connectors, ChatGPT, Cursor, Windsurf). OAuth 2.1 is auto-discovered, or attach an API key below as <code className="font-mono">Authorization: Bearer pab_live_...</code>.
          </p>
          <pre className="p-3 rounded-lg bg-white border border-black/10 text-xs overflow-x-auto font-mono">
            {mcpJsonSnippet}
          </pre>
          <Button variant="secondary" onClick={() => copy('json', mcpJsonSnippet)}>
            {copied === 'json' ? 'Copied JSON' : 'Copy MCP Config'}
          </Button>
        </div>
      )}
    </Card>
  );
}
