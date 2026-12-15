import { useState } from 'react';
import { Card } from './primitives/Card';
import { Button } from './primitives/Button';

const RAW_API_BASE = import.meta.env.VITE_API_URL || 'https://pabandi.fly.dev';
const API_BASE = RAW_API_BASE.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
const MCP_URL = import.meta.env.VITE_MCP_URL || `${API_BASE}/mcp`;
const MCP_SSE_URL = `${MCP_URL.replace(/\/mcp\/?$/, '')}/mcp/sse`;
const OPENAPI_ACTIONS_URL = `${API_BASE}/openapi-actions.json`;
const A2A_AGENT_CARD_URL = `${API_BASE}/.well-known/agent-card.json`;

type TabId = 'muse' | 'claude' | 'chatgpt' | 'cursor_ide' | 'gemini_a2a' | 'rest_sdk';

export interface ConnectAssistantPanelProps {
  variant?: 'light' | 'dark';
}

export function ConnectAssistantPanel({ variant = 'light' }: ConnectAssistantPanelProps) {
  const [tab, setTab] = useState<TabId>('muse');
  const [copied, setCopied] = useState<string | null>(null);

  // Confidential OAuth client generator for ChatGPT Custom GPTs & MS Copilot Studio
  const [oauthClientName, setOauthClientName] = useState('ChatGPT Custom GPT');
  const [oauthRedirectUri, setOauthRedirectUri] = useState('https://chat.openai.com/aip/g-example/oauth/callback');
  const [mintingOAuth, setMintingOAuth] = useState(false);
  const [mintedOAuth, setMintedOAuth] = useState<{ client_id: string; client_secret?: string } | null>(null);
  const [oauthErr, setOauthErr] = useState<string | null>(null);

  const isDark = variant === 'dark';

  const musePrompt = `Connect to my Pabandi Contact OS & Trust OS using its remote MCP server: ${MCP_URL}. Sign in via OAuth, then read pabandi://crm/workspace and run the crm_workspace_builder prompt to build and manage my live CRM experience (clients, deals, tasks, custom objects, trust-gated quotes, invoices, and Trust OS verification) right from this chat.`;

  const claudeCliCmd = `claude mcp add --transport http pabandi ${MCP_URL}`;
  const geminiCliCmd = `gemini mcp add --transport http pabandi ${MCP_URL}`;
  const codexToml = `[mcp_servers.pabandi]\nurl = "${MCP_URL}"`;

  const claudeDesktopJson = JSON.stringify(
    {
      mcpServers: {
        pabandi: {
          command: 'npx',
          args: ['-y', 'mcp-remote', MCP_URL],
        },
      },
    },
    null,
    2,
  );

  const cursorConfigObj = { url: MCP_URL };
  const cursorBase64 = typeof window !== 'undefined'
    ? window.btoa(JSON.stringify(cursorConfigObj))
    : '';
  const cursorDeeplink = `cursor://anysphere.cursor-deeplink/mcp/install?name=pabandi&config=${encodeURIComponent(cursorBase64)}`;

  const vscodeJson = JSON.stringify(
    {
      servers: {
        pabandi: {
          type: 'http',
          url: MCP_URL,
        },
      },
    },
    null,
    2,
  );

  const restSdkSnippet = `# Any HTTP / Python / LangChain / CrewAI / n8n / Zapier agent:
curl -X POST ${API_BASE}/api/v1/agents/invoke/pabandi_crm_dashboard \\
  -H "Authorization: Bearer pab_live_YOUR_SCOPED_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{}'`;

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleRegisterOAuthClient = async () => {
    setMintingOAuth(true);
    setOauthErr(null);
    setMintedOAuth(null);
    try {
      const res = await fetch(`${API_BASE}/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: oauthClientName.trim() || 'Custom GPT Action',
          redirect_uris: [oauthRedirectUri.trim()],
          token_endpoint_auth_method: 'client_secret_post',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.client_id) {
        throw new Error(json.error_description || 'Could not register OAuth client');
      }
      setMintedOAuth({ client_id: json.client_id, client_secret: json.client_secret });
    } catch (err: any) {
      setOauthErr(err?.message || 'Registration failed');
    } finally {
      setMintingOAuth(false);
    }
  };

  const codeBoxClass = isDark
    ? 'p-3 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-slate-200'
    : 'p-3 rounded-lg bg-white border border-black/10 text-xs font-mono text-[var(--warm-ink)]';
  const mutedClass = isDark ? 'text-slate-400' : 'text-[var(--soft-stone)]';
  const headingColor = isDark ? '#f1f5f9' : 'var(--warm-ink)';

  const content = (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div
            className={`text-xs font-semibold uppercase tracking-wider ${
              isDark ? 'text-teal-400' : 'text-[var(--clay)]'
            }`}
          >
            Universal AI Agent Connect · MCP · OpenAPI 3.1 · A2A · OAuth 2.1
          </div>
          <h2 className="text-lg font-bold" style={{ color: headingColor }}>
            Connect Any Personal Assistant or AI Agent
          </h2>
          <p className={`text-xs mt-0.5 ${mutedClass}`}>
            Direct live CRM (Contact OS) &amp; Trust OS connection for Meta Muse, Claude, ChatGPT, Cursor, VS Code, Gemini, Copilot Studio, and Python/TS agents.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'muse' as const, label: 'Meta Muse' },
            { id: 'claude' as const, label: 'Claude' },
            { id: 'chatgpt' as const, label: 'ChatGPT' },
            { id: 'cursor_ide' as const, label: 'Cursor / VS Code' },
            { id: 'gemini_a2a' as const, label: 'Gemini / Codex / A2A' },
            { id: 'rest_sdk' as const, label: 'Python / REST' },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  active
                    ? isDark
                      ? 'bg-teal-400 text-slate-950 font-bold'
                      : 'bg-[var(--clay)] text-white'
                    : isDark
                      ? 'bg-white/5 text-slate-300 hover:bg-white/10'
                      : 'bg-black/5 text-[var(--warm-ink)] hover:bg-black/10'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. META MUSE */}
      {tab === 'muse' && (
        <div className="space-y-3 text-sm">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <code className={`flex-1 break-all ${codeBoxClass}`}>{MCP_URL}</code>
            <Button variant="primary" onClick={() => copy('muse_url', MCP_URL)}>
              {copied === 'muse_url' ? 'Copied URL' : 'Copy MCP URL'}
            </Button>
          </div>
          <ol className={`list-decimal list-inside space-y-1 text-xs ${mutedClass}`}>
            <li>
              In <strong>Meta Muse</strong>, open <strong>Settings → Connectors → Add Remote MCP Server</strong> and paste the URL above, then click <strong>Sign in with Pabandi</strong>.
            </li>
            <li>Or paste this one-click prompt directly into a Meta Muse chat:</li>
          </ol>
          <pre className={`${codeBoxClass} whitespace-pre-wrap`}>{musePrompt}</pre>
          <Button variant="secondary" onClick={() => copy('muse_prompt', musePrompt)}>
            {copied === 'muse_prompt' ? 'Copied Muse Prompt' : 'Copy Meta Muse CRM Prompt'}
          </Button>
        </div>
      )}

      {/* 2. CLAUDE */}
      {tab === 'claude' && (
        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold" style={{ color: headingColor }}>
              A. Claude.ai Web &amp; Mobile (Settings → Integrations → Add Integration)
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className={`flex-1 break-all ${codeBoxClass}`}>{MCP_URL}</code>
              <Button variant="primary" onClick={() => copy('claude_url', MCP_URL)}>
                {copied === 'claude_url' ? 'Copied' : 'Copy Integration URL'}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold" style={{ color: headingColor }}>
              B. Claude Code CLI (1-liner)
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className={`flex-1 break-all ${codeBoxClass}`}>{claudeCliCmd}</code>
              <Button variant="secondary" onClick={() => copy('claude_cli', claudeCliCmd)}>
                {copied === 'claude_cli' ? 'Copied' : 'Copy Command'}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold" style={{ color: headingColor }}>
              C. Claude Desktop (claude_desktop_config.json)
            </div>
            <pre className={`${codeBoxClass} overflow-x-auto`}>{claudeDesktopJson}</pre>
            <Button variant="secondary" onClick={() => copy('claude_desktop', claudeDesktopJson)}>
              {copied === 'claude_desktop' ? 'Copied JSON' : 'Copy Desktop Config'}
            </Button>
          </div>
        </div>
      )}

      {/* 3. CHATGPT (MCP CONNECTOR + CUSTOM GPT OPENAPI ACTIONS) */}
      {tab === 'chatgpt' && (
        <div className="space-y-3.5 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold" style={{ color: headingColor }}>
              A. ChatGPT Connectors &amp; Deep Research (Remote MCP + OAuth 2.1 + OIDC)
            </div>
            <p className={mutedClass}>
              Includes built-in <code className="font-mono">search</code> and <code className="font-mono">fetch</code> tools with live CRM/Trust citations plus full 70-tool Contact OS &amp; Trust OS actions:
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className={`flex-1 break-all ${codeBoxClass}`}>{MCP_URL}</code>
              <Button variant="primary" onClick={() => copy('gpt_mcp', MCP_URL)}>
                {copied === 'gpt_mcp' ? 'Copied' : 'Copy MCP Connector URL'}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold" style={{ color: headingColor }}>
              B. Custom GPT Actions &amp; Microsoft Copilot Studio (OpenAPI 3.1 Import URL)
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className={`flex-1 break-all ${codeBoxClass}`}>{OPENAPI_ACTIONS_URL}</code>
              <Button variant="secondary" onClick={() => copy('openapi_url', OPENAPI_ACTIONS_URL)}>
                {copied === 'openapi_url' ? 'Copied' : 'Copy OpenAPI URL'}
              </Button>
            </div>
          </div>

          <div className={`p-3 rounded-xl border space-y-2 ${isDark ? 'border-white/10 bg-white/[0.03]' : 'border-black/10 bg-black/[0.02]'}`}>
            <div className="font-semibold" style={{ color: headingColor }}>
              Need an OAuth Client ID &amp; Secret for Custom GPT Builder or Copilot Studio?
            </div>
            <p className={mutedClass}>
              Paste the Callback URL shown in GPT Builder / Copilot Studio (Auth URL: <code className="font-mono">{API_BASE}/oauth/authorize</code> · Token URL: <code className="font-mono">{API_BASE}/oauth/token</code>):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={oauthClientName}
                onChange={(e) => setOauthClientName(e.target.value)}
                placeholder="Assistant Name"
                className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                  isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-black/15'
                }`}
              />
              <input
                type="url"
                value={oauthRedirectUri}
                onChange={(e) => setOauthRedirectUri(e.target.value)}
                placeholder="https://chat.openai.com/aip/.../oauth/callback"
                className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${
                  isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-black/15'
                }`}
              />
            </div>
            <Button variant="secondary" onClick={handleRegisterOAuthClient} disabled={mintingOAuth}>
              {mintingOAuth ? 'Generating...' : 'Generate OAuth Client ID & Secret'}
            </Button>
            {oauthErr && <div className="text-red-500 text-xs">{oauthErr}</div>}
            {mintedOAuth && (
              <div className={`${codeBoxClass} space-y-1`}>
                <div><strong>Client ID:</strong> {mintedOAuth.client_id}</div>
                {mintedOAuth.client_secret && (
                  <div><strong>Client Secret:</strong> {mintedOAuth.client_secret}</div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. CURSOR / VS CODE / WINDSURF / LEGACY SSE */}
      {tab === 'cursor_ide' && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={cursorDeeplink}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs transition ${
                isDark ? 'bg-teal-400 text-slate-950 hover:opacity-90' : 'bg-[var(--clay)] text-white hover:opacity-90'
              }`}
            >
              ⚡ One-Click Install in Cursor
            </a>
            <Button variant="secondary" onClick={() => copy('sse_url', MCP_SSE_URL)}>
              {copied === 'sse_url' ? 'Copied SSE URL' : 'Copy Legacy SSE URL (/mcp/sse)'}
            </Button>
          </div>
          <p className={mutedClass}>
            For <strong>VS Code GitHub Copilot</strong> (<code className="font-mono">.vscode/mcp.json</code>), Windsurf, Cline, Zed, or Goose:
          </p>
          <pre className={`${codeBoxClass} overflow-x-auto`}>{vscodeJson}</pre>
          <Button variant="secondary" onClick={() => copy('vscode_json', vscodeJson)}>
            {copied === 'vscode_json' ? 'Copied' : 'Copy VS Code / IDE Config'}
          </Button>
        </div>
      )}

      {/* 5. GEMINI / CODEX / A2A */}
      {tab === 'gemini_a2a' && (
        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold" style={{ color: headingColor }}>
              Google Gemini CLI / Antigravity
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className={`flex-1 break-all ${codeBoxClass}`}>{geminiCliCmd}</code>
              <Button variant="primary" onClick={() => copy('gemini_cmd', geminiCliCmd)}>
                {copied === 'gemini_cmd' ? 'Copied' : 'Copy Gemini Command'}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold" style={{ color: headingColor }}>
              OpenAI Codex CLI (~/.codex/config.toml)
            </div>
            <pre className={codeBoxClass}>{codexToml}</pre>
            <Button variant="secondary" onClick={() => copy('codex_toml', codexToml)}>
              {copied === 'codex_toml' ? 'Copied' : 'Copy Codex Config'}
            </Button>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold" style={{ color: headingColor }}>
              Agent2Agent (A2A) Discovery Card
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className={`flex-1 break-all ${codeBoxClass}`}>{A2A_AGENT_CARD_URL}</code>
              <Button variant="secondary" onClick={() => copy('a2a_url', A2A_AGENT_CARD_URL)}>
                {copied === 'a2a_url' ? 'Copied' : 'Copy A2A Card URL'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 6. PYTHON / TS / REST */}
      {tab === 'rest_sdk' && (
        <div className="space-y-2.5 text-xs">
          <p className={mutedClass}>
            Every one of Pabandi’s 70 MCP tools is also callable over plain HTTPS REST (<code className="font-mono">POST /api/v1/agents/invoke/:toolName</code>) using either an OAuth token (<code className="font-mono">pab_oauth_...</code>) or a scoped API key (<code className="font-mono">pab_live_...</code>) — ideal for LangChain, CrewAI, Vercel AI SDK, OpenAI Agents SDK, n8n, Make, and Zapier:
          </p>
          <pre className={`${codeBoxClass} overflow-x-auto`}>{restSdkSnippet}</pre>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => copy('rest_curl', restSdkSnippet)}>
              {copied === 'rest_curl' ? 'Copied cURL' : 'Copy REST Snippet'}
            </Button>
            <Button variant="secondary" onClick={() => copy('openapi_rest', OPENAPI_ACTIONS_URL)}>
              {copied === 'openapi_rest' ? 'Copied OpenAPI URL' : 'Copy OpenAPI 3.1 Schema URL'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  if (isDark) {
    return (
      <div className="rounded-2xl p-5 border border-teal-400/25 bg-[#141e33]/90">
        {content}
      </div>
    );
  }

  return (
    <Card className="p-5 border border-[var(--clay)]/30 bg-[var(--clay)]/[0.03]">
      {content}
    </Card>
  );
}
