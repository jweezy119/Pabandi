import type { ReactNode } from 'react';
import { Button } from '../primitives';
import { BusinessSwitcher } from '../BusinessSwitcher';
import InstallPrompt from '../InstallPrompt';
import WorkspacePillDock from './WorkspacePillDock';
import type { VerticalWorkspaceConfig } from '../../config/verticalWorkspaces';
import '../salon/SalonStudio.css';

export interface WorkspaceShellProps {
  config: VerticalWorkspaceConfig;
  dockMode: 'pill' | 'sidebar';
  advanced: boolean;
  isLight: boolean;
  activeView: string;
  dateLabel?: string;
  modules?: string[];
  isModuleEnabledFn?: (modules: string[], moduleId: string) => boolean;
  message?: string | null;
  onDismissMessage?: () => void;
  onNavigate: (view: string, subTab?: string) => void;
  onToggleSimple: () => void;
  onToggleDockMode: () => void;
  onToggleTheme: () => void;
  onPrimaryCta: () => void;
  onAddClient?: () => void;
  extraHeaderTools?: ReactNode;
  children: ReactNode;
  overlays?: ReactNode;
}

export default function WorkspaceShell({
  config,
  dockMode,
  advanced,
  isLight,
  activeView,
  dateLabel,
  modules,
  isModuleEnabledFn,
  message,
  onDismissMessage,
  onNavigate,
  onToggleSimple,
  onToggleDockMode,
  onToggleTheme,
  onPrimaryCta,
  onAddClient,
  extraHeaderTools,
  children,
  overlays,
}: WorkspaceShellProps) {
  const displayDate = dateLabel || new Date().toISOString().slice(0, 10);

  return (
    <div className={`salon-studio ${isLight ? 'is-light' : ''}`} data-workspace-vertical={config.id}>
      <div className="salon-ambient" aria-hidden="true" />
      <WorkspacePillDock
        brandEmoji={config.emoji}
        brandLabel={config.shortBadge}
        ariaLabel={`${config.label} navigation`}
        groups={config.dockGroups}
        mode={dockMode}
        advanced={advanced}
        modules={modules}
        isModuleEnabledFn={isModuleEnabledFn}
        activeView={activeView}
        mobileShortcuts={config.mobileShortcuts}
        onNavigate={onNavigate}
        onToggleSimple={onToggleSimple}
        onToggleDockMode={onToggleDockMode}
        onToggleTheme={onToggleTheme}
        onOpenAdd={onPrimaryCta}
        onAddClient={onAddClient}
      />

      <header className={`salon-studio__chrome ${dockMode === 'sidebar' ? 'salon-studio__chrome--sidebar' : ''}`}>
        <div className="salon-studio__brand">
          <span className="salon-studio__mark" aria-hidden="true">{config.emoji}</span>
          <div>
            <p className="salon-eyebrow">{config.eyebrow}</p>
            <p className="salon-studio__title">{config.title}</p>
          </div>
        </div>
        <div className="salon-studio__tools">
          <BusinessSwitcher />
          <span className="salon-pill salon-pill--neutral">{displayDate}</span>
          <Button
            variant="secondary"
            onClick={onToggleSimple}
            aria-label={advanced ? 'Simple mode' : 'Advanced / Full CRM'}
          >
            {advanced ? 'Simple mode' : 'Advanced / Full CRM'}
          </Button>
          <Button variant="ghost" onClick={onToggleDockMode}>
            {dockMode === 'pill' ? 'Pill dock' : 'Expanded sidebar'}
          </Button>
          <Button variant="ghost" onClick={onToggleTheme}>
            {isLight ? 'Dark theme' : 'Light theme'}
          </Button>
          {extraHeaderTools}
          <Button onClick={onPrimaryCta}>{config.primaryCtaLabel}</Button>
        </div>
      </header>

      <main className={`salon-studio__main ${dockMode === 'sidebar' ? 'salon-studio__main--sidebar' : ''}`}>
        {message ? (
          <div className="salon-toast" role="status">
            <span>{message}</span>
            {onDismissMessage ? (
              <button type="button" onClick={onDismissMessage} aria-label="Dismiss message">
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            ) : null}
          </div>
        ) : null}
        {children}
      </main>

      {overlays}
      <InstallPrompt />
    </div>
  );
}
