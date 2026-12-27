import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, KeyRound, Mail, ShieldCheck, Smartphone } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { authService } from '../../services/api';
import { SalonNav } from '../../components/salon/SalonNav';
import '../../components/salon/SalonShared.css';
import './SalonLoginPage.css';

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
    setMessage('');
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
    <div className="salon-auth-page">
      <a href="#main" className="salon-skip-link">Skip to content</a>
      <SalonNav
        ctaLabel="Get started free"
        ctaTo="/signup?module=contact"
        typesHref="/salon#salon-types"
        howItWorksHref="/salon#how-it-works"
      />

      <main id="main" className="salon-auth-main">
        <section className="salon-auth-hero">
          <div className="salon-auth-copy">
            <p className="salon-eyebrow">Salon &amp; Beauty · Owner access</p>
            <h1>Booking &amp; Protected Deposits for Busy Salons</h1>
            <p className="salon-auth-sub">
              The chair board, WhatsApp booking links and protected deposits in one calm place. No client app required.
            </p>
            <div className="salon-auth-ctas">
              <a href="#signin" className="salon-btn salon-btn-primary">
                Owner login
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <Link to="/salon#how-it-works" className="salon-btn salon-btn-secondary">
                See how it works
              </Link>
            </div>
            <div className="salon-auth-proof">
              <span><ShieldCheckSmall /> Protected deposits</span>
              <span><CheckSmall /> No client app</span>
              <span><MessageCircleIcon /> WhatsApp first</span>
            </div>
          </div>

          <div id="signin" className="salon-auth-card-wrap">
            <div className="salon-auth-card">
              <div className="salon-auth-card-head">
                <span className="salon-auth-kicker">Salon &amp; Beauty · Owner sign-in</span>
                <Smartphone className="salon-auth-card-icon" size={20} aria-hidden="true" />
              </div>
              <h2 className="salon-auth-title">Salon owner sign-in</h2>
              <p className="salon-auth-sub">
                Use email + password, a one-time email code, or phone + PIN. One place for the desk, the deposits and the day.
              </p>

              <div className="salon-auth-tabs" aria-label="Sign-in method">
                {([['password', 'Password'], ['code', 'Email code'], ['phone', 'Phone + PIN']] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => { setMode(value); setError(''); setMessage(''); }}
                    className={mode === value ? 'is-active' : ''}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {error ? <div className="salon-auth-message salon-auth-error" role="alert">{error}</div> : null}
              {message ? <div className="salon-auth-message salon-auth-success" role="status">{message}</div> : null}

              {mode === 'password' ? (
                <form onSubmit={submitPassword} className="salon-auth-form">
                  <label className="salon-auth-label" htmlFor="salon-email">Email address</label>
                  <input
                    id="salon-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@example.com"
                    className="salon-auth-input"
                  />
                  <label className="salon-auth-label" htmlFor="salon-password">Password</label>
                  <input
                    id="salon-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your password"
                    className="salon-auth-input"
                  />
                  <button type="submit" disabled={loading} className="salon-auth-submit">
                    {loading ? 'Signing in…' : <>Sign in <ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
                  </button>
                </form>
              ) : null}

              {mode === 'code' ? (
                <form onSubmit={code ? verifyCode : sendCode} className="salon-auth-form">
                  <label className="salon-auth-label" htmlFor="salon-code-email">Email address</label>
                  <input
                    id="salon-code-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@example.com"
                    className="salon-auth-input"
                  />
                  {code ? (
                    <>
                      <label className="salon-auth-label" htmlFor="salon-code">6-digit code</label>
                      <input
                        id="salon-code"
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        inputMode="numeric"
                        placeholder="123456"
                        className="salon-auth-input salon-auth-code"
                      />
                      <button type="submit" disabled={loading || code.length < 6} className="salon-auth-submit">
                        {loading ? 'Checking…' : 'Sign in with code'}
                      </button>
                    </>
                  ) : (
                    <button type="submit" disabled={loading} className="salon-auth-submit">
                      {loading ? 'Sending…' : <>Send code <Mail className="h-4 w-4" aria-hidden="true" /></>}
                    </button>
                  )}
                </form>
              ) : null}

              {mode === 'phone' ? (
                <form onSubmit={submitPhonePin} className="salon-auth-form">
                  <label className="salon-auth-label" htmlFor="salon-biz">Business ID</label>
                  <input
                    id="salon-biz"
                    value={businessId}
                    onChange={(e) => setBusinessId(e.target.value)}
                    placeholder="From the salon owner"
                    className="salon-auth-input"
                  />
                  <label className="salon-auth-label" htmlFor="salon-phone">Phone number</label>
                  <input
                    id="salon-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0300-1234567"
                    inputMode="tel"
                    className="salon-auth-input"
                  />
                  <label className="salon-auth-label" htmlFor="salon-pin">PIN from the owner’s message</label>
                  <input
                    id="salon-pin"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="6-digit PIN"
                    inputMode="numeric"
                    maxLength={8}
                    className="salon-auth-input salon-auth-code"
                  />
                  <button type="submit" disabled={loading || !businessId || !phone || !pin} className="salon-auth-submit">
                    {loading ? 'Checking…' : <>Sign in <KeyRound className="h-4 w-4" aria-hidden="true" /></>}
                  </button>
                </form>
              ) : null}

              <p className="salon-auth-note">
                No social login or payment-app setup is required to start. The salon never holds or fronts PKR.
              </p>
            </div>
          </div>
        </section>

        <section className="salon-auth-preview" aria-labelledby="salon-auth-preview-title">
          <div className="salon-auth-preview-head">
            <div>
              <p className="salon-eyebrow">A calm daily view</p>
              <h2 id="salon-auth-preview-title">Today at Glow</h2>
            </div>
            <span className="salon-pending-pill">2 pending deposits</span>
          </div>
          <div className="salon-auth-preview-grid">
            <div className="salon-auth-preview-card">
              <div className="salon-auth-preview-row">
                <span className="salon-time">10:00</span>
                <div>
                  <strong>Ayesha</strong>
                  <small>Hair · Sana · Chair 1</small>
                </div>
                <span className="salon-deposit-pill">PKR 1,500</span>
              </div>
              <div className="salon-auth-preview-row">
                <span className="salon-time">15:00</span>
                <div>
                  <strong>Mariam</strong>
                  <small>Party Makeup · Sana</small>
                </div>
                <span className="salon-deposit-pill">PKR 2,000</span>
              </div>
            </div>
            <div className="salon-auth-preview-card salon-auth-preview-side">
              <p className="salon-auth-preview-label">Protected deposit</p>
              <p className="salon-auth-preview-value">Pending</p>
              <p className="salon-auth-preview-copy">The slot stays locked until the owner confirms the receipt.</p>
              <Link to="/contact/salon" className="salon-auth-preview-link">
                Open the chair board <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section className="salon-auth-features" aria-label="Salon features">
          <div>
            <ShieldCheck size={20} aria-hidden="true" />
            <h3>Protected deposit</h3>
            <p>The guest pays the salon directly; the owner confirms with a receipt.</p>
          </div>
          <div>
            <MessageCircleIcon />
            <h3>WhatsApp first</h3>
            <p>Booking links and reminders arrive where the guest already is.</p>
          </div>
          <div>
            <Smartphone size={20} aria-hidden="true" />
            <h3>Simple by default</h3>
            <p>Advanced CRM stays behind a toggle the owner can switch off.</p>
          </div>
        </section>
      </main>

      <footer className="salon-auth-footer">
        <p>Pabandi · Salon &amp; Beauty</p>
        <Link to="/salon">Back to the salon landing</Link>
      </footer>
    </div>
  );
}

function ShieldCheckSmall() {
  return (
    <svg className="salon-proof-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 2.5 4.5 5v4.2c0 3.6 2.3 6.7 5.5 8.3 3.2-1.6 5.5-4.7 5.5-8.3V5L10 2.5Z" stroke="currentColor" strokeWidth="1.6" />
      <path d="m7.2 10 2 2 3.6-3.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckSmall() {
  return (
    <svg className="salon-proof-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="m6.4 10.2 2.2 2.2 4.8-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MessageCircleIcon() {
  return (
    <svg className="salon-proof-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4.5 5.5h11v7.2H9.6l-3.6 3v-3H4.5V5.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}