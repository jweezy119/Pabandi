export type SalonCountry = 'US' | 'PK';
export type SalonCurrency = 'USD' | 'PKR';

export function resolveSalonRegion(profile?: Record<string, any> | null): {
  country: SalonCountry;
  currency: SalonCurrency;
  isUS: boolean;
  phonePlaceholder: string;
} {
  const rawCountry = String(profile?.country ?? '').trim().toUpperCase();
  const rawCurrency = String(profile?.currency ?? '').trim().toUpperCase();
  const isUS =
    rawCountry === 'US' ||
    rawCountry === 'USA' ||
    rawCountry === 'UNITED STATES' ||
    rawCurrency === 'USD';
  return {
    country: isUS ? 'US' : 'PK',
    currency: isUS ? 'USD' : 'PKR',
    isUS,
    phonePlaceholder: isUS ? '+1 (555) 234-5678' : '03001234567',
  };
}

export function formatSalonMoney(value: number | string | null | undefined, currency: SalonCurrency = 'PKR'): string {
  const n = Number(value || 0);
  if (currency === 'USD') {
    const formatted = Number.isInteger(n)
      ? n.toLocaleString('en-US')
      : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `$${formatted}`;
  }
  return `PKR ${Math.round(n).toLocaleString('en-PK')}`;
}
