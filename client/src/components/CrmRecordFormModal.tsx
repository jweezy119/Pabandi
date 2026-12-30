import { useState } from 'react';

export type RecordField = {
  id: string;
  label: string;
  type?: string;
  options?: string[];
  [k: string]: unknown;
};

type Props = {
  objectName: string;
  fields: RecordField[];
  saving?: boolean;
  onSave: (data: Record<string, unknown>) => Promise<void> | void;
  onClose: () => void;
};

const fieldKey = (f: { id: string }) => f.id;

export function CrmRecordFormModal({ objectName, fields, saving, onSave, onClose }: Props) {
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [more, setMore] = useState(false);
  const essentials = fields.slice(0, 4);
  const detail = fields.slice(4);

  const set = (key: string, value: unknown) => setDraft((d) => ({ ...d, [key]: value }));

  const input = (f: RecordField) => (
    <label key={f.id} className="block text-sm">
      <span className="text-xs font-bold text-[var(--warm-ink)]">{f.label}</span>
      {f.type === 'boolean' ? (
        <input type="checkbox" checked={Boolean(draft[f.id])} onChange={(e) => set(f.id, e.target.checked)} className="ml-2 mt-2 h-5 w-5" />
      ) : f.type === 'select' ? (
        <select value={String(draft[f.id] ?? '')} onChange={(e) => set(f.id, e.target.value)} className="mt-1 w-full min-h-[44px] rounded-xl border border-[var(--warm-sand)] bg-white px-2">
          <option value="">Choose…</option>
          {(f.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
        </select>
      ) : (
        <input
          type={f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'number' || f.type === 'currency' ? 'number' : 'text'}
          value={String(draft[f.id] ?? '')}
          onChange={(e) => set(f.id, e.target.value)}
          className="mt-1 w-full min-h-[44px] rounded-xl border border-[var(--warm-sand)] bg-white px-3 text-[var(--warm-ink)]"
        />
      )}
    </label>
  );

  return (
    <div role="dialog" aria-label={`New ${objectName}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-[var(--card)] p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="font-bold text-[var(--warm-ink)]">New {objectName}</h4>
          <button onClick={onClose} aria-label="Close" className="min-h-[40px] min-w-[40px] text-[var(--soft-stone)]">✕</button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{essentials.map(input)}</div>
        <button type="button" onClick={() => setMore((v) => !v)} className="mt-3 text-sm font-medium text-[var(--primary)]">
          {more ? 'Hide' : 'More details'} details
        </button>
        {more && <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{detail.map(input)}</div>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-[var(--border)] px-4">Cancel</button>
          <button type="button" onClick={() => onSave(draft)} disabled={saving} className="min-h-[44px] rounded-xl bg-[var(--primary)] px-4 text-[var(--primary-foreground)] disabled:opacity-60">
            {saving ? 'Saving…' : '+ Add entry'}
          </button>
        </div>
      </div>
    </div>
  );
}