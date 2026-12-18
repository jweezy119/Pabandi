import { useState } from 'react';
import { Check, Code2, Copy, LayoutDashboard, Network, Bot, ShieldAlert } from 'lucide-react';
import OverviewScreen from './screens/OverviewScreen';
import NetworkScreen from './screens/NetworkScreen';
import IntegrationScreen from './screens/IntegrationScreen';
import AgentConsoleScreen from './screens/AgentConsoleScreen';

const DEMO_KEY = 'pbn_test_8f92a17b4c9e3d2f5a6b7c8d9e0f1a2b';

const NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'network', label: 'ZK Network', icon: Network },
  { id: 'integration', label: 'Integration', icon: Code2 },
  { id: 'agent', label: 'Agent Console', icon: Bot },
];

function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(DEMO_KEY);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="app-bg min-h-screen font-sans">
      <div className="flex">
        {/* Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-subtle bg-[var(--surface)] p-5 md:flex">
          <div className="flex items-center gap-3 px-1">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent">
              <ShieldAlert size={22} />
            </span>
            <div>
              <p className="text-lg font-bold leading-tight tracking-tight">Pabandi</p>
              <p className="text-xs text-muted">Merchant console</p>
            </div>
          </div>

          <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="Main">
            {NAV.map(({ id, label, icon: Icon }) => {
              const active = id === activeTab;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-accent-soft text-accent'
                      : 'text-muted hover:bg-[var(--surface)] hover:text-heading'
                  }`}
                >
                  <Icon size={19} />
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 rounded-xl border border-subtle bg-[var(--surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold text-muted">
                <ShieldAlert size={14} className="text-accent" /> Test mode
              </span>
              <button
                type="button"
                onClick={copyKey}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-muted hover:bg-[var(--surface-2)] hover:text-heading"
                aria-label="Copy API key"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="mt-2 break-all font-mono text-[11px] text-faint">
              {revealed ? DEMO_KEY : `${DEMO_KEY.slice(0, 12)}••••••${DEMO_KEY.slice(-4)}`}
            </p>
            <button
              type="button"
              onClick={() => setRevealed((value) => !value)}
              className="mt-2 text-[11px] font-semibold text-accent hover:underline"
            >
              {revealed ? 'Hide key' : 'Show key'}
            </button>
          </div>

          <div className="mt-4 border-t border-subtle pt-4 text-[11px] leading-5 text-faint">
            <p>Logged in as Demo Store</p>
            <p>pbn_test_• · read-only demo</p>
          </div>
        </aside>

        {/* Mobile header */}
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-subtle bg-bg/95 px-4 py-3 backdrop-blur md:hidden">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent-soft text-accent">
            <ShieldAlert size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold leading-tight">Pabandi</p>
            <p className="truncate text-[11px] text-muted">Merchant console</p>
          </div>
          <button
            type="button"
            onClick={copyKey}
            className="inline-flex items-center gap-1 rounded-lg border border-subtle px-2.5 py-1.5 text-[11px] font-semibold text-muted"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {/* Main */}
        <main className="min-w-0 flex-1">
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
            <div className="page-enter">
              {activeTab === 'overview' && <OverviewScreen />}
              {activeTab === 'network' && <NetworkScreen />}
              {activeTab === 'integration' && <IntegrationScreen />}
              {activeTab === 'agent' && <AgentConsoleScreen />}
            </div>
          </div>
        </main>
      </div>

      {/* Mobile tab bar */}
      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-subtle bg-surface md:hidden"
      >
        {NAV.map(({ id, label, icon: Icon }) => {
          const active = id === activeTab;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold ${
                active ? 'text-accent' : 'text-muted'
              }`}
            >
              <Icon size={19} />
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;