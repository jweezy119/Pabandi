import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WorkspaceDockGroup, WorkspaceDockItem } from '../../config/verticalWorkspaces';

export interface WorkspacePillDockProps {
  brandEmoji: string;
  brandLabel: string;
  ariaLabel?: string;
  groups: WorkspaceDockGroup[];
  mode: 'pill' | 'sidebar';
  advanced: boolean;
  modules?: string[];
  isModuleEnabledFn?: (modules: string[], moduleId: string) => boolean;
  activeView: string;
  mobileShortcuts?: {
    primaryView: string;
    primaryLabel: string;
    primaryIcon: string;
    boardView: string;
    boardLabel: string;
    boardIcon: string;
    addLabel: string;
  };
  onNavigate: (view: string, subTab?: string) => void;
  onToggleSimple: () => void;
  onToggleDockMode: () => void;
  onToggleTheme: () => void;
  onOpenAdd: () => void;
  onAddClient?: () => void;
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export default function WorkspacePillDock({
  brandEmoji,
  brandLabel,
  ariaLabel,
  groups,
  mode,
  advanced,
  modules,
  isModuleEnabledFn,
  activeView,
  mobileShortcuts,
  onNavigate,
  onToggleSimple,
  onToggleDockMode,
  onToggleTheme,
  onOpenAdd,
  onAddClient,
}: WorkspacePillDockProps) {
  const routerNavigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleGroups = useMemo(
    () =>
      groups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => {
            if (item.action === 'add' || item.action === 'add-client') return true;
            if (item.module && modules && isModuleEnabledFn && !isModuleEnabledFn(modules, item.module)) {
              return false;
            }
            if (item.advanced && !advanced) return false;
            return true;
          }),
        }))
        .filter((group) => group.items.length > 0),
    [advanced, groups, isModuleEnabledFn, modules],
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
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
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

  function navigate(view: string, subTab?: string) {
    if (mode === 'pill') setOpenGroup(null);
    setMobileOpen(false);
    onNavigate(view, subTab);
  }

  function runItem(item: WorkspaceDockItem) {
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
    if (item.action === 'add-client') {
      setOpenGroup(null);
      setMobileOpen(false);
      if (onAddClient) {
        onAddClient();
      } else {
        navigate(item.view, 'create');
      }
      return;
    }
    if (item.path) {
      if (mode === 'pill') setOpenGroup(null);
      setMobileOpen(false);
      routerNavigate(item.path);
      return;
    }
    navigate(item.view, item.subTab);
  }

  const navLabel = ariaLabel || `${brandLabel} navigation`;
  const shortcuts = mobileShortcuts ?? {
    primaryView: 'dashboard',
    primaryLabel: 'Dashboard',
    primaryIcon: 'dashboard',
    boardView: 'board',
    boardLabel: 'Board',
    boardIcon: 'view_kanban',
    addLabel: 'Add new',
  };

  return (
    <aside ref={rootRef} className={`salon-dock-root salon-dock-root--${mode}`}>
      <div className={`salon-dock salon-dock--${mode}`} aria-label={navLabel}>
        <div className="salon-dock-brand">
          <span className="salon-dock-logo" aria-hidden="true">{brandEmoji}</span>
          {mode === 'sidebar' ? <span className="salon-dock-brand-text">{brandLabel}</span> : null}
        </div>

        <nav className="salon-dock-nav" aria-label={`${brandLabel} sections`}>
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
                    <span
                      className={`material-symbols-outlined salon-dock-caret ${expanded ? 'is-open' : ''}`}
                      aria-hidden="true"
                    >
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
            <span className="material-symbols-outlined" aria-hidden="true">
              {mode === 'sidebar' ? 'chevron_left' : 'view_sidebar'}
            </span>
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

      {/* Sibling flyout outside .salon-dock prevents overflow-y clipping and keeps page clickable */}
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

      <div className="salon-mobile-dock" aria-label={`${brandLabel} quick navigation`}>
        <button type="button" onClick={() => navigate(shortcuts.primaryView)} aria-label={shortcuts.primaryLabel}>
          <span className="material-symbols-outlined" aria-hidden="true">{shortcuts.primaryIcon}</span>
        </button>
        <button type="button" onClick={() => navigate(shortcuts.boardView)} aria-label={shortcuts.boardLabel}>
          <span className="material-symbols-outlined" aria-hidden="true">{shortcuts.boardIcon}</span>
        </button>
        <button type="button" onClick={onOpenAdd} aria-label={shortcuts.addLabel}>
          <span className="material-symbols-outlined" aria-hidden="true">add</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label={`More ${brandLabel.toLowerCase()} navigation`}
          aria-expanded={mobileOpen}
        >
          <span className="material-symbols-outlined" aria-hidden="true">menu</span>
        </button>
      </div>

      {mobileOpen ? (
        <div className="salon-mobile-sheet">
          <button
            type="button"
            className="salon-sheet-scrim"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <div ref={panelRef} className="salon-mobile-panel" role="dialog" aria-modal="true" aria-label={navLabel}>
            <div className="salon-mobile-panel-head">
              <strong>{brandLabel}</strong>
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
