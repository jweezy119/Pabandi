import { useEffect, useState } from 'react';
import { apiClient } from '../../services/api';
import { Button, Input, Sheet } from '../primitives';
import { formatSalonMoney, type SalonCurrency } from '../../utils/salonCurrency';

type Appointment = any;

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

const buildWaMeUrl = (phone: string, message: string) => {
  const number = String(phone ?? '').replace(/\D/g, '');
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : '';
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
}: {
  appointment: Appointment | null;
  onClose: () => void;
  onAction: (action: string, appointment: Appointment) => void;
  onRescheduled?: () => void;
  onMessage: (message: string) => void;
  salonName?: string;
  currency?: SalonCurrency;
}) {
  const isUS = currency === 'USD';
  const formatAmount = (value: number) => formatSalonMoney(value, currency);
  const [waPreview, setWaPreview] = useState(false);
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
  const waMsg = isUS
    ? `Hi ${data.guest_name || 'guest'}, your ${data.service || 'service'} at ${salonName || 'our salon'} is on ${appointment.dateKey || appointment.start_at || 'TBD'} at ${appointment.start_time || 'TBD'}. Protected deposit ${formatAmount(appointment.depositAmount)} (Ref ${appointment.refCode || '—'}). Pay & confirm: ${publicMagicUrl(appointment.id)}`
    : `Hi ${data.guest_name || 'guest'}, your ${data.service || 'service'} at ${salonName || 'your salon'} on ${appointment.dateKey || appointment.start_at || 'your appointment'} at ${appointment.start_time || 'a time to confirm'}. Deposit PKR ${Number(appointment.depositAmount || 0).toLocaleString('en-PK')} ref ${appointment.refCode || '—'}. ${publicMagicUrl(appointment.id)}`;
  const smsUrl = data.guest_phone
    ? `sms:${String(data.guest_phone).replace(/[^\d+]/g, '')}?body=${encodeURIComponent(waMsg)}`
    : '';
  const waUrl = buildWaMeUrl(data.guest_phone ?? '', waMsg);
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

        <div className="flex flex-wrap gap-2">
          {isOpen ? (
            <Button variant="secondary" onClick={() => setRescheduleOpen((v) => !v)}>
              Reschedule
            </Button>
          ) : null}
          {isUS ? (
            <Button
              variant="secondary"
              onClick={() => {
                if (smsUrl) window.open(smsUrl, '_blank', 'noopener,noreferrer');
                else {
                  navigator.clipboard?.writeText(publicMagicUrl(appointment.id)).catch(() => {});
                  onMessage('SMS not configured — booking link copied so you can text it manually.');
                }
              }}
            >
              Send SMS link
            </Button>
          ) : null}
          <Button
            variant="secondary"
            onClick={() =>
              navigator.clipboard
                .writeText(publicMagicUrl(appointment.id))
                .then(() => onMessage('Magic link copied.'))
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

      <Sheet isOpen={waPreview} onClose={() => setWaPreview(false)} title="WhatsApp message" description="Preview before sending">
        <div className="space-y-3">
          <p className="salon-eyebrow">Message preview</p>
          <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4 text-sm space-y-1">
            <p>{waMsg}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (waUrl) window.open(waUrl, '_blank', 'noopener,noreferrer');
                else onMessage('This guest has no WhatsApp phone yet.');
                setWaPreview(false);
              }}
            >
              Send on WhatsApp
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                navigator.clipboard?.writeText(waMsg).then(
                  () => onMessage('WhatsApp message copied.'),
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
