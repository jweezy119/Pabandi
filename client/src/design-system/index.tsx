export const tokens = {
  // These tokens are consumed by inline styles, which dark-theme CSS cannot
  // override. Every value is therefore a CSS variable that flips with the
  // active theme instead of a hardcoded light-mode literal.
  color: {
    background: 'var(--pab-bg)',
    surface: 'var(--pab-surface)',
    surfaceTint: 'color-mix(in srgb, var(--pab-surface) 40%, transparent)',
    surfaceContainer: 'var(--warm-sand)',
    border: 'var(--pab-border)',
    borderSubtle: 'rgba(191,179,163,0.2)',
    borderTint: 'color-mix(in srgb, var(--pab-border) 40%, transparent)',
    primary: 'var(--pab-accent)',
    primaryHover: 'var(--pab-accent-hover)',
    primaryTint: 'color-mix(in srgb, var(--pab-accent) 13%, transparent)',
    secondary: 'var(--sage)',
    accent: 'var(--muted-ochre)',
    success: 'var(--pab-success)',
    warning: 'var(--pab-warning)',
    danger: 'var(--pab-danger)',
    // Hex-opacity concatenation (`danger + '15'`) no longer works once the
    // token is a var(), so expose the tint and border as first-class tokens.
    dangerTint: 'color-mix(in srgb, var(--pab-danger) 15%, transparent)',
    dangerBorder: 'color-mix(in srgb, var(--pab-danger) 30%, transparent)',
    text: 'var(--pab-text)',
    textMuted: 'var(--pab-muted)',
    textDim: 'var(--soft-stone)',
  },
  radius: {
    sm: '6px',
    md: '12px',
    lg: '16px',
    xl: '20px',
    full: '9999px',
  },
  space: {
    xs: '4px',
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '24px',
    '2xl': '32px',
    '3xl': '48px',
  },
  font: {
    body: "Inter, ui-sans-serif, system-ui, -apple-system, sans-serif",
    mono: "'Fira Code', 'JetBrains Mono', monospace",
    display: "'Inter', ui-sans-serif, system-ui, sans-serif",
  },
  shadow: {
    sm: 'var(--shadow-soft)',
    md: 'var(--shadow-soft)',
    lg: 'var(--shadow-lift)',
    glow: '0 0 20px rgba(99, 102, 241, 0.35)',
  },
  easing: {
    out: 'cubic-bezier(0,0,0.2,1)',
    spring: 'cubic-bezier(0.34,1.56,0.64,1)',
    emphatic: 'cubic-bezier(0.16,1,0.3,1)',
  },
  breakpoints: {
    sm: '640px',
    md: '768px',
    lg: '1024px',
    xl: '1280px',
    '2xl': '1536px',
  },
};

type Variant = 'default' | 'ghost' | 'outline' | 'primary';

type ButtonProps = {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  style?: React.CSSProperties;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
};

export function Button({ children, onClick, variant = 'default', size = 'md', className = '', disabled = false, type = 'button', style, loading = false, leftIcon, rightIcon }: ButtonProps) {
  const base = [
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-300 cursor-pointer',
    disabled ? 'opacity-50 cursor-not-allowed' : '',
  ].join(' ');

  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
  };

  const variants: Record<Variant, string> = {
    default: 'bg-[var(--clay)] text-[var(--pab-on-accent)] shadow-[var(--shadow-btn)] hover:bg-[var(--terracotta)] hover:shadow-[var(--shadow-btn-hover)] active:scale-[0.98]',
    ghost: 'bg-transparent text-[var(--warm-ink)] border border-[rgba(191,179,163,0.4)] hover:bg-[var(--warm-sand)]/50',
    outline: 'bg-transparent text-[var(--warm-ink)] border border-[var(--clay)]/50 hover:border-[var(--clay)] hover:bg-[var(--clay)]/10',
    primary: 'bg-gradient-to-r from-[var(--pab-accent)] to-[var(--pab-accent-hover)] text-[var(--pab-on-accent)] shadow-[var(--shadow-btn)] hover:shadow-[var(--shadow-btn-hover)] active:scale-[0.98]',
  };

  return (
    <button onClick={onClick} type={type} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} style={style} disabled={disabled || loading}>
      {loading ? (
        <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      ) : (
        <>
          {leftIcon}
          {children}
          {rightIcon}
        </>
      )}
    </button>
  );
}

type ChipProps = {
  children: React.ReactNode;
  tone?: 'success' | 'info' | 'danger' | 'warning';
  className?: string;
};

const chipTones: Record<NonNullable<ChipProps['tone']>, string> = {
  success: 'bg-emerald-500/15 text-[var(--pab-tone-success)] border-emerald-400/20',
  info: 'bg-indigo-500/15 text-[var(--pab-tone-info)] border-indigo-400/20',
  danger: 'bg-rose-500/15 text-[var(--pab-tone-danger)] border-rose-400/20',
  warning: 'bg-amber-500/15 text-[var(--pab-tone-warning)] border-amber-400/20',
};

