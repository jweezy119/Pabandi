import { Link } from 'react-router-dom';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'pbn';
  size?: 'sm' | 'md' | 'lg';
  href?: string;
  icon?: string;
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  href,
  icon,
  loading = false,
  className = '',
  children,
  disabled,
  style,
  ...props
}: ButtonProps) {
  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs gap-1.5',
    md: 'px-5 py-2.5 text-sm gap-2',
    lg: 'px-7 py-3.5 text-base gap-2.5',
  };

  const variantStyles: Record<string, React.CSSProperties> = {
    primary: {
      // --pab-accent and --pab-on-accent flip together, so the pair stays
      // readable in light, dark and the glass dashboard shell.
      background: loading ? 'var(--soft-stone)' : 'var(--pab-accent)',
      color: 'var(--pab-on-accent)',
      boxShadow: loading ? 'none' : 'var(--shadow-btn)',
      border: 'none',
    },
    secondary: {
      background: 'var(--warm-sand)',
      color: 'var(--warm-ink)',
      boxShadow: 'var(--shadow-soft)',
      border: '1px solid var(--pab-border)',
    },
    danger: {
      background: 'var(--pab-danger)',
      color: 'var(--pab-on-accent)',
      boxShadow: 'var(--shadow-btn)',
      border: 'none',
    },
    pbn: {
      background: 'var(--pbn-accent, #4fd1c5)',
      color: 'var(--pbn-on-accent, #06231f)',
      boxShadow: 'var(--shadow-btn)',
      border: 'none',
    },
    ghost: {
      background: 'transparent',
      color: 'var(--soft-stone)',
      boxShadow: 'none',
      border: '1px solid transparent',
    },
  };

  const combinedClass = [
    'inline-flex items-center justify-center rounded-full font-bold',
    'transition-all duration-150',
    'select-none',
    sizeClasses[size],
    disabled || loading ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
    loading ? 'relative' : '',
    className,
  ].join(' ');

  const combinedStyle: React.CSSProperties = {
    ...variantStyles[variant],
    transitionTimingFunction: 'var(--ease-clay)',
    ...style,
  };

  const content = loading ? (
    <span className="material-symbols-outlined text-[16px] animate-spin" style={{ animationDuration: '1s' }}>
      sync
    </span>
  ) : (
    (<>
      {icon && <span className="material-symbols-outlined text-[18px] align-[-3px]">{icon}</span>}
      {children}
    </>)
  );

  if (href) {
    return (
      <Link to={href} className={combinedClass} style={combinedStyle}>
        {content}
      </Link>
    );
  }

  return (
    <button className={combinedClass} style={combinedStyle} disabled={disabled} {...props}>
      {content}
    </button>
  );
}
