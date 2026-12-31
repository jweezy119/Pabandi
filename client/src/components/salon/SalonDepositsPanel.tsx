import { useState } from 'react';
import { apiClient } from '../../services/api';
import { Button, EmptyState, Input, Sheet } from '../primitives';
import { formatSalonMoney, type SalonCurrency } from '../../utils/salonCurrency';
import { appendWaAttribution, buildWaMeUrl, buildWaShareUrl, interpolateWaTemplate } from '../../lib/whatsapp';

export default function SalonDepositsPanel({
  appointments,
  currency = 'PKR',
  onRefresh,
  onMessage,
  onOpenAppointment,
}: {
  appointments: any[];
  currency?: SalonCurrency;
  onRefresh: () => void;
  onMessage: (msg: string) => void;
  onOpenAppointment: (appt: any) => void;
}) {
  const isUS = currency === 'USD';
  const formatAmount = (value: number) => formatSalonMoney(value, currency);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('Receipt reference could not be matched. Please re-upload.');

  const pending = appointments.filter((a) => {
    const raw = String(a.data?.deposit_status ?? a.depositStatus ?? '');
    if (['Cancelled', 'No-Show', 'Completed'].includes(String(a.status ?? ''))) return false;
    return ['DEPOSIT_PENDING', 'Pending', 'Deposit pending', 'NEEDS_RETRY'].includes(raw) && !a.data?.deposit_paid;
  });

  const confirmed = appointments.filter((a) => a.depositStatus === 'Paid' || a.data?.deposit_paid === true);
  const cashOnly = appointments.filter((a) => a.depositStatus === 'Cash at Salon' || a.data?.payment_mode === 'Cash at Salon');

  async function confirmDeposit(appt: any) {
    setBusyId(appt.id);
    try {
      const res = await apiClient.post(`/salon/appointments/${encodeURIComponent(appt.id)}/action`, {
        action: 'confirm_deposit',
        source: appt.paymentMode === 'Cash at Salon' ? 'cash' : 'merchant_transfer',
      });
      onMessage(res.data?.idempotent ? 'Deposit was already confirmed.' : 'Protected deposit confirmed and slot locked.');
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not confirm deposit.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitReject() {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await apiClient.post(`/salon/appointments/${encodeURIComponent(rejectTarget.id)}/action`, {
        action: 'reject_deposit',
        reason: rejectReason.trim() || 'Receipt needs retry.',
      });
      setRejectTarget(null);
      onMessage('Deposit marked as Needs Retry. Share the booking link so the guest can re-submit.');
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not update deposit status.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="salon-team">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Protected Deposits</p>
          <h1 className="salon-display">Deposit Review Queue</h1>
          <p className="salon-subhead">
            {isUS
              ? 'Square card & Apple Pay deposits settle automatically via webhook. Manual confirmation is available as fallback.'
              : 'Verify direct-to-merchant Raast, IBAN, JazzCash or EasyPaisa receipts to lock slots. Pabandi never holds or fronts PKR.'}
          </p>
        </div>
        <div className="salon-dashboard__actions">
          <span className="salon-pill salon-pill--neutral">{pending.length} pending</span>
          <span className="salon-pill salon-pill--active">{confirmed.length} confirmed</span>
          <span className="salon-pill salon-pill--neutral">{cashOnly.length} cash at salon</span>
        </div>
      </div>

      {pending.length === 0 ? (
        <EmptyState
          icon="verified"
          title="No pending deposits"
          description="All submitted protected deposits are verified. New Raast/JazzCash/EasyPaisa receipts appear here for 1-tap confirmation."
        />
      ) : (
        <div className="salon-list">
          {pending.map((appt) => {
            const d = appt.data ?? {};
            const isRetry = String(d.deposit_status ?? '') === 'NEEDS_RETRY';
            return (
              <div key={appt.id} className="salon-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="salon-list-title underline-offset-2 hover:underline" onClick={() => onOpenAppointment(appt)}>
                      {d.guest_name || 'Guest'} · {d.service || 'Service'}
                    </button>
                    <span className="salon-pill salon-pill--neutral">{appt.paymentMode || 'Raast'}</span>
                    {isRetry ? <span className="salon-pill salon-pill--status border-rose-200 bg-rose-50 text-rose-800">Needs retry</span> : null}
                  </div>
                  <p className="salon-muted">
                    {appt.dateKey} · {appt.start_time || '—'}–{appt.end_time || '—'} · Expected: <strong>{formatAmount(appt.depositAmount)}</strong>
                  </p>
                  <p className="text-xs font-mono text-[var(--pbn-text-muted)]">
                    Ref: {d.receipt_ref || appt.refCode || 'Awaiting receipt'}
                    {d.receipt_file_name ? ` · File: ${d.receipt_file_name}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(() => {
                    const link = appendWaAttribution(`${window.location.origin}/b/${appt.id}`);
                    const reminderMsg = interpolateWaTemplate(
                      'Hi {guestName}, your {depositAmount} Protected Deposit for {service} on {dateTime} is still pending. Complete it here: {magicLink} (Ref {refCode}).',
                      {
                        guestName: d.guest_name || 'Guest',
                        service: d.service || 'Service',
                        dateTime: `${appt.dateKey || ''} ${appt.start_time || ''}`.trim() || 'TBD',
                        depositAmount: formatAmount(appt.depositAmount),
                        refCode: d.receipt_ref || appt.refCode || '—',
                        magicLink: link,
                      },
                    );
                    const href = buildWaMeUrl(d.guest_phone, reminderMsg, isUS ? 'US' : 'PK') || buildWaShareUrl(reminderMsg);
                    return (
                      <>
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            apiClient
                              .post('/workspace/salon_beauty/whatsapp/track', {
                                appointmentId: appt.id,
                                templateKey: 'deposit_reminder',
                                shareMethod: d.guest_phone ? 'wa_link' : 'wa_share',
                              })
                              .catch(() => {});
                          }}
                          className="inline-flex min-h-[36px] items-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          Ask on WhatsApp
                        </a>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            navigator.clipboard?.writeText(reminderMsg).catch(() => {});
                            onMessage('Deposit reminder copied.');
                          }}
                        >
                          Copy text
                        </Button>
                      </>
                    );
                  })()}
                  <Button size="sm" disabled={busyId === appt.id} onClick={() => confirmDeposit(appt)}>
                    {busyId === appt.id ? 'Confirming…' : 'Confirm deposit received'}
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busyId === appt.id} onClick={() => setRejectTarget(appt)}>
                    Reject / Retry
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Sheet
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Mark deposit as Needs Retry"
        description="The guest can re-submit their transfer reference on the booking link."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={submitReject} disabled={Boolean(busyId)}>Mark needs retry</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Reason shown to staff" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
        </div>
      </Sheet>
    </div>
  );
}
