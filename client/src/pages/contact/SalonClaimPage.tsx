import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, Smartphone } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { authService } from '../../services/api';

export default function SalonClaimPage() {
  const { token = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const setAuth = useAuthStore((state) => state.setAuth);
  const businessId = searchParams.get('biz') ?? '';
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function redeem() {
      if (!token || !businessId) {
        setStatus('error');
        setError('This claim link is incomplete. Ask the salon owner to send a fresh link.');
        return;
      }
      try {
        const response = await authService.redeemOwnerClaim(token, businessId);
        const data = response.data?.data;
        if (!data?.user || !data?.token) throw new Error('This claim link is not valid.');
        setAuth(data.user, data.token, data.refreshToken);
        navigate('/contact/salon', { replace: true });
      } catch (err: any) {
        if (!active) return;
        setStatus('error');
        setError(err?.response?.data?.error ?? 'This claim link has expired or already been used. Ask the owner to send a new one.');
      }
    }
    void redeem();
    return () => {
      active = false;
    };
  }, [token, businessId, navigate, setAuth]);

  async function submitPhonePin(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await authService.redeemOwnerPhonePin(businessId, phone, pin);
      const data = response.data?.data;
      if (!data?.user || !data?.token) throw new Error('Phone/PIN did not match an active claim.');
      setAuth(data.user, data.token, data.refreshToken);
      navigate('/contact/salon', { replace: true });
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Phone/PIN did not match. Check the number and PIN with the salon owner.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0a1118] px-4 py-12 text-[#e8eef4]">
      <div className="mx-auto w-full max-w-[420px] space-y-5">
        <div className="flex items-center gap-2 text-sm text-[#8a9aa8]">
          <button type="button" onClick={() => navigate('/login')} className="inline-flex items-center gap-1 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#101a24] p-6 shadow-2xl">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold">Owner claim</h1>
          <p className="mt-2 text-sm text-[#8a9aa8]">
            This one-time link signs you in as the owner for 20 minutes. It cannot be used twice.
          </p>

          {status === 'loading' ? (
            <div className="mt-6 animate-pulse rounded-xl bg-white/5 p-4 text-sm text-white/60">Checking your claim link…</div>
          ) : null}

          {status === 'error' ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div>

              <form onSubmit={submitPhonePin} className="space-y-3">
                <label className="block text-xs font-medium text-[#8a9aa8]">Business ID</label>
                <input
                  value={businessId}
                  placeholder="Pasted from the claim link"
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
                  readOnly={Boolean(businessId)}
                />
                <label className="block text-xs font-medium text-[#8a9aa8]">Phone number</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0300-1234567"
                  inputMode="tel"
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
                />
                <label className="block text-xs font-medium text-[#8a9aa8]">PIN from the owner’s message</label>
                <input
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="6-digit PIN"
                  inputMode="numeric"
                  maxLength={8}
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || !businessId || !phone || !pin}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-black disabled:opacity-50"
                >
                  <Smartphone className="h-4 w-4" />
                  {busy ? 'Checking…' : 'Sign in with phone + PIN'}
                </button>
              </form>

              <button type="button" onClick={() => navigate(`/contact/salon/login${businessId ? `?biz=${encodeURIComponent(businessId)}` : ''}`)} className="w-full text-center text-xs text-emerald-300 hover:underline">
                Use email + password instead
              </button>
            </div>
          ) : null}

          {status === 'ready' ? <div className="mt-6 text-sm text-emerald-300">Signing you in…</div> : null}
        </div>

        <p className="text-center text-[11px] leading-relaxed text-[#5a6a78]">
          Pabandi never holds or fronts PKR. If this link was not sent by your salon, do not use it.
        </p>
      </div>
    </div>
  );
}