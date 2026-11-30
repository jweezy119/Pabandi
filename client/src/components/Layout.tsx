import { Outlet, Link, useNavigate, useLocation, useNavigationType } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { PageTransition } from './PageTransition';
import GlobalAIConciergeWidget from './GlobalAIConciergeWidget';
import { NotificationBell } from './NotificationBell';
import { ModeToggle } from './ModeToggle';
import { ThemeToggle } from './ThemeToggle';
import { useAuthStore } from '../store/authStore';
import { useEffect, useState, useRef } from 'react';

function useScrolled(threshold = 12) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);
  return scrolled;
}

function DesktopNavLink({ to, children, current }: { to: string; children: React.ReactNode; current: boolean }) {
  return (
    <Link
      to={to}
      className={`font-headline text-sm transition-all duration-200 relative px-2 py-1 ${
        current ? 'text-[var(--terracotta)] font-bold scale-[1.02]' : 'text-[var(--warm-ink)] font-medium hover:text-[var(--terracotta)] hover:scale-[1.02]'
      }`}
    >
      {children}
      {current && <span className="absolute -bottom-1 left-0 w-full h-[2px] bg-[var(--clay)] rounded-full" />}
    </Link>
  );
}

function Dropdown({ label, children, current }: { label: string; children: React.ReactNode; current: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  return (
    <div className="relative" ref={ref} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        onClick={() => setOpen(!open)}
        className={`font-headline text-sm transition-all duration-200 flex items-center gap-1 px-2 py-1 ${
          current ? 'text-[var(--terracotta)] font-bold scale-[1.02]' : 'text-[var(--warm-ink)] font-medium hover:text-[var(--terracotta)] hover:scale-[1.02]'
        }`}
      >
        {label}
        <span className={`material-symbols-outlined text-[16px] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>
          expand_more
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="absolute top-full left-0 pt-3 z-40 origin-top"
              onClick={() => setOpen(false)}
            >
              <div className="bg-[#FAF6F0]/95 backdrop-blur-xl border border-[rgba(191,179,163,0.45)] rounded-2xl shadow-[var(--shadow-lift)] py-2 min-w-[190px]">
                {children}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function DropdownItem({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link
      to={to}
      className="block px-4 py-2.5 text-sm font-medium text-[var(--warm-ink)] hover:text-[var(--terracotta)] hover:bg-[var(--warm-sand)]/60 transition-all duration-150"
    >
      {children}
    </Link>
  );
}

function MobileMoreSheet({ onClose, pathname }: { onClose: () => void; pathname: string }) {
  const sections = [
    { title: 'PabandiOS Suite', items: [
      { to: '/property', icon: 'apartment', label: 'PropertyOS' },
      { to: '/capital', icon: 'account_balance', label: 'CapitalOS' },
      { to: '/trust-os', icon: 'shield', label: 'TrustOS' },
      { to: '/sandbox', icon: 'architecture', label: 'Sandbox' },
    ]},
    { title: 'Marketplace', items: [
      { to: '/live-selling', icon: 'videocam', label: 'Live Selling' },
      { to: '/hospitality', icon: 'hotel', label: 'Hospitality' },
      { to: '/freelance', icon: 'group', label: 'Freelancers' },
      { to: '/gigs', icon: 'work', label: 'Gig Board' },
      { to: '/agent-dashboard', icon: 'smart_toy', label: 'AI Agent Loop' },
      { to: '/booking', icon: 'event', label: 'BookingOS' },
    ]},
    { title: 'Trust & Money', items: [
      { to: '/trust', icon: 'verified', label: 'Trust Passports' },
      { to: '/cashout', icon: 'payments', label: 'Cash Out' },
      { to: '/payroll', icon: 'account_balance_wallet', label: 'Instant Pay' },
      { to: '/economy', icon: 'trending_up', label: 'Economy' },
      { to: '/web3', icon: 'token', label: 'Web3' },
      { to: '/protected-deposit', icon: 'shield', label: 'Protected Deposit' },
    ]},
    { title: 'Company', items: [
      { to: '/about', icon: 'info', label: 'About' },
      { to: '/contact-us', icon: 'mail', label: 'Contact Us' },
      { to: '/sharia-compliance', icon: 'menu_book', label: 'Sharia Compliance' },
      { to: '/technology', icon: 'memory', label: 'Technology' },
      { to: '/join', icon: 'storefront', label: 'List Business' },
      { to: '/developers', icon: 'code', label: 'API Docs' },
    ]},
  ];
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[70] bg-[var(--warm-ink)]/30 backdrop-blur-sm flex items-end justify-center p-2 sm:p-4 safe-area-bottom"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: '100%', opacity: 0.5 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: '100%', opacity: 0.5 }}
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        className="w-full max-w-lg max-h-[82dvh] overflow-y-auto overscroll-y-contain bg-[#FAF6F0] border border-[rgba(191,179,163,0.45)] rounded-3xl p-4 pb-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[var(--soft-stone)]/25 mx-auto mb-3" />
        <div className="flex items-center justify-between mb-3">
          <p className="font-headline font-bold text-base text-[var(--warm-ink)]">Explore Pabandi</p>
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-[var(--warm-sand)]/60 flex items-center justify-center touch-target compact-touch" aria-label="Close menu">
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
        <div className="space-y-4">
          {sections.map((sec) => (
            <div key={sec.title}>
              <p className="text-[11px] uppercase tracking-widest text-[var(--soft-stone)] font-semibold px-1 mb-1.5">{sec.title}</p>
              <div className="grid grid-cols-2 gap-2">
                {sec.items.map((it) => {
                  const current = pathname.startsWith(it.to);
                  return (
                    <Link
                      key={it.to}
                      to={it.to}
                      onClick={onClose}
                      className={`flex items-center gap-2.5 rounded-2xl px-3 py-3 transition-all touch-target active:scale-[0.98] ${current ? 'bg-[var(--clay)]/15 text-[var(--terracotta)] font-bold' : 'bg-white/80 text-[var(--warm-ink)] hover:bg-white'}`}
                    >
                      <span className="material-symbols-outlined text-[20px]">{it.icon}</span>
                      <span className="font-body text-sm font-semibold truncate">{it.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

function MobileTab({ to, icon, label, current }: { to: string; icon: string; label: string; current: boolean }) {
  return (
    <Link
      to={to}
      className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 rounded-2xl transition-colors duration-200 touch-target max-w-[80px] ${
        current
          ? 'text-[var(--terracotta)]'
          : 'text-[var(--soft-stone)] hover:text-[var(--terracotta)]'
      }`}
      aria-current={current ? 'page' : undefined}
    >
      {current && (
        <motion.span
          layoutId="public-mobile-tab-indicator"
          className="absolute inset-x-1.5 inset-y-0.5 rounded-2xl bg-[var(--clay)]/14 pointer-events-none"
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        />
      )}
      <motion.div
        whileTap={{ scale: 0.9 }}
        transition={{ type: 'spring', stiffness: 500, damping: 28 }}
        className="relative z-10 flex flex-col items-center gap-0.5"
      >
        <span className="material-symbols-outlined text-[22px]" style={{ fontVariationSettings: current ? "'FILL' 1" : "'FILL' 0" }}>
          {icon}
        </span>
        <span className={`font-body text-[10px] tracking-wide ${current ? 'font-bold' : 'font-semibold'}`}>{label}</span>
      </motion.div>
    </Link>
  );
}

function SearchSheet({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const go = () => {
    if (!q.trim()) return;
    navigate(`/search?q=${encodeURIComponent(q.trim())}`);
    onClose();
  };
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[70] bg-[var(--warm-ink)]/30 backdrop-blur-sm flex items-end md:items-center justify-center p-3 sm:p-4 safe-area-bottom"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 32, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 24, opacity: 0, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        className="w-full max-w-lg bg-[#FAF6F0] border border-[rgba(191,179,163,0.45)] rounded-3xl p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[var(--soft-stone)]/25 mx-auto mb-3 md:hidden" />
        <div className="flex items-center gap-2 rounded-2xl border border-[rgba(191,179,163,0.45)] bg-white px-3 py-2">
          <span className="material-symbols-outlined text-[var(--soft-stone)]">search</span>
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && go()}
            placeholder="Find venues, live sellers, services..."
            className="bg-transparent w-full text-sm font-body focus:outline-none text-[var(--warm-ink)]"
          />
          <button onClick={go} className="px-3.5 py-1.5 rounded-xl bg-[var(--clay)] text-white text-xs font-bold shrink-0">Search</button>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar">
          {['Chicago', 'Live Selling', 'Freelance', 'Hospitality'].map((chip) => (
            <button
              key={chip}
              onClick={() => {
                if (chip === 'Live Selling') {
                  navigate('/live-selling');
                  onClose?.();
                  return;
                }
                setQ(chip);
                go();
              }}
              className="shrink-0 px-4 py-2 rounded-xl bg-white border border-[rgba(191,179,163,0.3)] text-xs font-bold text-[var(--warm-ink)] hover:bg-[var(--warm-sand)]/50 transition-colors touch-target compact-touch"
            >
              {chip}
            </button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

export default function Layout() {
  const { isAuthenticated, user, logout, fetchWalletData } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const navType = useNavigationType();

  // Restore the previous scroll offset on BACK/FORWARD, and start at the top on a
  // NEW navigation.
  //
  // React Router deliberately does not do this, and the browser's own restoration
  // only applies to a full document load — not to client-side history changes. So
  // without it: scroll a long list, tap a row, press back, and you land at the top
  // of the list. The route changed correctly; it reads as a broken back button.
  //
  // Scroll is saved before a POP event, so this component has to be mounted before
  // the browser fires popstate. It is — the router sits above Layout.
  const scrollPositions = useRef<Record<string, number>>({});

  useEffect(() => {
    if (navType === 'POP') {
      const saved = scrollPositions.current[location.key];
      // requestAnimationFrame: the previous page's DOM is not laid out during the
      // render, so restoring synchronously measures a container that is still empty
      // and scrolls to 0.
      requestAnimationFrame(() => {
        window.scrollTo({ top: saved ?? 0, behavior: 'auto' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [location.key, navType]);

  // Record the offset for the page being LEFT, keyed by its route so POP can find
  // it. Scroll events fire at high frequency, so this is rAF-throttled.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        scrollPositions.current[location.key] = window.scrollY;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [location.key]);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [showInstall, setShowInstall] = useState(false);
  const deferredInstall = useRef<any>(null);

  useEffect(() => {
    if (isAuthenticated) {
      fetchWalletData();
    }
  }, [isAuthenticated, fetchWalletData]);

  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const handler = (e: any) => {
      e.preventDefault();
      deferredInstall.current = e;
      setShowInstall(true);
    };
    window.addEventListener('beforeinstallprompt', handler as EventListener);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', handler as EventListener);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredInstall.current) return;
    await deferredInstall.current.prompt();
    const result = await deferredInstall.current.userChoice;
    if (result.outcome === 'accepted') setShowInstall(false);
    deferredInstall.current = null;
  };

  const handleLogout = () => { logout(); navigate('/'); };

  const isAuthPage = location.pathname === '/login' || location.pathname === '/register' || location.pathname === '/forgot-password' || location.pathname.startsWith('/reset-password');
  // /booking, /freight, /property, /contact, /capital bring their own chrome
  // (DashboardLayout sidebar). Rendering the main header/footer/nav on top
  // stacks two top bars and two bottom bars — so stand down here.
  const isStandalone = /^\/(booking|freight|property|contact|capital|sitara|trust-os|coordinator|simulator|ledger|cod)(\/|$)/.test(location.pathname);
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const initials = user
    ? `${user.firstName?.[0] || user.email?.[0] || 'U'}${user.lastName?.[0] || ''}`.toUpperCase()
    : '';
  const isOwnerOrAdmin = user?.role === 'BUSINESS_OWNER' || user?.role === 'ADMIN';
  const scrolled = useScrolled();

  // Global scroll-reveal: activate any .reveal element on every route change
  // so pages get fade-up motion without wiring a ref per component.
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const els = Array.from(document.querySelectorAll<HTMLElement>('.reveal'));
    if (reduce) {
      els.forEach((el) => el.classList.add('in-view'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '-60px' },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [location.pathname]);

   return (
    <div className="bg-transparent text-on-surface font-body antialiased min-h-dvh-shell flex flex-col relative w-full overflow-x-hidden">
      {offline && (
        <div className="fixed top-0 left-0 right-0 z-[60] bg-amber-500 text-[var(--warm-ink)] text-center text-xs font-bold py-1.5 px-4">
          You are offline — some features may be limited
        </div>
      )}
      {showInstall && (
        <div className="fixed top-0 left-0 right-0 z-[60] bg-primary text-on-primary text-center text-xs font-bold py-2 px-4 flex items-center justify-center gap-3">
          <span>Install Pabandi CRM</span>
          <button onClick={handleInstall} className="px-3 py-1 rounded-lg bg-white/20 text-[var(--warm-ink)] text-xs">Install</button>
          <button onClick={() => setShowInstall(false)} className="text-[var(--warm-ink)]/70 hover:text-[var(--warm-ink)]">Dismiss</button>
        </div>
      )}
      {/* Background */}
      <div className="fixed inset-0 z-[-1] pointer-events-none overflow-hidden" style={{ background: 'var(--cream)' }}>
      </div>

      {!isAuthPage && !isStandalone && (
        <header className={`pab-fixed-chrome flex justify-between items-center w-full px-3 sm:px-6 min-h-[3.5rem] sm:min-h-[4rem] safe-area-top fixed top-0 z-40 border-b transition-all duration-300 ${scrolled ? 'bg-[var(--cream)]/88 backdrop-blur-xl border-[var(--soft-stone)]/30 shadow-sm' : 'bg-[var(--cream)]/70 backdrop-blur-xl border-[var(--soft-stone)]/20'}`}>
          <div className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated ? (
              <Link to={isOwnerOrAdmin ? '/dashboard' : '/profile'} className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[var(--clay)] text-[var(--warm-ink)] flex items-center justify-center text-xs sm:text-sm font-bold shrink-0 touch-target">
                {initials}
              </Link>
            ) : (
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[var(--warm-sand)] flex items-center justify-center shrink-0 touch-target">
                <span className="material-symbols-outlined text-[18px] sm:text-[20px] text-[var(--warm-ink)]">person</span>
              </div>
            )}
            <Link to="/" className="flex items-center gap-1.5 sm:gap-2">
              <img src="/logo-company.jpg" alt="Pabandi" className="h-5 sm:h-7 w-auto" />
              <span className="font-headline font-bold text-sm sm:text-base text-[var(--warm-ink)] hidden sm:inline">Pabandi</span>
            </Link>
          </div>

          <nav className="hidden md:flex items-center gap-2 font-headline text-sm">
            <DesktopNavLink to="/" current={location.pathname === '/'}>Home</DesktopNavLink>
            <DesktopNavLink to="/contact-us" current={location.pathname.startsWith('/partners') || location.pathname.startsWith('/contact-us')}>Contact</DesktopNavLink>
            <Dropdown label="PabandiOS Suite" current={['/booking', '/freight', '/property', '/contact', '/capital'].some((p) => location.pathname.startsWith(p))}>
              <DropdownItem to="/contact">Contact OS</DropdownItem>
              <DropdownItem to="/booking">BookingOS</DropdownItem>
              <DropdownItem to="/property">PropertyOS</DropdownItem>
              <DropdownItem to="/freight">FreightOS</DropdownItem>
              <DropdownItem to="/capital">CapitalOS</DropdownItem>
            </Dropdown>
            <Dropdown label="Money" current={['/cashout', '/payroll', '/economy', '/web3', '/revenue', '/agent-passport'].some((p) => location.pathname.startsWith(p))}>
              <DropdownItem to="/cashout">Cash Out</DropdownItem>
              <DropdownItem to="/payroll">Instant Pay</DropdownItem>
              <DropdownItem to="/economy">Economy</DropdownItem>
              <DropdownItem to="/revenue">Revenue</DropdownItem>
              <DropdownItem to="/web3">Web3</DropdownItem>
            </Dropdown>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <button onClick={() => setSearchOpen(true)} className="md:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[var(--warm-sand)]/10 backdrop-blur text-on-surface flex items-center justify-center touch-target hover:bg-white/20 active:scale-95 transition-all duration-200">
              <span className="material-symbols-outlined text-[18px] sm:text-[20px]">search</span>
            </button>
            {isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                <ModeToggle />
                <Link to="/dashboard" className="md:hidden w-9 h-9 rounded-full bg-[var(--warm-sand)]/10 flex items-center justify-center touch-target">
                  <span className="material-symbols-outlined text-[18px]">person</span>
                </Link>
                <NotificationBell />
                <Dropdown label={initials} current={false}>
                  <DropdownItem to="/dashboard">Dashboard</DropdownItem>
                  <DropdownItem to="/wallet">Wallet</DropdownItem>
                  <DropdownItem to="/notifications">🔔 Notifications</DropdownItem>
                  <DropdownItem to="/loans">Halal DeFi</DropdownItem>
                  <DropdownItem to="/mudarabah">💰 Mudarabah Profit Share</DropdownItem>
                  <DropdownItem to="/mudarabah/business">📊 Business Mudarabah</DropdownItem>
                  <DropdownItem to="/account-manager">Partner Portal</DropdownItem>
                  <DropdownItem to="/profile">Profile</DropdownItem>
                  <button onClick={handleLogout} className="block w-full text-left px-4 py-2.5 text-sm text-error hover:bg-error-container/20 transition-all duration-150">Log Out</button>
                </Dropdown>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link to="/login" className="md:hidden w-9 h-9 rounded-full bg-[var(--warm-sand)]/10 flex items-center justify-center touch-target">
                  <span className="material-symbols-outlined text-[18px]">person</span>
                </Link>
                <Link to="/login" className="hidden sm:inline text-sm font-semibold px-3 py-1.5 text-[var(--warm-ink)] hover:text-[var(--terracotta)] transition-all duration-200">Sign In</Link>
                <Link to="/register" className="px-3 py-1.5 sm:px-4 sm:py-1.5 rounded-xl bg-[var(--clay)] text-white text-xs sm:text-sm font-bold shadow-[var(--shadow-btn)] hover:bg-[var(--terracotta)] hover:shadow-[var(--shadow-btn-hover)] hover:-translate-y-[1px] transition-all duration-200">Sign Up</Link>
              </div>
            )}
          </div>
        </header>
      )}

      <main className={`flex-grow mobile-safe-bottom ${isStandalone ? 'pt-0 pb-0 flex flex-col min-h-0' : 'pt-14 sm:pt-16 md:pb-0'}`}>
        {isStandalone ? (
          <Outlet />
        ) : (
          <PageTransition>
            <Outlet />
          </PageTransition>
        )}
        <GlobalAIConciergeWidget />
      </main>

      {!isAuthPage && !isStandalone && (
        <nav className="pab-fixed-chrome fixed bottom-0 inset-x-0 z-50 backdrop-blur-xl border-t border-[var(--pab-border)] md:hidden safe-area-pb" style={{ height: 'var(--pab-mobile-nav-height)', backgroundColor: 'var(--bg-surface)', boxShadow: '0 -4px 20px rgba(180, 130, 90, 0.08)' }} aria-label="Mobile navigation">
          <div className="flex justify-around items-center h-full px-2 py-1 max-w-md mx-auto">
            <MobileTab to="/" icon="explore" label="Home" current={location.pathname === '/'} />
            <MobileTab to="/contact" icon="contacts" label="Contact" current={location.pathname.startsWith('/contact')} />
            <MobileTab to="/booking" icon="event" label="Booking" current={location.pathname.startsWith('/booking')} />
            <MobileTab to="/trust" icon="verified_user" label="Trust" current={location.pathname.startsWith('/trust')} />
            <motion.button
              whileTap={{ scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 500, damping: 28 }}
              onClick={() => setMoreOpen(true)}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 rounded-2xl transition-colors touch-target max-w-[80px] ${moreOpen ? 'text-[var(--terracotta)] bg-[var(--clay)]/15' : 'text-[var(--soft-stone)] hover:text-[var(--terracotta)]'}`}
            >
              <span className="material-symbols-outlined text-[22px]">apps</span>
              <span className="font-body text-[10px] font-semibold tracking-wide">More</span>
            </motion.button>
          </div>
        </nav>
      )}

      {/* Desktop Footer — Warm Clay editorial palette with high-contrast links */}
      {!isAuthPage && !isStandalone && (
        <footer className="hidden md:block bg-[var(--warm-sand)] border-t border-[rgba(191,179,163,0.55)] mt-12">
          <div className="max-w-7xl mx-auto px-6 py-10">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-sm">
              <div>
                <p className="font-headline font-bold text-base text-[var(--warm-ink)] mb-3">PabandiOS Suite</p>
                <Link to="/contact" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Contact OS</Link>
                <Link to="/booking" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">BookingOS</Link>
                <Link to="/property" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">PropertyOS</Link>
                <Link to="/freight" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">FreightOS</Link>
                <Link to="/capital" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">CapitalOS</Link>
              </div>
              <div>
                <p className="font-headline font-bold text-base text-[var(--warm-ink)] mb-3">Marketplace</p>
                <Link to="/marketplace/live-selling" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Live Selling</Link>
                <Link to="/marketplace/freelancers" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Freelancers</Link>
                <Link to="/marketplace/gigs" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Gig Board</Link>
                <Link to="/marketplace/hospitality" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Hospitality</Link>
              </div>
              <div>
                <p className="font-headline font-bold text-base text-[var(--warm-ink)] mb-3">Trust &amp; Money</p>
                <Link to="/trust/passports" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Trust Passports</Link>
                <Link to="/trust/deposits" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Protected Deposit</Link>
                <Link to="/trust/escrow" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Escrow</Link>
                <Link to="/wallet/cashout" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Cash Out</Link>
              </div>
              <div>
                <p className="font-headline font-bold text-base text-[var(--warm-ink)] mb-3">Company</p>
                <Link to="/about" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">About</Link>
                <Link to="/contact-us" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Contact Us</Link>
                <Link to="/technology" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Technology</Link>
                <Link to="/blog" className="block text-[var(--soft-stone)] font-medium hover:text-[var(--terracotta)] py-1 transition-colors">Blog</Link>
              </div>
            </div>
            <div className="mt-8 pt-6 border-t border-[rgba(191,179,163,0.45)] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--soft-stone)]">
              <p>© {new Date().getFullYear()} Pabandi Inc. Verified Trust Passports &amp; Programmable Escrow.</p>
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  to="/sharia-compliance"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-950/10 text-emerald-700 border border-emerald-500/30 hover:border-emerald-600 transition-colors"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                  <span>Sharia Compliant · Audited by AAOIFI Standards</span>
                </Link>
                <Link to="/impact" className="hover:text-[var(--terracotta)] transition-colors">Financial Inclusion</Link>
                <Link to="/developers" className="hover:text-[var(--terracotta)] transition-colors">Agent MCP &amp; API</Link>
              </div>
            </div>
          </div>
        </footer>
      )}

      <AnimatePresence>
        {searchOpen && <SearchSheet onClose={() => setSearchOpen(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {moreOpen && <MobileMoreSheet onClose={() => setMoreOpen(false)} pathname={location.pathname} />}
      </AnimatePresence>
    </div>
  );
}
