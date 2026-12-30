import { useState } from 'react';
import { apiClient } from '../../services/api';
import { Button, ClaySelect, EmptyState, Input, Sheet } from '../primitives';

const BRIDAL_STAGES = ['Inquiry', 'Trial', 'Advance Deposit', 'Confirmed', 'Event Day', 'Completed'] as const;

const formatPkr = (n: number) => `PKR ${Number(n || 0).toLocaleString('en-PK')}`;

const waLink = (phone: string, text: string) => {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : '';
};

export default function SalonBridalWaitlistPage({
  mode,
  bridal,
  waitlist,
  appointments,
  services,
  stylists,
  onRefresh,
  onMessage,
}: {
  mode: 'bridal' | 'waitlist';
  bridal: any[];
  waitlist: any[];
  appointments: any[];
  services: any[];
  stylists: any[];
  onRefresh: () => void;
  onMessage: (msg: string) => void;
}) {
  const [bridalOpen, setBridalOpen] = useState(false);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [claimEntry, setClaimEntry] = useState<any | null>(null);
  const [claimAppointmentId, setClaimAppointmentId] = useState('');
  const [saving, setSaving] = useState(false);

  const [bridalForm, setBridalForm] = useState({
    guest_name: '',
    guest_phone: '',
    event_date: '',
    trial_date: '',
    package_items: '',
    total_pkr: '45000',
    advance_deposit: '15000',
    pipeline_stage: 'Inquiry',
    notes: '',
  });

  const [waitlistForm, setWaitlistForm] = useState({
    guest_name: '',
    guest_phone: '',
    desired_service: '',
    desired_stylist: '',
    preferred_window: '',
    last_minute: true,
    notes: '',
  });

  const openSlots = appointments.filter((a) => ['Cancelled', 'No-Show', 'Deposit Pending'].includes(String(a.status ?? '')));

  async function createBridal(e: React.FormEvent) {
    e.preventDefault();
    if (!bridalForm.guest_name.trim()) return;
    setSaving(true);
    try {
      const total = Number(bridalForm.total_pkr || 0);
      const adv = Number(bridalForm.advance_deposit || 0);
      await apiClient.post('/salon/crud/bridal', {
        ...bridalForm,
        total_pkr: total,
        advance_deposit: adv,
        balance: Math.max(0, total - adv),
      });
      setBridalOpen(false);
      onMessage('Bridal deal added to pipeline.');
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not add bridal deal.');
    } finally {
      setSaving(false);
    }
  }

  async function moveBridalStage(deal: any, stage: string) {
    try {
      await apiClient.post(`/salon/bridal/${encodeURIComponent(deal.id)}/action`, { action: 'move_stage', stage });
      onMessage(`Moved ${deal.data?.guest_name || 'deal'} to ${stage}.`);
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not move stage.');
    }
  }

  async function createWaitlist(e: React.FormEvent) {
    e.preventDefault();
    if (!waitlistForm.guest_name.trim()) return;
    setSaving(true);
    try {
      await apiClient.post('/salon/crud/waitlist', {
        ...waitlistForm,
        status: 'Waiting',
      });
      setWaitlistOpen(false);
      onMessage('Guest added to waitlist.');
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not add to waitlist.');
    } finally {
      setSaving(false);
    }
  }

  async function submitClaim() {
    if (!claimEntry || !claimAppointmentId) {
      onMessage('Select an open or cancelled appointment slot to claim.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.post(`/salon/waitlist/${encodeURIComponent(claimEntry.id)}/claim`, {
        appointmentId: claimAppointmentId,
      });
      setClaimEntry(null);
      setClaimAppointmentId('');
      onMessage('Slot recovered from waitlist and confirmed.');
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not claim slot.');
    } finally {
      setSaving(false);
    }
  }

  if (mode === 'bridal') {
    return (
      <div className="salon-team">
        <div className="salon-dashboard__head">
          <div>
            <p className="salon-eyebrow">Bridal &amp; Events</p>
            <h1 className="salon-display">Bridal Pipeline</h1>
            <p className="salon-subhead">
              Track inquiry, trial, advance deposit, confirmation, event day and completion with live stage persistence.
            </p>
          </div>
          <Button onClick={() => setBridalOpen(true)}>+ New bridal deal</Button>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {BRIDAL_STAGES.map((stage) => {
            const stageDeals = bridal.filter((d) => d.stage === stage);
            const stageIdx = BRIDAL_STAGES.indexOf(stage);
            const nextStage = stageIdx < BRIDAL_STAGES.length - 1 ? BRIDAL_STAGES[stageIdx + 1] : null;
            return (
              <section key={stage} className="salon-card flex flex-col gap-3">
                <div className="salon-card-heading">
                  <h2>{stage}</h2>
                  <span className="salon-pill salon-pill--neutral">{stageDeals.length}</span>
                </div>
                {stageDeals.length === 0 ? (
                  <p className="salon-muted text-xs">No deals in {stage.toLowerCase()}.</p>
                ) : (
                  <div className="space-y-2">
                    {stageDeals.map((deal) => (
                      <div key={deal.id} className="rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="salon-list-title">{deal.data?.guest_name || 'Bridal guest'}</p>
                            <p className="salon-muted text-xs">{deal.data?.package_items || 'Package TBD'}</p>
                          </div>
                          <span className="font-mono text-xs font-semibold">{formatPkr(deal.totalPkr)}</span>
                        </div>
                        <p className="text-xs text-[var(--pbn-text-muted)]">
                          Event: {deal.eventDate || 'TBD'} · Advance: {formatPkr(deal.advanceDeposit)} · Balance: {formatPkr(deal.balance)}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {nextStage ? (
                            <Button size="sm" variant="secondary" onClick={() => moveBridalStage(deal, nextStage)}>
                              Move to {nextStage}
                            </Button>
                          ) : null}
                          {deal.data?.guest_phone ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                const url = waLink(
                                  deal.data.guest_phone,
                                  `Hi ${deal.data.guest_name}, update on your bridal booking (${stage}). Event date: ${deal.eventDate || 'TBD'}.`,
                                );
                                if (url) window.open(url, '_blank', 'noopener,noreferrer');
                              }}
                            >
                              WhatsApp
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <Sheet
          isOpen={bridalOpen}
          onClose={() => setBridalOpen(false)}
          title="New bridal or event deal"
          description="Track trial date, event date, package items and advance protected deposit."
          footer={
            <>
              <Button variant="secondary" onClick={() => setBridalOpen(false)}>Cancel</Button>
              <Button type="submit" form="salon-bridal-form" disabled={saving}>{saving ? 'Saving…' : 'Create deal'}</Button>
            </>
          }
        >
          <form id="salon-bridal-form" onSubmit={createBridal} className="salon-form-grid">
            <Input label="Guest name *" value={bridalForm.guest_name} onChange={(e) => setBridalForm((f) => ({ ...f, guest_name: e.target.value }))} required />
            <Input label="WhatsApp phone" value={bridalForm.guest_phone} onChange={(e) => setBridalForm((f) => ({ ...f, guest_phone: e.target.value }))} placeholder="03001234567" />
            <Input label="Trial date" type="date" value={bridalForm.trial_date} onChange={(e) => setBridalForm((f) => ({ ...f, trial_date: e.target.value }))} />
            <Input label="Event date" type="date" value={bridalForm.event_date} onChange={(e) => setBridalForm((f) => ({ ...f, event_date: e.target.value }))} />
            <Input label="Package items" value={bridalForm.package_items} onChange={(e) => setBridalForm((f) => ({ ...f, package_items: e.target.value }))} placeholder="Signature Barat + Hair + Dupatta" />
            <Input label="Total PKR" type="number" value={bridalForm.total_pkr} onChange={(e) => setBridalForm((f) => ({ ...f, total_pkr: e.target.value }))} />
            <Input label="Advance deposit PKR" type="number" value={bridalForm.advance_deposit} onChange={(e) => setBridalForm((f) => ({ ...f, advance_deposit: e.target.value }))} />
            <ClaySelect
              label="Initial stage"
              value={bridalForm.pipeline_stage}
              options={BRIDAL_STAGES.map((s) => ({ value: s, label: s }))}
              onChange={(val) => setBridalForm((f) => ({ ...f, pipeline_stage: val }))}
            />
          </form>
        </Sheet>
      </div>
    );
  }

  return (
    <div className="salon-team">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Slot Recovery</p>
          <h1 className="salon-display">Waitlist</h1>
          <p className="salon-subhead">
            Offer cancelled slots to waiting guests via WhatsApp and track recovered PKR automatically.
          </p>
        </div>
        <Button onClick={() => setWaitlistOpen(true)}>+ Add to waitlist</Button>
      </div>

      {waitlist.length === 0 ? (
        <EmptyState
          icon="pending"
          title="Waitlist is empty"
          description="Add guests looking for an earlier or last-minute slot so cancelled chairs are filled fast."
          actionText="Add to waitlist"
          onAction={() => setWaitlistOpen(true)}
        />
      ) : (
        <div className="salon-list">
          {waitlist.map((entry) => {
            const d = entry.data ?? {};
            const msg = `Hi ${d.guest_name || 'guest'}, an opening just became available for ${d.desired_service || 'your service'} (${entry.preferredWindow || 'today'}). Reply YES to claim this slot!`;
            return (
              <div key={entry.id} className="salon-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="salon-list-title">{d.guest_name || 'Waitlist guest'}</span>
                    <span className={`salon-pill ${entry.status === 'Claimed' ? 'salon-pill--active' : 'salon-pill--neutral'}`}>{entry.status}</span>
                    {entry.lastMinute ? <span className="salon-pill salon-pill--neutral">Last-minute</span> : null}
                  </div>
                  <p className="salon-muted">
                    {d.desired_service || 'Any service'} · {d.desired_stylist || 'Any stylist'} · Window: {entry.preferredWindow || 'Flexible'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {entry.status !== 'Claimed' ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setClaimEntry(entry);
                        setClaimAppointmentId(openSlots[0]?.id ?? '');
                      }}
                    >
                      Claim slot
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const url = waLink(d.guest_phone ?? '', msg);
                      if (url) {
                        window.open(url, '_blank', 'noopener,noreferrer');
                      } else {
                        navigator.clipboard?.writeText(msg).then(
                          () => onMessage('Waitlist offer message copied.'),
                          () => onMessage('Add a WhatsApp phone to open wa.me directly.'),
                        );
                      }
                    }}
                  >
                    Offer on WhatsApp
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Sheet
        isOpen={waitlistOpen}
        onClose={() => setWaitlistOpen(false)}
        title="Add guest to waitlist"
        footer={
          <>
            <Button variant="secondary" onClick={() => setWaitlistOpen(false)}>Cancel</Button>
            <Button type="submit" form="salon-waitlist-form" disabled={saving}>{saving ? 'Saving…' : 'Add to waitlist'}</Button>
          </>
        }
      >
        <form id="salon-waitlist-form" onSubmit={createWaitlist} className="salon-form-grid">
          <Input label="Guest name *" value={waitlistForm.guest_name} onChange={(e) => setWaitlistForm((f) => ({ ...f, guest_name: e.target.value }))} required />
          <Input label="WhatsApp phone" value={waitlistForm.guest_phone} onChange={(e) => setWaitlistForm((f) => ({ ...f, guest_phone: e.target.value }))} placeholder="03001234567" />
          <Input
            label="Desired service"
            value={waitlistForm.desired_service}
            onChange={(e) => setWaitlistForm((f) => ({ ...f, desired_service: e.target.value }))}
            placeholder={services[0]?.data?.service_name || 'Party Makeup'}
          />
          <Input
            label="Desired stylist"
            value={waitlistForm.desired_stylist}
            onChange={(e) => setWaitlistForm((f) => ({ ...f, desired_stylist: e.target.value }))}
            placeholder={stylists[0]?.name || 'Any stylist'}
          />
          <Input label="Preferred window" value={waitlistForm.preferred_window} onChange={(e) => setWaitlistForm((f) => ({ ...f, preferred_window: e.target.value }))} placeholder="Weekdays 14:00–18:00" />
          <label className="salon-check">
            <input type="checkbox" checked={waitlistForm.last_minute} onChange={(e) => setWaitlistForm((f) => ({ ...f, last_minute: e.target.checked }))} />
            Last-minute opening ready
          </label>
        </form>
      </Sheet>

      <Sheet
        isOpen={Boolean(claimEntry)}
        onClose={() => setClaimEntry(null)}
        title="Claim released slot"
        description="Assign an open or cancelled appointment slot to this waitlist guest and record slot recovery."
        footer={
          <>
            <Button variant="secondary" onClick={() => setClaimEntry(null)}>Cancel</Button>
            <Button onClick={submitClaim} disabled={saving || !claimAppointmentId}>{saving ? 'Claiming…' : 'Confirm slot recovery'}</Button>
          </>
        }
      >
        {openSlots.length === 0 ? (
          <p className="salon-muted text-sm">No cancelled or pending appointment slots available to claim right now.</p>
        ) : (
          <div className="space-y-3">
            <label className="block text-sm font-medium">
              Select slot
              <select
                className="salon-select mt-1 w-full"
                value={claimAppointmentId}
                onChange={(e) => setClaimAppointmentId(e.target.value)}
              >
                {openSlots.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.dateKey} {a.start_time} · {a.data?.service || 'Service'} ({a.status})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </Sheet>
    </div>
  );
}
