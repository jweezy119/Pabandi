import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBusinessSettings } from '../hooks/useBusinessSettings';
import { useAuthStore } from '../store/authStore';

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');

type Business = {
  id: string;
  name: string;
  vertical: string | null;
  activeBlueprintId: string | null;
  enabledBlueprintIds: string[];
  role: string;
  isActive: boolean;
};

const badge = (vertical: string | null, active: string | null) => {
  const v = (vertical || 'general').toLowerCase();
  if (v.includes('salon') || v.includes('beauty') || v.includes('beauty_appointments')) return 'Salon & Beauty';
  if (v.includes('repair') || v.includes('auto') || v.includes('autoshop')) return 'Auto Repair';
  if (v.includes('property') || v.includes('real_estate')) return 'Property';
  if (v.includes('freight') || v.includes('trades')) return 'Freight';
  return 'General / Full CRM';
};

export function BusinessSwitcher() {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { settings } = useBusinessSettings();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/businesses`, { headers: { Authorization: `Bearer ${useAuthStore.getState().token || ''}` } });
      if (res.ok) {
        const data = (await res.json()).data || [];
        setBusinesses(data);
        const active = data.find((b: Business) => b.isActive) || data[0] || null;
        setActiveId(active?.id || null);
      }
    } catch {
      setBusinesses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const switchTo = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/businesses/${id}/active`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useAuthStore.getState().token || ''}` },
        body: JSON.stringify({}),
      });
      if (!res.ok) return;
      const me = await fetch(`${API_BASE}/api/v1/businesses/me`, { headers: { Authorization: `Bearer ${useAuthStore.getState().token || ''}` } });
      setActiveId(id);
      setOpen(false);
      navigate(0);
    } catch {
      // keep the current business
    }
  };

  const current = businesses.find((b) => b.id === activeId) || businesses[0];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm hover:bg-[var(--surface-2)]"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="max-w-[10rem] truncate font-medium">{current?.name || 'Select business'}</span>
        <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-[var(--muted-foreground)]">
          {badge(current?.vertical || null, current?.activeBlueprintId || null)}
        </span>
        <span aria-hidden>▾</span>
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-lg">
          <div className="px-2 py-1 text-[11px] uppercase tracking-wide text-[var(--muted-foreground)]">Your businesses</div>
          {loading && <div className="px-2 py-2 text-sm text-[var(--muted-foreground)]">Loading…</div>}
          {!loading && businesses.length === 0 && (
            <div className="px-2 py-2 text-sm text-[var(--muted-foreground)]">
              <div>No businesses yet.</div>
              <button
                type="button"
                className="mt-1 w-full rounded-lg bg-[var(--primary)] px-2 py-1.5 text-left text-sm text-[var(--primary-foreground)]"
                onClick={async () => {
                  const name = window.prompt('Business / project name');
                  if (!name?.trim()) return;
                  const vertical = window.prompt('Vertical (salon_beauty, auto_repair, home_services, general_crm)', 'salon_beauty');
                  try {
                    await fetch(`${API_BASE}/api/v1/businesses`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useAuthStore.getState().token || ''}` },
                      body: JSON.stringify({ name: name.trim(), vertical: vertical || 'salon_beauty' }),
                    });
                    await load();
                  } catch { /* keep the empty state */ }
                }}
              >
                + New Business / Project
              </button>
            </div>
          )}
          {businesses.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => switchTo(b.id)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[var(--surface-2)] ${b.id === activeId ? 'font-medium' : ''}`}
            >
              <span className="min-w-0">
                <span className="block truncate">{b.name}</span>
                <span className="block text-[11px] text-[var(--muted-foreground)]">{badge(b.vertical, b.activeBlueprintId)}</span>
              </span>
              {b.id === activeId && <span aria-hidden>●</span>}
            </button>
          ))}
          <div className="mt-1 border-t border-[var(--border)] pt-1">
            <button type="button" className="w-full px-2 py-2 text-left text-sm hover:bg-[var(--surface-2)]" onClick={() => { setOpen(false); navigate('/contact/builder'); }}>
              + New Business / Project
            </button>
            <button type="button" className="w-full px-2 py-2 text-left text-sm hover:bg-[var(--surface-2)]" onClick={() => { setOpen(false); navigate('/settings'); }}>
              Manage Businesses
            </button>
          </div>
        </div>
      )}
    </div>
  );
}