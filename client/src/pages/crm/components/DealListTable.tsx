import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Input } from '../../../components/primitives';

export default function DealListTable({ STAGES, deals, onUpdateStage, onBulkStage }: any) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  
  const filteredDeals = deals.filter((d: any) => 
    d.title.toLowerCase().includes(search.toLowerCase()) ||
    (d.client && d.client.name.toLowerCase().includes(search.toLowerCase()))
  );
  // Unbounded deal arrays make long lists unusable on a phone; cap per view.
  const shownDeals = filteredDeals.slice(0, 50);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[rgba(191,179,163,0.3)] overflow-hidden">
      <div className="p-4 border-b border-[rgba(191,179,163,0.3)] flex justify-between items-center bg-[var(--warm-sand)]/30">
        <div className="w-full max-w-md">
          <Input placeholder="Search deals..." value={search} onChange={(e: any) => setSearch(e.target.value)} />
        </div>
        {onBulkStage && selected.length > 0 && (
          <div className="flex items-center gap-2 ml-3">
            <span className="text-xs text-[var(--soft-stone)]">{selected.length} selected</span>
            <select
              aria-label="Set stage for selected deals"
              defaultValue=""
              onChange={async (e) => {
                if (!e.target.value) return;
                await onBulkStage(selected, e.target.value);
                setSelected([]);
                e.target.value = '';
              }}
              className="min-h-[44px] rounded-lg border border-[var(--warm-sand)] bg-white px-2 text-sm touch-target"
            >
              <option value="">Set stage…</option>
              {STAGES.map((s: any) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="mobile-table w-full text-left border-collapse">
          <thead>
            <tr className="bg-[var(--warm-sand)]">
              {onBulkStage && <th className="p-4 w-10"><input type="checkbox" aria-label="Select all deals" checked={selected.length === shownDeals.length && shownDeals.length > 0} onChange={(e) => setSelected(e.target.checked ? shownDeals.map((d: any) => d.id) : [])} /></th>}
              <th className="p-4 text-sm font-semibold text-[var(--warm-ink)]">Deal Title</th>
              <th className="p-4 text-sm font-semibold text-[var(--warm-ink)]">Client</th>
              <th className="p-4 text-sm font-semibold text-[var(--warm-ink)]">Stage</th>
              <th className="p-4 text-sm font-semibold text-[var(--warm-ink)] text-right">Value</th>
              <th className="p-4 text-sm font-semibold text-[var(--warm-ink)] text-right">Probability</th>
            </tr>
          </thead>
          <tbody>
            {shownDeals.map((deal: any) => (
              <tr key={deal.id} className="border-t border-[rgba(191,179,163,0.2)] hover:bg-[var(--warm-sand)]/20">
                {onBulkStage && (
                  <td className="p-4">
                    <input
                      type="checkbox"
                      aria-label={`Select ${deal.title}`}
                      checked={selected.includes(deal.id)}
                      onChange={() => setSelected((prev) => prev.includes(deal.id) ? prev.filter((id) => id !== deal.id) : [...prev, deal.id])}
                    />
                  </td>
                )}
                <td className="p-4 font-medium text-[var(--warm-ink)]">
                  <Link to={`/contact/deals/${deal.id}`} className="hover:text-[var(--clay)] transition">
                    {deal.title}
                  </Link>
                </td>
                <td className="p-4 text-[var(--soft-stone)] text-sm">
                  {deal.client ? deal.client.name : '—'}
                  {deal.client && deal.client.reliabilityScore < 60 && (
                    <span className="text-[var(--dusty-rose)] ml-1 font-bold" title="At Risk">(Risk)</span>
                  )}
                </td>
                <td className="p-4">
                  <select
                    value={deal.stage}
                    onChange={(e) => onUpdateStage(deal.id, e.target.value)}
                    className="w-full sm:w-auto min-h-[44px] text-base sm:text-xs bg-white text-[var(--warm-ink)] border border-[var(--warm-sand)] rounded-lg px-2 py-1 touch-target"
                  >
                    {STAGES.map((s: any) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </td>
                <td className="p-4 text-right font-bold text-[var(--clay)]">
                  ${(deal.value || 0).toLocaleString()}
                </td>
                <td className="p-4 text-right text-sm text-[var(--soft-stone)]">
                  {deal.probability}%
                </td>
              </tr>
            ))}
            {filteredDeals.length === 0 && (
              <tr><td colSpan={onBulkStage ? 6 : 5} className="p-4 text-center text-[var(--soft-stone)]">No deals found</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {filteredDeals.length > shownDeals.length && (
        <p className="px-4 py-2 text-sm text-[var(--soft-stone)]">
          Showing 50 of {filteredDeals.length} deals — refine your search to see more.
        </p>
      )}
    </div>
  );
}
