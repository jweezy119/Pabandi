import { useEffect, useMemo, useState } from 'react';
import { getAuthToken } from '../utils/authToken';
import { useBusinessSettings } from './useBusinessSettings';
import { buildAuthenticatedHeaders, getClientApiHost } from '../config/workspaceTypes';

export interface CustomObject {
  id: string;
  name: string;
  pluralName?: string | null;
  icon: string;
  color: string;
  description?: string | null;
  blueprintId?: string | null;
  vertical?: string | null;
  businessId?: string | null;
  fields?: Array<{ id: string; name: string; label: string; type: string; options?: unknown }>;
  _count?: { records: number };
}

function normalizePack(raw?: string | null): string | null {
  const v = (raw ?? '').toLowerCase().trim();
  if (!v || v === 'general' || v === 'general_crm') return null;
  if (v.includes('salon') || v.includes('beauty')) return 'salon';
  if (v.includes('repair') || v.includes('autoshop')) return 'auto_repair';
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
  if (
    names.includes('beauty appointment') ||
    names.includes('bridal & events') ||
    names.includes('stylists & chairs') ||
    names.includes('service menu')
  ) {
    return 'salon';
  }
  if (names.includes('repair order') || names.includes('autoshop')) return 'auto_repair';
  if (names.includes('home service job')) return 'trades';
  return null;
}

let cached: { objects: CustomObject[]; at: number; cacheKey: string } | null = null;

export function invalidateCustomObjectsCache() {
  cached = null;
}

export function useCustomObjects() {
  const store = useBusinessSettings();
  const settings = store?.settings;
  const cacheKey = [
    settings?.businessId ?? '',
    settings?.vertical ?? '',
    settings?.activeBlueprintId ?? '',
    ...(settings?.enabledBlueprintIds ?? []),
  ].join('|');

  const [objects, setObjects] = useState<CustomObject[]>(
    cached && cached.cacheKey === cacheKey ? cached.objects : [],
  );

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    if (cached && cached.cacheKey === cacheKey && Date.now() - cached.at < 30_000) {
      setObjects(cached.objects);
      return;
    }
    let cancelled = false;
    fetch(`${getClientApiHost()}/api/v1/crm/builder/objects`, {
      headers: buildAuthenticatedHeaders(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        const next: CustomObject[] = Array.isArray(body?.data) ? body.data : [];
        cached = { objects: next, at: Date.now(), cacheKey };
        if (!cancelled) setObjects(next);
      })
      .catch(() => { /* navigation simply omits custom objects while offline */ });
    return () => { cancelled = true; };
  }, [cacheKey]);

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
    return objects.filter((obj) => {
      if (settings?.businessId && obj.businessId && obj.businessId !== settings.businessId) {
        return false;
      }
      if (enabled.size === 0) return true;
      const pack = inferPack(obj);
      return pack === null || enabled.has(pack);
    });
  }, [objects, settings?.businessId, settings?.enabledBlueprintIds, settings?.activeBlueprintId, settings?.vertical]);
}
