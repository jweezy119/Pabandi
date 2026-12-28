import { useState } from 'react';

import { useBusinessSettings } from '../../hooks/useBusinessSettings';

const BLUEPRINTS = [
  { id: 'salon', label: 'Salon & Beauty' },
  { id: 'auto_repair', label: 'Auto Repair' },
  { id: 'property', label: 'Property' },
  { id: 'freight', label: 'Freight' },
];

export default function PackSettingsPage() {
  const settings = useBusinessSettings((s) => s.settings);
  const [blueprintId, setBlueprintId] = useState(settings?.activeBlueprintId ?? 'salon');
  const [mode, setMode] = useState<'replace' | 'add'>('replace');
  const [status, setStatus] = useState('');

  const apply = async () => {
    setStatus('Saving…');
    try {
      const res = await fetch(`/api/v1/businesses/${settings?.businessId}/blueprint`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ blueprintId, mode }),
      });
      const data = await res.json();
      setStatus(data.success ? 'Saved' : data.error ?? 'Failed');
    } catch (e: any) {
      setStatus(e.message ?? 'Failed');
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-8">
      <h1 className="text-xl font-bold">Templates / Add-ons — packs</h1>
      <label className="block text-sm">
        Blueprint
        <select className="mt-1 w-full rounded-lg border px-3 py-2" value={blueprintId} onChange={(e) => setBlueprintId(e.target.value)}>
          {BLUEPRINTS.map((b) => (
            <option key={b.id} value={b.id}>{b.label}</option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
        Switch pack (replace enabled packs)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name="mode" checked={mode === 'add'} onChange={() => setMode('add')} />
        Add another pack (keep enabled packs)
      </label>
      <button className="rounded-lg bg-[var(--clay)] px-4 py-2 text-sm font-bold text-white" onClick={apply}>
        Apply
      </button>
      {status && <p className="text-sm opacity-80">{status}</p>}
      <p className="text-xs opacity-60">Applying a pack changes the active/enabled blueprint and hides other packs from nav without deleting data.</p>
    </div>
  );
}