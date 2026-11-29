import { useCallback, useEffect, useState } from 'react';
import { getAuthToken } from '../../../utils/authToken';

const API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` });

interface Tag { id: string; name: string; color: string }

/** Tag picker for a client record, backed by the shared Tag/CrmTagging models. */
export function ClientTagsPanel({ clientId }: { clientId: string }) {
  const [all, setAll] = useState<Tag[]>([]);
  const [attached, setAttached] = useState<Tag[]>([]);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([
        fetch(`${API_BASE}/api/v1/crm/taxonomy/tags`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/crm/taxonomy/tags/client/${clientId}`, { headers: headers() }),
      ]);
      if (a.ok) setAll((await a.json()).data || []);
      if (b.ok) setAttached((await b.json()).data || []);
    } catch {
      // Tags are organisational metadata; failure must not break the record page.
    }
  }, [clientId]);

  useEffect(() => { void load(); }, [load]);

  const toggle = async (tag: Tag) => {
    const isAttached = attached.some((t) => t.id === tag.id);
    await fetch(
      isAttached
        ? `${API_BASE}/api/v1/crm/taxonomy/tags/client/${clientId}/${tag.id}`
        : `${API_BASE}/api/v1/crm/taxonomy/tags/client/${clientId}`,
      { method: isAttached ? 'DELETE' : 'POST', headers: headers(), body: isAttached ? undefined : JSON.stringify({ tagId: tag.id }) },
    );
    await load();
  };

  if (all.length === 0) return null;

  return (
    <div className="rounded-2xl border border-[var(--warm-sand)]/40 bg-[var(--cream)]/40 p-4">
      <h3 className="mb-2 text-sm font-bold text-[var(--warm-ink)]">Tags</h3>
      <div className="flex flex-wrap gap-2">
        {all.map((tag) => {
          const active = attached.some((t) => t.id === tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              onClick={() => toggle(tag)}
              className="min-h-[36px] rounded-full border px-3 text-xs font-semibold"
              style={{
                borderColor: tag.color,
                background: active ? tag.color : 'transparent',
                color: active ? '#fff' : 'var(--soft-stone)',
              }}
            >
              {tag.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
