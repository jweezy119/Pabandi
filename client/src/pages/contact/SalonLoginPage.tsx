import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, KeyRound, Mail, Smartphone } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { authService } from '../../services/api';

type Mode = 'password' | 'code' | 'phone';

export default function SalonLoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [businessId, setBusinessId] = useState(searchParams.get('biz') ?? '');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function complete(user: any, token: string, refreshToken?: string) {
    setAuth(user, token, refreshToken);
    navigate('/contact/salon', { replace: true });
  }

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const response = await authService.login(email.trim(), password);
      const data = response.data?.data ?? response.data;
      if (!data?.user || !data?.token) throw new Error('Could not sign in.');
      complete(data.user, data.token, data.refreshToken);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Email or password is incorrect.');
    } finally {
      setLoading(false);
    }
  }

  async function sendCode(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');
    try {
      await authService.requestVerificationCode(email.trim().toLowerCase());
      setMode('code');
      setMessage('Code sent. Check the email for the 6-digit code.');
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Could not send the code.');
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await authService.verifyLoginCode(email.trim().toLowerCase(), code);
      const data = response.data?.data;
      if (!data?.user || !data?.token) throw new Error('Could not sign in.');
      complete(data.user, data.token, data.refreshToken);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'That code is invalid or has expired.');
    } finally {
      setLoading(false);
    }
  }

  async function submitPhonePin(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await authService.redeemOwnerPhonePin(businessId, phone, pin);
      const data = response.data?.data;
      if (!data?.user || !data?.token) throw new Error('Phone/PIN did not match an active claim.');
      complete(data.user, data.token, data.refreshToken);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Phone/PIN did not match. Ask the salon owner for a new PIN.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0a1118] px-4 py-10 text-[#e8eef4]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(800px_400px_at_15%_-10%,rgba(79,209,197,0.18),transparent_60%),radial-gradient(700px_400px_at_95%_10%,rgba(224,138,99,0.14),transparent_60%)]" aria-hidden="true" />
      <div className="relative mx-auto w-full max-w-[440px] space-y-5">
        <section className="rounded-3xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Salon &amp; Beauty · Owner sign-in</span>
            <Smartphone className="h-5 w-5 text-emerald-300" />
          </div>
          <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">Salon owner sign-in</h1>
          <p className="mt-2 text-sm text-[#8a9aa8]">Use email + password, a one-time email code, or phone + PIN. One place for the desk, the deposits and the day.</p>
          <div className="mt-4 rounded-2xl bg-black/20 p-3">
            <div className="flex items-center justify-between text-xs text-[#8a9aa8]">
              <span>Today</span>
              <span className="font-mono">04:20</span>
            </div>
            <div className="mt-2 space-y-2">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                <span className="text-sm">Ayesha · Hair</span>
                <span className="font-mono text-xs">10:00</span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                <span className="text-sm">Sana · Chair 1</span>
                <span className="text-xs text-amber-300">Deposit pending</span>
              </div>
            </div>
          </div>
        </section>

        <div className="rounded-2xl border border-white/10 bg-[#101a24] p-5 shadow-2xl">
          <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
            {([['password', 'Password'], ['code', 'Email code'], ['phone', 'Phone + PIN']] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => { setMode(value); setError(''); setMessage(''); }}
                className={`rounded-lg px-2 py-2 text-xs font-semibold ${mode === value ? 'bg-emerald-400 text-black' : 'text-[#8a9aa8] hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {error ? <div className="mb-3 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div> : null}
          {message ? <div className="mb-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">{message}</div> : null}

          {mode === 'password' ? (
            <form onSubmit={submitPassword} className="space-y-3">
              <label className="block text-xs font-medium text-[#8a9aa8]">Email address</label>
              <input
                type="email" required autoComplete="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="owner@example.com"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
              />
              <label className="block text-xs font-medium text-[#8a9aa8]">Password</label>
              <input
                type="password" required autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} placeholder="Your password"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
              />
              <button type="submit" disabled={loading} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl pbn-primary-btn px-4 py-3 text-sm font-bold disabled:opacity-50">
                {loading ? 'Signing in…' : <>Sign in <ArrowRight className="h-4 w-4" /></>}
              </button>
            </form>
          ) : null}

          {mode === 'code' ? (
            <form onSubmit={code ? verifyCode : sendCode} className="space-y-3">
              <label className="block text-xs font-medium text-[#8a9aa8]">Email address</label>
              <input
                type="email" required autoComplete="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="owner@example.com"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
              />
              {code ? (
                <>
                  <label className="block text-xs font-medium text-[#8a9aa8]">6-digit code</label>
                  <input
                    value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    inputMode="numeric" placeholder="123456"
                    className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
                  />
                  <button type="submit" disabled={loading || code.length < 6} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl pbn-primary-btn px-4 py-3 text-sm font-bold disabled:opacity-50">
                    {loading ? 'Checking…' : 'Sign in with code'}
                  </button>
                </>
              ) : (
                <button type="submit" disabled={loading} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl pbn-primary-btn px-4 py-3 text-sm font-bold disabled:opacity-50">
                  {loading ? 'Sending…' : <>Send code <Mail className="h-4 w-4" /></>}
                </button>
              )}
            </form>
          ) : null}

          {mode === 'phone' ? (
            <form onSubmit={submitPhonePin} className="space-y-3">
              <label className="block text-xs font-medium text-[#8a9aa8]">Business ID</label>
              <input
                value={businessId} onChange={(e) => setBusinessId(e.target.value)}
                placeholder="From the salon owner"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
              />
              <label className="block text-xs font-medium text-[#8a9aa8]">Phone number</label>
              <input
                value={phone} onChange={(e) => setPhone(e.target.value)}
                placeholder="0300-1234567" inputMode="tel"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
              />
              <label className="block text-xs font-medium text-[#8a9aa8]">PIN from the owner’s message</label>
              <input
                value={pin} onChange={(e) => setPin(e.target.value)}
                placeholder="6-digit PIN" inputMode="numeric" maxLength={8}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm"
              />
              <button type="submit" disabled={loading || !businessId || !phone || !pin} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl pbn-primary-btn px-4 py-3 text-sm font-bold disabled:opacity-50">
                {loading ? 'Checking…' : <>Sign in <KeyRound className="h-4 w-4" /></>}
              </button>
            </form>
          ) : null}
        </div>

        <p className="text-center text-[11px] leading-relaxed text-[#5a6a78]">
          No SMS, WhatsApp API or social login is required to start. Pabandi never holds or fronts PKR.
        </p>
      </div>
    </div>
  );
}