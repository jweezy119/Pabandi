import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../services/api';
import { Button, EmptyState } from '../primitives';

const EVENT_LABELS: Record<string, string> = {
  SALON_DEPOSIT_CONFIRMED: 'Protected deposit confirmed',
  SALON_APPOINTMENT_COMPLETED: 'Appointment completed',
  SALON_APPOINTMENT_NO_SHOW: 'No-show recorded',
  SALON_APPOINTMENT_CANCELLED: 'Appointment cancelled',
  SALON_WAITLIST_RECOVERED: 'Slot recovered via waitlist',
};

export default function SalonTrustPassportPanel({
  onMessage,
}: {
  onMessage: (msg: string) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/salon/trust-passport');
      setData(res.data?.data ?? null);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Owner or coordinator access is required to view Trust Passport.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return (
      <div className="salon-skeleton-list">
        {[0, 1, 2].map((i) => <div key={i} className="salon-skeleton" />)}
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        icon="verified_user"
        title="Trust Passport unavailable"
        description={error || 'Only workspace owners and coordinators can manage financial trust settings.'}
      />
    );
  }

  const { business, passport, metrics, recentEvents = [], publicVerifyUrl, custodyNotice } = data;

  return (
    <div className="salon-team">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Money &amp; Trust</p>
          <h1 className="salon-display">Trust Passport</h1>
          <p className="salon-subhead">
            Portable verification status, protected deposit track record and verified appointment history for your salon.
          </p>
        </div>
        <div className="salon-dashboard__actions">
          <Button
            variant="secondary"
            onClick={() =>
              navigator.clipboard?.writeText(publicVerifyUrl).then(
                () => onMessage('Trust Passport verification link copied.'),
                () => onMessage('Copy failed. Select the link manually.'),
              )
            }
          >
            Copy verify link
          </Button>
          <Link to="/trust/passports" className="salon-secondary-btn inline-flex items-center gap-2">
            Open Trust OS
          </Link>
        </div>
      </div>

      <div className="salon-kpis">
        <section className="salon-card salon-stat">
          <div className="salon-card-heading">
            <h2>Verification status</h2>
            <span className="salon-pill salon-pill--active">{business.verificationStatus}</span>
          </div>
          <p className="salon-stat-value">{business.trustBand}</p>
          <p className="salon-muted">Score {business.trustScore}/100 · Handle @{passport?.handle || 'unassigned'}</p>
        </section>

        <section className="salon-card salon-stat">
          <div className="salon-card-heading">
            <h2>Protected deposit streak</h2>
          </div>
          <p className="salon-stat-value">{metrics.protectedDepositStreak}</p>
          <p className="salon-muted">{metrics.protectedDepositsConfirmed} total confirmed deposits</p>
        </section>

        <section className="salon-card salon-stat">
          <div className="salon-card-heading">
            <h2>Completed visits</h2>
          </div>
          <p className="salon-stat-value">{metrics.completedAppointments}</p>
          <p className="salon-muted">{metrics.recoveredSlots} recovered slots · {metrics.noShows} no-shows</p>
        </section>
      </div>

      <section className="salon-card">
        <div className="salon-card-heading">
          <div>
            <h2>Recent verified trust events</h2>
            <p className="salon-muted">Recorded automatically on confirmed deposits, completed appointments and waitlist recoveries.</p>
          </div>
          <Button size="sm" variant="ghost" onClick={load}>Refresh</Button>
        </div>
        {recentEvents.length === 0 ? (
          <p className="salon-muted text-sm">Confirm a deposit or complete an appointment to record your first verified trust event.</p>
        ) : (
          <div className="salon-list">
            {recentEvents.map((ev: any) => (
              <div key={ev.id} className="salon-list-row">
                <span className="salon-list-time">{String(ev.createdAt ?? '').slice(0, 10)}</span>
                <span className="salon-list-main">
                  <span className="salon-list-title">{EVENT_LABELS[ev.eventType] ?? ev.eventType}</span>
                  <span className="salon-list-sub">
                    {ev.metadata?.guestName ? `${ev.metadata.guestName} · ` : ''}
                    {ev.metadata?.service || 'Salon event'}
                  </span>
                </span>
                {typeof ev.amount === 'number' && ev.amount > 0 ? (
                  <span className="font-mono text-xs font-semibold">PKR {ev.amount.toLocaleString('en-PK')}</span>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="salon-quiet-strip">
        <span>{custodyNotice}</span>
        <div className="salon-quiet-actions">
          <Link to="/trust/passports">Full Trust OS</Link>
        </div>
      </div>
    </div>
  );
}
