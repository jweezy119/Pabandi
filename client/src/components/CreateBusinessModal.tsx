import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  WORKSPACE_TYPE_OPTIONS,
  buildAuthenticatedHeaders,
  getClientApiHost,
  type WorkspaceTypeId,
} from '../config/workspaceTypes';
import { useBusinessSettings } from '../hooks/useBusinessSettings';
import { invalidateCustomObjectsCache } from '../hooks/useCustomObjects';
import { resetBusinessSettingsSyncCache } from '../hooks/useSyncBusinessSettings';

export interface OrphanObjectSummary {
  id: string;
  name: string;
  pluralName?: string | null;
}

export interface CreatedWorkspaceResult {
  id: string;
  name: string;
  vertical: string;
  activeBlueprintId: string;
  enabledBlueprintIds: string[];
  workspacePath: string;
}

export function CreateBusinessModal({
  isOpen,
  orphanObjects = [],
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  orphanObjects?: OrphanObjectSummary[];
  onClose: () => void;
  onCreated: (created: CreatedWorkspaceResult) => void;
}) {
  const [name, setName] = useState('');
  const [selectedType, setSelectedType] = useState<WorkspaceTypeId>('salon_beauty');
  const [assignOrphans, setAssignOrphans] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const store = useBusinessSettings();

  if (!isOpen) return null;

  const selectedSpec =
    WORKSPACE_TYPE_OPTIONS.find((opt) => opt.id === selectedType) ?? WORKSPACE_TYPE_OPTIONS[0];

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter your business or workspace name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${getClientApiHost()}/api/v1/businesses`, {
        method: 'POST',
        headers: buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: cleanName,
          vertical: selectedSpec.id,
          activeBlueprintId: selectedSpec.activeBlueprintId,
          assignOrphans: orphanObjects.length > 0 ? assignOrphans : false,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || body?.message || `Could not create business (${res.status})`);
      }
      const payload = body?.data ?? body ?? {};
      const biz = payload.business ?? payload;
      const settings = payload.settings ?? {};
      const created: CreatedWorkspaceResult = {
        id: biz.id,
        name: biz.name || cleanName,
        vertical: settings.vertical ?? biz.vertical ?? selectedSpec.vertical,
        activeBlueprintId:
          settings.activeBlueprintId ?? biz.activeBlueprintId ?? selectedSpec.activeBlueprintId,
        enabledBlueprintIds:
          settings.enabledBlueprintIds ?? biz.enabledBlueprintIds ?? selectedSpec.enabledBlueprintIds,
        workspacePath: payload.workspacePath || selectedSpec.workspacePath,
      };

      resetBusinessSettingsSyncCache();
      invalidateCustomObjectsCache();
      store?.activateWorkspace?.({
        id: created.id,
        name: created.name,
        vertical: created.vertical,
        activeBlueprintId: created.activeBlueprintId,
        enabledBlueprintIds: created.enabledBlueprintIds,
      });

      setName('');
      onCreated(created);
    } catch (err: any) {
      setError(err?.message || 'Could not create workspace.');
    } finally {
      setSaving(false);
    }
  };

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create business workspace"
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-black/50 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--warm-sand,rgba(191,179,163,0.4))] bg-[var(--cream,#FAF6F0)] p-5 shadow-2xl space-y-4 text-[var(--warm-ink,#2A211B)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--soft-stone,#786B5E)]">
              New Workspace
            </p>
            <h2 className="text-xl font-bold" style={{ color: 'var(--warm-ink, #2A211B)' }}>
              Create your business workspace
            </h2>
            <p className="text-xs text-[var(--soft-stone,#786B5E)] mt-0.5">
              Choose a tailored operating environment. We apply its blueprint once and open your workspace immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--soft-stone,#786B5E)] hover:bg-black/5"
          >
            ✕
          </button>
        </div>

        <label className="block text-sm font-semibold" style={{ color: 'var(--warm-ink, #2A211B)' }}>
          Business name
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your business name"
            autoFocus
            required
            className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--warm-sand,#DFD4C3)] bg-white px-3.5 py-2 text-sm text-[#2A211B] outline-none focus:border-[var(--clay,#C97B5A)]"
          />
        </label>

        <div className="space-y-2">
          <span className="block text-sm font-semibold" style={{ color: 'var(--warm-ink, #2A211B)' }}>
            Business type &amp; workspace
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {WORKSPACE_TYPE_OPTIONS.map((opt) => {
              const active = selectedType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`workspace-type-${opt.id}`}
                  onClick={() => setSelectedType(opt.id)}
                  aria-pressed={active}
                  className={`rounded-xl border-2 p-3 text-left transition-all ${
                    active
                      ? 'border-[var(--clay,#C97B5A)] bg-white shadow-sm'
                      : 'border-[var(--warm-sand,#DFD4C3)] bg-white/75 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-[#2A211B]">
                      {opt.emoji} {opt.label}
                    </span>
                    {active && (
                      <span className="rounded-full bg-[var(--clay,#C97B5A)] px-2 py-0.5 text-[10px] font-bold text-white">
                        Selected
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#6B5E52] leading-snug">{opt.description}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {opt.highlights.map((h) => (
                      <span
                        key={h}
                        className="rounded-md bg-[#F4ECE1] px-1.5 py-0.5 text-[10px] font-medium text-[#4A3E35]"
                      >
                        {h}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {orphanObjects.length > 0 && (
          <label className="flex items-start gap-2.5 rounded-xl border border-[var(--warm-sand,#DFD4C3)] bg-white p-3 text-xs text-[#4A3E35] cursor-pointer">
            <input
              type="checkbox"
              checked={assignOrphans}
              onChange={(e) => setAssignOrphans(e.target.checked)}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              <strong>Assign {orphanObjects.length} unassigned custom object(s)</strong> (
              {orphanObjects.map((o) => o.pluralName || o.name).join(', ')}) to this workspace.
            </span>
          </label>
        )}

        {error && (
          <p role="alert" className="text-xs font-semibold text-[#B94A48]">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[44px] rounded-xl border border-[var(--warm-sand,#DFD4C3)] bg-white px-4 text-sm font-medium text-[#2A211B]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-xl bg-[var(--clay,#C97B5A)] px-5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-60"
          >
            {saving ? 'Creating workspace…' : `Create & open ${selectedSpec.shortBadge} →`}
          </button>
        </div>
      </form>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
