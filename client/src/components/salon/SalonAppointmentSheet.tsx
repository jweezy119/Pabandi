import { useEffect, useState } from 'react';
import { apiClient } from '../../services/api';
import { Button, Input, Sheet } from '../primitives';
import { formatSalonMoney, type SalonCurrency } from '../../utils/salonCurrency';
import {
  appendWaAttribution,
  buildWaMeUrl,
  buildWaShareUrl,
  interpolateWaTemplate,
  shareViaWhatsAppOrWebShare,
} from '../../lib/whatsapp';

type Appointment = any;
type WaPresetKey =
  | 'booking_confirmation'
  | 'deposit_reminder'
  | 'day_before'
  | 'waitlist_opening'
  | 'post_visit_review'
  | 'receipt_summary';

const WA_PRESET_LABELS: Record<WaPresetKey, string> = {
  booking_confirmation: 'Booking confirmation + Deposit link',
  deposit_reminder: 'Deposit reminder',
  day_before: 'Day-before reminder',
  waitlist_opening: 'Waitlist slot opening',
  post_visit_review: 'Post-visit review + rebook',
  receipt_summary: 'Receipt / confirmation summary',
};

const statusClass = (status: string) => {
  if (['Completed', 'Confirmed', 'Paid', 'Confirmed Deposit'].includes(status)) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
  if (['Cancelled', 'No-Show'].includes(status)) return 'border-rose-200 bg-rose-50 text-rose-800';
  if (['Deposit Pending', 'Pending', 'Checked In', 'In Chair', 'Trial', 'Advance Deposit', 'Event Day'].includes(status)) {
    return 'border-amber-200 bg-amber-50 text-amber-900';
  }
  return 'border-slate-200 bg-slate-50 text-slate-700';
};

const publicMagicUrl = (id: string) => `${window.location.origin}/b/${id}`;

