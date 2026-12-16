import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import apiClient, { authService, subscriptionService } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { tokens } from '../design-system';
import toast from 'react-hot-toast';

// ── Icons ──────────────────────────────────────────────────────────────
const CheckIcon = () => (
  <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
  </svg>
);

const CATEGORIES = [
  { id: 'HOTEL', label: 'Boutique Hotel & Hospitality' },
  { id: 'ECOMMERCE', label: 'E-commerce Platform' },
  { id: 'MARKETPLACE', label: 'Online Marketplace' },
  { id: 'LIVE_SELLER', label: 'Live Seller / Drop' },
  { id: 'RESTAURANT', label: 'Local Restaurant & Cafe' },
  { id: 'EVENT_VENUE', label: 'Event Venue & Space' },
  { id: 'CLINIC', label: 'Private Clinic' },
  { id: 'HOSPITAL', label: 'Hospital & Healthcare' },
  { id: 'FITNESS_CENTER', label: 'Fitness Studio & Gym' },
  { id: 'SPA', label: 'Salon & Spa' },
  { id: 'FREELANCE', label: 'Freelance & Gig Worker' },
  { id: 'OTHER', label: 'Other Small Business' }
];

export default function BusinessJoinPage() {
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const fromClaim = query.get('fromClaim') === '1';
  const claimBizId = query.get('id') || '';

  const [form, setForm] = useState({
    businessName: claimBizId ? `Claiming ${claimBizId}` : '', ownerName: '', phone: '', email: '', category: 'RESTAURANT', city: '',
    country: 'United States',
    password: '', confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [isProcessingCheckout, setIsProcessingCheckout] = useState(false);

  // Prices and purchasability come from the server; the tier ladder lives in
  // server/src/config/subscriptions.ts and this page used to restate $29 by hand.
  //
  // It also used to charge through POST /api/payments with a fabricated
  // `reservationId: 'sub_growth'` — a booking-payment endpoint handed a subscription
  // id that does not exist. Even had that succeeded, the money would not have been
  // attributed to a subscription. It now goes through the real subscription checkout,
  // which is gated on Whop being configured and says so rather than pretending.
  const [starterPrice, setStarterPrice] = useState<number | null>(null);
  const [purchasable, setPurchasable] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await subscriptionService.pricing();
        const data = res.data?.data ?? res.data;
        const starter = (data?.tiers ?? []).find((t: any) => t.tier === 'starter');
        if (cancelled) return;
        setStarterPrice(typeof starter?.monthlyPrice === 'number' ? starter.monthlyPrice : null);
        setPurchasable(data?.purchasable === true);
      } catch (err) {
        console.error('Could not load pricing:', err);
        if (!cancelled) setPurchasable(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handlePlanCheckout = async () => {
    setIsProcessingCheckout(true);
    setError('');
    try {
      const res = await subscriptionService.checkout('starter');
      const url = res.data?.data?.checkoutUrl ?? res.data?.checkoutUrl ?? null;
      if (url) {
        window.location.href = url;
        return;
      }
      setError('Payment checkout unavailable. Please try again.');
    } catch (e: any) {
      // 503 here means subscriptions are not configured yet. Say that plainly rather
      // than "checkout unavailable", which reads as a temporary glitch.
      const status = e?.response?.status;
      console.error(e);
      setError(
        status === 503
          ? 'Paid plans are not available right now. Please join free and we will enable billing.'
          : 'Payment checkout failed. Please try again.',
      );
    }
    setIsProcessingCheckout(false);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (error) setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.businessName || !form.ownerName || !form.phone || !form.email || !form.category) {
      setError('Please fill in all required fields.');
      return;
    }
    const pwStrong = /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(form.password);
    if (!pwStrong) {
      setError('Password must be 8+ characters with uppercase, lowercase, a number, and a special character.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (!codeSent) {
        await authService.requestVerificationCode(form.email.trim());
        setCodeSent(true);
        toast.success(`Verification code sent to ${form.email.trim()}`);
        return;
      }
      if (verificationCode.trim().length < 4) {
        setError('Please enter the verification code sent to your email.');
        return;
      }
      const res = await apiClient.post('/auth/register', {
        email: form.email.trim(),
        password: form.password,
        firstName: form.ownerName.split(' ')[0] || form.ownerName,
        lastName: form.ownerName.split(' ').slice(1).join(' ') || '.',
        phone: form.phone,
        role: 'BUSINESS_OWNER',
        businessName: form.businessName,
        code: verificationCode.trim(),
        verificationCode: verificationCode.trim(),
        tosAccepted: true,
        riskAccepted: true,
      });
      const payload = res.data?.data ?? res.data;
      const accessToken = payload?.token ?? payload?.accessToken;
      if (accessToken && payload?.user) {
        useAuthStore.getState().setAuth(payload.user, accessToken, payload?.refreshToken);
      }
      setSubmitted(true);
      toast.success('Business account created! Redirecting to ContactOS…');
    } catch (err: any) {
      const msg = err.response?.data?.message || '';
      if (msg.includes('already exists')) {
        setError('An account with this email already exists. Please sign in instead.');
      } else {
        setError(msg || 'Something went wrong. Please try again or contact support.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div 
        className="flex items-center justify-center p-6 min-h-screen"
        style={{ background: 'var(--cream)', color: 'var(--warm-ink)' }}
      >
        <div className="text-center max-w-md">
          <div className="text-5xl sm:text-6xl mb-6">🎉</div>
          <h2 className="text-2xl sm:text-3xl font-black mb-3 text-[#e8e8e8]">Application Received!</h2>
          <p className="text-base mb-2 text-[#757575]">
            Welcome to the Global Network, <span style={{ fontWeight: 700 }}>{form.businessName}</span>!
          </p>
          <p className="text-sm mb-8 text-[#9e9e9e]">
            Our onboarding team will contact you at <strong className="text-[#616161]">{form.phone}</strong> within 24 hours to help set up your business profile.
          </p>
          <div className="rounded-2xl p-5 mb-8 text-left space-y-3"
            style={{ background: "rgba(52,211,153,0.06)", border: '1px solid "rgba(52,211,153,0.15)"' }}>
            {[
              '6 months Starter tier — activated', 
              'Founding Business badge — reserved', 
              'Global local listing — queued'
            ].map(item => (
              <div key={item} className="flex items-center gap-3 text-sm font-medium" style={{ color: '#34d399' }}>
                <CheckIcon /> {item}
              </div>
            ))}
          </div>
          <Link to="/" className="btn-secondary text-sm">← Back to Global Directory</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="font-body min-h-screen" style={{ background: 'var(--cream)', color: 'var(--warm-ink)' }}>
      
      {/* ── Nav ─────────────────────────────────────────────────── */}
      <nav className="sticky top-0 z-50 border-b border-[rgba(191,179,163,0.2)] bg-[var(--warm-sand)] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 text-sm font-bold hover:opacity-80 transition-opacity">
            <span className="text-[var(--soft-stone)]">← Back</span>
          </Link>
          <div className="flex items-center gap-4">
            <Link to="/login" className="text-sm font-medium text-[var(--soft-stone)] hover:text-[var(--warm-ink)] transition-colors">Login</Link>
            <a href="#join-form" className="bg-white text-black text-sm font-bold py-2 px-5 rounded-full hover:bg-[var(--warm-sand)] transition-colors">Register</a>
          </div>
        </div>
      </nav>

      {/* ── Hero ────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-20 pb-20 sm:pb-24 px-4 sm:px-6">
        <div className="absolute top-[-20%] left-[-10%] w-[800px] h-[800px] bg-[var(--sky-wash)]/10 rounded-full blur-[120px] pointer-events-none"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] bg-[rgba(var(--sage),0.1)] rounded-full blur-[120px] pointer-events-none"></div>

        <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-16 items-center relative z-10">
          <div>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full mb-8 text-xs font-bold tracking-widest uppercase bg-[rgba(var(--sky-wash),0.1)] border border-[rgba(var(--sky-wash),0.2)] text-[var(--sky-wash)]">
              🏢 For Businesses
            </div>

            <h1 className="text-4xl sm:text-5xl sm:text-5xl sm:text-6xl lg:text-7xl font-black leading-[1.1] mb-8 text-[var(--warm-ink)] font-headline tracking-tight">
              Pabandi is the <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">WhatsApp-native commerce escrow layer</span><br />for your business.
            </h1>

            <p className="text-base sm:text-lg md:text-xl text-[var(--soft-stone)] mb-10 leading-relaxed max-w-xl">
              AI-backed booking support on WhatsApp. Escrow-backed checkout from conversation to deposit. Zero training for you or your customers.
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-4 mb-8">
              <a href="#join-form" className="w-full sm:w-auto text-center bg-white text-black text-base sm:text-lg px-8 py-4 rounded-xl font-bold hover:bg-[var(--warm-sand)] transition-all shadow-[0_0_40px_rgba(255,255,255,0.1)]">
                Register Your Business →
              </a>
              <a href="#how-it-works" className="w-full sm:w-auto text-center text-base sm:text-lg px-8 py-4 rounded-xl font-bold text-[var(--warm-ink)] border border-[rgba(191,179,163,0.3)] hover:bg-[var(--warm-sand)] transition-all">
                See How It Works
              </a>
            </div>

            <div className="bg-[var(--warm-sand)] border border-[rgba(191,179,163,0.3)] rounded-2xl p-5 mb-10 inline-block w-full">
              <p className="text-sm text-[var(--soft-stone)] font-medium mb-3">Supported CRM Verticals:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-semibold">
                <span className="flex items-center gap-2 text-[var(--warm-ink)] bg-[rgba(var(--clay),0.1)] px-3 py-2 rounded-lg border border-[rgba(var(--clay),0.2)]">
                  <span>🏗️</span> Commercial Services
                </span>
                <span className="flex items-center gap-2 text-[var(--warm-ink)] bg-[rgba(var(--clay),0.1)] px-3 py-2 rounded-lg border border-[rgba(var(--clay),0.2)]">
                  <span>💅</span> Health & Beauty
                </span>
                <span className="flex items-center gap-2 text-[var(--warm-ink)] bg-[rgba(var(--clay),0.1)] px-3 py-2 rounded-lg border border-[rgba(var(--clay),0.2)]">
                  <span>🔧</span> Home & Repair
                </span>
                <span className="flex items-center gap-2 text-[var(--warm-ink)] bg-[rgba(var(--clay),0.1)] px-3 py-2 rounded-lg border border-[rgba(var(--clay),0.2)]">
                  <span>💼</span> Professional Services
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-8 gap-y-4 text-sm font-semibold text-[var(--soft-stone)]">
              <span className="flex items-center gap-2"><span className="text-[var(--sage)] text-base sm:text-lg">✓</span> Built for Global SMEs</span>
              <span className="flex items-center gap-2"><span className="text-[var(--sage)] text-base sm:text-lg">✓</span> Agentic Business</span>
              <span className="flex items-center gap-2"><span className="text-[var(--sage)] text-base sm:text-lg">✓</span> Solana Web3</span>
            </div>
          </div>

          {/* ── Business Dashboard Preview ──────────────────────────── */}
          <div className="bg-[var(--cream)] rounded-3xl border border-[rgba(191,179,163,0.3)] p-6 sm:p-5 sm:p-8 shadow-2xl relative">
            <div className="flex items-center justify-between mb-8">
              <h3 className="font-bold text-base sm:text-lg text-[var(--warm-ink)]">Pabandi Business Dashboard</h3>
              <div className="w-8 h-8 rounded-full bg-[rgba(var(--sky-wash),0.15)] flex items-center justify-center text-[var(--sky-wash)]">
                <span className="material-symbols-outlined text-sm">notifications</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-8">
              <div className="bg-[var(--warm-sand)] rounded-2xl p-4">
                <div className="text-[var(--soft-stone)] text-xs mb-1">Today's Bookings</div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--warm-ink)]">24</div>
              </div>
              <div className="bg-[rgba(var(--sage),0.1)] rounded-2xl p-4 border border-[rgba(var(--sage),0.2)]">
                <div className="text-[var(--sage)] text-xs mb-1">Revenue Protected</div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--sage)]">$48K</div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="bg-[var(--warm-sand)] p-4 rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[rgba(var(--sky-wash),0.15)] flex items-center justify-center font-bold text-[var(--sky-wash)]">AK</div>
                  <div>
                    <div className="font-bold text-[var(--warm-ink)] text-sm">Ayesha Khan</div>
                    <div className="text-xs text-[var(--soft-stone)]">2:00 PM · Table for 4</div>
                  </div>
                </div>
                <div className="text-xs px-2 py-1 rounded bg-[rgba(var(--sky-wash),0.15)] text-[var(--sky-wash)] font-bold">Low Risk</div>
              </div>

              <div className="bg-[var(--warm-sand)] p-4 rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[rgba(var(--muted-ochre),0.15)] flex items-center justify-center font-bold text-[var(--muted-ochre)]">MR</div>
                  <div>
                    <div className="font-bold text-[var(--warm-ink)] text-sm">M. Rehman</div>
                    <div className="text-xs text-[var(--soft-stone)]">3:30 PM · Table for 2</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs px-2 py-1 rounded bg-[rgba(var(--muted-ochre),0.15)] text-[var(--muted-ochre)] font-bold inline-block mb-1">Med Risk</div>
                  <div className="text-[10px] text-[var(--soft-stone)]">$5 dep.</div>
                </div>
              </div>

              <div className="bg-[var(--sage)]/5 border border-[rgba(var(--sage),0.2)] p-4 rounded-2xl flex items-center justify-between relative overflow-hidden">
                <div className="absolute right-0 top-0 w-32 h-32 bg-[rgba(var(--sage),0.1)] rounded-full blur-2xl"></div>
                <div className="flex items-center gap-3 relative z-10">
                  <div className="w-10 h-10 rounded-full bg-[rgba(var(--dusty-rose),0.15)] flex items-center justify-center font-bold text-[var(--dusty-rose)]">SZ</div>
                  <div>
                    <div className="font-bold text-[var(--warm-ink)] text-sm">Sara Zaidi</div>
                    <div className="text-xs text-[var(--soft-stone)]">5:00 PM · Table for 6</div>
                  </div>
                </div>
                <div className="text-right relative z-10">
                  <div className="text-xs px-2 py-1 rounded bg-[rgba(var(--dusty-rose),0.15)] text-[var(--dusty-rose)] font-bold inline-block mb-1">High Risk</div>
                  <div className="text-[10px] text-[var(--sage)] font-bold bg-[rgba(var(--sage),0.15)] px-1.5 py-0.5 rounded">$15 dep.</div>
                </div>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ── Mini Stats Bar ──────────────────────────────────────── */}
      <section className="border-y border-[rgba(191,179,163,0.2)] bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-2 md:grid-cols-4 gap-5 sm:p-8 divide-x divide-white/5">
          <div className="text-center px-4">
            <div className="text-4xl font-black text-[var(--warm-ink)] mb-2">82%</div>
            <div className="text-sm text-[var(--soft-stone)]">Reduction in no-shows</div>
          </div>
          <div className="text-center px-4">
            <div className="text-4xl font-black text-[var(--warm-ink)] mb-2">40+</div>
            <div className="text-sm text-[var(--soft-stone)]">AI risk data points</div>
          </div>
          <div className="text-center px-4">
            <div className="text-4xl font-black text-[var(--warm-ink)] mb-2">$0</div>
            <div className="text-sm text-[var(--soft-stone)]">Setup cost</div>
          </div>
          <div className="text-center px-4">
            <div className="text-4xl font-black text-[var(--warm-ink)] mb-2">5 min</div>
            <div className="text-sm text-[var(--soft-stone)]">To go live</div>
          </div>
        </div>
      </section>

      {/* ── Features ───────────────────────────────────────────── */}
      <section className="py-32 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto">
          <div className="mb-20">
            <div className="text-[var(--sky-wash)] font-bold tracking-widest uppercase text-sm mb-4">✦ Features</div>
            <h2 className="text-4xl sm:text-3xl md:text-4xl sm:text-5xl font-black text-[var(--warm-ink)] mb-6">Everything your business<br />needs to win.</h2>
            <p className="text-xl text-[var(--soft-stone)] max-w-2xl">From automated deposits to webhook integrations with your existing CRM — Pabandi slots in, not over.</p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 sm:p-8">
            <div className="bg-[var(--cream)] border border-[rgba(191,179,163,0.2)] p-5 sm:p-8 rounded-3xl hover:border-[rgba(191,179,163,0.3)] transition-colors">
              <div className="text-4xl mb-6">🤖</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3">Agentic Risk Scoring</h3>
              <p className="text-[var(--soft-stone)] text-sm leading-relaxed">Your AI agent scores each booking autonomously using customer history, weather, and time-of-day patterns. Strategy updates as conditions change.</p>
            </div>
            <div className="bg-[var(--cream)] border border-[rgba(191,179,163,0.2)] p-5 sm:p-8 rounded-3xl hover:border-[rgba(191,179,163,0.3)] transition-colors">
              <div className="text-4xl mb-6">💳</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3">Dynamic Deposit Capture</h3>
              <p className="text-[var(--soft-stone)] text-sm leading-relaxed">High-risk bookings trigger automatic deposit requests. Accepts PayPal, Square, Safepay and Solana (USDC). Funds settle directly to your account in USD.</p>
            </div>
            <div className="bg-[var(--cream)] border border-[rgba(191,179,163,0.2)] p-5 sm:p-8 rounded-3xl hover:border-[rgba(191,179,163,0.3)] transition-colors">
              <div className="text-4xl mb-6">📊</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3">Real-Time Analytics</h3>
              <p className="text-[var(--soft-stone)] text-sm leading-relaxed">Track booking patterns, no-show rates, revenue protected, and table turnover in a clean dashboard. Export to CSV or connect via webhook.</p>
            </div>
            <div className="bg-[var(--cream)] border border-[rgba(191,179,163,0.2)] p-5 sm:p-8 rounded-3xl hover:border-[rgba(191,179,163,0.3)] transition-colors">
              <div className="text-4xl mb-6">🔔</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3">Automated Reminders</h3>
              <p className="text-[var(--soft-stone)] text-sm leading-relaxed">SMS via Twilio and email via SendGrid reminders go out automatically at 24h, 2h, and 30 minutes before every reservation.</p>
            </div>
            <div className="bg-[var(--cream)] border border-[rgba(191,179,163,0.2)] p-5 sm:p-8 rounded-3xl hover:border-[rgba(191,179,163,0.3)] transition-colors">
              <div className="text-4xl mb-6">🔗</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3">Webhooks & CRM Integration</h3>
              <p className="text-[var(--soft-stone)] text-sm leading-relaxed">Push booking events to your POS, CRM, or any system via outbound webhooks. Full REST API available for custom integrations.</p>
            </div>
            <div className="bg-[var(--cream)] border border-[rgba(191,179,163,0.2)] p-5 sm:p-8 rounded-3xl hover:border-[rgba(191,179,163,0.3)] transition-colors">
              <div className="text-4xl mb-6">🌐</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3">Global Compliance</h3>
              <p className="text-[var(--soft-stone)] text-sm leading-relaxed">PCI-DSS compliant data handling. Accepts PayPal, Square, Safepay & Solana globally. Multi-lingual support built for international scale.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── How It Works ────────────────────────────────────────── */}
      <section id="how-it-works" className="py-32 px-4 sm:px-6 bg-white/[0.02] border-y border-[rgba(191,179,163,0.2)]">
        <div className="max-w-7xl mx-auto">
          <div className="mb-20 text-center">
            <div className="text-[var(--sky-wash)] font-bold tracking-widest uppercase text-sm mb-4">✦ How It Works</div>
            <h2 className="text-4xl sm:text-3xl md:text-4xl sm:text-5xl font-black text-[var(--warm-ink)] mb-6">Up and running in minutes.</h2>
          </div>

          <div className="grid md:grid-cols-4 gap-4 sm:gap-6 sm:p-12 relative">
            <div className="hidden md:block absolute top-5 sm:p-8 left-12 right-12 h-[2px] bg-[var(--warm-sand)]"></div>
            
            <div className="relative">
              <div className="w-16 h-16 bg-[var(--cream)] border-2 border-[var(--sky-wash)] rounded-full flex items-center justify-center text-xl font-bold text-[var(--warm-ink)] mb-6 relative z-10 mx-auto md:mx-0">01</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3 text-center md:text-left">Register Your Business</h3>
              <p className="text-[var(--soft-stone)] text-sm text-center md:text-left leading-relaxed">Add your venue, set business hours, table capacity, and your deposit preference threshold.</p>
            </div>
            <div className="relative">
              <div className="w-16 h-16 bg-[var(--cream)] border-2 border-[rgba(191,179,163,0.4)] rounded-full flex items-center justify-center text-xl font-bold text-[var(--warm-ink)] mb-6 relative z-10 mx-auto md:mx-0">02</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3 text-center md:text-left">Share Your Booking Link</h3>
              <p className="text-[var(--soft-stone)] text-sm text-center md:text-left leading-relaxed">A branded link your customers use to book. Embed it on your site, WhatsApp, or Instagram bio.</p>
            </div>
            <div className="relative">
              <div className="w-16 h-16 bg-[var(--cream)] border-2 border-[var(--sage)] rounded-full flex items-center justify-center text-xl font-bold text-[var(--warm-ink)] mb-6 relative z-10 mx-auto md:mx-0">03</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3 text-center md:text-left">Your Agent Takes Over</h3>
              <p className="text-[var(--soft-stone)] text-sm text-center md:text-left leading-relaxed">Our Agentic AI runs instantly. Low risk? Auto-confirmed. High risk? The agent negotiates a deposit automatically.</p>
            </div>
            <div className="relative">
              <div className="w-16 h-16 bg-[var(--cream)] border-2 border-[var(--dusty-rose)] rounded-full flex items-center justify-center text-xl font-bold text-[var(--warm-ink)] mb-6 relative z-10 mx-auto md:mx-0">04</div>
              <h3 className="text-xl font-bold text-[var(--warm-ink)] mb-3 text-center md:text-left">Get Paid, Stay Protected</h3>
              <p className="text-[var(--soft-stone)] text-sm text-center md:text-left leading-relaxed">Deposits settle to your account. No-shows? Keep the deposit. Shows up? It's credited to their bill.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── $PAB for Business ───────────────────────────────────── */}
      <section className="py-32 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-20 items-center">
          <div>
            <div className="text-[var(--sage)] font-bold tracking-widest uppercase text-sm mb-4 flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">token</span> $PAB for Business
            </div>
            <h2 className="text-4xl sm:text-3xl md:text-4xl sm:text-5xl font-black text-[var(--warm-ink)] mb-6 leading-tight">Get paid in tokens,<br />not just dollars.</h2>
            <p className="text-xl text-[var(--soft-stone)] mb-10 leading-relaxed">
              Pabandi rewards venues that honor bookings and fight no-shows — automatically credited to your business wallet, cashable on Solana.
            </p>

            <div className="space-y-6">
              <div className="flex gap-4">
                <div className="w-12 h-12 shrink-0 rounded-full bg-[var(--warm-sand)] flex items-center justify-center text-xl">✓</div>
                <div>
                  <div className="font-bold text-[var(--warm-ink)] flex items-center gap-3">Honored booking <span className="text-[var(--sage)] text-sm">+25 $PAB</span></div>
                  <div className="text-sm text-[var(--soft-stone)] mt-1">Every reservation you mark completed earns your business instant $PAB.</div>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="w-12 h-12 shrink-0 rounded-full bg-[var(--warm-sand)] flex items-center justify-center text-xl">🛡️</div>
                <div>
                  <div className="font-bold text-[var(--warm-ink)] flex items-center gap-3">No-show protected <span className="text-[var(--sage)] text-sm">+40 $PAB</span></div>
                  <div className="text-sm text-[var(--soft-stone)] mt-1">When a deposit is kept after a no-show, you earn bonus $PAB on top of protected revenue.</div>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="w-12 h-12 shrink-0 rounded-full bg-[var(--warm-sand)] flex items-center justify-center text-xl">📉</div>
                <div>
                  <div className="font-bold text-[var(--warm-ink)] flex items-center gap-3">Low no-show month <span className="text-[var(--sage)] text-sm">+75 $PAB</span></div>
                  <div className="text-sm text-[var(--soft-stone)] mt-1">Hit reliability targets and unlock monthly $PAB bonuses for your venue.</div>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="w-12 h-12 shrink-0 rounded-full bg-[var(--warm-sand)] flex items-center justify-center text-xl">🤝</div>
                <div>
                  <div className="font-bold text-[var(--warm-ink)] flex items-center gap-3">Refer a business <span className="text-[var(--sage)] text-sm">+150 $PAB</span></div>
                  <div className="text-sm text-[var(--soft-stone)] mt-1">Bring another venue to Pabandi and earn a one-time $PAB referral reward.</div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[var(--sage)]/5 border border-[var(--sage)]/20 rounded-3xl p-5 sm:p-8 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-[var(--sage)]/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2"></div>
            
            <h3 className="text-2xl font-bold text-[var(--warm-ink)] mb-2 relative z-10">Payout to Phantom on Solana</h3>
            <p className="text-[var(--soft-stone)] text-sm mb-8 relative z-10">Register your business, connect Phantom in settings, and transfer earned $PAB to your Solana address anytime.</p>

            <div className="bg-[var(--cream)] rounded-2xl p-6 border border-[rgba(191,179,163,0.3)] relative z-10 mb-6 shadow-2xl">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-[var(--sage)]/20 flex items-center justify-center">
                    <span className="material-symbols-outlined text-[var(--sage)] text-sm">account_balance_wallet</span>
                  </div>
                  <span className="font-bold text-[var(--warm-ink)]">Business $PAB Wallet</span>
                </div>
                <div className="text-xs font-bold text-[var(--soft-stone)] bg-[var(--warm-sand)] px-2 py-1 rounded">Not connected</div>
              </div>
              <div className="text-4xl sm:text-5xl font-black text-[var(--warm-ink)] mb-2 flex items-center gap-3">
                840 <span className="text-xl text-[var(--sage)]">$PAB</span>
              </div>
              <div className="text-xs text-[var(--soft-stone)] mb-6 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[var(--sage)] animate-pulse"></span> Live Business earnings (example)
              </div>
              <button
                type="button"
                onClick={() => navigate('/login?return_to=/contact/settings/payment')}
                className="w-full bg-[#9945FF] text-white py-3 rounded-xl font-bold hover:bg-[#9945FF]/90 transition-colors flex items-center justify-center gap-2"
              >
                ◎ Connect Phantom
              </button>
            </div>

            <ul className="space-y-3 relative z-10">
              <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]">
                <span className="text-[var(--sage)]">✓</span> Complete bookings → $PAB credited automatically
              </li>
              <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]">
                <span className="text-[var(--sage)]">✓</span> Connect Phantom wallet in your dashboard
              </li>
              <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]">
                <span className="text-[var(--sage)]">✓</span> Transfer $PAB on Solana when you're ready
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* ── Pricing ─────────────────────────────────────────────── */}
      <section className="py-32 px-4 sm:px-6 bg-[var(--cream)] border-y border-[rgba(191,179,163,0.2)]">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-20">
            <div className="text-[var(--sky-wash)] font-bold tracking-widest uppercase text-sm mb-4">✦ Pricing</div>
            <h2 className="text-4xl sm:text-3xl md:text-4xl sm:text-5xl font-black text-[var(--warm-ink)] mb-4">Simple, transparent pricing.</h2>
            <p className="text-xl text-[var(--soft-stone)]">No setup fees. No contracts. Cancel any time.</p>
          </div>

          <div className="grid md:grid-cols-3 gap-5 sm:p-8">
            {/* Starter */}
            <div className="bg-[#080e17] rounded-3xl p-5 sm:p-8 border border-[rgba(191,179,163,0.3)] flex flex-col">
              <h3 className="text-2xl font-bold text-[var(--warm-ink)] mb-2">Starter</h3>
              <div className="text-2xl sm:text-3xl font-black text-[var(--warm-ink)] mb-4">Free <span className="text-base sm:text-lg text-[var(--soft-stone)] font-normal">/ forever</span></div>
              <p className="text-sm text-[var(--soft-stone)] mb-8 h-10">Perfect for single-location businesses just getting started.</p>
              <ul className="space-y-4 mb-10 flex-1">
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Up to 50 bookings / month</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> AI risk scoring</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> SMS & email reminders</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Basic analytics dashboard</li>
              </ul>
              <a href="#join-form" className="w-full text-center py-4 rounded-xl font-bold border border-[rgba(191,179,163,0.4)] text-[var(--warm-ink)] hover:bg-[var(--warm-sand)] transition-colors">Start Free →</a>
            </div>

            {/* Growth */}
            <div className="bg-gradient-to-b from-[var(--cream)] to-[#080e17] rounded-3xl p-5 sm:p-8 border border-[var(--sky-wash)] flex flex-col relative shadow-[0_0_50px_rgba(59,130,246,0.1)] scale-105 z-10">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[var(--sky-wash)] text-[var(--warm-ink)] px-4 py-1 rounded-full text-xs font-bold uppercase tracking-widest">Most Popular</div>
              <h3 className="text-2xl font-bold text-[var(--warm-ink)] mb-2">Growth</h3>
              <div className="text-2xl sm:text-3xl font-black text-[var(--warm-ink)] mb-4">
                {starterPrice === null ? '—' : `$${starterPrice}`}{' '}
                <span className="text-base sm:text-lg text-[var(--soft-stone)] font-normal">/ month</span>
              </div>
              <p className="text-sm text-[var(--soft-stone)] mb-8 h-10">For active venues that need full protection and automation.</p>
              <ul className="space-y-4 mb-10 flex-1">
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Unlimited bookings</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Dynamic deposit capture</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Webhook & CRM integration</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Advanced analytics + exports</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Priority support (WhatsApp)</li>
              </ul>
              {/* Disabled with a reason while billing is unconfigured, rather than a live
                  button that charges nothing. The server reports this as
                  `purchasable: false` — see the note on GET /subscriptions/pricing. */}
              <button
                onClick={handlePlanCheckout}
                disabled={isProcessingCheckout || purchasable === false || starterPrice === null}
                title={purchasable === false ? 'Paid plans are not available right now' : undefined}
                className="w-full text-center py-4 rounded-xl font-bold bg-[var(--sky-wash)] text-[var(--warm-ink)] hover:bg-[var(--sky-wash)] transition-colors shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isProcessingCheckout
                  ? 'Processing...'
                  : purchasable === false
                    ? 'Paid plans coming soon'
                    : 'Upgrade →'}
              </button>
              {purchasable === false && (
                <p className="text-xs mt-2 text-center" style={{ color: 'var(--soft-stone)' }}>
                  Start free below and we will enable billing shortly.
                </p>
              )}
            </div>

            {/* Enterprise */}
            <div className="bg-[#080e17] rounded-3xl p-5 sm:p-8 border border-[rgba(191,179,163,0.3)] flex flex-col">
              <h3 className="text-2xl font-bold text-[var(--warm-ink)] mb-2">Enterprise</h3>
              <div className="text-2xl sm:text-3xl font-black text-[var(--warm-ink)] mb-4">Custom</div>
              <p className="text-sm text-[var(--soft-stone)] mb-8 h-10">For chains and multi-location operators.</p>
              <ul className="space-y-4 mb-10 flex-1">
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Unlimited locations & seats</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Dedicated account manager</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> Custom integrations</li>
                <li className="flex items-center gap-3 text-sm text-[var(--soft-stone)]"><span className="text-[var(--sky-wash)]">✓</span> IP whitelisting & SSO</li>
              </ul>
              <a href="#join-form" className="w-full text-center py-4 rounded-xl font-bold border border-[rgba(191,179,163,0.4)] text-[var(--warm-ink)] hover:bg-[var(--warm-sand)] transition-colors">Contact Sales →</a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Join Form ───────────────────────────────────────────── */}
      <section id="join-form" className="py-32 px-4 sm:px-6 border-t border-[rgba(191,179,163,0.2)]">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-16">
            <div className="text-[var(--sky-wash)] font-bold tracking-widest uppercase text-sm mb-4">✦ Join</div>
            <h2 className="text-4xl sm:text-3xl md:text-4xl sm:text-5xl font-black text-[var(--warm-ink)] mb-4">Register your business</h2>
            <p className="text-[var(--soft-stone)] max-w-2xl mx-auto">Start with free tier access. Upgrade anytime.</p>
            {fromClaim ? (
              <div className="mt-4 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[rgba(var(--muted-ochre),0.1)] border border-[rgba(var(--muted-ochre),0.2)] text-[var(--muted-ochre)] text-xs font-bold">
                <span className="material-symbols-outlined text-sm">verified</span> Claim-oriented onboarding
              </div>
            ) : null}
          </div>

          <div className="bg-[var(--cream)] rounded-3xl border border-[rgba(191,179,163,0.3)] p-6 sm:p-10 shadow-2xl">
            {error && (
              <div className="bg-error-container text-on-error-container border border-error/20 px-4 py-3 rounded-lg mb-6 text-sm font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label htmlFor="businessName" className="block text-sm font-medium text-on-surface-variant mb-1">Business Name *</label>
                <input
                  id="businessName"
                  name="businessName"
                  type="text"
                  required
                  value={form.businessName}
                  onChange={handleChange}
                  className="input-field"
                  placeholder="Your Business / Platform Name"
                />
              </div>

              <div>
                <label htmlFor="category" className="block text-sm font-medium text-on-surface-variant mb-1">Category *</label>
                <select
                  id="category"
                  name="category"
                  required
                  value={form.category}
                  onChange={handleChange}
                  className="input-field"
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ownerName" className="block text-sm font-medium text-on-surface-variant mb-1">Owner Name *</label>
                <input
                  id="ownerName"
                  name="ownerName"
                  type="text"
                  required
                  value={form.ownerName}
                  onChange={handleChange}
                  className="input-field"
                  placeholder="Your full name"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-on-surface-variant mb-1">Email *</label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    required
                    value={form.email}
                    onChange={handleChange}
                    className="input-field"
                    placeholder="business@example.com"
                  />
                </div>
                <div>
                  <label htmlFor="phone" className="block text-sm font-medium text-on-surface-variant mb-1">Phone *</label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    required
                    value={form.phone}
                    onChange={handleChange}
                    className="input-field"
                    placeholder="+1 (555) 000-0000"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="city" className="block text-sm font-medium text-on-surface-variant mb-1">City *</label>
                <input
                  id="city"
                  name="city"
                  type="text"
                  required
                  value={form.city}
                  onChange={handleChange}
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-on-surface-variant mb-1">Password *</label>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={form.password}
                  onChange={handleChange}
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="confirmPassword" className="block text-sm font-medium text-on-surface-variant mb-1">Confirm Password *</label>
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={form.confirmPassword}
                  onChange={handleChange}
                  className="input-field"
                />
              </div>

              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm text-[var(--soft-stone)]">
                  <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
                  Show password
                </label>
                <button type="button" onClick={() => navigate('/login')} className="text-sm text-[var(--soft-stone)] hover:text-[var(--warm-ink)] transition-colors">
                  Already have an account?
                </button>
              </div>

              {codeSent && (
                <div>
                  <label htmlFor="verificationCode" className="block text-sm font-medium text-on-surface-variant mb-1">
                    Email Verification Code *
                  </label>
                  <input
                    id="verificationCode"
                    name="verificationCode"
                    type="text"
                    inputMode="numeric"
                    required
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value)}
                    placeholder="Enter 6-digit code sent to your email"
                    className="input-field"
                  />
                </div>
              )}

              <button type="submit" disabled={loading} className="w-full bg-white text-black font-headline text-sm font-bold py-3.5 rounded-xl hover:bg-[var(--warm-sand)] transition-colors shadow-sm disabled:opacity-60">
                {loading
                  ? (codeSent ? 'Creating account...' : 'Sending code...')
                  : (codeSent ? 'Verify & Create Account' : 'Send Verification Code')}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
