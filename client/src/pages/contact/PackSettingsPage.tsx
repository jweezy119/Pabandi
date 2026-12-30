import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import DashboardLayout from '../../components/DashboardLayout';
import { Card } from '../../components/primitives/Card';
import { WORKSPACE_TYPE_OPTIONS, workspacePathForBusiness } from '../../config/workspaceTypes';
import { useBusinessSettings } from '../../hooks/useBusinessSettings';
import { invalidateCustomObjectsCache } from '../../hooks/useCustomObjects';
import { resetBusinessSettingsSyncCache } from '../../hooks/useSyncBusinessSettings';
import { apiClient } from '../../services/api';
import { useAuthStore } from '../../store/authStore';

const BLUEPRINTS = WORKSPACE_TYPE_OPTIONS.map((opt) => ({
  id: opt.id,
  label: opt.label,
  workspacePath: opt.workspacePath,
}));

export function PackSwitcherCard() {
  const navigate = useNavigate();
  const store = useBusinessSettings();
  const settings = store?.settings;
  const applyBlueprintPack = store?.applyBlueprintPack;
  const user = useAuthStore((s) => s.user);
  const normalizeSelectId = (raw?: string | null) => {
    const v = (raw ?? '').toLowerCase();
    if (v.includes('salon') || v.includes('beauty')) return 'salon_beauty';
    if (v.includes('repair')) return 'auto_repair';
    if (v.includes('home') || v.includes('trade')) return 'home_services';
    if (v.includes('general')) return 'general_crm';
    return 'salon_beauty';
  };
  const [blueprintId, setBlueprintId] = useState<string>(
    normalizeSelectId(settings?.activeBlueprintId ?? settings?.vertical),
  );
  const [userEdited, setUserEdited] = useState(false);
  const [mode, setMode] = useState<'replace' | 'add'>('replace');
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!userEdited && (settings?.activeBlueprintId || settings?.vertical)) {
      setBlueprintId(normalizeSelectId(settings.activeBlueprintId ?? settings.vertical));
    }
  }, [settings?.activeBlueprintId, settings?.vertical, userEdited]);

  const apply = async () => {
    setStatus('Saving…');
    resetBusinessSettingsSyncCache();
    invalidateCustomObjectsCache();
    applyBlueprintPack?.(blueprintId, mode);
    const targetPath = workspacePathForBusiness({ activeBlueprintId: blueprintId, vertical: blueprintId });

    const bizId = settings?.businessId || (user as any)?.businessId;
    if (!bizId) {
      setStatus('Saved');
      if (mode === 'replace') navigate(targetPath);
      return;
    }

    try {
      const res = await apiClient.patch(`/businesses/${encodeURIComponent(bizId)}/blueprint`, {
        blueprintId,
        mode,
      });
      const data = res.data;
      if (data?.success) {
        applyBlueprintPack?.(
          data.data?.activeBlueprintId ?? blueprintId,
          mode,
          data.data?.enabledBlueprintIds,
        );
        setStatus('Saved');
        if (mode === 'replace') {
          navigate(data.data?.workspacePath || targetPath);
        }
      } else {
        setStatus(data?.error ?? 'Saved locally');
        if (mode === 'replace') navigate(targetPath);
      }
    } catch (e: any) {
      setStatus(e?.response?.data?.error ?? 'Saved locally');
      if (mode === 'replace') navigate(targetPath);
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
