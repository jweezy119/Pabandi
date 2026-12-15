import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Key, Zap, Code, ShieldCheck, Cpu, Copy, Check } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { API_HOST } from '../services/api';
import M2MSimulator from '../components/M2MSimulator';
import GlassNavHeader from '../components/GlassNavHeader';
import { ConnectAssistantPanel } from '../components/ConnectAssistantPanel';

const CODE_TABS = [
  {
    id: 'mcp',
    label: 'mcp.json',
    code: `{
  "mcpServers": {
    "pabandi": {
      "type": "streamable-http",
      "url": "https://pabandi.fly.dev/mcp"
    }
  }
}`,
  },
  {
    id: 'python',
    label: 'python_crm_agent.py',
    code: `import requests

API = "https://pabandi.fly.dev/api/v1/agents/invoke"
HEADERS = {"Authorization": "Bearer pab_live_..."}  # or OAuth 2.1 pab_oauth_...

# 1. Read live Contact OS CRM & Trust OS workspace snapshot
dashboard = requests.post(f"{API}/pabandi_crm_dashboard", headers=HEADERS, json={}).json()
print("Pipeline:", dashboard["data"]["pipeline"])

# 2. Check client Trust OS reliability & recommended deposit terms before quoting
terms = requests.post(
    f"{API}/pabandi_crm_recommend_terms",
    headers=HEADERS,
    json={"clientId": "cli_123"},
).json()

# 3. Create trust-gated milestone quote with shareable public link
quote = requests.post(
    f"{API}/pabandi_crm_create_quote",
    headers=HEADERS,
    json={"clientId": "cli_123", "title": "Full HVAC Install", "totalAmount": 4200},
).json()
print("Shareable Quote URL:", quote["data"]["publicUrl"])`,
  },
  {
    id: 'curl',
    label: 'mcp_rpc.sh',
    code: `# Streamable HTTP MCP JSON-RPC (70 Tools · 6 Resources · 6 Prompts)
curl -X POST https://pabandi.fly.dev/mcp \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer pab_live_..." \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "resources/read",
    "params": { "uri": "pabandi://crm/workspace" }
  }'`,
  },
];

