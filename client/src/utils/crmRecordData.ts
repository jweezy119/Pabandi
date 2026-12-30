export interface FieldLike {
  id: string;
  name?: string | null;
  label: string;
  type?: string | null;
}

export function slugifyFieldLabel(label: string): string {
  return (
    String(label || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40) || 'field'
  );
}

export function canonicalFieldKey(field: FieldLike): string {
  if (typeof field.name === 'string' && field.name.trim()) {
    return field.name.trim();
  }
  return slugifyFieldLabel(field.label);
}

const SYNONYM_KEYS: Record<string, string[]> = {
  service_menu_item: ['service', 'service_name'],
  guest_client: ['guest_name', 'customer_client', 'client', 'name'],
  customer_client: ['guest_name', 'guest_client', 'client', 'name'],
  appointment_date: ['start_at', 'date'],
  time_slot: ['start_time', 'preferred_window'],
  phone: ['guest_phone', 'whatsapp_phone'],
};

export function rawFieldValue(
  data: Record<string, unknown> | null | undefined,
  field: FieldLike,
): unknown {
  if (!data || typeof data !== 'object') return undefined;

  const canonical = canonicalFieldKey(field);
  const slug = slugifyFieldLabel(field.label);
  const candidates = [
    canonical,
    slug,
    field.id,
    field.label,
    ...(SYNONYM_KEYS[canonical] || []),
    ...(SYNONYM_KEYS[slug] || []),
  ].filter((k): k is string => Boolean(k));

  for (const key of candidates) {
    const val = data[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }

  const lowerCandidates = new Set(candidates.map((c) => c.toLowerCase()));
  for (const [k, val] of Object.entries(data)) {
    if (lowerCandidates.has(k.toLowerCase()) && val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }

  return undefined;
}

export function readFieldValue(
  data: Record<string, unknown> | null | undefined,
  field: FieldLike,
  fallback = '—',
): string {
  const val = rawFieldValue(data, field);
  if (val === undefined || val === null || String(val).trim() === '') {
    return fallback;
  }
  if (typeof val === 'boolean' || field.type === 'boolean') {
    return Boolean(val) ? 'Yes' : 'No';
  }
  return String(val);
}

export function recordHasAnyValue(
  data: Record<string, unknown> | null | undefined,
  fields: FieldLike[],
): boolean {
  if (!data || typeof data !== 'object') return false;
  if (fields.some((f) => rawFieldValue(data, f) !== undefined)) return true;
  return Object.values(data).some((v) => v !== undefined && v !== null && String(v).trim() !== '');
}

export function buildInitialDraft(
  fields: FieldLike[],
  initialData?: Record<string, unknown> | null,
): Record<string, unknown> {
  const draft: Record<string, unknown> = {};
  if (!initialData) return draft;
  for (const field of fields) {
    const val = rawFieldValue(initialData, field);
    if (val !== undefined) {
      draft[canonicalFieldKey(field)] = val;
    }
  }
  return draft;
}

export function serializeRecordDraft(
  fields: FieldLike[],
  draft: Record<string, unknown>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const key = canonicalFieldKey(field);
    const val = draft[key] !== undefined ? draft[key] : draft[field.id];
    if (val === undefined || val === null || val === '') continue;
    if (field.type === 'number' || field.type === 'currency') {
      const num = Number(val);
      payload[key] = Number.isNaN(num) ? val : num;
    } else if (field.type === 'boolean') {
      payload[key] = Boolean(val);
    } else {
      payload[key] = val;
    }
  }
  return payload;
}