export function Chip({ children, tone = 'info', className = '' }: ChipProps) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wide ${chipTones[tone]} ${className}`}>
      {children}
    </span>
  );
}

type SurfaceProps = {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
};

export function Surface({ children, className = '', style, onClick }: SurfaceProps) {
  return (
    <div
      className={`rounded-2xl border border-[rgba(191,179,163,0.35)] bg-white/70 p-5 backdrop-blur-xl shadow-[var(--shadow-soft)] transition-all duration-200 hover:-translate-y-[2px] hover:border-[rgba(191,179,163,0.55)] ${onClick ? 'cursor-pointer' : ''} ${className}`}
      style={style}
      onClick={onClick}
    >
      {children}
    </div>
  );
}

type CalloutProps = {
  children: React.ReactNode;
  accent: string;
};

export function Callout({ children, accent }: CalloutProps) {
  return (
    <Surface style={{ borderLeft: `4px solid ${accent}` }}>{children}</Surface>
  );
}

type JsonBlockProps = {
  data: unknown;
};

export function JsonBlock({ data }: JsonBlockProps) {
  const raw = JSON.stringify(data, null, 2);
  const highlighted = raw.replace(
    /(\"(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\\"])*\"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
    (match) => {
      let cls = 'text-sky-200';
      if (/^\"/.test(match)) {
        cls = /:$/.test(match) ? 'text-indigo-200' : 'text-emerald-200';
      } else if (/true|false/.test(match)) {
        cls = 'text-amber-200';
      } else if (/null/.test(match)) {
        cls = 'text-red-200';
      }
      return `<span class="${cls}">${match}</span>`;
    }
  );

  return (
    <pre
      className="overflow-x-auto rounded-lg bg-black/30 p-4 text-[13px] leading-relaxed text-slate-100"
      style={{ fontFamily: tokens.font.mono }}
      dangerouslySetInnerHTML={{ __html: highlighted }}
    />
  );
}

type SectionProps = {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
};

export function Section({ title, description, children, className = '' }: SectionProps) {
  return (
    <section className={`mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 ${className}`}>
      <h2 className="text-center text-3xl font-bold tracking-tight text-[var(--warm-ink)]">{title}</h2>
      {description ? (
        <p className="mx-auto mt-2 max-w-2xl text-center text-[var(--soft-stone)]">{description}</p>
      ) : null}
      {children ? <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div> : null}
    </section>
  );
}

type StackProps = {
  children: React.ReactNode;
  className?: string;
};

export function Stack({ children, className = '' }: StackProps) {
  return <div className={`flex flex-col gap-4 ${className}`}>{children}</div>;
}

type CodeBlockProps = {
  code: string;
  language?: string;
};

export function CodeBlock({ code, language = 'json' }: CodeBlockProps) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/30 p-4">
      <div className="mb-2 text-xs font-semibold text-slate-400">{language.toUpperCase()}</div>
      <pre
        className="overflow-x-auto text-[13px] leading-relaxed text-slate-100"
        style={{ fontFamily: tokens.font.mono }}
      >
        {code}
      </pre>
    </div>
  );
}

type BadgeProps = {
  children: React.ReactNode;
  tone?: 'success' | 'warning' | 'danger' | 'info';
  className?: string;
  style?: React.CSSProperties;
};

const badgeTones: Record<NonNullable<BadgeProps['tone']>, string> = {
  success: 'bg-emerald-500/15 text-[var(--pab-tone-success)] border-emerald-400/25',
  warning: 'bg-amber-500/15 text-[var(--pab-tone-warning)] border-amber-400/25',
  danger: 'bg-rose-500/15 text-[var(--pab-tone-danger)] border-rose-400/25',
  info: 'bg-indigo-500/15 text-[var(--pab-tone-info)] border-indigo-400/25',
};

export function Badge({ children, tone = 'info', className = '', style }: BadgeProps) {
  return (
    <span className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-bold tracking-wide ${badgeTones[tone]} ${className}`} style={style}>
      {children}
    </span>
  );
}

type GlassCardProps = {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  hover?: boolean;
  lift?: boolean;
};

export function GlassCard({ children, className = '', style, hover = true, lift = true }: GlassCardProps) {
  const motion = lift && hover ? 'transition-all duration-200 hover:-translate-y-[3px] hover:shadow-2xl hover:shadow-indigo-500/10' : '';
  const base = 'rounded-3xl border border-outline-variant/20 bg-surface-container-low';
  return (
    <div className={`${base} ${hover ? 'hover:bg-surface-container-high' : ''} ${motion} ${className}`} style={style}>
      {children}
    </div>
  );
}