export default function AgentsLandingPage() {
  const { isAuthenticated } = useAuthStore();
  const [activeCode, setActiveCode] = useState(0);
  const [copied, setCopied] = useState(false);

  const handleGenerateKey = () => {
    if (!isAuthenticated) {
      window.location.href = '/login?redirect=/contact/settings/api-keys';
      return;
    }
    window.location.href = '/contact/settings/api-keys';
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(CODE_TABS[activeCode].code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="pg-root">
      <div className="pg-grid-bg" aria-hidden="true" />
      <div className="pg-aurora a1" aria-hidden="true" />
      <div className="pg-aurora a2" aria-hidden="true" />

      <GlassNavHeader />

      <main className="pg-container" style={{ paddingTop: 56, paddingBottom: 96 }}>
        {/* Hero */}
        <section className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-mono mb-6" style={{ background: 'rgba(124,140,255,0.12)', border: '1px solid rgba(124,140,255,0.35)', color: '#c4cbff' }}>
            <Bot className="w-3.5 h-3.5" />
            <span>MCP NATIVE · BAYESIAN RISK · A2H BRIDGE</span>
          </div>

          <h1 style={{ fontFamily: 'var(--pg-display)', fontSize: 'clamp(36px, 5vw, 58px)', lineHeight: 1.05, letterSpacing: '-0.03em', fontWeight: 700, margin: '0 0 18px' }}>
            The runtime for <span className="pg-grad">agent-to-human commerce.</span>
          </h1>
          <p style={{ color: 'var(--pg-muted)', fontSize: 18, lineHeight: 1.6, maxWidth: 640, margin: '0 auto 28px' }}>
            Give AI agents a safe way to discover providers, predict fulfillment risk, lock non-custodial escrow, and escalate to real humans when policy requires it.
          </p>

          <div className="flex flex-wrap gap-3 justify-center">
            <button onClick={handleGenerateKey} className="pg-btn pg-btn-primary pg-btn-lg">
              <Key className="w-4 h-4" />
              Generate Agent API Key
            </button>
            <Link to="/developers" className="pg-btn pg-btn-ghost pg-btn-lg">
              <Zap className="w-4 h-4" />
              Explore API &amp; MCP Docs
            </Link>
            <a
              href={`${API_HOST}/.well-known/agent.json`}
              target="_blank"
              rel="noopener noreferrer"
              className="pg-btn pg-btn-ghost pg-btn-lg"
            >
              Agent Card (.well-known)
            </a>
          </div>
        </section>

        {/* Universal One-Click Assistant Connect Hub */}
        <section className="max-w-4xl mx-auto mb-16">
          <ConnectAssistantPanel variant="dark" />
        </section>

        {/* Core Agent Capabilities */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-16">
          {[
            {
              icon: <Cpu className="w-5 h-5" style={{ color: 'var(--pg-amber)' }} />,
              tag: 'PREDICTIVE ML',
              title: 'Bayesian Risk Engine',
              desc: 'Call pabandi_predict_task_risk and pabandi_predict_deal_risk before locking funds to get completion odds, dynamic collateral, and XAI factors.',
            },
            {
              icon: <ShieldCheck className="w-5 h-5" style={{ color: 'var(--pg-green)' }} />,
              tag: 'SESSION ABSTRACTION',
              title: 'Gasless Session Keys',
              desc: 'Open one spending tab priced by Trust Score, execute 50+ metered MCP tool calls, and settle once on Solana with ed25519 receipts.',
            },
            {
              icon: <Bot className="w-5 h-5" style={{ color: 'var(--pg-teal)' }} />,
              tag: 'HUMAN-IN-THE-LOOP',
              title: '1-Tap Human Escalation',
              desc: 'When risk exceeds your autonomy policy, call pabandi_request_human_review to route proposals to a live coordinator queue.',
            },
          ].map((card) => (
            <div key={card.title} className="pg-glass p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--pg-line)' }}>
                  {card.icon}
                </div>
                <span className="pg-badge">{card.tag}</span>
              </div>
              <h3 style={{ fontFamily: 'var(--pg-display)', fontSize: 18, fontWeight: 700, margin: 0 }}>{card.title}</h3>
              <p style={{ color: 'var(--pg-muted)', fontSize: 14, lineHeight: 1.6, margin: 0 }}>{card.desc}</p>
            </div>
          ))}
        </section>

        {/* Interactive M2M Simulator wrapped in Glass */}
        <section className="mb-16">
          <div className="pg-glass p-3 sm:p-5">
            <M2MSimulator />
          </div>
        </section>

        {/* Quick Integration Code Block */}
        <section className="max-w-4xl mx-auto">
          <div className="text-center mb-8">
            <span className="pg-eyebrow">Quick Integration</span>
            <h2 style={{ fontFamily: 'var(--pg-display)', fontSize: 'clamp(26px, 3.2vw, 36px)', fontWeight: 700, margin: '8px 0 8px' }}>
              Connect in under two minutes
            </h2>
            <p style={{ color: 'var(--pg-muted)', fontSize: 15, margin: 0 }}>
              Native Model Context Protocol, Python SDK, or plain HTTP JSON-RPC.
            </p>
          </div>

          <div className="pg-glass overflow-hidden">
            <div className="flex items-center gap-1 px-3 pt-2 border-b" style={{ borderColor: 'var(--pg-line)', background: 'rgba(0,0,0,0.25)' }}>
              <Code className="w-4 h-4 mr-2" style={{ color: 'var(--pg-clay)' }} />
              {CODE_TABS.map((t, i) => (
                <button
                  key={t.id}
                  onClick={() => setActiveCode(i)}
                  className="px-3 py-2 text-xs font-mono transition-colors"
                  style={{
                    color: activeCode === i ? 'var(--pg-ink)' : 'var(--pg-dim)',
                    borderBottom: activeCode === i ? '2px solid var(--pg-clay)' : '2px solid transparent',
                  }}
                >
                  {t.label}
                </button>
              ))}
              <button
                onClick={copyCode}
                className="ml-auto mb-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono"
                style={{ background: 'var(--pg-glass-2)', border: '1px solid var(--pg-line)', color: 'var(--pg-muted)' }}
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'copied' : 'copy'}
              </button>
            </div>
            <pre className="p-6 overflow-x-auto text-sm leading-relaxed m-0" style={{ fontFamily: 'var(--pg-mono)', color: '#d7dbe6' }}>
              <code>{CODE_TABS[activeCode].code}</code>
            </pre>
          </div>
        </section>
      </main>
    </div>
  );
}
