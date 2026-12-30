import { useEffect, useMemo, useRef, useState } from 'react';
import {
  isModuleEnabled,
  type SalonModuleId,
  type SalonView,
} from './salonModules';

export interface SalonDockItem {
  id: string;
  label: string;
  icon: string;
  view: SalonView;
  subTab?: string;
  description?: string;
  module?: SalonModuleId;
  advanced?: boolean;
  action?: 'toggle-simple' | 'toggle-dock' | 'toggle-theme' | 'add' | 'add-guest';
}

export interface SalonDockGroup {
  id: string;
  label: string;
  icon: string;
  items: SalonDockItem[];
}

interface SalonPillDockProps {
  mode: 'pill' | 'sidebar';
  advanced: boolean;
  modules: string[];
  activeView: SalonView;
  onNavigate: (view: SalonView, subTab?: string) => void;
  onToggleSimple: () => void;
  onToggleDockMode: () => void;
  onToggleTheme: () => void;
  onOpenAdd: () => void;
}

const GROUPS: SalonDockGroup[] = [
  {
    id: 'sales',
    label: 'Sales / Money',
    icon: 'point_of_sale',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', view: 'dashboard' },
      { id: 'deposits', label: 'Deposits & Invoices', icon: 'receipt_long', view: 'monetization' },
      { id: 'pending-deposits', label: 'Pending Deposits', icon: 'verified', view: 'deposits' },
      { id: 'services', label: 'Service Menu', icon: 'content_cut', view: 'services' },
      { id: 'payouts', label: 'Payments / Payout', icon: 'account_balance', view: 'monetization' },
      { id: 'monetization', label: 'Monetization', icon: 'sell', view: 'monetization' },
      {
        id: 'billing',
        label: 'Pabandi Billing',
        icon: 'payments',
        view: 'monetization',
        module: 'pabandi-billing',
      },
      {
        id: 'trust-passport',
        label: 'Trust Passport',
        icon: 'verified_user',
        view: 'trust',
        advanced: true,
      },
    ],
  },
  {
    id: 'calendar',
    label: 'Calendar / Appointments',
    icon: 'calendar_month',
    items: [
      { id: 'today', label: 'Today', icon: 'today', view: 'today' },
      { id: 'board', label: 'Chair Board', icon: 'view_timeline', view: 'calendar' },
      {
        id: 'bridal',
        label: 'Bridal & Events',
        icon: 'favorite',
        view: 'bridal',
        module: 'bridal-events',
        advanced: true,
      },
      {
        id: 'waitlist',
        label: 'Waitlist',
        icon: 'pending',
        view: 'waitlist',
        module: 'waitlist-recovery',
        advanced: true,
      },
    ],
  },
  {
    id: 'clients',
    label: 'Clients / Guests',
    icon: 'group',
    items: [
      { id: 'guests', label: 'Guests list', icon: 'person', view: 'guests' },
      { id: 'add-guest', label: 'Add guest', icon: 'person_add', view: 'guests', action: 'add-guest' },
      { id: 'reminders', label: 'Rebook reminders', icon: 'notifications', view: 'reminders' },
    ],
  },
  {
    id: 'team',
    label: 'Team',
    icon: 'groups',
    items: [
      { id: 'team-members', label: 'Team members', icon: 'badge', view: 'team', subTab: 'members', module: 'team-access' },
      { id: 'stylists', label: 'Chairs & Rooms', icon: 'chair', view: 'team', subTab: 'chairs' },
      { id: 'shifts', label: 'Shifts & Hours', icon: 'schedule', view: 'team', subTab: 'shifts' },
      { id: 'time-off', label: 'Time Off / Blocked', icon: 'event_busy', view: 'team', subTab: 'time-off' },
    ],
  },
  {
    id: 'addons',
    label: 'Add-ons',
    icon: 'extension',
    items: [
      { id: 'modules', label: 'Modules & Integrations', icon: 'extension', view: 'addons' },
      {
        id: 'ai',
        label: 'AI Concierge (Beta)',
        icon: 'auto_awesome',
        view: 'addons',
        module: 'ai-concierge',
        advanced: true,
      },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: 'settings',
    items: [
      { id: 'profile', label: 'Salon profile', icon: 'store', view: 'settings' },
      { id: 'payout', label: 'Merchant payout', icon: 'account_balance', view: 'settings' },
      { id: 'simple', label: 'Simple / Advanced', icon: 'tune', view: 'settings', action: 'toggle-simple' },
      { id: 'theme', label: 'Theme', icon: 'dark_mode', view: 'settings', action: 'toggle-theme' },
      { id: 'dock', label: 'Dock style', icon: 'view_sidebar', view: 'settings', action: 'toggle-dock' },
    ],
  },
];

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export default function SalonPillDock({
  mode,
  advanced,
  modules,
  activeView,
  onNavigate,
  onToggleSimple,
  onToggleDockMode,
  onToggleTheme,
  onOpenAdd,
}: SalonPillDockProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleGroups = useMemo(
    () =>
      GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (item.action === 'add' || item.action === 'add-guest') return true;
          if (item.module && !isModuleEnabled(modules, item.module)) return false;
          if (item.advanced && !advanced) return false;
          return true;
        }),
      })).filter((group) => group.items.length > 0),
    [advanced, modules],
  );

  const activeGroupObj = useMemo(
    () => (openGroup ? visibleGroups.find((g) => g.id === openGroup) ?? null : null),
    [openGroup, visibleGroups],
  );

  useEffect(() => {
    if (!openGroup || mode !== 'pill') return;
    const panel = panelRef.current;
    window.setTimeout(() => panel?.querySelector<HTMLElement>(FOCUSABLE)?.focus(), 0);
  }, [openGroup, mode]);

  useEffect(() => {
    if (!openGroup && !mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenGroup(null);
        setMobileOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = (openGroup && mode === 'pill' ? panelRef.current : null) ?? rootRef.current;
      if (!panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) =>
        el.offsetParent !== null,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, openGroup, mode]);

  useEffect(() => {
    if (!openGroup && !mobileOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && rootRef.current?.contains(target)) return;
      setOpenGroup(null);
      setMobileOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [mobileOpen, openGroup]);

  function open(groupId: string) {
    setOpenGroup((current) => (current === groupId ? null : groupId));
    setMobileOpen(false);
  }

  function navigate(view: SalonView, subTab?: string) {
    if (mode === 'pill') setOpenGroup(null);
    setMobileOpen(false);
    onNavigate(view, subTab);
  }

  function runItem(item: SalonDockItem) {
    if (item.action === 'toggle-simple') {
      onToggleSimple();
      return;
    }
    if (item.action === 'toggle-dock') {
      onToggleDockMode();
      return;
    }
    if (item.action === 'toggle-theme') {
      onToggleTheme();
      return;
    }
    if (item.action === 'add') {
      setOpenGroup(null);
      setMobileOpen(false);
      onOpenAdd();
      return;
    }
    if (item.action === 'add-guest') {
      navigate('guests', 'create');
      return;
    }
    navigate(item.view, item.subTab);
  }

  return (
    <aside ref={rootRef} className={`salon-dock-root salon-dock-root--${mode}`}>
      <div className={`salon-dock salon-dock--${mode}`} aria-label="Salon navigation">
        <div className="salon-dock-brand">
          <span className="salon-dock-logo" aria-hidden="true">💇</span>
          {mode === 'sidebar' ? <span className="salon-dock-brand-text">Salon</span> : null}
        </div>

        <nav className="salon-dock-nav" aria-label="Salon sections">
          {visibleGroups.map((group) => {
            const expanded = openGroup === group.id;
            return (
              <div className="salon-dock-group" key={group.id}>
                <button
                  ref={expanded ? triggerRef : undefined}
                  type="button"
                  className="salon-dock-trigger"
                  aria-expanded={expanded}
                  aria-haspopup="true"
                  aria-label={group.label}
                  title={group.label}
                  onClick={() => open(group.id)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">{group.icon}</span>
                  {mode === 'sidebar' ? <span className="salon-dock-label">{group.label}</span> : null}
                  {mode === 'pill' ? <span className="salon-sr-only">{group.label}</span> : null}
                  {mode === 'sidebar' ? (
                    <span className={`material-symbols-outlined salon-dock-caret ${expanded ? 'is-open' : ''}`} aria-hidden="true">
                      {expanded ? 'expand_less' : 'chevron_right'}
                    </span>
                  ) : null}
                </button>

                {mode === 'sidebar' && expanded ? (
                  <div className="salon-sidebar-sublist" role="menu" aria-label={group.label}>
                    {group.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        className={`salon-flyout-item ${activeView === item.view ? 'is-active' : ''}`}
                        onClick={() => runItem(item)}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span>
                        <span className="salon-flyout-title">{item.label}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        <div className="salon-dock-footer">
          <button
            type="button"
            className="salon-dock-trigger salon-dock-footer-trigger"
            onClick={onToggleSimple}
            aria-pressed={!advanced}
            title={advanced ? 'Switch to Simple mode' : 'Switch to Advanced mode'}
          >
            <span className="material-symbols-outlined" aria-hidden="true">{advanced ? 'tune' : 'view_agenda'}</span>
            {mode === 'sidebar' ? (
              <span className="salon-dock-label">{advanced ? 'Advanced mode' : 'Simple mode'}</span>
            ) : (
              <span className="salon-sr-only">{advanced ? 'Advanced mode' : 'Simple mode'}</span>
            )}
          </button>
          <button
            type="button"
            className="salon-dock-trigger salon-dock-footer-trigger"
            onClick={onToggleDockMode}
            title={mode === 'sidebar' ? 'Collapse to pill dock' : 'Expand sidebar'}
          >
            <span className="material-symbols-outlined" aria-hidden="true">{mode === 'sidebar' ? 'chevron_left' : 'view_sidebar'}</span>
            {mode === 'sidebar' ? (
              <span className="salon-dock-label">Pill dock</span>
            ) : (
              <span className="salon-sr-only">Expanded sidebar</span>
            )}
          </button>
          <button
            type="button"
            className="salon-dock-trigger salon-dock-footer-trigger"
            onClick={onToggleTheme}
            title="Toggle light or dark theme"
          >
            <span className="material-symbols-outlined" aria-hidden="true">dark_mode</span>
            {mode === 'sidebar' ? (
              <span className="salon-dock-label">Theme</span>
            ) : (
              <span className="salon-sr-only">Theme</span>
            )}
          </button>
        </div>
      </div>

      {/* Render the flyout as a sibling outside .salon-dock so overflow-y:auto and transform never clip it,
          and without a full-screen blocking scrim so the rest of the page stays crisp and clickable. */}
      {mode === 'pill' && activeGroupObj ? (
        <div ref={panelRef} className="salon-flyout" role="menu" aria-label={activeGroupObj.label}>
          <div className="salon-flyout-head">
            <p className="salon-flyout-label">{activeGroupObj.label}</p>
            <button
              type="button"
              className="salon-flyout-close"
              aria-label="Close navigation menu"
              onClick={() => setOpenGroup(null)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          </div>
          {activeGroupObj.items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={`salon-flyout-item ${activeView === item.view ? 'is-active' : ''}`}
              onClick={() => runItem(item)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span>
              <span>
                <span className="salon-flyout-title">{item.label}</span>
                {item.description ? <span className="salon-flyout-desc">{item.description}</span> : null}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="salon-mobile-dock" aria-label="Salon quick navigation">
        <button type="button" onClick={() => navigate('dashboard')} aria-label="Dashboard">
          <span className="material-symbols-outlined" aria-hidden="true">dashboard</span>
        </button>
        <button type="button" onClick={() => navigate('calendar')} aria-label="Chair Board">
          <span className="material-symbols-outlined" aria-hidden="true">calendar_month</span>
        </button>
        <button type="button" onClick={onOpenAdd} aria-label="Add booking">
          <span className="material-symbols-outlined" aria-hidden="true">add</span>
        </button>
        <button type="button" onClick={() => setMobileOpen(true)} aria-label="More salon navigation" aria-expanded={mobileOpen}>
          <span className="material-symbols-outlined" aria-hidden="true">menu</span>
        </button>
      </div>

      {mobileOpen ? (
        <div className="salon-mobile-sheet">
          <button type="button" className="salon-sheet-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />
          <div ref={panelRef} className="salon-mobile-panel" role="dialog" aria-modal="true" aria-label="Salon navigation">
            <div className="salon-mobile-panel-head">
              <strong>Salon</strong>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </div>
            {visibleGroups.map((group) => (
              <section className="salon-mobile-group" key={group.id}>
                <h2>{group.label}</h2>
                {group.items.map((item) => (
                  <button key={item.id} type="button" onClick={() => runItem(item)}>
                    <span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span>
                    {item.label}
                  </button>
                ))}
              </section>
            ))}
            <div className="salon-mobile-panel-foot">
              <button type="button" onClick={onToggleSimple}>{advanced ? 'Advanced mode' : 'Simple mode'}</button>
              <button type="button" onClick={onToggleDockMode}>{mode === 'sidebar' ? 'Pill dock' : 'Expanded sidebar'}</button>
              <button type="button" onClick={onToggleTheme}>Theme</button>
            </div>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
