import { Link } from 'react-router-dom';
import {
  Button,
  Chip,
  Surface,
  Section,
  Stack,
  Badge,
  tokens,
} from '../design-system';

const trustLayers = [
  {
    title: 'Behavioral History',
    body: 'Analyze booking ledgers across the network. Chronic no-shows and cancel timing are calculated into an exact reliability metric.',
  },
  {
    title: 'Verified Identity (KYC)',
    body: 'Government-grade ID verification filters bots. Check-ins are verified with GPS plus timestamp—no location tracking outside appointments.',
  },
  {
    title: 'Social Graph Analytics',
    body: 'Verified LinkedIn, Fiverr, Upwork, and Meta account age/ratings lower no-show probability and boost trust scores.',
  },
  {
    title: 'On-Chain Footprint',
    body: 'Web3 wallet behavior is treated as the strongest commitment signal. Solana escrow participation is measurable and immutable.',
  },
];

const enterpriseCards = [
  { title: '99.99% Uptime SLA', body: 'Globally distributed infrastructure keeps booking flows available during traffic spikes.' },
  { title: 'TypeScript SDK', body: 'Drop-in package for Node.js and browser apps to access risk scoring and Web3 payments.' },
  { title: 'Pay-As-You-Go', body: 'API billing by exact usage, with fiat and $PAB settlement options for developers.' },
];

const web3Cards = [
  { title: 'Trustless Escrow', body: 'Solana smart contracts lock deposits and release upon verified booking outcomes.' },
  { title: '$PAB Token Rewards', body: 'Reliability is rewarded. Check-ins and honored bookings earn $PAB automatically.' },
  { title: 'Instant Payouts', body: 'Settlement on Solana moves from event to buyer/seller in milliseconds.' },
];

