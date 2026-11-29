import { useState } from 'react';
import { Button } from '../../../components/primitives/Button';
import { getAuthToken } from '../../../utils/authToken';

const API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';

/** On-chain wallet risk screening, persisted against the client record. */
export function ClientWalletScreenPanel({ clientId }: { clientId: string }) {
  const [result, setResult] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const screen = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/crm/clients/${clientId}/screen-wallet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` },
        body: JSON.stringify({}),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Screening failed');
      setResult(body.data.result);
      setHistory(body.data.history || []);
    } catch (err: any) {
      setError(err.message || 'Could not screen this wallet.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--warm-sand)]/40 bg-[var(--cream)]/40 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-[var(--warm-ink)]">Wallet screening</h3>
        <Button variant="secondary" size="sm" onClick={screen} disabled={loading}>
          {loading ? 'Screening…' : 'Screen on-chain'}
        </Button>
      </div>
      {error && <p className="text-xs text-[var(--dusty-rose)]">{error}</p>}
      {result && (
        <div className="text-sm">
          <p className="font-bold text-[var(--warm-ink)]">Band: {result.riskBand} · Score: {result.overallRisk ?? 'n/a'}</p>
          <p className="text-xs text-[var(--soft-stone)]">{result.status}{result.cached ? ' · cached' : ''} · {new Date(result.checkedAt).toLocaleString()}</p>
        </div>
      )}
      {history.length > 1 && (
        <p className="text-xs text-[var(--soft-stone)]">{history.length} screenings recorded for this client</p>
      )}
    </div>
  );
}