export default function SalonAppointmentSheet({
  appointment,
  onClose,
  onAction,
  onRescheduled,
  onMessage,
  salonName = '',
  currency = 'PKR',
  smsConfigured = false,
}: {
  appointment: Appointment | null;
  onClose: () => void;
  onAction: (action: string, appointment: Appointment) => void;
  onRescheduled?: () => void;
  onMessage: (message: string) => void;
  salonName?: string;
  currency?: SalonCurrency;
  smsConfigured?: boolean;
}) {
  const isUS = currency === 'USD';
  const defaultCountry = isUS ? 'US' : 'PK';
  const formatAmount = (value: number) => formatSalonMoney(value, currency);
  const [waPreview, setWaPreview] = useState(false);
  const [waTemplateKey, setWaTemplateKey] = useState<WaPresetKey>('booking_confirmation');
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleError, setRescheduleError] = useState('');
  const [rescheduling, setRescheduling] = useState(false);
  const [rescheduleForm, setRescheduleForm] = useState({
    start_at: '',
    start_time: '',
    end_time: '',
    stylist: '',
    chair: '',
  });

  useEffect(() => {
    if (!appointment) return;
    setRescheduleOpen(false);
    setRescheduleError('');
    setRescheduleForm({
      start_at: appointment.dateKey || appointment.start_at || '',
      start_time: appointment.start_time || '10:00',
      end_time: appointment.end_time || '11:00',
      stylist: appointment.data?.stylist || '',
      chair: appointment.data?.chair || '',
    });
  }, [appointment]);

  if (!appointment) return null;
  const data = appointment.data ?? {};
  const magicLink = appendWaAttribution(publicMagicUrl(appointment.id));
  const dateTimeLabel = `${appointment.dateKey || appointment.start_at || 'TBD'} at ${appointment.start_time || 'TBD'}`;
  const amountText = formatAmount(appointment.depositAmount);
  const templateBodies: Record<WaPresetKey, string> = {
    booking_confirmation: isUS
      ? 'Hi {guestName}, your {service} at {salonName} is on {dateTime}. Protected Deposit: {depositAmount} (Ref {refCode}). Confirm here: {magicLink}'
      : 'Hi {guestName}, your {service} at {salonName} on {dateTime}. Deposit {depositAmount} ref {refCode}. {magicLink}',
    deposit_reminder:
      'Hi {guestName}, friendly reminder: your {depositAmount} Protected Deposit for {service} on {dateTime} is still pending. Complete it here: {magicLink} (Ref {refCode}).',
    day_before:
      'Hi {guestName}, looking forward to seeing you tomorrow for {service} with {stylist} at {salonName} ({dateTime}). Ref {refCode}.',
    waitlist_opening:
      'Hi {guestName}, a slot just opened for {service} at {salonName} on {dateTime}. Claim it here: {magicLink} (Ref {refCode}).',
    post_visit_review:
      'Hi {guestName}, thank you for visiting {salonName} for {service}! We would love your feedback or next booking here: {magicLink}',
    receipt_summary:
      'Hi {guestName}, thank you! Your {service} at {salonName} on {dateTime} is confirmed (Protected Deposit {depositAmount}, Ref {refCode}). Summary: {magicLink}',
  };
  const waMsg = interpolateWaTemplate(templateBodies[waTemplateKey], {
    guestName: data.guest_name || 'Guest',
    salonName: salonName || 'our salon',
    service: data.service || 'service',
    stylist: data.stylist || 'our team',
    dateTime: dateTimeLabel,
    depositAmount: amountText,
    currency,
    refCode: appointment.refCode || '—',
    magicLink,
  });
  const waDirectUrl = buildWaMeUrl(data.guest_phone ?? '', waMsg, defaultCountry);
  const waUrl = waDirectUrl || buildWaShareUrl(waMsg);

  function trackWaClick(shareMethod: 'wa_link' | 'wa_share' | 'copy' | 'web_share') {
    apiClient
      .post('/workspace/salon_beauty/whatsapp/track', {
        appointmentId: appointment.id,
        templateKey: waTemplateKey,
        shareMethod,
      })
      .catch(() => {});
  }
  const canConfirm = appointment.status === 'Deposit Pending';
  const canArrive = appointment.status === 'Confirmed';
  const canInChair = appointment.status === 'Checked In';
  const canComplete = appointment.status === 'Checked In' || appointment.status === 'In Chair';
  const isOpen = appointment.status !== 'Cancelled' && appointment.status !== 'No-Show' && appointment.status !== 'Completed';
  const auditLog = Array.isArray(data.audit_log) ? data.audit_log : [];

  async function saveReschedule(e: React.FormEvent) {
    e.preventDefault();
    setRescheduling(true);
    setRescheduleError('');
    try {
      await apiClient.put(`/salon/appointments/${encodeURIComponent(appointment.id)}`, rescheduleForm);
      setRescheduleOpen(false);
      onMessage('Appointment rescheduled.');
      await onRescheduled?.();
      onClose();
    } catch (err: any) {
      setRescheduleError(err?.response?.data?.error ?? 'Could not reschedule this appointment.');
    } finally {
      setRescheduling(false);
    }
  }

  return (
    <Sheet
      isOpen={Boolean(appointment)}
      onClose={onClose}
      title="Appointment details"
      description={`${data.guest_name || 'Guest'} · ${data.service || 'Service'} · ${appointment.start_time || '—'}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button variant="secondary" onClick={() => setWaPreview(true)}>WhatsApp</Button>
          {canConfirm ? <Button onClick={() => onAction('confirm_deposit', appointment)}>Confirm deposit</Button> : null}
          {canArrive ? <Button onClick={() => onAction('mark_arrived', appointment)}>Mark arrived</Button> : null}
          {canInChair ? <Button onClick={() => onAction('in_chair', appointment)}>In chair</Button> : null}
          {canComplete ? <Button onClick={() => onAction('complete', appointment)}>Complete &amp; cash</Button> : null}
          {isOpen ? <Button variant="danger" onClick={() => setCancelConfirm(true)}>Cancel &amp; recover slot</Button> : null}
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="salon-eyebrow">Guest</p>
            <p className="mt-1 text-sm font-semibold">{data.guest_name || '—'}</p>
          </div>
          <div>
            <p className="salon-eyebrow">WhatsApp</p>
            <p className="mt-1 text-sm font-semibold">{data.guest_phone || '—'}</p>
          </div>
          <div>
            <p className="salon-eyebrow">Service</p>
            <p className="mt-1 text-sm font-semibold">{data.service || '—'}</p>
          </div>
          <div>
            <p className="salon-eyebrow">Stylist / chair</p>
            <p className="mt-1 text-sm font-semibold">{data.stylist || 'TBD'} · {data.chair || 'TBD'}</p>
          </div>
          <div>
            <p className="salon-eyebrow">When</p>
            <p className="mt-1 text-sm font-semibold">{appointment.dateKey || '—'} · {appointment.start_time || '—'}–{appointment.end_time || '—'}</p>
          </div>
          <div>
            <p className="salon-eyebrow">Status</p>
            <p className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass(appointment.status)}`}>{appointment.status}</p>
          </div>
          <div>
            <p className="salon-eyebrow">Protected deposit</p>
            <p className="mt-1 text-sm font-semibold">{appointment.depositStatus} · {formatAmount(appointment.depositAmount)}</p>
          </div>
          <div>
            <p className="salon-eyebrow">Payment mode</p>
            <p className="mt-1 text-sm font-semibold">{appointment.paymentMode || '—'}</p>
          </div>
          <div>
            <p className="salon-eyebrow">Ref code</p>
            <p className="mt-1 font-mono text-sm font-semibold">{appointment.refCode || '—'}</p>
          </div>
        </div>

        {rescheduleOpen ? (
          <form onSubmit={saveReschedule} className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4 space-y-3">
            <p className="salon-eyebrow">Reschedule / move slot</p>
            {rescheduleError ? <div className="salon-error">{rescheduleError}</div> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Date" type="date" value={rescheduleForm.start_at} onChange={(e) => setRescheduleForm((f) => ({ ...f, start_at: e.target.value }))} required />
              <Input label="Start time" type="time" value={rescheduleForm.start_time} onChange={(e) => setRescheduleForm((f) => ({ ...f, start_time: e.target.value }))} required />
              <Input label="End time" type="time" value={rescheduleForm.end_time} onChange={(e) => setRescheduleForm((f) => ({ ...f, end_time: e.target.value }))} required />
              <Input label="Stylist" value={rescheduleForm.stylist} onChange={(e) => setRescheduleForm((f) => ({ ...f, stylist: e.target.value }))} />
              <Input label="Chair / room" value={rescheduleForm.chair} onChange={(e) => setRescheduleForm((f) => ({ ...f, chair: e.target.value }))} />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={rescheduling}>{rescheduling ? 'Checking…' : 'Save new time'}</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setRescheduleOpen(false)}>Cancel</Button>
            </div>
          </form>
        ) : null}

        <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4">
          <p className="salon-eyebrow">Protected deposit</p>
          <p className="mt-1 text-sm">
            {appointment.depositStatus} · {formatAmount(appointment.depositAmount)} · {appointment.paymentMode}
          </p>
          {data.square_payment_id ? (
            <p className="mt-1 font-mono text-xs text-emerald-700">
              Square Payment: {data.square_payment_id}
              {data.square_receipt_url ? (
                <> · <a href={data.square_receipt_url} target="_blank" rel="noreferrer" className="underline">Receipt</a></>
              ) : null}
            </p>
          ) : null}
          <p className="mt-1 text-xs text-[var(--pbn-text-muted)]">
            {isUS
              ? 'Square card & Apple Pay payments confirm automatically via webhook. Cash at Salon collects at the counter.'
              : 'Pabandi never holds or fronts PKR. The guest pays the merchant directly.'}
          </p>
        </div>

        {data.notes || data.allergies || data.color_formula ? (
          <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4">
            <p className="salon-eyebrow">More details</p>
            <div className="mt-2 space-y-1 text-sm">
              {data.color_formula ? <p><span className="text-[var(--pbn-text-muted)]">Color formula:</span> {data.color_formula}</p> : null}
              {data.allergies ? <p><span className="text-[var(--pbn-text-muted)]">Allergies:</span> {data.allergies}</p> : null}
              {data.notes ? <p><span className="text-[var(--pbn-text-muted)]">Notes:</span> {data.notes}</p> : null}
            </div>
          </div>
        ) : null}

        {auditLog.length > 0 ? (
          <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4">
            <p className="salon-eyebrow">Audit trail</p>
            <ul className="mt-2 space-y-1 text-xs text-[var(--pbn-text-muted)]">
              {auditLog.slice(-6).reverse().map((ev: any, idx: number) => (
                <li key={idx}>
                  <strong className="text-[var(--pbn-text)]">{ev.action}</strong> · {String(ev.at ?? '').slice(0, 16).replace('T', ' ')}
                  {ev.to ? ` (${ev.to})` : ''}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {!smsConfigured ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>SMS not enabled — Copy link / Open WhatsApp</span>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => setWaPreview(true)}>Open chat</Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  navigator.clipboard?.writeText(magicLink).catch(() => {});
                  trackWaClick('copy');
                  onMessage('Magic link copied.');
                }}
              >
                Copy link
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {isOpen ? (
            <Button variant="secondary" onClick={() => setRescheduleOpen((v) => !v)}>
              Reschedule
            </Button>
          ) : null}
          {appointment.status === 'Completed' ? (
            <Button
              variant="secondary"
              onClick={() => {
                setWaTemplateKey('post_visit_review');
                setWaPreview(true);
              }}
            >
              Send review / rebook on WhatsApp
            </Button>
          ) : null}
          <Button
            variant="secondary"
            onClick={() =>
              navigator.clipboard
                .writeText(magicLink)
                .then(() => {
                  trackWaClick('copy');
                  onMessage('Magic link copied.');
                })
                .catch(() => onMessage('Copy failed. Select the link manually.'))
            }
          >
            Copy magic link
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              navigator.clipboard
                .writeText(String(appointment.refCode || ''))
                .then(() => onMessage(`Ref code copied: ${appointment.refCode || '—'}`))
                .catch(() => onMessage(`Ref code: ${appointment.refCode || '—'}`))
            }
          >
            Copy ref code
          </Button>
          {isOpen ? (
            <Button variant="ghost" onClick={() => onAction('no_show', appointment)}>
              Mark no-show
            </Button>
          ) : null}
        </div>
      </div>

      <Sheet isOpen={waPreview} onClose={() => setWaPreview(false)} title="WhatsApp message" description="Level 0 click-to-chat — choose a template and preview before opening WhatsApp">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(WA_PRESET_LABELS) as WaPresetKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setWaTemplateKey(key)}
                className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold ${
                  waTemplateKey === key
                    ? 'border-[var(--salon-teal,#0f766e)] bg-[var(--salon-teal,#0f766e)] text-white'
                    : 'border-[var(--pbn-border)] text-[var(--pbn-text)]'
                }`}
              >
                {WA_PRESET_LABELS[key]}
              </button>
            ))}
          </div>
          <p className="salon-eyebrow">Message preview</p>
          <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4 text-sm space-y-1">
            <p>{waMsg}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackWaClick(waDirectUrl ? 'wa_link' : 'wa_share');
                setWaPreview(false);
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Send on WhatsApp
            </a>
            <Button
              variant="secondary"
              onClick={async () => {
                const res = await shareViaWhatsAppOrWebShare({
                  title: `${data.service || 'Appointment'} · ${salonName || 'Pabandi'}`,
                  text: waMsg,
                  phone: data.guest_phone,
                  url: magicLink,
                  defaultCountry,
                  preferWebShare: true,
                });
                trackWaClick(res.method);
                setWaPreview(false);
              }}
            >
              Share
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                navigator.clipboard?.writeText(waMsg).then(
                  () => {
                    trackWaClick('copy');
                    onMessage('WhatsApp message copied.');
                  },
                  () => onMessage('Copy failed.'),
                );
                setWaPreview(false);
              }}
            >
              Copy text
            </Button>
            <Button variant="secondary" onClick={() => setWaPreview(false)}>Close</Button>
          </div>
        </div>
      </Sheet>

      <Sheet
        isOpen={cancelConfirm}
        onClose={() => setCancelConfirm(false)}
        title="Cancel and recover slot"
        description="This releases the booking and offers the slot to the first waiting guest."
      >
        <div className="space-y-3">
          <p className="text-sm">The guest keeps their booking record, and the salon can send a recovery message to the waitlist.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              onClick={() => {
                setCancelConfirm(false);
                onAction('cancel', appointment);
              }}
            >
              Cancel &amp; release slot
            </Button>
            <Button variant="secondary" onClick={() => setCancelConfirm(false)}>Keep slot</Button>
          </div>
        </div>
      </Sheet>
    </Sheet>
  );
}
