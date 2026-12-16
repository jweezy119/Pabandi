import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import DashboardLayout from '../../components/DashboardLayout';
import { disputeService } from '../../services/api';

/**
 * The Sulha arbitration queue for contactOS.
 *
 * The server is the authority: only an arbiter (ADMIN/OPERATOR, an env-listed
 * id, or an onboarded SulhaArbiter) may resolve, and a refusal is shown here
 * rather than predicted. This page therefore renders the queue to everyone and
 * surfaces the API's answer.
 */

const navItems = [
  { path: '/contact/clients', label: 'Clients', icon: 'person_add' },
  { path: '/contact/deals', label: 'Guaranteed Bookings', icon: 'workspace_premium' },
  { path: '/contact/activities', label: 'Activities', icon: 'notifications' },
  { path: '/contact/arbitration', label: 'Arbitration', icon: 'gavel' },
];

const STATE_LABEL: Record<string, string> = {
  OPEN: 'Open',
  EVIDENCE: 'Evidence',
  REVIEW: 'In review',
  RECOMMENDED: 'AI recommended',
  RESOLVED: 'Resolved',
  APPEALED: 'Appealed',
  CLOSED: 'Closed',
};

interface QueueRow {
  id: string;
  description?: string | null;
  sulhaState: string;
  outcome: string;
  aiConfidence?: number | null;
  contextType?: string | null;
  contextId?: string | null;
  createdAt: string;
}

export default function ContactArbitrationPage() {
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await disputeService.queue();
      setQueue((data as { queue?: QueueRow[] })?.queue ?? []);
    } catch {
      setError('Could not load the arbitration queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(disputeId: string, businessBps: number) {
    setBusyId(disputeId);
    setError(null);
    setNotice(null);
    try {
      await disputeService.resolve(disputeId, {
        businessBps,
        reason:
          businessBps >= 10_000
            ? 'Arbiter: release to merchant'
            : businessBps <= 0
              ? 'Arbiter: refund customer'
              : `Arbiter: split ${businessBps / 100}% to merchant`,
      });
      setNotice(`Case ${disputeId} resolved: merchant keeps ${businessBps / 100}%.`);
      await load();
    } catch (err: any) {
      setError(
        `Could not settle case ${disputeId}${
          err?.response?.data?.error ? ` — ${err.response.data.error}` : ''
        }.`,
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardLayout osName="ContactOS" osIcon="C" osColor="clay" navItems={navItems}>
      <div className="space-y-6">
        <div>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold" style={{ color: 'var(--warm-ink)' }}>
              Arbitration
            </h1>
            <Link
              to="/arbiters"
              className="text-xs font-semibold underline"
              style={{ color: 'var(--soft-stone)' }}
            >
              Arbiter roster &amp; onboarding →
            </Link>
          </div>
          <p className="text-sm mt-1" style={{ color: 'var(--soft-stone)' }}>
            Sulha panel for open disputes. The AI reviews first; a human arbiter
            settles. Actions are authorized server-side, so this page may be
            read-only for your account.
          </p>
        </div>

        {notice && (
          <div
            className="p-4 rounded-[var(--radius-card)] text-sm"
            style={{ background: 'rgba(134,151,113,0.12)', color: 'var(--warm-ink)' }}
          >
            {notice}
          </div>
        )}
        {error && (
          <div
            className="p-4 rounded-[var(--radius-card)] text-sm"
            style={{ background: 'rgba(196,98,80,0.12)', color: 'var(--warm-ink)' }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center" style={{ color: 'var(--soft-stone)' }}>
            Loading…
          </div>
        ) : queue.length === 0 ? (
          <div
            className="p-8 text-center rounded-[var(--radius-card)]"
            style={{ background: 'white', boxShadow: 'var(--shadow-soft)' }}
          >
            <p style={{ color: 'var(--soft-stone)' }}>No disputes waiting for review.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {queue.map((d) => (
              <div
                key={d.id}
                className="rounded-[var(--radius-card)] p-5 space-y-3"
                style={{ background: 'white', boxShadow: 'var(--shadow-soft)' }}
              >
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <p className="font-semibold" style={{ color: 'var(--warm-ink)' }}>
                      {d.description || 'Untitled dispute'}
                    </p>
                    <p className="text-xs mt-1" style={{ color: 'var(--soft-stone)' }}>
                      {d.contextType || 'CASE'} {d.contextId ? `· ${d.contextId}` : ''} ·{' '}
                      {new Date(d.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className="text-xs px-3 py-1 rounded-full"
                    style={{ background: 'var(--clay)', color: 'var(--warm-ink)' }}
                  >
                    {STATE_LABEL[d.sulhaState] ?? d.sulhaState}
                  </span>
                </div>

                {d.aiConfidence != null && (
                  <p className="text-xs" style={{ color: 'var(--soft-stone)' }}>
                    AI confidence: {Math.round(Number(d.aiConfidence) * 100)}%
                  </p>
                )}

                {['REVIEW', 'RECOMMENDED'].includes(d.sulhaState) && (
                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void resolve(d.id, 10_000)}
                      className="px-4 py-2 rounded-xl text-sm font-medium disabled:opacity-50"
                      style={{ background: 'var(--clay)', color: 'var(--warm-ink)' }}
                    >
                      Release to Merchant
                    </button>
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void resolve(d.id, 0)}
                      className="px-4 py-2 rounded-xl text-sm font-medium disabled:opacity-50"
                      style={{ background: 'rgba(196,98,80,0.14)', color: 'var(--warm-ink)' }}
                    >
                      Refund Customer
                    </button>
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void resolve(d.id, 5_000)}
                      className="px-4 py-2 rounded-xl text-sm font-medium disabled:opacity-50"
                      style={{ background: 'rgba(134,151,113,0.18)', color: 'var(--warm-ink)' }}
                    >
                      Split 50/50
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
