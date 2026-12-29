import { Link, useLocation } from 'react-router-dom';

import { useBusinessSettings } from '../hooks/useBusinessSettings';
import { useSyncBusinessSettings } from '../hooks/useSyncBusinessSettings';

export type RequiredPack = 'salon' | 'auto_repair' | 'property' | 'freight' | 'coordinator';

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
    if (!v) return;
    if (v.includes('salon') || v.includes('beauty')) packs.add('salon');
    if (v.includes('repair')) {
      packs.add('auto_repair');
      packs.add('coordinator');
    }
    if (v.includes('property') || v.includes('real_estate')) packs.add('property');
    if (v.includes('freight') || v.includes('logistic')) packs.add('freight');
    if (v.includes('coordinator') || v.includes('trade')) packs.add('coordinator');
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

/**
 * Blocks rendering an inactive vertical's UI. Instead of mounting the page,
 * shows a clean pack-activation notice with a link to switch/add a pack.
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
  const hasExplicitPackConfig =
    Boolean(settings?.vertical?.trim()) ||
    Boolean(settings?.activeBlueprintId?.trim()) ||
    Boolean(settings?.enabledBlueprintIds && settings.enabledBlueprintIds.length > 0);
  const enabled = resolveEnabledPacks(settings);
  // Only block when the business has configured an active vertical/pack that excludes `required`.
  // Unconfigured accounts (no vertical/pack selected yet) remain unrestricted.
  const ok = !hasExplicitPackConfig || enabled.has(required);

  if (ok) return <>{children}</>;

  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-xl font-bold">This pack is not active</h1>
      <p className="mt-2 text-sm opacity-80">
        {required === 'salon' ? 'Salon & Beauty is not the active pack for this business.' : `The ${required.replace('_', ' ')} pack is not active for this business.`}
      </p>
      <p className="mt-1 text-xs opacity-60">Switch packs or add another pack from Templates/Add-ons to continue.</p>
      <div className="mt-4 flex justify-center gap-2">
        <Link to="/contact/settings" className="rounded-lg bg-[var(--clay)] px-4 py-2 text-sm font-bold text-white">
          Open Templates/Add-ons
        </Link>
        <Link to="/contact" className="rounded-lg border px-4 py-2 text-sm">
          Back to dashboard
        </Link>
      </div>
      <p className="mt-4 text-[11px] opacity-50">Blocked route: {location.pathname}</p>
    </div>
  );
}