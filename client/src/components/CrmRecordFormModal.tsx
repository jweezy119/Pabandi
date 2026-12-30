import { useEffect, useState } from 'react';
import {
  buildInitialDraft,
  canonicalFieldKey,
  serializeRecordDraft,
} from '../utils/crmRecordData';

export type RecordField = {
  id: string;
  name?: string | null;
  label: string;
  type?: string;
  options?: string[] | null;
  required?: boolean;
  [k: string]: unknown;
};

type Props = {
  objectName: string;
  fields: RecordField[];
  initialData?: Record<string, unknown> | null;
  mode?: 'create' | 'edit';
  saving?: boolean;
  onSave: (data: Record<string, unknown>) => Promise<void> | void;
  onClose: () => void;
};

export function CrmRecordFormModal({
  objectName,
  fields,
  initialData,
  mode = 'create',
  saving,
  onSave,
  onClose,
}: Props) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() =>
    buildInitialDraft(fields, initialData),
  );
  const [more, setMore] = useState(false);

  useEffect(() => {
    setDraft(buildInitialDraft(fields, initialData));
  }, [fields, initialData]);

  const essentials = fields.slice(0, 5);
  const detail = fields.slice(5);

  const set = (key: string, value: unknown) => setDraft((d) => ({ ...d, [key]: value }));

  const renderInput = (f: RecordField) => {
    const key = canonicalFieldKey(f);
    const val = draft[key];
    return (
      <label key={f.id || key} className="block text-sm">
        <span className="text-xs font-bold text-[#2A211B]">
          {f.label}
          {f.required ? ' *' : ''}
        </span>
        {f.type === 'boolean' ? (
          <div className="mt-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={Boolean(val)}
              onChange={(e) => set(key, e.target.checked)}
              className="h-5 w-5 rounded border-[#DFD4C3]"
            />
            <span className="text-xs text-[#6B5E52]">Enabled</span>
          </div>
        ) : f.type === 'select' ? (
          <select
            value={String(val ?? '')}
            onChange={(e) => set(key, e.target.value)}
            className="mt-1 w-full min-h-[44px] rounded-xl border border-[#DFD4C3] bg-white px-3 text-sm text-[#2A211B]"
          >
            <option value="">Choose…</option>
            {(f.options || []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : f.type === 'longText' ? (
          <textarea
            rows={2}
            value={String(val ?? '')}
            onChange={(e) => set(key, e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#DFD4C3] bg-white px-3 py-2 text-sm text-[#2A211B]"
          />
        ) : (
          <input
            type={
              f.type === 'date'
                ? 'date'
                : f.type === 'email'
                ? 'email'
                : f.type === 'number' || f.type === 'currency'
                ? 'number'
                : 'text'
            }
            step={f.type === 'currency' ? '0.01' : undefined}
            value={String(val ?? '')}
            onChange={(e) => set(key, e.target.value)}
            className="mt-1 w-full min-h-[44px] rounded-xl border border-[#DFD4C3] bg-white px-3 text-sm text-[#2A211B]"
          />
        )}
      </label>
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = serializeRecordDraft(fields, draft);
    await onSave(payload);
  };

  const heading = mode === 'edit' ? `Edit ${objectName}` : `New ${objectName}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/50 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#DFD4C3] bg-[#FAF6F0] p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#6B5E52]">
              {mode === 'edit' ? 'Update Record' : 'Create Record'}
            </p>
            <h4 className="text-lg font-bold text-[#2A211B]">{heading}</h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] rounded-xl text-[#6B5E52] hover:bg-black/5"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6B5E52]">
              Essentials
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {essentials.map(renderInput)}
            </div>
          </div>

          {detail.length > 0 && (
            <div className="border-t border-[#DFD4C3] pt-3">
              <button
                type="button"
                onClick={() => setMore((v) => !v)}
                aria-expanded={more}
                className="text-sm font-bold text-[#A55A3B] hover:underline"
              >
                {more ? 'Hide additional details' : `More details (${detail.length})`}
              </button>
              {more && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {detail.map(renderInput)}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-[#DFD4C3] pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[44px] rounded-xl border border-[#DFD4C3] bg-white px-4 text-sm font-medium text-[#2A211B]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-xl bg-[#C97B5A] px-5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-60"
          >
            {saving ? 'Saving…' : mode === 'edit' ? 'Save changes' : '+ Add entry'}
          </button>
        </div>
      </form>
    </div>
  );
}
