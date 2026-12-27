import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import DashboardLayout from '../../../components/DashboardLayout';
import { Card } from '../../../components/primitives/Card';
import { Button } from '../../../components/primitives/Button';
import { Input } from '../../../components/primitives/Input';
import { ClaySelect } from '../../../components/primitives/ClaySelect';
import { apiClient } from '../../../services/api';
import { useAuthStore } from '../../../store/authStore';

const PACKS = [
  { label: 'PKR 10,000', amountPkr: 10000 },
  { label: 'PKR 25,000', amountPkr: 25000 },
  { label: 'PKR 50,000', amountPkr: 50000 },
];

type Request = {
  id: string;
  amountPkr: number;
  pack: string;
  receiptFileName: string;
  status: 'PENDING_REVIEW' | 'CREDITED' | 'REJECTED';
  createdAt: string;
};

export default function SalonBillingPage() {
  const { user } = useAuthStore();
  const canManageBilling = user?.role === 'BUSINESS_OWNER' || user?.role === 'OWNER' || (user as any)?.isOwner === true;
  const [profile, setProfile] = useState<any>({});
  const [requests, setRequests] = useState<Request[]>([]);
  const [amountPkr, setAmountPkr] = useState(10000);
  const [receiptFileName, setReceiptFileName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [qr, setQr] = useState('');

  const collection = profile?.pabandiCollection ?? {};
  const collectionPayload = [collection.accountTitle, collection.raastId, collection.iban].filter(Boolean).join('\n');

  useEffect(() => {
    if (!canManageBilling) {
      setLoading(false);
      return;
    }
    let active = true;
    (async () => {
      try {
        const res = await apiClient.get('/salon/profile');
        if (!active) return;
        const data = res.data?.data?.profile ?? {};
        setProfile(data);
        setRequests(Array.isArray(data.billingRequests) ? data.billingRequests : []);
      } catch (err: any) {
        if (active) setMessage(err?.response?.data?.error ?? 'Could not load Pabandi billing.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [canManageBilling]);

  useEffect(() => {
    if (!collectionPayload) return;
    let active = true;
    QRCode.toDataURL(collectionPayload, { width: 260, margin: 1 })
      .then((url) => active && setQr(url))
      .catch(() => active && setQr(''));
    return () => {
      active = false;
    };
  }, [collectionPayload]);

  async function requestTopUp(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const res = await apiClient.post('/salon/billing/topup', { amountPkr, pack: `PKR ${amountPkr.toLocaleString('en-PK')}`, receiptFileName });
      const created = res.data?.data?.request;
      setRequests((prev) => (created ? [created, ...prev] : prev));
      setMessage('Top-up request saved. The billing team will review the receipt and credit prepaid balance.');
      setReceiptFileName('');
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not submit the top-up request.');
    } finally {
      setSaving(false);
    }
  }

  async function confirm(request: Request) {
    setSaving(true);
    setMessage('');
    try {
      const res = await apiClient.post(`/salon/billing/topup/${request.id}/confirm`, { note: 'Owner confirmed receipt' });
      const updated = res.data?.data?.request;
      setRequests((prev) => prev.map((item) => (item.id === request.id ? updated ?? { ...item, status: 'CREDITED' } : item)));
      setMessage('Receipt confirmed. Prepaid balance updated.');
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not confirm the receipt.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
        <div className="max-w-3xl mx-auto p-8 text-sm text-[var(--soft-stone)]">Loading Pabandi billing…</div>
      </DashboardLayout>
    );
  }

  if (!canManageBilling) {
    return (
      <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
        <div className="max-w-3xl mx-auto space-y-4">
          <h1 className="text-2xl font-bold text-[var(--warm-ink)]">Pabandi Billing</h1>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
            This page is managed by the business owner. Please ask the owner to update billing or confirm receipts.
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3 clay-heading pb-2">
          <div>
            <h1 className="text-2xl font-bold text-[var(--warm-ink)]">Pabandi Billing</h1>
            <p className="text-sm text-[var(--soft-stone)] mt-0.5">Service billing, top-up packs and receipt review. Separate from guest protected deposits.</p>
          </div>
          <Button variant="secondary" onClick={() => setMessage('Billing settings save with the salon setup form.')}>Refresh</Button>
        </div>

        {message ? <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">{message}</div> : null}

        <Card className="space-y-4">
          <h2 className="text-lg font-bold text-[var(--warm-ink)]">Current plan</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div><p className="text-xs text-[var(--soft-stone)]">Plan</p><p className="font-semibold">{profile.plan ?? '—'}</p></div>
            <div><p className="text-xs text-[var(--soft-stone)]">Billing status</p><p className="font-semibold">{profile.billingStatus ?? '—'}</p></div>
            <div><p className="text-xs text-[var(--soft-stone)]">Free pilot used</p><p className="font-semibold">{profile.pilotBookingsUsed ?? 0} / {profile.freePilotLimit ?? 3}</p></div>
            <div><p className="text-xs text-[var(--soft-stone)]">Prepaid credits</p><p className="font-semibold">PKR {Number(profile.prepaidCredits ?? 0).toLocaleString('en-PK')}</p></div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><p className="text-xs text-[var(--soft-stone)]">Per-booking fee</p><p className="font-semibold">PKR {Number(profile.perBookingFeePKR ?? 0).toLocaleString('en-PK')}</p></div>
            <div><p className="text-xs text-[var(--soft-stone)]">Monthly fee</p><p className="font-semibold">PKR {Number(profile.monthlyFeePKR ?? 0).toLocaleString('en-PK')}</p></div>
            <div><p className="text-xs text-[var(--soft-stone)]">Recovery fee</p><p className="font-semibold">{Number(profile.recoveryFeePercent ?? 0)}%</p></div>
            <div><p className="text-xs text-[var(--soft-stone)]">Pilot limit</p><p className="font-semibold">{profile.freePilotLimit ?? 3} bookings</p></div>
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-bold text-[var(--warm-ink)]">Top-up packs</h2>
          <p className="text-sm text-[var(--soft-stone)]">Pay Pabandi with the collection details below, then upload the receipt. The owner credits the prepaid balance after review.</p>
          <form onSubmit={requestTopUp} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <ClaySelect
                label="Pack"
                value={String(amountPkr)}
                options={PACKS.map((pack) => ({ value: String(pack.amountPkr), label: pack.label }))}
                onChange={(value) => setAmountPkr(Number(value))}
              />
              <Input label="Receipt file name" value={receiptFileName} onChange={(e) => setReceiptFileName(e.target.value)} placeholder="receipt.jpg" />
              <Button type="submit" disabled={saving || !receiptFileName}>{saving ? 'Submitting…' : 'Request top-up'}</Button>
            </div>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setReceiptFileName(e.target.files?.[0]?.name ?? '')}
              className="text-sm text-[var(--soft-stone)]"
            />
          </form>
          {qr ? <img src={qr} alt="Pabandi collection QR code" className="h-44 w-44 rounded-xl border border-slate-200" /> : <p className="text-sm text-amber-800">Add Pabandi collection Raast / IBAN / account title in Salon Setup first.</p>}
          <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
            <p className="font-semibold">Pabandi collection (never a guest deposit)</p>
            <p className="mt-1 whitespace-pre-line">{collectionPayload || 'Not configured'}</p>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold text-[var(--warm-ink)]">Receipt review</h2>
          {requests.length === 0 ? (
            <p className="text-sm text-[var(--soft-stone)]">No top-up requests yet.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {requests.map((request) => (
                <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold">PKR {request.amountPkr.toLocaleString('en-PK')} · {request.pack}</p>
                    <p className="text-xs text-[var(--soft-stone)]">{request.receiptFileName || 'No receipt name'} · {new Date(request.createdAt).toLocaleString()}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2 py-1 text-xs font-semibold ${request.status === 'CREDITED' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>{request.status}</span>
                    {request.status === 'PENDING_REVIEW' ? (
                      <Button size="sm" variant="secondary" onClick={() => confirm(request)} disabled={saving}>Confirm receipt</Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </DashboardLayout>
  );
}