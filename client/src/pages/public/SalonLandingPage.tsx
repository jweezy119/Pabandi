import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowRight, Gem, Scissors, Sparkles } from 'lucide-react';
import { SalonNav } from '../../components/salon/SalonNav';
import { SalonShowcase } from '../../components/salon/SalonShowcase';
import SalonWhatsAppQrWidget from '../../components/salon/SalonWhatsAppQrWidget';
import '../../components/salon/SalonShared.css';
import './SalonLandingPage.css';

const TYPES = [
  {
    icon: <Scissors className="h-6 w-6" aria-hidden="true" />,
    title: 'Hair & Beauty',
    copy: 'Chairs, stylists, color history and deposits in one calm board.',
  },
  {
    icon: <Sparkles className="h-6 w-6" aria-hidden="true" />,
    title: 'Nail Studio',
    copy: 'Book each chair and protect the slot with a simple deposit.',
  },
  {
    icon: <Gem className="h-6 w-6" aria-hidden="true" />,
    title: 'Spa & Wellness',
    copy: 'Treatments, therapists and protected bookings without a client app.',
  },
];

const STEPS = [
  {
    label: '01',
    title: 'Set your week',
    copy: 'Add services, stylists and chairs. Keep the daily view to what the salon needs today.',
  },
  {
    label: '02',
    title: 'Share a booking link',
    copy: 'Guests open it on WhatsApp, choose a time and pay the deposit directly.',
  },
  {
    label: '03',
    title: 'Protect the chair',
    copy: 'A pending deposit locks the slot. The owner confirms it with a receipt.',
  },
];

const PLANS = [
  {
    name: 'Starter',
    price: 'Free',
    copy: 'For one salon testing a calmer booking day.',
    cta: 'Start free',
  },
  {
    name: 'Growth',
    price: 'Per booking',
    copy: 'For teams with more chairs, stylists and bridal events.',
    cta: 'See Growth',
    featured: true,
  },
  {
    name: 'Full CRM',
    price: 'Advanced',
    copy: 'For salons that want the full pipeline behind the front desk.',
    cta: 'Talk to us',
  },
];

export default function SalonLandingPage() {
  const [searchParams] = useSearchParams();
  const publicWaPhone = searchParams.get('wa') || '';
  const publicSalonName = searchParams.get('salon') || 'Pabandi Salon';
  const publicCountry = (searchParams.get('country') || 'PK').toUpperCase() === 'US' ? 'US' : 'PK';

  return (
    <div className="salon-landing">
      <a href="#main" className="salon-skip-link">Skip to content</a>
      <Helmet>
        <title>Salon &amp; Beauty Booking | Pabandi</title>
        <meta
          name="description"
          content="Chair schedules, WhatsApp booking links and protected deposits for busy salons. No client app required."
        />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Salon & Beauty Booking · Protected Deposits | Pabandi" />
        <meta
          property="og:description"
          content="Chair schedules, WhatsApp booking links and Protected Deposits for busy salons. No client app required."
        />
        <meta property="og:url" content="https://pabandi.com/salon" />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content="Salon & Beauty Booking · Protected Deposits | Pabandi" />
        <meta
          name="twitter:description"
          content="Chair schedules, WhatsApp booking links and Protected Deposits for busy salons."
        />
      </Helmet>

      <SalonNav ctaLabel="Owner login" ctaTo="/contact/salon/login" />

      <main id="main">
        <section className="salon-hero">
          <div className="salon-hero-inner">
            <p className="salon-eyebrow">Booking &amp; protected deposits for busy salons</p>
            <h1>Protected Deposits for Busy Salons</h1>
            <p className="salon-hero-sub">
              Chair schedule, WhatsApp booking links, and direct Raast/JazzCash deposits. No client app required.
            </p>
            <div className="salon-hero-ctas">
              <Link to="/signup?module=contact" className="salon-btn salon-btn-primary">
                Get started free
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="#how-it-works" className="salon-btn salon-btn-secondary">
                See how it works
              </a>
            </div>
            <div className="salon-hero-proof">
              <span><ShieldCheckSmall /> Protected deposits</span>
              <span><CheckSmall /> No client app</span>
              <span><MessageCircleIcon /> WhatsApp first</span>
            </div>
          </div>
        </section>

        <div className="salon-showcase-wrap">
          <SalonShowcase />
        </div>

        <section className="salon-section">
          <div className="mx-auto max-w-4xl px-4">
            <SalonWhatsAppQrWidget
              salonName={publicSalonName}
              whatsappPhone={publicWaPhone}
              country={publicCountry}
              showFloatingButton={Boolean(publicWaPhone)}
            />
          </div>
        </section>

        <section id="salon-types" className="salon-section">
          <div className="salon-section-head">
            <p className="salon-eyebrow">Built for real salons</p>
            <h2>One calm desk for every service</h2>
            <p>The same Simple Mode works for a two-chair nail studio and a three-stylist hair salon.</p>
          </div>
          <div className="salon-type-grid">
            {TYPES.map((type) => (
              <article className="salon-type-card" key={type.title}>
                <span className="salon-type-icon">{type.icon}</span>
                <h3>{type.title}</h3>
                <p>{type.copy}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="salon-section salon-section-alt">
          <div className="salon-section-head">
            <p className="salon-eyebrow">How it works</p>
            <h2>Less chair-time admin, more chair time</h2>
            <p>Set the board once, send one link, and let the deposit protect the appointment.</p>
          </div>
          <div className="salon-step-grid">
            {STEPS.map((step) => (
              <article className="salon-step" key={step.label}>
                <span className="salon-step-number">{step.label}</span>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="pricing" className="salon-section">
          <div className="salon-section-head">
            <p className="salon-eyebrow">Simple pricing</p>
            <h2>Start with the front desk. Grow when you need to.</h2>
            <p>The daily salon view is the same. Advanced CRM tools stay behind the toggle.</p>
          </div>
          <div className="salon-plan-grid">
            {PLANS.map((plan) => (
              <article className={`salon-plan${plan.featured ? ' salon-plan-featured' : ''}`} key={plan.name}>
                {plan.featured ? <span className="salon-plan-badge">Most popular</span> : null}
                <h3>{plan.name}</h3>
                <p className="salon-plan-price">{plan.price}</p>
                <p>{plan.copy}</p>
                <Link to="/pricing" className={`salon-btn ${plan.featured ? 'salon-btn-light' : 'salon-btn-secondary'}`}>
                  {plan.cta}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        </section>

        <section className="salon-trust-strip" aria-labelledby="salon-trust-title">
          <div>
            <p className="salon-eyebrow">For salon owners</p>
            <h2 id="salon-trust-title">Protected Deposits · Verified receipts · Built for humans and AI agents</h2>
            <p>The public salon flow stays simple. Owners can open Trust Passport for the deeper assurance layer.</p>
          </div>
          <Link to="/trust/passports" className="salon-btn salon-btn-secondary">
            Trust Passport
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </main>

      <footer className="salon-footer">
        <div className="salon-footer-inner">
          <div>
            <p className="salon-footer-brand">Pabandi <span>Salon</span></p>
            <p className="salon-footer-copy">Booking &amp; protected deposits for busy salons.</p>
          </div>
          <nav aria-label="Footer">
            <Link to="/salon">Home</Link>
            <a href="#salon-types">Salon types</a>
            <a href="#how-it-works">How it works</a>
            <Link to="/pricing">Pricing</Link>
            <Link to="/contact/salon/login">Owner login</Link>
          </nav>
          <p className="salon-footer-legal">© {new Date().getFullYear()} Pabandi. All rights reserved.</p>
        </div>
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