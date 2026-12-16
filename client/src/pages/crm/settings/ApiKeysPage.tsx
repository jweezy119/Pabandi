import { useState, useEffect } from 'react';
import DashboardLayout from '../../../components/DashboardLayout';
import { Card } from '../../../components/primitives/Card';
import { Button } from '../../../components/primitives/Button';
import { ConnectAssistantPanel } from '../../../components/ConnectAssistantPanel';
import { getAuthToken } from '../../../utils/authToken';
import { track } from '../../../lib/analytics';

const RAW_API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';
const API_BASE = RAW_API_BASE.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
const getHeaders = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${getAuthToken() || ''}`,
});

interface ScopePreset {
  id: string;
  label: string;
  description: string;
  scopes: string[];
  hasMoneyScope: boolean;
}

const SCOPE_PRESETS: ScopePreset[] = [
  {
    id: 'read_only',
    label: 'Read-Only',
    description: 'Search businesses, verify trust, read CRM records, reports, and audit logs.',
    scopes: ['directory', 'trust', 'proof', 'identity', 'crm_read', 'reports', 'audit'],
    hasMoneyScope: false,
  },
  {
    id: 'crm_assistant',
    label: 'CRM Assistant',
    description: 'Read and write CRM clients, deals, tasks, activities, and quotes (no money movement).',
    scopes: ['directory', 'trust', 'identity', 'crm_read', 'crm_write', 'reports', 'audit'],
    hasMoneyScope: false,
  },
  {
    id: 'booking_escrow',
    label: 'Booking & Escrow',
    description: 'Create bookings, manage check-ins/escrow, verify trust, and request payouts within a spend cap.',
    scopes: ['directory', 'trust', 'proof', 'identity', 'booking', 'payout'],
    hasMoneyScope: true,
  },
  {
    id: 'full_access',
    label: 'Full Access',
    description: 'All CRM, trust, booking, escrow, payout, report, and audit scopes with an explicit spend cap.',
    scopes: [
      'directory',
      'booking',
      'trust',
      'payout',
      'proof',
      'identity',
      'crm_read',
      'crm_write',
      'reports',
      'audit',
    ],
    hasMoneyScope: true,
  },
];

interface AgentKeyRow {
  id: string;
  name: string;
  keyPrefix?: string;
  isActive?: boolean;
  revokedAt?: string | null;
  scopes?: string[];
  spendLimitUsd?: number | null;
  spendUsedUsd?: number;
  lastUsedAt?: string | null;
  createdAt?: string;
}

interface RevealedKey {
  id: string;
  name: string;
  key: string;
  hmacSecret: string;
  scopes: string[];
  spendLimitUsd: number | null;
}

export function ApiKeysPage() {
  const [keys, setKeys] = useState<AgentKeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [presetId, setPresetId] = useState<string>('crm_assistant');
  const [spendLimitUsd, setSpendLimitUsd] = useState<string>('1000');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<RevealedKey | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const selectedPreset = SCOPE_PRESETS.find((p) => p.id === presetId) || SCOPE_PRESETS[0];

  useEffect(() => {
    loadKeys();
  }, []);

  const loadKeys = async () => {
    try {
      setErrorMsg(null);
      const res = await fetch(`${API_BASE}/api/v1/api-keys`, { headers: getHeaders() });
      if (res.ok) {
        const data = await res.json();
        setKeys(Array.isArray(data) ? data : data?.data || []);
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Could not load API keys.');
    } finally {
      setLoading(false);
    }
  };

  const generateKey = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedName = keyName.trim() || `${selectedPreset.label} Agent Key`;
    setCreating(true);
    setErrorMsg(null);
    try {
      const payload: Record<string, unknown> = {
        name: trimmedName,
        scopes: selectedPreset.scopes,
      };
      if (selectedPreset.hasMoneyScope) {
        const parsedLimit = Number(spendLimitUsd);
        if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
          setErrorMsg('Spend limit must be a valid non-negative USD amount.');
          setCreating(false);
          return;
        }
        payload.spendLimitUsd = parsedLimit;
      }

      const res = await fetch(`${API_BASE}/api/v1/api-keys`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ data: payload }),
      });
      const created = await res.json();
      if (!res.ok) {
        setErrorMsg(created?.error || 'Error generating key');
        return;
      }

      // The agent funnel's first step: a developer can now call the MCP.
      track('agent_key_created', { moneyScope: selectedPreset.hasMoneyScope });

      setRevealedKey({
        id: created.id,
        name: created.name,
        key: created.key,
        hmacSecret: created.hmacSecret,
        scopes: created.scopes || selectedPreset.scopes,
        spendLimitUsd: created.spendLimitUsd ?? null,
      });
      setKeyName('');
      setShowCreateForm(false);
      await loadKeys();
    } catch (err) {
      console.error(err);
      setErrorMsg('Error generating key');
    } finally {
      setCreating(false);
    }
  };

  const revokeKey = async (id: string) => {
    if (!confirm('Revoke this key? It will immediately stop working.')) return;
    try {
      await fetch(`${API_BASE}/api/v1/api-keys/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      await loadKeys();
    } catch (err) {
      console.error(err);
      setErrorMsg('Error revoking key');
    }
  };

  const copyValue = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField((cur) => (cur === field ? null : cur)), 2000);
    } catch {
      // Fallback if clipboard API is unavailable
    }
  };

  if (loading) return <div className="p-8">Loading...</div>;

  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
      <div className="max-w-4xl mx-auto space-y-6">
        <ConnectAssistantPanel />
        <div className="flex items-center justify-between clay-heading pb-2">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: 'var(--warm-ink)' }}>
              Agent &amp; API Keys
            </h1>
            <p className="text-sm text-[var(--soft-stone)] mt-0.5">
              Issue scoped keys for AI agents (MCP &amp; REST) ·{' '}
              <a
                href={`${API_BASE}/api/v1/docs/openapi.yaml`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--clay)] hover:underline font-semibold"
              >
                OpenAPI spec
              </a>{' '}
              ·{' '}
              <a
                href={`${API_BASE}/llms.txt`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--clay)] hover:underline font-semibold"
              >
                llms.txt
              </a>
            </p>
          </div>
          <Button
            variant="primary"
            icon="add"
            onClick={() => setShowCreateForm((v) => !v)}
          >
            {showCreateForm ? 'Cancel' : 'Generate Key'}
          </Button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg border border-red-300 bg-red-50 text-red-700 text-sm">
            {errorMsg}
          </div>
        )}

        {showCreateForm && (
          <Card padding="lg">
            <form onSubmit={generateKey} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-[var(--warm-ink)] mb-1">
                  Key Name
                </label>
                <input
                  type="text"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="e.g., Claude CRM Assistant"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--warm-sand)] bg-white text-sm text-[var(--warm-ink)]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-[var(--warm-ink)] mb-2">
                  Scope Preset
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {SCOPE_PRESETS.map((preset) => {
                    const active = preset.id === presetId;
                    return (
                      <button
                        type="button"
                        key={preset.id}
                        onClick={() => setPresetId(preset.id)}
                        className={`text-left p-3 rounded-lg border transition-colors ${
                          active
                            ? 'border-[var(--clay)] bg-[var(--clay)]/5'
                            : 'border-[var(--warm-sand)] hover:border-[var(--clay)]/50'
                        }`}
                      >
                        <div className="font-semibold text-sm text-[var(--warm-ink)]">
                          {preset.label}
                        </div>
                        <div className="text-xs text-[var(--soft-stone)] mt-0.5">
                          {preset.description}
                        </div>
                        <div className="flex flex-wrap gap-1 mt-2">
                          {preset.scopes.map((s) => (
                            <span
                              key={s}
                              className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[var(--warm-sand)]/50 text-[var(--warm-ink)]"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedPreset.hasMoneyScope && (
                <div>
                  <label className="block text-sm font-semibold text-[var(--warm-ink)] mb-1">
                    Spend Limit (USD)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={spendLimitUsd}
                    onChange={(e) => setSpendLimitUsd(e.target.value)}
                    className="w-48 px-3 py-2 rounded-lg border border-[var(--warm-sand)] bg-white text-sm text-[var(--warm-ink)]"
                  />
                  <p className="text-xs text-[var(--soft-stone)] mt-1">
                    Required for booking and payout scopes. Enforced atomically per key.
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowCreateForm(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={creating}>
                  {creating ? 'Creating...' : 'Create Scoped Key'}
                </Button>
              </div>
            </form>
          </Card>
        )}

        <Card padding="lg">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[var(--warm-sand)]">
                <th className="pb-3 font-semibold text-[var(--soft-stone)]">Name</th>
                <th className="pb-3 font-semibold text-[var(--soft-stone)]">Key Prefix</th>
                <th className="pb-3 font-semibold text-[var(--soft-stone)]">Scopes</th>
                <th className="pb-3 font-semibold text-[var(--soft-stone)]">Spend</th>
                <th className="pb-3 font-semibold text-[var(--soft-stone)]">Status</th>
                <th className="pb-3 font-semibold text-[var(--soft-stone)] text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--warm-sand)]/50">
              {keys.map((k) => {
                const isActive = k.isActive ?? !k.revokedAt;
                const prefix = k.keyPrefix || `pab_live_••••${String(k.id || '').slice(-4)}`;
                return (
                  <tr key={k.id}>
                    <td className="py-4 font-medium text-[var(--warm-ink)]">{k.name}</td>
                    <td className="py-4 text-[var(--soft-stone)] font-mono text-xs">{prefix}</td>
                    <td className="py-4">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {(k.scopes || []).map((scope) => (
                          <span
                            key={scope}
                            className="px-1.5 py-0.5 text-[11px] font-mono rounded bg-[var(--warm-sand)]/40 text-[var(--warm-ink)]"
                          >
                            {scope}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-4 text-xs text-[var(--soft-stone)] font-mono">
                      {k.spendLimitUsd != null
                        ? `$${Number(k.spendUsedUsd || 0).toFixed(2)} / $${Number(k.spendLimitUsd).toFixed(2)}`
                        : 'N/A'}
                    </td>
                    <td className="py-4">
                      <span
                        className={`px-2 py-1 text-xs rounded-full ${
                          isActive
                            ? 'bg-[var(--sage)]/10 text-[var(--sage)]'
                            : 'bg-[var(--rose)]/10 text-[var(--rose)]'
                        }`}
                      >
                        {isActive ? 'Active' : 'Revoked'}
                      </span>
                    </td>
                    <td className="py-4 text-right">
                      {isActive && (
                        <Button variant="ghost" onClick={() => revokeKey(k.id)}>
                          Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {keys.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--soft-stone)] italic">
                    No API keys generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>

      {revealedKey && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="New Agent API Key"
        >
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 border border-[var(--warm-sand)]">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-[var(--warm-ink)]">
                  API Key Created: {revealedKey.name}
                </h2>
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-2 font-medium">
                  You will not see this key or HMAC secret again. Copy and store them securely now.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--soft-stone)] uppercase tracking-wide mb-1">
                  Agent API Key (Authorization: Bearer or x-api-key)
                </label>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-stone-100 text-xs font-mono text-[var(--warm-ink)] break-all">
                    {revealedKey.key}
                  </code>
                  <Button
                    variant="primary"
                    onClick={() => copyValue('key', revealedKey.key)}
                  >
                    {copiedField === 'key' ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--soft-stone)] uppercase tracking-wide mb-1">
                  HMAC Signing Secret
                </label>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-stone-100 text-xs font-mono text-[var(--warm-ink)] break-all">
                    {revealedKey.hmacSecret}
                  </code>
                  <Button
                    variant="ghost"
                    onClick={() => copyValue('hmac', revealedKey.hmacSecret)}
                  >
                    {copiedField === 'hmac' ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--soft-stone)] uppercase tracking-wide mb-1">
                  Quick Test (MCP tools/list via Bearer Auth)
                </label>
                <pre className="p-3 rounded-lg bg-stone-900 text-stone-100 text-[11px] font-mono overflow-x-auto">
{`curl -X POST ${API_BASE}/mcp \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${revealedKey.key}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`}
                </pre>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button variant="primary" onClick={() => setRevealedKey(null)}>
                Done, I&apos;ve Saved My Key
              </Button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
