import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { ThemeToggle } from '../ThemeToggle';

interface SalonNavProps {
  ctaLabel?: string;
  ctaTo?: string;
  typesHref?: string;
  howItWorksHref?: string;
}

const DEFAULT_LINKS = [
  { label: 'Salon types', href: '#salon-types' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Pricing', href: '/pricing' },
];

export function SalonNav({
  ctaLabel = 'Owner login',
  ctaTo = '/contact/salon/login',
  typesHref = '#salon-types',
  howItWorksHref = '#how-it-works',
}: SalonNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const links = [
    { label: 'Salon types', href: typesHref },
    { label: 'How it works', href: howItWorksHref },
    { label: 'Pricing', href: '/pricing' },
  ];

  return (
    <header className="salon-nav">
      <div className="salon-nav-inner">
        <Link to="/salon" className="salon-logo">
          <span className="salon-logo-mark" aria-hidden="true">◈</span>
          <span className="salon-logo-word">Pabandi</span>
          <span className="salon-logo-sub">Salon</span>
        </Link>

        <nav className="salon-nav-links" aria-label="Salon navigation">
          {links.map((link) =>
            link.href.startsWith('/') ? (
              <Link key={link.label} to={link.href} className="salon-nav-link">
                {link.label}
              </Link>
            ) : (
              <a key={link.label} href={link.href} className="salon-nav-link">
                {link.label}
              </a>
            ),
          )}
        </nav>

        <div className="salon-nav-actions">
          <ThemeToggle className="hidden sm:inline-flex" />
          <Link to={ctaTo} className="salon-nav-cta">
            {ctaLabel}
          </Link>
          <button
            type="button"
            className="salon-menu-btn"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="salon-mobile-menu"
          >
            {menuOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div className="salon-mobile-menu" id="salon-mobile-menu">
          <nav className="salon-mobile-links" aria-label="Mobile salon navigation">
            {links.map((link) =>
              link.href.startsWith('/') ? (
                <Link key={link.label} to={link.href} onClick={() => setMenuOpen(false)}>
                  {link.label}
                </Link>
              ) : (
                <a key={link.label} href={link.href} onClick={() => setMenuOpen(false)}>
                  {link.label}
                </a>
              ),
            )}
          </nav>
          <Link to={ctaTo} className="salon-mobile-cta" onClick={() => setMenuOpen(false)}>
            {ctaLabel}
          </Link>
          <button
            type="button"
            className="salon-mobile-theme"
            onClick={() => {
              toggleTheme();
              setMenuOpen(false);
            }}
          >
            {isDark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            {isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          </button>
          <p className="salon-mobile-note">
            Protected deposits · Verified receipts · No client app required
          </p>
        </div>
      ) : null}
    </header>
  );
}