export default function TechnologyPage() {
  return (
    <div
      className="min-h-screen text-[var(--warm-ink)] antialiased"
      style={{ background: tokens.color.background, fontFamily: tokens.font.body }}
    >
      {/* Hero */}
      <section className="relative overflow-hidden px-4 pt-20 pb-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl text-center">
          <Chip tone="info">Next-Generation Infrastructure</Chip>
          <h1
            className="mt-6 text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl"
            style={{
              background: 'linear-gradient(135deg, white 0%, var(--clay) 50%, var(--dusty-rose) 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            WhatsApp-native commerce escrow layer.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg font-medium text-[var(--warm-ink)]">
            Zero training for merchants and buyers. AI-backed booking support, contactless escrow checkout, and verified commitment for the informal economy.
          </p>
        </div>
      </section>

      {/*
        WAS: "Breakthrough AI Risk Engine" / "Machine learning models analyze
        booking behavior… to assign precise deposit logic."

        There is no ML model behind deposit decisions. Deposits come from the
        explainable weighted ensemble described in trust-weights.ts, plus the
        business's own threshold setting. Claiming machine learning here is the
        same misrepresentation as the four models, on a page whose audience is
        technical — who will check.

        Renamed to what it is. "Rule-based risk engine" is a less exciting
        heading and an accurate one.
      */}
      <Section
        title="Risk Engine — Explainable By Design"
        description="Estimate no-show risk from behaviour you can see, then apply safeguards only where the risk is real."
      >
        <Surface className="flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-[var(--warm-ink)]">
            A weighted ensemble scores punctuality, payment behaviour, disputes and
            cancellations. Deposits follow from that score and the threshold you
            set — and every score change is logged with the inputs that produced
            it, so a customer can be told exactly why.
          </p>
          <Stack>
            <div className="flex items-start gap-3">
              <Badge tone="success">Predictive</Badge>
              <p className="text-sm text-[var(--warm-ink)]">Identifies high-risk bookings from historical patterns before confirmation.</p>
            </div>
            <div className="flex items-start gap-3">
              <Badge tone="info">Dynamic</Badge>
              <p className="text-sm text-[var(--warm-ink)]">Requires deposits only when risk thresholds are exceeded.</p>
            </div>
          </Stack>
        </Surface>
      </Section>

      {/* Trust Matrix */}
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-12">
          <Chip tone="info">The 4 Data Layers</Chip>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-[var(--warm-ink)]">The Trust Matrix Engine</h2>
          <p className="mt-3 text-[var(--warm-ink)]">Fuses four verifiable signals into a single cryptographic trust standard.</p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {trustLayers.map((item) => (
            <Surface key={item.title} className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-[var(--warm-ink)]">{item.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--warm-ink)]">{item.body}</p>
            </Surface>
          ))}
        </div>
      </section>

      {/* Enterprise API */}
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-[rgba(191,179,163,0.15)] bg-[var(--warm-sand)] p-6 sm:p-8 backdrop-blur-xl">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <Chip tone="success">Developer First</Chip>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-[var(--warm-ink)]">Enterprise-Grade API & SDKs</h2>
            <p className="mt-3 text-[var(--warm-ink)]">
              Integrate trust scoring and Solana escrow directly into your stack.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {enterpriseCards.map((item) => (
              <Surface key={item.title} className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-[var(--warm-ink)]">{item.title}</h3>
                <p className="text-xs leading-relaxed text-[var(--warm-ink)]">{item.body}</p>
              </Surface>
            ))}
          </div>
        </div>
      </section>

      {/* Vendor-neutral AI */}
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:items-center">
          <Stack>
            <Chip tone="warning">Portable AI</Chip>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--warm-ink)] sm:text-3xl">
              Intelligence that survives a provider outage.
            </h2>
            <p className="text-[var(--warm-ink)]">
              AI work goes through a provider router with automatic fallback. No single model vendor is required for classification, copy, or concierge requests.
            </p>
            <Stack>
              <div className="flex items-start gap-3">
                <Badge tone="info">Provider chain</Badge>
                <p className="text-sm text-[var(--warm-ink)]">Configured providers are tried in order; a failed one sits out briefly instead of blocking every request.</p>
              </div>
              <div className="flex items-start gap-3">
                <Badge tone="warning">Deterministic fallback</Badge>
                <p className="text-sm text-[var(--warm-ink)]">When no model is available, rule-based results keep the core booking flow working.</p>
              </div>
            </Stack>
          </Stack>

          <Surface className="flex flex-col gap-3">
            <div className="flex items-center justify-between rounded-xl border border-[rgba(191,179,163,0.15)] bg-[var(--warm-ink)]/20 p-4">
              <span className="text-sm text-[var(--warm-ink)]">Model-agnostic router</span>
              <Badge tone="success">Configurable</Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[rgba(191,179,163,0.15)] bg-[var(--warm-ink)]/20 p-4">
              <span className="text-sm text-[var(--warm-ink)]">Receipt OCR</span>
              <Badge tone="success">NVIDIA / Gemini</Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[rgba(191,179,163,0.15)] bg-[var(--warm-ink)]/20 p-4">
              <span className="text-sm text-[var(--warm-ink)]">Human review queue</span>
              <span className="text-sm font-bold text-[var(--terracotta)]">Always available</span>
            </div>
          </Surface>
        </div>
      </section>

      {/* Solana Web3 */}
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:items-center">
          <Surface className="order-2 md:order-1 flex flex-col gap-3">
            {web3Cards.map((item) => (
              <div key={item.title} className="flex items-start gap-3">
                <Badge tone="success">{item.title}</Badge>
                <p className="text-sm text-[var(--warm-ink)]">{item.body}</p>
              </div>
            ))}
          </Surface>

          <Stack className="order-1 md:order-2">
            <Chip tone="info">Solana Web3</Chip>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--warm-ink)] sm:text-3xl">
              Speed, low cost, irrevocable commitment.
            </h2>
            <p className="text-[var(--warm-ink)]">
              The $PAB token rewards reliability, while smart contracts keep deposits protected until verified booking outcomes occur.
            </p>
          </Stack>
        </div>
      </section>

      {/* Pabandi Score */}
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-[rgba(191,179,163,0.15)] bg-[var(--warm-sand)] p-8 text-center backdrop-blur-xl sm:p-12">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-[var(--muted-ochre)] to-[var(--muted-ochre)] shadow-lg shadow-[var(--muted-ochre)]/20">
            <span className="text-3xl">🏆</span>
          </div>

          <h2 className="mt-6 text-3xl font-bold tracking-tight text-[var(--warm-ink)]">The Pabandi Score</h2>
          <p className="mx-auto mt-3 max-w-2xl text-[var(--warm-ink)]">
            A reputation metric from 0 to 100, computed from punctuality, payment
            behaviour, dispute rate and cancellations. Every weight is published
            in our codebase.
          </p>

          {/*
            WAS: 900+ / 700-899 / <700, labelled Elite / Reliable / Higher Risk.

            Those bands are on the old 0-1000 passport scale, which nothing wrote
            to any more. On the canonical 0-100 scale a customer with an
            excellent record scored 92 and this table would have filed them
            under "Higher Risk" — while a brand-new account sitting at the
            default 750 would have been "Elite".

            Converted to the real scale and the real boundaries (80 / 50), which
            are the ones trust-weights.ts actually uses.
          */}
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Surface className="flex flex-col items-center gap-2">
              <div className="text-2xl font-bold text-[var(--warm-ink)]">80-100</div>
              <Chip tone="success">Reliable</Chip>
            </Surface>
            <Surface className="flex flex-col items-center gap-2">
              <div className="text-2xl font-bold text-[var(--warm-ink)]">50-79</div>
              <Chip tone="info">Building</Chip>
            </Surface>
            <Surface className="flex flex-col items-center gap-2">
              <div className="text-2xl font-bold text-[var(--warm-ink)]">&lt; 50</div>
              <Badge tone="danger">Higher Risk</Badge>
            </Surface>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-3xl px-4 pb-20 text-center sm:px-6 lg:px-8">
        <h2 className="text-2xl font-bold text-[var(--warm-ink)] sm:text-3xl">Ready to experience the future of booking?</h2>
        <div className="mt-6 flex flex-wrap justify-center gap-4">
          <Link to="/"><Button>Explore Venues</Button></Link>
          <Link to="/join"><Button variant="outline">For Businesses</Button></Link>
        </div>
      </section>
    </div>
  );
}
