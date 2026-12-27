import { useEffect, useState } from 'react';
import { apiClient } from '../../services/api';
import { EmptyState } from '../primitives';

type Kind = 'guests' | 'reminders';

const COPY: Record<Kind, { title: string; subtitle: string; empty: string }> = {
  guests: {
    title: 'Guests',
    subtitle: 'Contact details, preferences and notes from the salon’s guest book.',
    empty: 'No guests yet. Add a booking and the guest will appear here.',
  },
  reminders: {
    title: 'Rebook reminders',
    subtitle: 'Scheduled reminders for post-visit rebook and waitlist openings.',
    empty: 'No reminders yet. Create a booking or confirm a deposit to generate a reminder.',
  },
};

export default function SalonRecordsPage({ kind }: { kind: Kind }) {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const response = await apiClient.get(`/salon/crud/${kind}`);
      setRecords(response.data?.data?.records ?? []);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Could not load this list.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const copy = COPY[kind];

  return (
    <div className="salon-records">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">{kind === 'guests' ? 'Clients' : 'Reminders'}</p>
          <h1 className="salon-display">{copy.title}</h1>
          <p className="salon-subhead">{copy.subtitle}</p>
        </div>
        <button type="button" className="salon-secondary-btn" onClick={() => window.history.back()}>
          <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
          Back
        </button>
      </div>

      {error ? <div className="salon-error">{error}</div> : null}

      {loading ? (
        <div className="salon-skeleton-list">
          {[0, 1, 2].map((index) => <div key={index} className="salon-skeleton" />)}
        </div>
      ) : records.length === 0 ? (
        <EmptyState icon={kind === 'guests' ? 'person' : 'notifications'} title={copy.empty} description="Use the chair board or a booking sheet to create the first record." />
      ) : (
        <div className="salon-table-wrap">
          <table className="salon-table">
            <thead>
              <tr>
                <th scope="col">{kind === 'guests' ? 'Name' : 'Guest / template'}</th>
                <th scope="col">{kind === 'guests' ? 'Contact' : 'Channel / send at'}</th>
                <th scope="col">{kind === 'guests' ? 'Preferences' : 'Status'}</th>
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => {
                const data = record.data ?? {};
                return (
                  <tr key={record.id}>
                    <td>
                      <div className="salon-person">
                        <span className="salon-avatar" aria-hidden="true">
                          {String(kind === 'guests' ? data.name : data.guest_name ?? '?').slice(0, 1).toUpperCase()}
                        </span>
                        <span>
                          <span className="salon-list-title">{kind === 'guests' ? data.name : data.guest_name ?? 'Guest'}</span>
                          <span className="salon-muted">{kind === 'guests' ? (data.preferred_stylist || 'No stylist preference') : data.template}</span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span>{kind === 'guests' ? data.whatsapp_phone ?? '—' : `${data.channel ?? 'WhatsApp'} · ${data.send_at ?? '—'}`}</span>
                    </td>
                    <td>
                      <span>{kind === 'guests' ? (data.notes || 'No notes') : (data.status ?? 'Draft')}</span>
                    </td>
                    <td><span className="salon-muted">{kind === 'guests' ? (data.notes || '—') : (data.notes || '—')}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}