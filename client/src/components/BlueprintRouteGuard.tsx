import { Link, useLocation } from 'react-router-dom';

import { workspacePathForBusiness } from '../config/workspaceTypes';
import { useBusinessSettings } from '../hooks/useBusinessSettings';
import { useSyncBusinessSettings } from '../hooks/useSyncBusinessSettings';

export type RequiredPack =
  | 'salon'
  | 'auto_repair'
  | 'home_services'
  | 'property'
  | 'freight'
  | 'coordinator';

function resolveEnabledPacks(
  settings:
    | {
        vertical?: string | null;
        activeBlueprintId?: string | null;
        enabledBlueprintIds?: string[] | null;
      }
    | undefined,
): Set<RequiredPack> {
  const packs = new Set<RequiredPack>();
  const addToken = (raw?: string | null) => {
    const v = (raw ?? '').toLowerCase().trim();
    if (!v || v === 'general' || v === 'general_crm') return;
    if (v.includes('salon') || v.includes('beauty')) packs.add('salon');
    if (v.includes('repair') || v.includes('autoshop')) {
      packs.add('auto_repair');
      packs.add('coordinator');
    }
    if (v.includes('home_service') || v.includes('home-service') || v.includes('trade')) {
      packs.add('home_services');
      packs.add('coordinator');
    }
    if (v.includes('property') || v.includes('real_estate')) packs.add('property');
    if (v.includes('freight') || v.includes('logistic')) packs.add('freight');
    if (v.includes('coordinator')) packs.add('coordinator');
  };

  const explicit = settings?.enabledBlueprintIds ?? [];
  if (explicit.length > 0) {
    explicit.forEach(addToken);
  }
  addToken(settings?.activeBlueprintId);
  if (explicit.length === 0) {
    addToken(settings?.vertical);
  }
  return packs;
}

const PACK_LABELS: Record<RequiredPack, string> = {
  salon: 'Salon & Beauty',
  auto_repair: 'Auto Repair',
  home_services: 'Home Services & Trades',
  property: 'Property',
  freight: 'Freight',
  coordinator: 'Service Dispatch & Coordinator',
};

/**
 * Blocks rendering an inactive vertical's UI. Instead of mounting the inactive
 * vertical OS, displays a clear pack-activation guard with one-tap navigation
 * to the business's active specialized workspace or workspace settings.
 */
export function BlueprintRouteGuard({
  required,
  children,
}: {
  required: RequiredPack;
  children: React.ReactNode;
}) {
  useSyncBusinessSettings();
  const store = useBusinessSettings();
  const settings = store?.settings;
  const location = useLocation();
  const rawVertical = (settings?.vertical ?? '').trim().toLowerCase();
  const rawActiveBp = (settings?.activeBlueprintId ?? '').trim().toLowerCase();
  const hasExplicitPackConfig =
    (Boolean(rawVertical) && rawVertical !== 'general') ||
    Boolean(rawActiveBp) ||
    Boolean(settings?.enabledBlueprintIds && settings.enabledBlueprintIds.length > 0);
  const enabled = resolveEnabledPacks(settings);
  // Unconfigured accounts (no vertical/pack chosen yet) remain unrestricted;
  // configured workspaces strictly block inactive verticals.
  const ok = !hasExplicitPackConfig || enabled.has(required);

  if (ok) return <>{children}</>;

  const activeWorkspacePath = workspacePathForBusiness(settings);

  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-xl font-bold">This pack is not active</h1>
      <p className="mt-2 text-sm opacity-80">
        {required === 'salon'
          ? 'Salon & Beauty is not the active pack for this business.'
          : `The ${PACK_LABELS[required] || required.replace('_', ' ')} pack is not active for this business.`}
      </p>
      <p className="mt-1 text-xs opacity-60">
        Switch businesses from the workspace switcher or enable this pack in Settings to continue.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link
          to={activeWorkspacePath}
          className="rounded-lg bg-[var(--clay)] px-4 py-2 text-sm font-bold text-white"
        >
          Go to active workspace
        </Link>
        <Link to="/contact/settings" className="rounded-lg border px-4 py-2 text-sm">
          Manage businesses &amp; packs
        </Link>
      </div>
      <p className="mt-4 text-[11px] opacity-50">Blocked route: {location.pathname}</p>
    </div>
  );
}
