import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Card } from '../components/primitives/Card';
import { Button } from '../components/primitives/Button';
import { getAuthToken } from '../utils/authToken';

const RAW_API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';
const API_BASE = RAW_API_BASE.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');

interface ScopePreset {
  label: string;
  description: string;
  scopes: string[];
}

interface ClientInfo {
  clientId: string;
  clientName: string;
  presets: Record<string, ScopePreset>;
}

export function McpOAuthConsentPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);

  const clientId = params.get('client_id') || '';
  const redirectUri = params.get('redirect_uri') || '';
  const codeChallenge = params.get('code_challenge') || '';
  const codeChallengeMethod = params.get('code_challenge_method') || 'S256';
  const state = params.get('state') || '';
  const resource = params.get('resource') || '';

  const [clientInfo, setClientInfo] = useState<ClientInfo | null>(null);
  const [presetId, setPresetId] = useState<string>('crm_trust_assistant');
  const [spendLimitUsd, setSpendLimitUsd] = useState<string>('500');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const token = getAuthToken();

  useEffect(() => {
    if (!clientId) {
      setError('Missing client_id parameter.');
      setLoading(false);
      return;
    }
    fetch(`${API_BASE}/oauth/client-info?client_id=${encodeURIComponent(clientId)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) throw new Error(json?.error || 'Unknown OAuth client');
        setClientInfo(json.data);
      })
      .catch((err) => setError(err?.message || 'Could not load assistant details'))
      .finally(() => setLoading(false));
  }, [clientId]);

  const handleLoginRedirect = () => {
    const returnTo = `${location.pathname}${location.search}`;
    navigate(`/login?redirect=${encodeURIComponent(returnTo)}`);
  };

  const handleApprove = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/oauth/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token || ''}`,
        },
        body: JSON.stringify({
          clientId,
          redirectUri,
          codeChallenge,
          codeChallengeMethod,
          state,
          resource,
          presetId,
          ...(presetId === 'full_assistant' ? { spendLimitUsd: Number(spendLimitUsd || 500) } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success || !json?.data?.redirectUrl) {
        throw new Error(json?.error || 'Could not approve assistant connection');
      }
      window.location.href = json.data.redirectUrl;
    } catch (err: any) {
      setError(err?.message || 'Approval failed');
      setSubmitting(false);
    }
  };

  const handleDeny = () => {
    if (!redirectUri) {
      navigate('/contact');
      return;
    }
    try {
      const url = new URL(redirectUri);
      url.searchParams.set('error', 'access_denied');
      if (state) url.searchParams.set('state', state);
      window.location.href = url.toString();
    } catch {
      navigate('/contact');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--paper)]">
        <div className="text-sm text-[var(--soft-stone)]">Loading assistant authorization...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--paper)]">
      <Card className="max-w-lg w-full p-6 space-y-5">
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--clay)]">
            Pabandi Contact OS &amp; Trust OS · MCP OAuth 2.1
          </div>
          <h1 className="text-xl font-bold" style={{ color: 'var(--warm-ink)' }}>
            Connect {clientInfo?.clientName || 'Personal Assistant'}
          </h1>
          <p className="text-sm text-[var(--soft-stone)]">
            Choose what this assistant can read and build in your Contact OS workspace and Trust OS profile.
            Raw money-moving tools remain HMAC-protected; you can revoke access anytime in Contact OS Settings.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {!token ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--warm-ink)]">
              Sign in to your Pabandi account to authorize{' '}
              <strong>{clientInfo?.clientName || 'this assistant'}</strong>.
            </p>
            <Button variant="primary" onClick={handleLoginRedirect} className="w-full">
              Sign in to Pabandi
            </Button>
          </div>
        ) : (
          clientInfo && (
            <>
              <div className="space-y-2.5">
                {Object.entries(clientInfo.presets).map(([id, preset]) => {
                  const selected = presetId === id;
                  return (
                    <label
                      key={id}
                      className={`block p-3.5 rounded-xl border cursor-pointer transition ${
                        selected
                          ? 'border-[var(--clay)] bg-[var(--clay)]/5'
                          : 'border-black/10 hover:border-black/25'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="radio"
                          name="preset"
                          checked={selected}
                          onChange={() => setPresetId(id)}
                          className="mt-1"
                        />
                        <div className="space-y-1">
                          <div className="text-sm font-semibold" style={{ color: 'var(--warm-ink)' }}>
                            {preset.label}
                          </div>
                          <div className="text-xs text-[var(--soft-stone)]">{preset.description}</div>
                          <div className="flex flex-wrap gap-1 pt-1">
                            {preset.scopes.map((s) => (
                              <span
                                key={s}
                                className="px-1.5 py-0.5 text-[10px] rounded bg-black/5 font-mono text-[var(--warm-ink)]"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {presetId === 'full_assistant' && (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[var(--warm-ink)]">
                    Spend Cap (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={25000}
                    value={spendLimitUsd}
                    onChange={(e) => setSpendLimitUsd(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-black/15"
                  />
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <Button variant="secondary" onClick={handleDeny} disabled={submitting} className="flex-1">
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleApprove} disabled={submitting} className="flex-1">
                  {submitting ? 'Connecting...' : 'Approve & Connect'}
                </Button>
              </div>
            </>
          )
        )}
      </Card>
    </div>
  );
}

export default McpOAuthConsentPage;
