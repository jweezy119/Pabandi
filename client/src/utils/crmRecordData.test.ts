import { describe, expect, it } from 'vitest';
import {
  buildInitialDraft,
  canonicalFieldKey,
  readFieldValue,
  recordHasAnyValue,
  serializeRecordDraft,
} from './crmRecordData';

const BEAUTY_FIELDS = [
  { id: 'cm9_f1', name: 'service_menu_item', label: 'Service menu item', type: 'text' },
  { id: 'cm9_f2', name: 'stylist', label: 'Stylist', type: 'text' },
  { id: 'cm9_f3', name: 'guest_client', label: 'Guest / client', type: 'text' },
  { id: 'cm9_f4', name: 'deposit_paid', label: 'Deposit paid', type: 'boolean' },
  { id: 'cm9_f5', name: 'service_price', label: 'Service price', type: 'currency' },
];

describe('crmRecordData field key/value mapping', () => {
  it('reads canonical field.name keys, legacy field.id keys, label keys, and salon synonyms', () => {
    // Canonical keys
    const canonicalRow = {
      service_menu_item: 'Bridal Hair & Makeup',
      stylist: 'Sana',
      guest_client: 'Ayesha',
      deposit_paid: true,
    };
    expect(readFieldValue(canonicalRow, BEAUTY_FIELDS[0])).toBe('Bridal Hair & Makeup');
    expect(readFieldValue(canonicalRow, BEAUTY_FIELDS[1])).toBe('Sana');
    expect(readFieldValue(canonicalRow, BEAUTY_FIELDS[2])).toBe('Ayesha');
    expect(readFieldValue(canonicalRow, BEAUTY_FIELDS[3])).toBe('Yes');

    // Legacy CUID-keyed record saved before modal fix
    const legacyIdRow = {
      cm9_f1: 'Keratin Treatment',
      cm9_f2: 'Hira',
      cm9_f3: 'Zainab',
    };
    expect(readFieldValue(legacyIdRow, BEAUTY_FIELDS[0])).toBe('Keratin Treatment');
    expect(readFieldValue(legacyIdRow, BEAUTY_FIELDS[1])).toBe('Hira');
    expect(readFieldValue(legacyIdRow, BEAUTY_FIELDS[2])).toBe('Zainab');

    // Salon suite synonym keys
    const suiteRow = {
      service: 'Blowout',
      stylist: 'Maha',
      guest_name: 'Fatima',
    };
    expect(readFieldValue(suiteRow, BEAUTY_FIELDS[0])).toBe('Blowout');
    expect(readFieldValue(suiteRow, BEAUTY_FIELDS[2])).toBe('Fatima');
  });

  it('normalizes edit drafts and serializes numbers/booleans under canonical field names', () => {
    const draft = buildInitialDraft(BEAUTY_FIELDS, {
      cm9_f1: 'Party Makeup',
      cm9_f5: '15000',
    });
    expect(draft[canonicalFieldKey(BEAUTY_FIELDS[0])]).toBe('Party Makeup');

    const serialized = serializeRecordDraft(BEAUTY_FIELDS, {
      ...draft,
      stylist: 'Noor',
      deposit_paid: true,
      service_price: '18500',
    });
    expect(serialized).toEqual({
      service_menu_item: 'Party Makeup',
      stylist: 'Noor',
      deposit_paid: true,
      service_price: 18500,
    });
    expect(recordHasAnyValue(serialized, BEAUTY_FIELDS)).toBe(true);
    expect(recordHasAnyValue({}, BEAUTY_FIELDS)).toBe(false);
  });
});
