import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { CommandPalette } from './CommandPalette';
import NewRecordMenu from './NewRecordMenu';
import { buildContactNavGroups } from '../config/contactNav';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { PageTransition } from './PageTransition';
import { Moon, Sun } from 'lucide-react';
import { useOfflineMode } from '../hooks/useOfflineMode';
import { useCustomObjects } from '../hooks/useCustomObjects';

const MotionLink = motion(Link);
const DashboardLayoutContext = React.createContext(false);

function DashboardThemeToggle({
  theme,
  onToggle,
}: {
  theme: 'dark' | 'light';
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors touch-target compact-touch ${
        theme === 'dark'
          ? 'bg-[#101a24] border-white/15 text-[#4fd1c5] hover:bg-white/10'
          : 'bg-white/80 border-[rgba(191,179,163,0.4)] text-[var(--warm-ink)] hover:bg-[var(--warm-sand)]/60'
      }`}
    >
      {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

export interface NavItem {
  path: string;
  label: string;
  icon: string;
  end?: boolean;
  /** Rendered with a pinned marker (used for Service Dispatch for dispatch-heavy users). */
  pinned?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export interface DashboardLayoutProps {
  osName: string;
  osIcon: string;
  osColor: string;
  navItems?: NavItem[];
  navGroups?: NavGroup[];
  children: React.ReactNode;
  theme?: 'dark' | 'light';
  /** Explicit starting preference for OS-local surfaces (Salon & Beauty). */
  initialThemeMode?: 'light' | 'dark' | 'system';
}

const colorMap: Record<string, { icon: string; active: string; activeBg: string; text: string; indicator: string }> = {
  terracotta: {
    icon: 'bg-[var(--clay)]',
    active: 'text-[var(--warm-ink)] font-bold',
    activeBg: 'rgba(201, 123, 90, 0.12)',
    text: 'text-[var(--soft-stone)]',
    indicator: 'var(--clay)',
  },
  clay: {
    icon: 'bg-[var(--clay)]',
    active: 'text-[var(--warm-ink)] font-bold',
    activeBg: 'rgba(201, 123, 90, 0.12)',
    text: 'text-[var(--soft-stone)]',
    indicator: 'var(--clay)',
  },
  sage: {
    icon: 'bg-[var(--sage)]',
    active: 'text-[var(--warm-ink)] font-bold',
    activeBg: 'rgba(138, 154, 123, 0.12)',
    text: 'text-[var(--soft-stone)]',
    indicator: 'var(--sage)',
  },
  'dusty-rose': {
    icon: 'bg-[var(--dusty-rose)]',
    active: 'text-[var(--warm-ink)] font-bold',
    activeBg: 'rgba(212, 165, 165, 0.12)',
    text: 'text-[var(--soft-stone)]',
    indicator: 'var(--dusty-rose)',
  },
  ochre: {
    icon: 'bg-[var(--muted-ochre)]',
    active: 'text-[var(--warm-ink)] font-bold',
    activeBg: 'rgba(217, 168, 84, 0.12)',
    text: 'text-[var(--soft-stone)]',
    indicator: 'var(--muted-ochre)',
  },
  'sky-wash': {
    icon: 'bg-[var(--sky-wash)]',
    active: 'text-[var(--warm-ink)] font-bold',
    activeBg: 'rgba(184, 201, 212, 0.12)',
    text: 'text-[var(--soft-stone)]',
    indicator: 'var(--sky-wash)',
  },
};

const colorKeys: Record<string, string> = {
  emerald: 'terracotta',
  amber: 'ochre',
  violet: 'dusty-rose',
  indigo: 'sky-wash',
  rose: 'dusty-rose',
  terracotta: 'terracotta',
  clay: 'clay',
  sage: 'sage',
  'dusty-rose': 'dusty-rose',
  ochre: 'ochre',
  'sky-wash': 'sky-wash',
};

/**
 * Where the sidebar brand sends you, per OS.
 *
 * It used to be a hard-coded `to="/"`, which is the marketing homepage. The
 * brand block is the loudest thing in the sidebar — the OS icon, the OS name
 * ("Contact OS") and "by Pabandi" — so it reads as the way back to that OS's
 * dashboard. Clicking it instead dropped a signed-in user onto the landing
 * page, which is the "clicking Contact OS bounces me back to pabandi.com"
 * report: from there the only route back into the CRM is a nav item that is
 * easy to miss, so the OS appears to have no way back.
 *
 * Each OS now points at its own root. Unknown names keep "/" — several of
 * these dashboards (Pabandi Pay, Protocol, Haq OS) have no OS root of their
 * own and the marketing page is the honest destination for them.
 */
const OS_ROOT: Record<string, string> = {
  'Contact OS': '/contact',
  'ContactOS': '/contact',
  'FreightOS': '/freight',
  'SafOS': '/freight',
  'PropertyOS': '/property',
  'BookingOS': '/booking',
  'CapitalOS': '/capital',
  'Trust OS': '/trust-os',
  'Auto Repair OS': '/auto-repair',
  'Project Simulator': '/simulator',
};

import { useBusinessSettings } from '../hooks/useBusinessSettings';
import { useSyncBusinessSettings } from '../hooks/useSyncBusinessSettings';
import { getVerticalPersona } from '../config/verticalPersonas';

function buildNavFromSettings(settings: any, osName: string, defaultNav?: NavItem[]): NavItem[] {
  const persona = getVerticalPersona(settings?.vertical);
  const map: Record<string, any[]> = {
     'Contact OS': [
      { path: '/contact', label: 'Dashboard', icon: 'dashboard', feature: null, end: true },
      // Industry-personalized display labels powered by verticalPersonas.ts.
      // Underlying routes and canonical CRM states stay unified across all verticals.
      { path: '/contact/clients', label: persona.navLabels.clients, icon: 'verified_user', feature: 'clients' },
      { path: '/contact/companies', label: 'Companies', icon: 'business', feature: 'clients' },
      { path: '/contact/deals', label: persona.navLabels.deals, icon: 'workspace_premium', feature: 'deals' },
      { path: '/contact/jobs', label: persona.navLabels.jobs, icon: 'work', feature: 'jobs' },
      { path: '/auto-repair', label: 'Repair Bays', icon: 'directions_car', feature: 'jobs' },
      { path: '/coordinator', label: 'Coordinator', icon: 'precision_manufacturing', feature: 'jobs' },
      { path: '/contact/activities', label: persona.navLabels.activities, icon: 'notifications', feature: 'activities' },
      { path: '/contact/tasks', label: persona.navLabels.tasks, icon: 'check', feature: 'tasks' },
      { path: '/outreach', label: 'Reach Customers', icon: 'campaign', feature: null },
      { path: '/contact/invoices', label: persona.navLabels.invoices, icon: 'lock', feature: 'invoices' },
      { path: '/contact/money-flow', label: 'Money Flow', icon: 'account_balance_wallet', feature: 'invoices' },
      { path: '/contact/trust-passport', label: 'Trust Passport', icon: 'shield_check', feature: null },
      { path: '/contact/team', label: persona.navLabels.team, icon: 'users', feature: 'team' },
      // NOTE: 'Companies' / B2B accounts used to sit here. It was removed
      // rather than pointed somewhere: there is no Company model, and CrmClient
      // has no company or account field, so there is no data behind the idea
      // and no page that could honestly render it. It is a product decision,
      // not a routing fix — reintroduce it with a model and a page together.
      // The Business OS workspace: the module grid that merges this CRM's data
      // with the other OSs, including PropertyOS. It is the only place the server
      // reports which modules are installed, so it is how a landlord reaches
      // their properties from inside the CRM rather than by typing a URL.
      { path: '/contact/builder', label: 'Build your CRM', icon: 'auto_awesome', feature: null },
      { path: '/contact/settings/automations', label: 'Automations', icon: 'bolt', feature: null },
      { path: '/contact/settings/channels', label: 'Email & Calendar', icon: 'mail', feature: null },
      { path: '/contact/settings/tags', label: 'Tags & Lists', icon: 'sell', feature: null },
      { path: '/contact/settings', label: 'Settings', icon: 'settings', feature: null },
    ],
    'Trust OS': [
      { path: '/trust-os', label: 'Reliability Engine', icon: 'shield', feature: null, end: true },
      { path: '/trust-os/passport', label: 'ZK Trust Passport', icon: 'badge', feature: null },
      { path: '/trust-os/ledger', label: 'Escrow & Ledger', icon: 'account_balance', feature: null },
      { path: '/trust-os/verify', label: 'Counterparty Verifier', icon: 'verified', feature: null },
      { path: '/verification/review', label: 'Verification Review', icon: 'fact_check', feature: null },
      { path: '/gigs', label: 'Escrow Gig Board', icon: 'handshake', feature: null },
    ],
  };

  if (map[osName]) {
    const enabled = Array.isArray(settings.enabledFeatures?.['contact'])
      ? settings.enabledFeatures['contact']
      : [];
    return map[osName].filter(item =>
      item.feature === null || enabled.includes(item.feature)
    );
  }
  return defaultNav || [];
}

export default function DashboardLayout(props: DashboardLayoutProps) {
  const isNested = React.useContext(DashboardLayoutContext);
  if (isNested) {
    return <>{props.children}</>;
  }
  return (
    <DashboardLayoutContext.Provider value={true}>
      <DashboardLayoutShell {...props} />
    </DashboardLayoutContext.Provider>
  );
}

function DashboardLayoutShell({
  osName,
  osIcon,
  osColor,
  navItems: defaultNavItems,
  navGroups = [],
  children,
  theme = 'light',
  initialThemeMode,
}: DashboardLayoutProps) {
  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>(theme);
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(() => {
    if (initialThemeMode) return initialThemeMode;
    try {
      const saved = window.localStorage.getItem('pabandi-theme');
      if (saved === 'light' || saved === 'dark') return saved;
      return 'system';
    } catch {
      return 'system';
    }
  });
  const isLight = resolvedTheme === 'light';
  useSyncBusinessSettings();
  const { settings } = useBusinessSettings();
  // Owner-built objects become first-class CRM navigation items, just like
  // clients or deals. The More drawer and mobile bar pick them up automatically.
  const customObjects = useCustomObjects();
  const isContactOS = osName === 'Contact OS' || osName === 'ContactOS';
  const location = useLocation();
  const hideDailyMoneyNav = ['/contact', '/contact/builder'].includes(location.pathname);

  // Contact OS uses grouped navigation (Workspace / Money / Grow / Build) with
  // persona labels and feature+role filtering. Other OSs keep their flat list.
  const contactGroups = useMemo(() => {
    if (!isContactOS) return [] as NavGroup[];
    const groups = buildContactNavGroups(settings as any, undefined);
    if (hideDailyMoneyNav) {
      // The CRM builder is a build surface; do not expose escrow/payment
      // navigation or wallet icons there (daily-CRM wording guardrail).
      for (const group of groups) {
        group.items = group.items.filter(
          (item) => item.path !== '/contact/invoices' && item.path !== '/contact/money-flow',
        );
      }
    }
    if (customObjects.length > 0) {
      const build = groups.find((group) => group.label === 'Build');
      if (build) {
        build.items.push(
          ...customObjects.map((object) => ({
            path: `/contact/objects/${object.id}`,
            label: object.pluralName || object.name,
            icon: 'deployed_code',
          })),
        );
      }
    }
    return groups;
  }, [isContactOS, settings, customObjects, hideDailyMoneyNav]);

    const navItems = useMemo(() => {
      if (isContactOS) return [];
      return buildNavFromSettings(settings, osName, defaultNavItems);
    }, [isContactOS, settings, osName, defaultNavItems]);

    const primaryGroups = isContactOS ? contactGroups : navGroups;
    const flattenedNav = useMemo(
      () => (isContactOS ? contactGroups.flatMap((group) => group.items) : navItems),
      [isContactOS, contactGroups, navItems],
    );

    // The bottom bar is the primary CRM navigation on a phone. Keep the four
    // daily-driver actions visible; everything else lives behind "More"/drawer.
    const mobileNav = useMemo(() => {
      const priority = isContactOS
        ? ['/contact', '/contact/clients', '/contact/tasks', '/contact/invoices']
        : [];
      const source = isContactOS ? flattenedNav : navItems;
      const chosen = priority
        .map((path) => source.find((item) => item.path === path))
        .filter((item): item is NavItem => Boolean(item));
      for (const item of source) {
        if (chosen.length >= 4) break;
        if (!chosen.some((c) => c.path === item.path)) chosen.push(item);
      }
      return chosen.slice(0, 4);
    }, [flattenedNav, navItems, isContactOS]);
  const { isOnline } = useOfflineMode();
  const [sidebarOpen, setSidebarOpen] = useState(false);
    const sidebarRef = useRef<HTMLElement>(null);
    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
    const [newMenuOpen, setNewMenuOpen] = useState(false);

    // Groups start expanded; the effect re-runs only when the section set changes
      // (settings loading, feature toggles), not on every render, so it cannot loop.
      const groupKey = primaryGroups.map((group) => group.label).join('|');
      useEffect(() => {
        setExpandedGroups(new Set(primaryGroups.map((group) => group.label)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [groupKey]);

    // "N" opens the New menu outside of text fields.
    useEffect(() => {
      const onKey = (event: KeyboardEvent) => {
        if (event.key.toLowerCase() !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return;
        const target = event.target as HTMLElement | null;
        if (target && (/^(INPUT|TEXTAREA)$/.test(target.tagName) || target.isContentEditable)) return;
        setNewMenuOpen(true);
      };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }, []);

  // ⌘K and the g-then-key navigation. Both lived in files that were written and
  // never mounted, so the CRM had no keyboard affordances at all despite having the
  // code for them.
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  useKeyboardShortcuts({ onOpenPalette: openPalette });

  const colorKey = colorKeys[osColor] || 'clay';
  const colors = colorMap[colorKey] || colorMap.clay;
  const osRoot = OS_ROOT[osName] || '/';
  const reducedMotion = Boolean(useReducedMotion());

  const isActive = (item: NavItem) =>
    item.end
      ? location.pathname === item.path
      : location.pathname === item.path || location.pathname.startsWith(item.path + '/');

  function toggleGroup(label: string) {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }

  // Theme: persist the explicit choice, follow the OS when it is set to system,
  // and mirror the resolved value onto <html> so every CSS override can key off it.
  useEffect(() => {
    let cancelled = false;
    const apply = (mode: 'light' | 'dark' | 'system') => {
      if (cancelled) return;
      const next = mode === 'system'
        ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : mode;
      setResolvedTheme(next);
      document.documentElement.dataset.theme = next;
      try { window.localStorage.setItem('pabandi-theme', mode); } catch { /* private mode */ }
      // Keep OS-local surfaces (Salon & Beauty) in sync with the dashboard's
      // explicit choice, including when the dashboard follows the OS.
      window.dispatchEvent(new CustomEvent('pabandi-theme-change', { detail: next }));
    };
    apply(themeMode);
    if (themeMode !== 'system') return undefined;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply('system');
    media.addEventListener('change', onChange);
    return () => { cancelled = true; media.removeEventListener('change', onChange); };
  }, [themeMode]);

  // Mobile drawer: lock scroll, trap focus, close on Escape, and never leave the
  // page scroll-locked if the drawer is closed by a route change.
  useEffect(() => {
    if (!sidebarOpen) return;
    if (window.matchMedia('(min-width: 1024px)').matches) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const node = sidebarRef.current;
    const focusable = node?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    (focusable?.[0] || node)?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSidebarOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sidebarOpen]);

  return (
    <div className={`pg-dashboard h-dashboard-shell flex overflow-hidden relative ${isLight ? 'pg-dashboard-light' : ''}`} style={{ background: 'var(--atmosphere)' }}>
      <div className="pg-grid-bg" style={{ opacity: 0.45 }} aria-hidden="true" />
      {!isOnline && (
        <div className="fixed top-0 inset-x-0 z-[60] bg-amber-500 text-[var(--warm-ink)] text-center text-xs font-bold py-1.5 px-4">
          You are offline — some features may be limited
        </div>
      )}
      {/* Mobile overlay */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            className="fixed inset-0 z-40 lg:hidden"
            style={{ backgroundColor: 'rgba(7, 9, 18, 0.6)', backdropFilter: 'blur(6px)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* ─── Sidebar — frosted translucent dark glass ─────────────── */}
      <aside
        ref={sidebarRef}
        role={sidebarOpen ? 'dialog' : undefined}
        aria-modal={sidebarOpen || undefined}
        className={`fixed inset-y-0 left-0 lg:static z-50 w-[82vw] max-w-[300px] lg:w-64 h-full flex flex-col safe-area-top safe-area-bottom overflow-y-auto overscroll-contain min-w-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
        style={
          isLight
            ? {
                background: 'linear-gradient(180deg, #FBF7F1 0%, #F1E7D9 100%)',
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none',
                borderRight: '1px solid rgba(191, 179, 163, 0.38)',
              }
            : {
                background: 'rgba(10, 14, 28, 0.88)',
                backdropFilter: 'blur(22px) saturate(150%)',
                WebkitBackdropFilter: 'blur(22px) saturate(150%)',
                borderRight: '1px solid rgba(255, 255, 255, 0.08)',
              }
        }
      >
        {/* Brand */}
        <div
            className="flex items-center justify-between p-5"
            style={{ borderBottom: isLight ? '1px solid rgba(191, 179, 163, 0.35)' : '1px solid rgba(255, 255, 255, 0.08)' }}
          >
          <Link to={osRoot} className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl ${colors.icon} flex items-center justify-center text-[var(--warm-ink)] font-bold text-lg`}
              style={{ boxShadow: '0 2px 8px rgba(180, 130, 90, 0.20)' }}
            >
              {osIcon}
            </div>
            <div>
              <h1 className="text-lg font-bold" style={{ color: 'var(--warm-ink)', fontFamily: 'var(--font-headline)' }}>
                {osName}
              </h1>
              <p style={{ color: 'var(--soft-stone)', fontSize: '11px', fontFamily: 'var(--font-label)' }}>
                by Pabandi
              </p>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-3 rounded-lg transition-colors duration-150 touch-target"
            style={{ color: 'var(--soft-stone)' }}
            aria-label="Close sidebar"
          >
            ✕
          </button>
        </div>

        {/* ─── Navigation with collapsible groups ─────────────────────── */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label={`${osName} navigation`}>
          {/* Standalone items (not in a group) */}
          <div className="space-y-1">
            {navItems
                          .filter(item => !primaryGroups.some(g => g.items.some(i => i.path === item.path)))
              .map((item, index) => {
                const active = isActive(item);
                return (
                  <MotionLink
                    key={item.path}
                    to={item.path}
                    onClick={() => setSidebarOpen(false)}
                    className={`relative flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition-all duration-200 ${
                      active ? colors.active : `${colors.text} hover:text-[var(--warm-ink)]`
                    }`}
                    style={{
                      backgroundColor: active ? colors.activeBg : 'transparent',
                      transition: 'background-color 200ms ease, color 150ms ease',
                    }}
                    aria-current={active ? 'page' : undefined}
                    variants={{
                      hidden: { opacity: 0, x: -20 },
                      show: {
                        opacity: 1,
                        x: 0,
                        transition: {
                          type: 'spring',
                          stiffness: 380,
                          damping: 30,
                          delay: index * 0.06,
                        },
                      },
                    }}
                    whileHover={{ x: 4 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {active && (
                      <motion.div
                        layoutId="nav-indicator"
                        className="absolute left-0 w-1 h-5 rounded-r-full"
                        style={{ backgroundColor: colors.indicator }}
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      />
                    )}
                    <span className="material-symbols-outlined text-[18px] flex-shrink-0" aria-hidden="true">
                                          {item.icon}
                                        </span>
                                        {item.pinned && (
                                          <span
                                            className="material-symbols-outlined text-[14px] ml-auto"
                                            aria-hidden="true"
                                            style={{ color: 'var(--clay)' }}
                                          >
                                            push_pin
                                          </span>
                                        )}
                                        {item.label}
                  </MotionLink>
                );
              })}
          </div>

          {/* Collapsible groups */}
          {primaryGroups.map(group => {
            const isExpanded = expandedGroups.has(group.label);
            return (
              <div key={group.label}>
                {/* Group header — chevron + label */}
                <div className="space-y-1">
                  <motion.button
                    type="button"
                    className="w-full flex items-center justify-between px-4 py-2.5 rounded-2xl text-left touch-target"
                    style={{ cursor: 'pointer' }}
                    onClick={() => toggleGroup(group.label)}
                    aria-expanded={isExpanded}
                    aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${group.label} section`}
                    whileTap={{ scale: 0.98 }}
                  >
                    <div className="flex items-center gap-2">
                      <motion.span
                        animate={{ rotate: isExpanded ? 90 : 0 }}
                        transition={{ duration: 0.25, ease: [0.25, 0.9, 0.35, 1] }}
                        className="material-symbols-outlined text-[16px] flex-shrink-0"
                        style={{ color: 'var(--soft-stone)' }}
                      >
                        chevron_right
                      </motion.span>
                      <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--warm-ink)', fontFamily: 'var(--font-label)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        {group.label}
                      </span>
                      <span className="text-[10px]" style={{ color: 'var(--soft-stone)' }}>
                        {group.items.length}
                      </span>
                    </div>
                  </motion.button>

                  {/* Group content — slides open/closed */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key={group.label}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: [0.25, 0.9, 0.35, 1] }}
                        style={{ overflow: 'hidden' }}
                      >
                        <motion.div
                          layout
                          initial={false}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ staggerChildren: 0.04 }}
                          className="ml-6 space-y-1"
                        >
                          {group.items.map((item, index) => {
                            const active = isActive(item);
                            return (
                              <MotionLink
                                key={item.path}
                                to={item.path}
                                onClick={() => setSidebarOpen(false)}
                                className={`relative flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition-all duration-200 ${
                                  active ? colors.active : `${colors.text} hover:text-[var(--warm-ink)]`
                                }`}
                                style={{
                                  backgroundColor: active ? colors.activeBg : 'transparent',
                                  transition: 'background-color 200ms ease, color 150ms ease',
                                }}
                                aria-current={active ? 'page' : undefined}
                                variants={{
                                  hidden: { opacity: 0, x: -20 },
                                  show: {
                                    opacity: 1,
                                    x: 0,
                                    transition: {
                                      type: 'spring',
                                      stiffness: 380,
                                      damping: 30,
                                      delay: index * 0.04,
                                    },
                                  },
                                }}
                                whileHover={{ x: 4 }}
                                whileTap={{ scale: 0.98 }}
                              >
                                {active && (
                                  <motion.div
                                    layoutId="nav-indicator"
                                    className="absolute left-0 w-1 h-5 rounded-r-full"
                                    style={{ backgroundColor: colors.indicator }}
                                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                                  />
                                )}
                                <span className="material-symbols-outlined text-[18px] flex-shrink-0" aria-hidden="true">
                                                      {item.icon}
                                                    </span>
                                                    {item.pinned && (
                                                      <span
                                                        className="material-symbols-outlined text-[14px] ml-auto"
                                                        aria-hidden="true"
                                                        style={{ color: 'var(--clay)' }}
                                                      >
                                                        push_pin
                                                      </span>
                                                    )}
                                                    {item.label}
                              </MotionLink>
                            );
                          })}
                        </motion.div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            );
          })}
        </nav>

        {/* Global create */}
        <div className="px-3 pb-2">
          <NewRecordMenu
            open={newMenuOpen}
            onOpenChange={setNewMenuOpen}
            variant="sidebar"
            isLight={isLight}
          />
        </div>

        {/* Support & Theme card */}
        <div className="p-4 space-y-2.5" style={{ borderTop: '1px solid rgba(191,179,163,0.2)' }}>
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--soft-stone)', fontFamily: 'var(--font-label)' }}>
              Appearance
            </span>
            <div className="flex items-center gap-1">
              <DashboardThemeToggle
                theme={resolvedTheme}
                onToggle={() => setThemeMode(t => (t === 'dark' ? 'light' : 'dark'))}
              />
              <select
                value={themeMode}
                onChange={(e) => setThemeMode(e.target.value as 'light' | 'dark' | 'system')}
                className="h-9 rounded-lg border border-[rgba(191,179,163,0.4)] bg-transparent px-2 text-xs font-semibold text-[var(--warm-ink)]"
                aria-label="Theme preference"
                style={{ fontSize: '12px' }}
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>
          </div>
          <div
            className="rounded-2xl p-4"
            style={
              isLight
                ? { background: 'rgba(255, 255, 255, 0.72)', border: '1px solid rgba(191, 179, 163, 0.35)' }
                : { background: 'rgba(255, 255, 255, 0.04)', border: '1px solid rgba(255, 255, 255, 0.08)' }
            }
          >
            <div style={{ fontSize: '11px', color: 'var(--soft-stone)', fontFamily: 'var(--font-label)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Need help?
            </div>
            <div className="mt-1" style={{ fontSize: '13px', fontWeight: 600, color: 'var(--warm-ink)' }}>
              Contact Support
            </div>
            <div className="mt-0.5" style={{ fontSize: '12px', color: 'var(--clay)' }}>
              jay@pabandi.com
            </div>
          </div>
        </div>
      </aside>

      {/* ─── Main content ─────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative z-10">
        {/* Mobile header */}
        <div
          className="pab-fixed-chrome lg:hidden flex-none sticky top-0 z-30 safe-area-top flex items-center justify-between px-4 py-3"
          style={
            isLight
              ? {
                  background: 'rgba(251, 247, 241, 0.94)',
                  backdropFilter: 'blur(18px)',
                  WebkitBackdropFilter: 'blur(18px)',
                  borderBottom: '1px solid rgba(191, 179, 163, 0.35)',
                }
              : {
                  background: 'rgba(10, 14, 28, 0.86)',
                  backdropFilter: 'blur(18px)',
                  WebkitBackdropFilter: 'blur(18px)',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                }
          }
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg ${colors.icon} flex items-center justify-center font-bold text-sm shrink-0`}
              style={{ color: '#0b1b1e' }}
            >
              {osIcon}
            </div>
            <h1 className="text-base font-bold text-[var(--warm-ink)] truncate">{osName}</h1>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openPalette}
              className="w-10 h-10 flex items-center justify-center text-[var(--soft-stone)] hover:text-[var(--warm-ink)] hover:bg-white/10 rounded-xl"
              aria-label="Quick search"
            >
              <span className="material-symbols-outlined text-[20px]">search</span>
                          </button>
                          <div className="lg:hidden">
                            <NewRecordMenu
                              open={newMenuOpen}
                              onOpenChange={setNewMenuOpen}
                              variant="mobile"
                              isLight={isLight}
                            />
                          </div>
                          <DashboardThemeToggle
              theme={resolvedTheme}
              onToggle={() => setThemeMode(t => (t === 'dark' ? 'light' : 'dark'))}
            />
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => setSidebarOpen(true)}
              className="p-2 -mr-2 text-[var(--soft-stone)] hover:bg-white/10 rounded-xl touch-target flex items-center justify-center"
              aria-label="Open sidebar"
            >
              <span className="material-symbols-outlined">menu</span>
            </motion.button>
          </div>
        </div>

        {/* Page content */}
        <div className="flex-1 overflow-y-auto overscroll-y-contain p-4 sm:p-5 lg:p-8 pb-[var(--pab-mobile-nav-height)] lg:pb-8">
          <PageTransition>
            {children}
          </PageTransition>
        </div>

        {/* Mobile bottom tab bar */}
        <nav
          className="pab-fixed-chrome lg:hidden fixed bottom-0 inset-x-0 z-40 safe-area-bottom"
          style={
            isLight
              ? {
                  height: 'var(--pab-mobile-nav-height)',
                  background: 'rgba(251, 247, 241, 0.96)',
                  backdropFilter: 'blur(20px)',
                  WebkitBackdropFilter: 'blur(20px)',
                  borderTop: '1px solid rgba(191, 179, 163, 0.35)',
                }
              : {
                  height: 'var(--pab-mobile-nav-height)',
                  background: 'rgba(10, 14, 28, 0.92)',
                  backdropFilter: 'blur(20px)',
                  WebkitBackdropFilter: 'blur(20px)',
                  borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                }
          }
        >
          <div className="flex h-full items-center overflow-x-auto no-scrollbar px-1">
            {mobileNav.map((item) => {
              const active = isActive(item);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className="relative flex-1 flex flex-col items-center justify-center gap-0.5 px-1.5 py-2 min-w-[60px] touch-target transition-colors duration-200"
                  style={{
                    color: active ? 'var(--clay)' : 'var(--soft-stone)',
                    fontSize: '11px',
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  <motion.div
                    whileTap={reducedMotion ? undefined : { scale: 0.9 }}
                    transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 28 }}
                    className="flex flex-col items-center gap-0.5 max-w-full"
                  >
                    <span
                      className="material-symbols-outlined text-[20px]"
                      style={{ fontVariationSettings: active ? "'FILL' 1" : "'FILL' 0" }}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span className="truncate max-w-full">{item.label}</span>
                  </motion.div>
                  {active && (
                    <motion.span
                      layoutId="mobile-tab-indicator"
                      className="w-8 h-0.5 rounded-full mt-0.5"
                      style={{ background: 'var(--clay)' }}
                      transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                    />
                  )}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="relative flex-1 flex flex-col items-center justify-center gap-0.5 px-1.5 py-2 min-w-[60px] touch-target transition-colors duration-200"
              style={{ color: 'var(--soft-stone)', fontSize: '11px', fontWeight: 500 }}
              aria-label="More navigation"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">menu</span>
              <span className="truncate max-w-full">More</span>
            </button>
          </div>
        </nav>
      </main>

      {/* Rendered once here so every CRM screen gets ⌘K without each page opting in.
          The palette returns null when closed. */}
      <CommandPalette isOpen={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
