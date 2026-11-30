export function StatusChip({ status, variant, size = 'md', className = '' }: {
  status: string;
  variant?: 'scheduled' | 'in-progress' | 'complete' | 'cancelled' | 'missed' | 'draft' | 'sent' | 'paid' | 'overdue' | 'won' | 'lost' | 'lead' | 'qualified' | 'proposal' | 'negotiation';
  size?: 'sm' | 'md';
  className?: string;
}) {
  const STATUS_VARIANTS: Record<string, { bg: string; color: string; label: string }> = {
    // Tone inks are deliberately darker than the fills they sit on: a 15%
    // tint of the same accent used to yield ~2:1 text contrast.
    scheduled: { bg: 'rgba(217,168,84,0.15)', color: 'var(--pab-tone-warning)', label: 'Scheduled' },
    'in-progress': { bg: 'rgba(201,123,90,0.12)', color: 'var(--pab-tone-primary)', label: 'In Progress' },
    complete: { bg: 'rgba(138,154,123,0.15)', color: 'var(--pab-tone-success)', label: 'Complete' },
    cancelled: { bg: 'rgba(191,179,163,0.2)', color: 'var(--pab-muted)', label: 'Cancelled' },
    missed: { bg: 'rgba(212,165,165,0.15)', color: 'var(--pab-tone-danger)', label: 'Missed' },
    draft: { bg: 'rgba(191,179,163,0.15)', color: 'var(--pab-muted)', label: 'Draft' },
    sent: { bg: 'rgba(217,168,84,0.15)', color: 'var(--pab-tone-warning)', label: 'Sent' },
    paid: { bg: 'rgba(138,154,123,0.15)', color: 'var(--pab-tone-success)', label: 'Paid' },
    overdue: { bg: 'rgba(212,165,165,0.15)', color: 'var(--pab-tone-danger)', label: 'Overdue' },
    won: { bg: 'rgba(138,154,123,0.15)', color: 'var(--pab-tone-success)', label: 'Won' },
    lost: { bg: 'rgba(212,165,165,0.12)', color: 'var(--pab-tone-danger)', label: 'Lost' },
    lead: { bg: 'rgba(184,201,212,0.2)', color: 'var(--pab-tone-info)', label: 'Lead' },
    qualified: { bg: 'rgba(217,168,84,0.15)', color: 'var(--pab-tone-warning)', label: 'Qualified' },
    proposal: { bg: 'rgba(201,123,90,0.12)', color: 'var(--pab-tone-primary)', label: 'Proposal' },
    negotiation: { bg: 'rgba(168,90,60,0.15)', color: 'var(--pab-tone-primary)', label: 'Negotiation' },
  };

  const normalized = (status || '').toLowerCase().replace(/\s+/g, '-');
  const config = variant ? STATUS_VARIANTS[variant] : STATUS_VARIANTS[normalized] || STATUS_VARIANTS.draft;
  const label = variant ? config.label : status;

  const sizeStyles = {
    sm: { padding: '2px 8px', fontSize: '10px' },
    md: { padding: '3px 10px', fontSize: '11px' },
  };

  const borderOpacity = config.bg.includes('0.15') ? 30 : config.bg.includes('0.12') ? 25 : 30;

  return (
    <span
      className={`inline-flex items-center font-bold uppercase tracking-wider rounded-full ${className}`}
      style={{
        ...sizeStyles[size],
        backgroundColor: config.bg,
        color: config.color,
        fontFamily: 'var(--font-label)',
        letterSpacing: '0.04em',
        // The previous string built `rgba(, 0.3)` — invalid CSS, so chips had
        // no border at all. currentColor keeps the border in the active theme.
        border: `1px solid color-mix(in srgb, currentColor ${borderOpacity}%, transparent)`,
      }}
    >
      {label}
    </span>
  );
}
