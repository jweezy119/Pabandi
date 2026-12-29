import { useEffect, useMemo, useState } from 'react';
import { getAuthToken } from '../utils/authToken';
import { useBusinessSettings } from './useBusinessSettings';

export interface CustomObject {
  id: string;
  name: string;
  pluralName?: string | null;
  icon: string;
  color: string;
  description?: string | null;
  blueprintId?: string | null;
  vertical?: string | null;
  fields?: Array<{ id: string; name: string; label: string; type: string; options?: unknown }>;
  _count?: { records: number };
}

const rawBase =
  import.meta.env.VITE_API_URL ||
  (typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'http://localhost:5000'
    : 'https://api.pabandi.com');
const API_BASE = rawBase.replace(/\/api\/v\d+\/?$/, '');

function normalizePack(raw?: string | null): string | null {
  const v = (raw ?? '').toLowerCase().trim();
  if (!v || v === 'general') return null;
  if (v.includes('salon') || v.includes('beauty')) return 'salon';
  if (v.includes('repair')) return 'auto_repair';
  if (v.includes('property') || v.includes('real_estate')) return 'property';
  if (v.includes('freight') || v.includes('logistic')) return 'freight';
  if (v.includes('trade') || v.includes('home_service') || v.includes('home-service')) return 'trades';
  return null;
}

function inferPack(obj: CustomObject): string | null {
  const explicit = normalizePack(obj.blueprintId) ?? normalizePack(obj.vertical);
  if (explicit) return explicit;
  if (obj.description === 'Salon & Beauty vertical object.') return 'salon';
  const names = `${obj.name ?? ''}|${obj.pluralName ?? ''}`.toLowerCase();
  if (names.includes('beauty appointment') || names.includes('bridal & events') || names.includes('stylists & chairs')) {
    return 'salon';
  }
  if (names.includes('repair order')) return 'auto_repair';
  return null;
}

// One shared cache keyed by active pack state: DashboardLayout mounts on every CRM screen,
// and re-fetches automatically when the owner switches or adds a vertical pack.
let cached: { objects: CustomObject[]; at: number; packKey: string } | null = null;

export function useCustomObjects() {
  const store = useBusinessSettings();
  const settings = store?.settings;
  const packKey = [
    settings?.vertical ?? '',
    settings?.activeBlueprintId ?? '',
    ...(settings?.enabledBlueprintIds ?? []),
  ].join('|');

  const [objects, setObjects] = useState<CustomObject[]>(
    cached && cached.packKey === packKey ? cached.objects : [],
  );

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    if (cached && cached.packKey === packKey && Date.now() - cached.at < 30_000) {
      setObjects(cached.objects);
      return;
    }
    let cancelled = false;
    fetch(`${API_BASE}/api/v1/crm/builder/objects`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        const next: CustomObject[] = body?.data || [];
        cached = { objects: next, at: Date.now(), packKey };
        if (!cancelled) setObjects(next);
      })
      .catch(() => { /* navigation simply omits custom objects while offline */ });
    return () => { cancelled = true; };
  }, [packKey]);

  return useMemo(() => {
    const enabled = new Set<string>();
    for (const token of settings?.enabledBlueprintIds ?? []) {
      const n = normalizePack(token);
      if (n) enabled.add(n);
    }
    const active = normalizePack(settings?.activeBlueprintId);
    if (active) enabled.add(active);
    if (enabled.size === 0) {
      const v = normalizePack(settings?.vertical);
      if (v) enabled.add(v);
    }
    if (enabled.size === 0) return objects;
    return objects.filter((obj) => {
      const pack = inferPack(obj);
      return pack === null || enabled.has(pack);
    });
  }, [objects, settings?.enabledBlueprintIds, settings?.activeBlueprintId, settings?.vertical]);
}
