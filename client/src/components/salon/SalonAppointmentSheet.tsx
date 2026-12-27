import { useState } from 'react';
import { Button, Sheet } from '../primitives';

type Appointment = any;

const formatPkr = (value: number) => `PKR ${Number(value || 0).toLocaleString('en-PK')}`;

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
  onMessage,
  salonName = '',
}: {
  appointment: Appointment | null;
  onClose: () => void;
  onAction: (action: string, appointment: Appointment) => void;
  onMessage: (message: string) => void;
  salonName?: string;
}) {
  if (!appointment) return null;
  const [waPreview, setWaPreview] = useState(false);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const data = appointment.data ?? {};
  const waUrl = buildWaMeUrl(data.guest_phone ?? '', `Booking link: ${publicMagicUrl(appointment.id)}`);
  const canConfirm = appointment.status === 'Deposit Pending';
  const canArrive = appointment.status === 'Confirmed';
  const canComplete = appointment.status === 'Checked In' || appointment.status === 'In Chair';

  return (
    <Sheet
      isOpen={Boolean(appointment)}
      onClose={onClose}
      title="Appointment details"
      description={`${data.guest_name || 'Guest'} · ${data.service || 'Service'} · ${appointment.start_time || '—'}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button
            variant="secondary"
            onClick={() => setWaPreview(true)}
          >
            WhatsApp
          </Button>
          {canConfirm ? <Button onClick={() => onAction('confirm_deposit', appointment)}>Confirm deposit</Button> : null}
          {canArrive ? <Button onClick={() => onAction('mark_arrived', appointment)}>Mark arrived</Button> : null}
          {canComplete ? <Button onClick={() => onAction('complete', appointment)}>Complete &amp; cash</Button> : null}
          {appointment.status !== 'Cancelled' && appointment.status !== 'No-Show' ? (
            <Button variant="danger" onClick={() => setCancelConfirm(true)}>Cancel &amp; recover slot</Button>
          ) : null}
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
            <p className="mt-1 text-sm font-semibold">{appointment.depositStatus} · {formatPkr(appointment.depositAmount)}</p>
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

        <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4">
          <p className="salon-eyebrow">Protected deposit</p>
          <p className="mt-1 text-sm">
            {appointment.depositStatus} · {formatPkr(appointment.depositAmount)} · {appointment.paymentMode}
          </p>
          <p className="mt-1 text-xs text-[var(--pbn-text-muted)]">
            Pabandi never holds or fronts PKR. The guest pays the merchant directly.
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

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => navigator.clipboard.writeText(publicMagicUrl(appointment.id)).then(() => onMessage('Magic link copied.')).catch(() => onMessage('Copy failed. Select the link manually.'))}>
            Copy magic link
          </Button>
          <Button variant="secondary" onClick={() => onMessage(`Ref code: ${appointment.refCode || '—'}`)}>Copy ref code</Button>
        </div>
      </div>

      <Sheet
        isOpen={waPreview}
        onClose={() => setWaPreview(false)}
        title="WhatsApp message"
        description="Preview before sending"
      >
        <div className="space-y-3">
          <p className="salon-eyebrow">Message preview</p>
          <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4 text-sm">
            <p>Hi {data.guest_name || 'guest'}, your {data.service || 'service'} at {salonName || 'your salon'} on {appointment.dateKey || appointment.start_at || 'your appointment'} at {appointment.start_time || 'a time to confirm'}. Deposit PKR {Number(appointment.depositAmount || 0).toLocaleString('en-PK')} ref {appointment.refCode || '—'}.</p>
            <p>Protected deposit: {formatPkr(appointment.depositAmount)} · Ref {appointment.refCode || '—'}</p>
            <p className="font-mono text-xs">{publicMagicUrl(appointment.id)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => {
              if (waUrl) window.open(waUrl, '_blank', 'noopener,noreferrer');
              else onMessage('This guest has no WhatsApp phone yet.');
              setWaPreview(false);
            }}>
              Send on WhatsApp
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
            <Button variant="danger" onClick={() => {
              setCancelConfirm(false);
              onAction('cancel', appointment);
            }}>
              Cancel &amp; release slot
            </Button>
            <Button variant="secondary" onClick={() => setCancelConfirm(false)}>Keep slot</Button>
          </div>
        </div>
      </Sheet>
    </Sheet>
  );
}