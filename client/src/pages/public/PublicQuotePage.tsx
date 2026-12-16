import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card } from '../../components/primitives/Card';

interface Quote {
  quoteRef: string;
  title: string;
  description?: string | null;
  totalAmount: number;
  currency: string;
  depositPercentage: number;
  milestones?: Array<{ title: string; amount: number; description?: string; order: number }> | null;
  status: string;
}

/** Public, read-only version of a milestone estimate. */
export function PublicQuotePage() {
  const { quoteRef } = useParams<{ quoteRef: string }>();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    const base = (import.meta.env.VITE_API_URL || 'https://api.pabandi.com').replace(/\/api\/v1\/?$/, '');
    fetch(`${base}/api/v1/public/quotes/${quoteRef}`)
      .then(async (r) => {
        if (!r.ok) {
          throw new Error(r.status === 404 ? 'This estimate was not found or has expired.' : 'Could not load this estimate.');
        }
        return r.json();
      })
      .then((body) => {
        if (!body?.data) {
          setError('This estimate was not found or has expired.');
          return;
        }
        setQuote(body.data);
      })
      .catch((err) => setError(err?.message || 'Could not load this estimate.'));
  }, [quoteRef]);

  if (error) return <div className="min-h-dvh-shell p-8 text-center text-[var(--dusty-rose)]">{error}</div>;
  if (!quote) return <div className="min-h-dvh-shell p-8 text-center text-[var(--soft-stone)]">Loading estimate…</div>;

  return (
    <div className="min-h-dvh-shell bg-[var(--cream)] p-4 sm:p-8">
      <Card className="mx-auto max-w-2xl space-y-5 p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--soft-stone)]">Estimate {quote.quoteRef}</p>
          <h1 className="text-2xl font-bold text-[var(--warm-ink)]">{quote.title}</h1>
          {quote.description && <p className="mt-2 text-sm text-[var(--soft-stone)]">{quote.description}</p>}
        </div>

        <div className="rounded-2xl bg-[var(--warm-sand)]/40 p-4">
          <p className="text-3xl font-bold text-[var(--warm-ink)]">
            {quote.currency} {Number(quote.totalAmount).toLocaleString()}
          </p>
          <p className="text-sm text-[var(--soft-stone)]">Deposit required: {quote.depositPercentage}%</p>
        </div>

        {quote.milestones && quote.milestones.length > 0 && (
          <div className="space-y-2">
            <h2 className="font-bold text-[var(--warm-ink)]">Milestones</h2>
            {quote.milestones.map((m, i) => (
              <div key={i} className="flex justify-between rounded-xl border border-[var(--warm-sand)] p-3">
                <span className="text-[var(--warm-ink)]">{m.order}. {m.title}</span>
                <span className="text-[var(--soft-stone)]">{quote.currency} {Number(m.amount || 0).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-[var(--soft-stone)]">Status: {quote.status}</p>
        {['DRAFT', 'SENT'].includes(quote.status) && (
          <button
            type="button"
            disabled={accepting}
            onClick={async () => {
              setAccepting(true);
              setAcceptError(null);
              try {
                const base = (import.meta.env.VITE_API_URL || 'https://api.pabandi.com').replace(/\/api\/v1\/?$/, '');
                const res = await fetch(`${base}/api/v1/public/quotes/${quote.quoteRef}/accept`, { method: 'POST' });
                if (!res.ok) throw new Error(String(res.status));
                const body = await res.json();
                setQuote({ ...quote, status: body.data.status });
              } catch {
                setAcceptError('Could not accept this estimate. Please try again.');
              } finally {
                setAccepting(false);
              }
            }}
            className="w-full min-h-[48px] rounded-xl bg-[var(--clay)] px-4 font-semibold text-[var(--pab-on-accent)] disabled:opacity-60"
          >
            {accepting ? 'Accepting…' : 'Accept estimate'}
          </button>
        )}
        {acceptError && <p className="text-sm text-[var(--dusty-rose)]">{acceptError}</p>}
      </Card>
    </div>
  );
}
