import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  buildAuthenticatedHeaders,
  getClientApiHost,
  resolveClientWorkspaceType,
  workspacePathForBusiness,
} from '../config/workspaceTypes';
import { useBusinessSettings } from '../hooks/useBusinessSettings';
import { invalidateCustomObjectsCache } from '../hooks/useCustomObjects';
import { resetBusinessSettingsSyncCache } from '../hooks/useSyncBusinessSettings';
import { useAuthStore } from '../store/authStore';
import { CreateBusinessModal, type OrphanObjectSummary } from './CreateBusinessModal';
import { authedFetch } from '../lib/authedFetch';

export type WorkspaceSummary = {
  id: string;
  name: string;
  vertical: string | null;
  activeBlueprintId: string | null;
  enabledBlueprintIds: string[];
  workspacePath?: string | null;
  role: string;
  isActive: boolean;
};

const badgeLabel = (
  vertical: string | null,
  activeBlueprintId: string | null,
  enabledBlueprintIds?: string[],
) => resolveClientWorkspaceType(vertical, activeBlueprintId, enabledBlueprintIds).shortBadge;

export function BusinessSwitcher() {
  const [businesses, setBusinesses] = useState<WorkspaceSummary[]>([]);
  const [orphanObjects, setOrphanObjects] = useState<OrphanObjectSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const store = useBusinessSettings();
  const settings = store?.settings;
  const token = useAuthStore((s) => s.token);

  const load = useCallback(async () => {
    if (!token) {
      setBusinesses([]);
      setActiveId(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await authedFetch(`${getClientApiHost()}/api/v1/businesses`, {
        headers: buildAuthenticatedHeaders(),
      });
      if (res.ok) {
        const body = await res.json();
        const list: WorkspaceSummary[] = Array.isArray(body?.data) ? body.data : [];
        setBusinesses(list);
        setOrphanObjects(Array.isArray(body?.orphanObjects) ? body.orphanObjects : []);
        const active =
          list.find((b) => b.isActive || b.id === body?.activeBusinessId) ||
          (settings?.businessId ? list.find((b) => b.id === settings.businessId) : null) ||
          list[0] ||
          null;
        setActiveId(active?.id || null);
        if (active && settings?.businessId !== active.id) {
          store?.activateWorkspace?.(active);
        }
      }
    } catch {
      setBusinesses([]);
    } finally {
      setLoading(false);
    }
  }, [token, settings?.businessId, store]);

  useEffect(() => {
    void load();
  }, [load]);

  const switchTo = async (biz: WorkspaceSummary) => {
    try {
      const res = await authedFetch(`${getClientApiHost()}/api/v1/businesses/${encodeURIComponent(biz.id)}/active`, {
        method: 'PATCH',
        headers: buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const body = res.ok ? await res.json().catch(() => ({})) : {};
      const nextBiz = body?.data?.id ? { ...biz, ...body.data } : biz;

      resetBusinessSettingsSyncCache();
      invalidateCustomObjectsCache();
      store?.activateWorkspace?.({
        id: nextBiz.id,
        name: nextBiz.name,
        vertical: nextBiz.vertical,
        activeBlueprintId: nextBiz.activeBlueprintId,
        enabledBlueprintIds: nextBiz.enabledBlueprintIds,
      });

      setActiveId(nextBiz.id);
      setBusinesses((prev) => prev.map((item) => ({ ...item, isActive: item.id === nextBiz.id })));
      setOpen(false);
      navigate(workspacePathForBusiness(nextBiz));
    } catch {
      // keep current workspace on transient failure
    }
  };

  const current = businesses.find((b) => b.id === activeId) || businesses[0] || null;
  const displayName = current?.name || settings?.businessName || 'Create or select business';
  const displayBadge = current
    ? badgeLabel(current.vertical, current.activeBlueprintId, current.enabledBlueprintIds)
    : settings?.vertical || settings?.activeBlueprintId
    ? badgeLabel(settings.vertical, settings.activeBlueprintId ?? null, settings.enabledBlueprintIds)
    : 'No workspace';

  return (
    <>
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-testid="business-switcher-trigger"
          className="flex items-center gap-2 rounded-lg border border-[var(--border,rgba(191,179,163,0.45))] bg-[var(--bg-surface,rgba(255,255,255,0.85))] px-3 py-1.5 text-sm text-[var(--warm-ink,#2A211B)] hover:opacity-95 min-h-[38px]"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Business workspace: ${displayName}`}
        >
          <span className="max-w-[10rem] truncate font-medium">{displayName}</span>
          <span className="rounded bg-[var(--surface-2,rgba(201,123,90,0.14))] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--soft-stone,#6B5E52)]">
            {displayBadge}
          </span>
          <span aria-hidden>▾</span>
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-[var(--border,rgba(191,179,163,0.45))] bg-[var(--card,#FAF6F0)] p-2 shadow-xl text-[var(--warm-ink,#2A211B)]"
          >
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-[var(--soft-stone,#6B5E52)]">
              Your businesses
            </div>

            {loading && (
              <div className="px-2 py-2 text-sm text-[var(--soft-stone,#6B5E52)]">Loading…</div>
            )}

            {!loading && businesses.length === 0 && (
              <div className="px-2 py-2 text-xs text-[var(--soft-stone,#6B5E52)]">
                No business workspaces yet. Create your first business below to unlock your tailored workspace.
              </div>
            )}

            {!loading && orphanObjects.length > 0 && (
              <div className="mx-2 mb-2 rounded-lg bg-amber-500/10 border border-amber-500/25 p-2 text-[11px] text-[var(--warm-ink,#2A211B)]">
                {orphanObjects.length} unassigned custom object(s) found. Create or select a workspace to assign them.
              </div>
            )}

            {businesses.map((b) => {
              const isSelected = b.id === (current?.id ?? activeId);
              return (
                <button
                  key={b.id}
                  type="button"
                  role="menuitem"
                  onClick={() => void switchTo(b)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-black/5 ${
                    isSelected ? 'font-bold bg-[var(--clay,#C97B5A)]/10' : ''
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{b.name}</span>
                    <span className="block text-[11px] font-normal text-[var(--soft-stone,#6B5E52)]">
                      {badgeLabel(b.vertical, b.activeBlueprintId, b.enabledBlueprintIds)}
                    </span>
                  </span>
                  {isSelected && <span aria-hidden className="text-[var(--clay,#C97B5A)]">●</span>}
                </button>
              );
            })}

            <div className="mt-1 border-t border-[var(--border,rgba(191,179,163,0.35))] pt-1 space-y-0.5">
              <button
                type="button"
                role="menuitem"
                className="w-full rounded-lg px-2.5 py-2 text-left text-sm font-semibold text-[var(--clay,#C97B5A)] hover:bg-black/5"
                onClick={() => {
                  setOpen(false);
                  setCreateOpen(true);
                }}
              >
                + New Business / Project
              </button>
              <button
                type="button"
                role="menuitem"
                className="w-full rounded-lg px-2.5 py-2 text-left text-sm hover:bg-black/5"
                onClick={() => {
                  setOpen(false);
                  navigate('/contact/settings');
                }}
              >
                Manage Businesses
              </button>
            </div>
          </div>
        )}
      </div>

      <CreateBusinessModal
        isOpen={createOpen}
        orphanObjects={orphanObjects}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => {
          setCreateOpen(false);
          void load();
          navigate(created.workspacePath);
        }}
      />
    </>
  );
}
