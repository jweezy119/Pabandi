import { useEffect, useState } from 'react';

import DashboardLayout from '../../components/DashboardLayout';
import { Card } from '../../components/primitives/Card';
import { useBusinessSettings } from '../../hooks/useBusinessSettings';
import { resetBusinessSettingsSyncCache } from '../../hooks/useSyncBusinessSettings';
import { apiClient } from '../../services/api';
import { useAuthStore } from '../../store/authStore';

const BLUEPRINTS = [
  { id: 'salon', label: 'Salon & Beauty' },
  { id: 'auto_repair', label: 'Auto Repair' },
  { id: 'property', label: 'Property' },
  { id: 'freight', label: 'Freight' },
];

export function PackSwitcherCard() {
  const store = useBusinessSettings();
  const settings = store?.settings;
  const applyBlueprintPack = store?.applyBlueprintPack;
  const user = useAuthStore((s) => s.user);
  const [blueprintId, setBlueprintId] = useState<string>(
    settings?.activeBlueprintId ?? settings?.vertical ?? 'salon',
  );
  const [userEdited, setUserEdited] = useState(false);
  const [mode, setMode] = useState<'replace' | 'add'>('replace');
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!userEdited && (settings?.activeBlueprintId || settings?.vertical)) {
      const next = settings.activeBlueprintId ?? settings.vertical ?? 'salon';
      if (BLUEPRINTS.some((b) => b.id === next)) {
        setBlueprintId(next);
      }
    }
  }, [settings?.activeBlueprintId, settings?.vertical, userEdited]);

  const apply = async () => {
    setStatus('Saving…');
    resetBusinessSettingsSyncCache();
    // Immediately update persisted client settings so nav & route guards react without delay
    applyBlueprintPack(blueprintId, mode);

    const bizId = settings?.businessId || (user as any)?.businessId;
    if (!bizId) {
      setStatus('Saved');
      return;
    }

    try {
      const res = await apiClient.patch(`/businesses/${encodeURIComponent(bizId)}/blueprint`, {
        blueprintId,
        mode,
      });
      const data = res.data;
      if (data?.success) {
        applyBlueprintPack(blueprintId, mode, data.data?.enabledBlueprintIds);
        setStatus('Saved');
      } else {
        setStatus(data?.error ?? 'Saved locally');
      }
    } catch (e: any) {
      setStatus(e?.response?.data?.error ?? 'Saved locally');
    }
  };

  return (
    <Card padding="lg" className="space-y-4">
      <div>
        <h2 className="text-lg font-bold" style={{ color: 'var(--warm-ink)' }}>
          Templates / Add-ons — packs
        </h2>
        <p className="text-xs text-[var(--soft-stone)] mt-0.5">
          Applying a pack changes the active/enabled blueprint and hides other packs from nav without deleting data.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
        <label className="block text-sm font-medium" style={{ color: 'var(--warm-ink)' }}>
          Blueprint
          <select
            aria-label="Blueprint"
            className="mt-1 w-full rounded-lg border border-black/15 bg-white/80 dark:bg-black/30 px-3 py-2 text-sm"
            value={blueprintId}
            onChange={(e) => {
              setUserEdited(true);
              setBlueprintId(e.target.value);
            }}
          >
            {BLUEPRINTS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-1.5 text-xs" style={{ color: 'var(--warm-ink)' }}>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="pack-mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
            />
            Switch pack (replace enabled packs)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="pack-mode"
              checked={mode === 'add'}
              onChange={() => setMode('add')}
            />
            Add another pack (keep enabled packs)
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            className="rounded-lg bg-[var(--clay)] px-4 py-2 text-sm font-bold text-white hover:opacity-90 transition-opacity"
            onClick={() => void apply()}
          >
            Apply
          </button>
          {status && <span className="text-xs text-[var(--soft-stone)]">{status}</span>}
        </div>
      </div>
    </Card>
  );
}

export default function PackSettingsPage() {
  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <PackSwitcherCard />
      </div>
    </DashboardLayout>
  );
}
