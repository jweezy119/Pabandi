import WorkspacePillDock from '../workspace/WorkspacePillDock';
import { VERTICAL_WORKSPACES } from '../../config/verticalWorkspaces';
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
  const cfg = VERTICAL_WORKSPACES.salon_beauty;

  return (
    <WorkspacePillDock
      brandEmoji={cfg.emoji}
      brandLabel="Salon"
      ariaLabel="Salon navigation"
      groups={cfg.dockGroups}
      mode={mode}
      advanced={advanced}
      modules={modules}
      isModuleEnabledFn={(mods, id) => isModuleEnabled(mods, id as SalonModuleId)}
      activeView={activeView}
      mobileShortcuts={cfg.mobileShortcuts}
      onNavigate={(view, subTab) => onNavigate(view as SalonView, subTab)}
      onToggleSimple={onToggleSimple}
      onToggleDockMode={onToggleDockMode}
      onToggleTheme={onToggleTheme}
      onOpenAdd={onOpenAdd}
      onAddClient={() => onNavigate('guests', 'create')}
    />
  );
}
