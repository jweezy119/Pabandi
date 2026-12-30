import { useEffect, useState } from 'react';
import { apiClient } from '../../services/api';
import { Button, ClaySelect, EmptyState, Input, Sheet } from '../primitives';

type Kind = 'guests' | 'reminders';

const REMINDER_TEMPLATES = [
  'Day-before reminder',
  'Deposit reminder',
  'Post-visit review + rebook',
  'Waitlist slot opening',
  'Booking confirmation + deposit link',
];

const COPY: Record<Kind, { title: string; subtitle: string; empty: string; addLabel: string }> = {
  guests: {
    title: 'Guests',
    subtitle: 'Contact details, preferred stylist, color formulas, allergies and family/group notes.',
    empty: 'No guests yet. Add your first guest or create a booking.',
    addLabel: '+ Add guest',
  },
  reminders: {
    title: 'Reminders & WhatsApp Follow-ups',
    subtitle: 'One-tap WhatsApp copy or wa.me share for day-before, deposit, review + rebook, and waitlist openings.',
    empty: 'No reminders scheduled yet. Create one to share manually on WhatsApp.',
    addLabel: '+ Add reminder',
  },
};

function buildReminderText(data: Record<string, any>): string {
  const name = data.guest_name || 'guest';
  const tmpl = String(data.template || 'Day-before reminder');
  if (tmpl.toLowerCase().includes('deposit')) {
    return `Hi ${name}, gentle reminder to share your protected deposit receipt so we can lock your chair.`;
  }
  if (tmpl.toLowerCase().includes('waitlist')) {
    return `Hi ${name}, a salon slot just opened up! Reply YES if you would like to claim it.`;
  }
  if (tmpl.toLowerCase().includes('post-visit')) {
    return `Hi ${name}, thank you for visiting us! We would love your feedback and can reserve your next visit whenever you're ready.`;
  }
  return `Hi ${name}, looking forward to seeing you tomorrow at your scheduled time! Reply if you need any changes.`;
}

