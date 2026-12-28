import { Link, useLocation } from 'react-router-dom';

import { useBusinessSettings } from '../hooks/useBusinessSettings';

export type RequiredPack = 'salon' | 'auto_repair' | 'property' | 'freight' | 'coordinator';

function activePackId(settings: { vertical?: string | null; enabledBlueprintIds?: string[] | null } | undefined): string {
  const vertical = (settings?.vertical ?? '').toLowerCase();
  if (vertical.includes('salon') || vertical.includes('beauty')) return 'salon';
  if (vertical.includes('repair')) return 'auto_repair';
  if (vertical.includes('property')) return 'property';
  if (vertical.includes('freight')) return 'freight';
  if (vertical.includes('coordinator')) return 'coordinator';
  const enabled = (settings?.enabledBlueprintIds ?? []).map((v) => v.toLowerCase());
  if (enabled.includes('salon') || enabled.includes('salon_beauty')) return 'salon';
  if (enabled.includes('auto_repair') || enabled.includes('repair')) return 'auto_repair';
  if (enabled.includes('property')) return 'property';
  if (enabled.includes('freight')) return 'freight';
  if (enabled.includes('coordinator')) return 'coordinator';
  return '';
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
  const settings = useBusinessSettings((s) => s.settings);
  const location = useLocation();
  const active = activePackId(settings);
  const ok = active === required || (required === 'salon' && active === 'salon') || (required === 'auto_repair' && active === 'auto_repair');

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