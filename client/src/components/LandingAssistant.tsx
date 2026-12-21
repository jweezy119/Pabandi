import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, X, Send, Sparkles } from 'lucide-react';

interface Reply {
  text: string;
  links?: { label: string; to: string }[];
}

const Q: { match: RegExp; reply: Reply }[] = [
  {
    match: /what (do you )?(do|make)|overview|pabandi\b/i,
    reply: {
      text: "Pabandi is the settlement and trust layer for hybrid commerce. It holds funds in non-custodial escrow and releases them when a project or service milestone is actually delivered, so neither side carries the risk of the other disappearing.",
      links: [
        { label: 'How the escrow flow works', to: '/guarantee' },
        { label: 'See a live proposal', to: '/p/estimate/demo' },
      ],
    },
  },
  {
    match: /escrow|hold|fund|pay only|release|when.*paid/i,
    reply: {
      text: "Funds stay escrowed until the milestone you both agreed to is marked complete. Then release happens through the agreed settlement rail. That's the whole point: you don't pay before the work is done, and the provider isn't exposed mid-project.",
      links: [
        { label: 'The Guarantee', to: '/guarantee' },
        { label: 'How trust works', to: '/sandbox' },
      ],
    },
  },
  {
    match: /rail|square|raast|solana|usdc|stripe|payment|fee|cost/i,
    reply: {
      text: "Several rails, chosen by region and use: card rails (Square, Stripe), Raast for instant Pakistan rupee transfers at zero SBP fee, and Solana USDC for on-chain escrow. Fees depend on the rail and the plan — the live proposal shows the exact breakdown before you commit.",
      links: [
        { label: 'Pricing', to: '/pricing' },
        { label: 'Live proposal demo', to: '/p/estimate/demo' },
      ],
    },
  },
  {
    match: /trust score|passport|score|reputation|verified/i,
    reply: {
      text: "Every business gets a trust score and a Trust Passport that travels with it, so a good record on one platform still counts when the client moves elsewhere. Verification is document-based, and the score updates with completed and protected bookings.",
      links: [
        { label: 'Verify a Trust Passport', to: '/verify-trust' },
        { label: 'Transparency', to: '/transparency' },
      ],
    },
  },
  {
    match: /agent|ai |api|mcp|automation|developers|integrate/i,
    reply: {
      text: "Pabandi exposes its booking, escrow and trust operations over an MCP server, so AI agents can create bookings, check escrow state and verify trust programmatically. That's the same surface your automation would call from a script.",
      links: [
        { label: 'Developers & MCP', to: '/developers' },
        { label: 'For AI developers', to: '/agents' },
      ],
    },
  },
  {
    match: /agent|agentic|ai agent|visa|payment rail|machine/i,
    reply: {
      text: "We're building for agent-initiated payment as well as human checkout: a customer's agent should be able to book and pay within limits the customer set. That work is gated on Visa's sandbox and our own secrets-handling work — worth knowing before you depend on it.",
      links: [
        { label: 'Developers & MCP', to: '/developers' },
      ],
    },
  },
  {
    match: /price|pricing|plan|subscription|cheap|free/i,
    reply: {
      text: "Pricing depends on volume, rail and whether you need the CRM layer. Rather than quote blind, the live proposal builds a real number from your project details.",
      links: [
        { label: 'Pricing', to: '/pricing' },
        { label: 'Run a simulation', to: '/p/estimate/demo' },
      ],
    },
  },
  {
    match: /start|sign ?up|join|create account|onboard/i,
    reply: {
      text: "Start with the contact module and you'll set up a workspace, then onboard the business. If you're a service provider you'll need to complete verification before you can be booked.",
      links: [
        { label: 'Get started', to: '/signup?module=contact' },
        { label: 'Business activation', to: '/business/activation' },
      ],
    },
  },
  {
    match: /contact|support|help|human|email/i,
    reply: {
      text: "For anything this can't answer, contact us and a person will pick it up. Include your business name and any project reference if you have one.",
      links: [
        { label: 'Contact us', to: '/contact' },
      ],
    },
  },
];

const FALLBACK: Reply = {
  text: "That's outside what I can answer reliably here. Try asking about escrow, trust scores, pricing, the rails we support, or AI/agent integration — or talk to a human.",
  links: [{ label: 'Contact us', to: '/contact' }],
};

function answer(q: string): Reply {
  const hit = Q.find((item) => item.match.test(q));
  return hit ? hit.reply : FALLBACK;
}

/** jsdom and older engines do not implement scrollIntoView. */
function scrollToBottom(el: HTMLElement | null): void {
  if (!el) return;
  const fn = (
    el as HTMLElement & { scrollIntoView?: (opts?: ScrollIntoViewOptions) => void }
  ).scrollIntoView;
  if (typeof fn === 'function') fn.call(el, { behavior: 'smooth', block: 'end' });
}

export function LandingAssistant() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<
    { from: 'bot' | 'user'; text: string; links?: { label: string; to: string }[] }[]
  >([
    {
      from: 'bot',
      text: "Hi — I'm the Pabandi assistant. Ask me how escrow works, what a trust score is, which payment rails we support, or how AI agents use the API.",
    },
  ]);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastBotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    scrollToBottom(lastBotRef.current);
    inputRef.current?.focus();
  }, [open, messages]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    setMessages((prev) => [...prev, { from: 'user', text }]);
    setDraft('');
    const reply = answer(text);
    setMessages((prev) => [
      ...prev,
      { from: 'bot', text: reply.text, links: reply.links },
    ]);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className="pabandi-assistant-trigger"
          onClick={() => setOpen(true)}
          aria-label="Ask Pabandi a question"
        >
          <Bot size={18} aria-hidden="true" />
          <span>Ask Pabandi</span>
        </button>
      )}

      {open && (
        <div className="pabandi-assistant" role="dialog" aria-label="Pabandi assistant">
          <div className="pabandi-assistant__head">
            <div className="pabandi-assistant__identity">
              <span className="pabandi-assistant__orb" aria-hidden="true">
                <Sparkles size={16} />
              </span>
              <div>
                <p className="pabandi-assistant__name">Pabandi Assistant</p>
                <p className="pabandi-assistant__status">
                  <span aria-hidden="true">●</span> Answers about escrow, trust, pricing and rails
                </p>
              </div>
            </div>
            <button
              type="button"
              className="pabandi-assistant__close"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="pabandi-assistant__body" ref={panelRef}>
            {messages.map((m, i) =>
              m.from === 'user' ? (
                <p key={i} className="pabandi-msg pabandi-msg--user">
                  {m.text}
                </p>
              ) : (
                <div
                  key={i}
                  className="pabandi-msg pabandi-msg--bot"
                  ref={i === messages.length - 1 ? lastBotRef : undefined}
                >
                  <p>{m.text}</p>
                  {m.links && m.links.length > 0 && (
                    <div className="pabandi-msg__links">
                      {m.links.map((l) => (
                        <Link key={l.to} to={l.to} className="pabandi-msg__link">
                          {l.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ),
            )}
          </div>

          <form
            className="pabandi-assistant__form"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <label className="sr-only" htmlFor="pabandi-assistant-input">
              Ask a question about Pabandi
            </label>
            <input
              id="pabandi-assistant-input"
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about escrow, pricing, rails…"
              autoComplete="off"
              enterKeyHint="send"
            />
            <button type="submit" disabled={!draft.trim()} aria-label="Send question">
              <Send size={16} aria-hidden="true" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