export default function SalonRecordsPage({
  kind,
  initialCreateOpen = false,
  onBack,
  onMessage,
}: {
  kind: Kind;
  initialCreateOpen?: boolean;
  onBack?: () => void;
  onMessage?: (msg: string) => void;
}) {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(initialCreateOpen);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});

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
    if (initialCreateOpen) {
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, initialCreateOpen]);

  function openCreate() {
    setEditing(null);
    if (kind === 'guests') {
      setForm({
        name: '',
        whatsapp_phone: '',
        preferred_stylist: '',
        color_formula: '',
        allergies: '',
        family_group_link: '',
        last_visit: '',
        next_visit: '',
        notes: '',
      });
    } else {
      setForm({
        guest_name: '',
        template: 'Day-before reminder',
        channel: 'WhatsApp',
        send_at: new Date().toISOString().slice(0, 10),
        status: 'Scheduled',
        notes: '',
      });
    }
    setModalOpen(true);
  }

  function openEdit(record: any) {
    setEditing(record);
    setForm({ ...(record.data ?? {}) });
    setModalOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiClient.put(`/salon/crud/${kind}/${encodeURIComponent(editing.id)}`, form);
        onMessage?.(`${kind === 'guests' ? 'Guest' : 'Reminder'} updated.`);
      } else {
        await apiClient.post(`/salon/crud/${kind}`, form);
        onMessage?.(`${kind === 'guests' ? 'Guest' : 'Reminder'} added.`);
      }
      setModalOpen(false);
      setEditing(null);
      await load();
    } catch (err: any) {
      onMessage?.(err?.response?.data?.error ?? 'Could not save record.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(record: any) {
    if (!window.confirm('Delete this record?')) return;
    try {
      await apiClient.delete(`/salon/crud/${kind}/${encodeURIComponent(record.id)}`);
      onMessage?.('Record deleted.');
      await load();
    } catch (err: any) {
      onMessage?.(err?.response?.data?.error ?? 'Could not delete record.');
    }
  }

  async function copyOrShareReminder(record: any) {
    const text = buildReminderText(record.data ?? {});
    try {
      await navigator.clipboard?.writeText(text);
      onMessage?.('Reminder message copied for WhatsApp.');
    } catch {
      onMessage?.(text);
    }
  }

  const copy = COPY[kind];

  return (
    <div className="salon-records">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">{kind === 'guests' ? 'Clients' : 'Reminders'}</p>
          <h1 className="salon-display">{copy.title}</h1>
          <p className="salon-subhead">{copy.subtitle}</p>
        </div>
        <div className="salon-dashboard__actions">
          <button
            type="button"
            className="salon-secondary-btn"
            onClick={() => (onBack ? onBack() : window.history.back())}
          >
            <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
            Back
          </button>
          <Button onClick={openCreate}>{copy.addLabel}</Button>
        </div>
      </div>

      {error ? <div className="salon-error">{error}</div> : null}

      {loading ? (
        <div className="salon-skeleton-list">{[0, 1, 2].map((index) => <div key={index} className="salon-skeleton" />)}</div>
      ) : records.length === 0 ? (
        <EmptyState
          icon={kind === 'guests' ? 'person' : 'notifications'}
          title={copy.empty}
          description="Add a record here to keep your salon guest book and follow-ups up to date."
          actionText={copy.addLabel}
          onAction={openCreate}
        />
      ) : (
        <div className="salon-table-wrap">
          <table className="salon-table">
            <thead>
              <tr>
                <th scope="col">{kind === 'guests' ? 'Guest' : 'Guest / template'}</th>
                <th scope="col">{kind === 'guests' ? 'WhatsApp' : 'Channel / send at'}</th>
                <th scope="col">{kind === 'guests' ? 'Formula / allergies' : 'Status'}</th>
                <th scope="col">Actions</th>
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
                          <span className="salon-muted">
                            {kind === 'guests' ? (data.preferred_stylist || 'No stylist preference') : data.template}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span>{kind === 'guests' ? (data.whatsapp_phone ?? '—') : `${data.channel ?? 'WhatsApp'} · ${data.send_at ?? '—'}`}</span>
                    </td>
                    <td>
                      <span>
                        {kind === 'guests'
                          ? ([data.color_formula, data.allergies, data.notes].filter(Boolean).join(' · ') || '—')
                          : (data.status ?? 'Scheduled')}
                      </span>
                    </td>
                    <td>
                      <div className="salon-row-actions">
                        {kind === 'reminders' ? (
                          <Button size="sm" variant="secondary" onClick={() => copyOrShareReminder(record)}>
                            Copy WhatsApp
                          </Button>
                        ) : null}
                        <Button size="sm" variant="secondary" onClick={() => openEdit(record)}>Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => remove(record)}>Delete</Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Sheet
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${kind === 'guests' ? 'guest' : 'reminder'}` : `Add ${kind === 'guests' ? 'guest' : 'reminder'}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="salon-record-form" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
          </>
        }
      >
        <form id="salon-record-form" onSubmit={save} className="salon-form-grid">
          {kind === 'guests' ? (
            <>
              <Input label="Guest name *" value={form.name ?? ''} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
              <Input label="WhatsApp phone" value={form.whatsapp_phone ?? ''} onChange={(e) => setForm((f) => ({ ...f, whatsapp_phone: e.target.value }))} placeholder="03001234567" />
              <Input label="Preferred stylist" value={form.preferred_stylist ?? ''} onChange={(e) => setForm((f) => ({ ...f, preferred_stylist: e.target.value }))} />
              <Input label="Family / group link" value={form.family_group_link ?? ''} onChange={(e) => setForm((f) => ({ ...f, family_group_link: e.target.value }))} />
              <Input label="Color formula" value={form.color_formula ?? ''} onChange={(e) => setForm((f) => ({ ...f, color_formula: e.target.value }))} />
              <Input label="Allergies / sensitivities" value={form.allergies ?? ''} onChange={(e) => setForm((f) => ({ ...f, allergies: e.target.value }))} />
              <Input label="Last visit" type="date" value={form.last_visit ?? ''} onChange={(e) => setForm((f) => ({ ...f, last_visit: e.target.value }))} />
              <Input label="Next visit" type="date" value={form.next_visit ?? ''} onChange={(e) => setForm((f) => ({ ...f, next_visit: e.target.value }))} />
              <Input label="Notes" value={form.notes ?? ''} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </>
          ) : (
            <>
              <Input label="Guest name *" value={form.guest_name ?? ''} onChange={(e) => setForm((f) => ({ ...f, guest_name: e.target.value }))} required />
              <ClaySelect
                label="Template"
                value={form.template ?? 'Day-before reminder'}
                options={REMINDER_TEMPLATES.map((t) => ({ value: t, label: t }))}
                onChange={(val) => setForm((f) => ({ ...f, template: val }))}
              />
              <ClaySelect
                label="Channel"
                value={form.channel ?? 'WhatsApp'}
                options={[
                  { value: 'WhatsApp', label: 'WhatsApp (manual copy / wa.me)' },
                  { value: 'SMS', label: 'SMS' },
                  { value: 'Email', label: 'Email' },
                ]}
                onChange={(val) => setForm((f) => ({ ...f, channel: val }))}
              />
              <Input label="Send date" type="date" value={form.send_at ?? ''} onChange={(e) => setForm((f) => ({ ...f, send_at: e.target.value }))} />
              <ClaySelect
                label="Status"
                value={form.status ?? 'Scheduled'}
                options={['Draft', 'Scheduled', 'Sent'].map((s) => ({ value: s, label: s }))}
                onChange={(val) => setForm((f) => ({ ...f, status: val }))}
              />
              <Input label="Notes" value={form.notes ?? ''} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </>
          )}
        </form>
      </Sheet>
    </div>
  );
}
