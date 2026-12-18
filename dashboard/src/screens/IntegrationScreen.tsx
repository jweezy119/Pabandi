import { useState } from 'react';
import { Check, CheckCircle2, Copy, Lock, Terminal, Zap } from 'lucide-react';

const DEMO_KEY = 'pbn_test_8f92a17b4c9e3d2f5a6b7c8d9e0f1a2b';
const MCP_URL = 'https://pabandi.fly.dev/mcp';

const snippet = `<!-- Pabandi Trust Layer -->
<script src="https://cdn.pabandi.com/v1/trust.js"></script>
<script>
  const pabandi = new PabandiTrust('YOUR_API_KEY');

  // Attach to your checkout form
  document.getElementById('checkout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const phone = document.getElementById('phone-input').value;

    // Pabandi hashes the number locally and checks the Edge Network
    const result = await pabandi.analyzeRisk(phone);
    console.log(result.band, result.decision);
  });
</script>
<!-- End Pabandi -->`;

export default function IntegrationScreen() {
  const [copied, setCopied] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  const masked = `${DEMO_KEY.slice(0, 12)}••••••${DEMO_KEY.slice(-4)}`;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Integration Hub</h2>
        <p className="mt-1 text-sm text-muted">
          Connect your Shopify or WooCommerce store in 60 seconds. Keys are shown masked by default.
        </p>
      </div>

      <div className="panel p-5 sm:p-6">
        <h3 className="text-lg font-bold">1. Your API Credentials</h3>
        <p className="mt-1 text-sm text-muted">
          This key is used by the frontend SDK to hash and identify your traffic. Do not share it or commit
          it to a repository.
        </p>
        <div className="mt-4 overflow-hidden rounded-xl border border-subtle bg-[var(--code-bg)]">
          <div className="flex flex-col gap-3 border-b border-white/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <code className="break-all font-mono text-sm text-[#7dd3fc]">
              {revealed ? DEMO_KEY : masked}
            </code>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-bold text-warning">
                <Zap size={12} /> Test mode
              </span>
              <button
                type="button"
                onClick={() => copy('key', revealed ? DEMO_KEY : masked)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-[#dbe4ec] hover:bg-white/5"
              >
                {copied === 'key' ? <Check size={14} /> : <Copy size={14} />}
                {copied === 'key' ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => setRevealed((value) => !value)}
                className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-[#dbe4ec] hover:bg-white/5"
              >
                {revealed ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2 px-4 py-2 text-[11px] text-faint">
            <Lock size={12} /> Stored server-side. The browser only receives a short-lived scoped token.
          </div>
        </div>
      </div>

      <div className="panel p-5 sm:p-6">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-lg font-bold">2. Inject the SDK</h3>
          <button
            type="button"
            onClick={() => copy('snippet', snippet)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--text)] px-3 py-2 text-sm font-bold text-[var(--bg)] transition-opacity hover:opacity-85"
          >
            {copied === 'snippet' ? <CheckCircle2 size={16} /> : <Copy size={16} />}
            {copied === 'snippet' ? 'Copied!' : 'Copy Snippet'}
          </button>
        </div>
        <p className="mb-4 text-sm leading-6 text-muted">
          Paste this into your Shopify <code className="rounded bg-white/5 px-1 py-0.5 font-mono text-xs">theme.liquid</code>{' '}
          before the closing <code className="rounded bg-white/5 px-1 py-0.5 font-mono text-xs">&lt;/head&gt;</code>{' '}
          tag, or anywhere in your custom checkout flow.
        </p>

        <div className="overflow-hidden rounded-xl border border-subtle">
          <div className="flex items-center gap-2 border-b border-subtle bg-[var(--surface-2)] px-4 py-2">
            <Terminal size={14} className="text-faint" />
            <span className="font-mono text-xs text-muted">checkout.html</span>
          </div>
          <pre className="code-block overflow-x-auto p-4">
            <code>{snippet}</code>
          </pre>
        </div>
      </div>

      <div className="panel p-5 sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-lg font-bold">3. Agent API</h3>
            <p className="mt-1 text-sm text-muted">
              The same tools agents use are available over MCP and REST. Public tools need no key; writes need a
              scoped key or OAuth token.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sage-soft px-2.5 py-1 text-xs font-bold text-sage">
            <Lock size={13} /> 73 tools
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-subtle bg-[var(--surface-2)] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-faint">Public read</p>
            <p className="mt-1 text-sm text-heading">No key</p>
          </div>
          <div className="rounded-xl border border-subtle bg-[var(--surface-2)] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-faint">Scoped key</p>
            <p className="mt-1 text-sm text-heading">Per-tool scopes</p>
          </div>
          <div className="rounded-xl border border-subtle bg-[var(--surface-2)] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-faint">Money-moving</p>
            <p className="mt-1 text-sm text-heading">HMAC + approval</p>
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-subtle">
          <div className="flex items-center justify-between border-b border-subtle bg-[var(--surface-2)] px-4 py-2">
            <span className="font-mono text-xs text-muted">mcp endpoint</span>
            <button
              type="button"
              onClick={() => copy('mcp', MCP_URL)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-muted hover:bg-white/5 hover:text-heading"
            >
              {copied === 'mcp' ? <Check size={14} /> : <Copy size={14} />}
              {copied === 'mcp' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="px-4 py-3">
            <code className="break-all font-mono text-sm text-[#7dd3fc]">{MCP_URL}</code>
          </div>
        </div>
      </div>
    </div>
  );
}