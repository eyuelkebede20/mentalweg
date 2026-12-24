export interface SiteTokenValues {
  practice?: string | null;
  practitioner?: string | null;
  city?: string | null;
  location?: string | null;
  duration?: number | string | null;
  rate?: number | string | null;
  fee?: number | string | null;
  providers?: string | null;
}

const PROVIDER_DISPLAY_LABELS: Record<string, string> = {
  telebirr: 'Telebirr',
  cbe: 'CBE Mobile',
  cbebirr: 'CBE Birr',
  dashen: 'Dashen Bank',
  abyssinia: 'Bank of Abyssinia',
  awash: 'Awash Bank',
  mpesa: 'M-Pesa',
};

export function formatProviderLabels(
  accounts?: Array<{ provider: string; active?: boolean }> | null
): string {
  const active = (accounts || [])
    .filter(a => a.active !== false && Boolean(a.provider))
    .map(a => PROVIDER_DISPLAY_LABELS[a.provider.toLowerCase()] || a.provider);
  return Array.from(new Set(active)).join(', ');
}

export function deriveBrandInitials(practiceName?: string | null): string {
  const clean = (practiceName || '').trim();
  if (!clean) return 'P';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function interpolateSiteTokens(
  template: string | null | undefined,
  values: SiteTokenValues
): string {
  if (!template) return '';
  const map: Record<string, string> = {
    practice: (values.practice || '').trim(),
    practitioner: (values.practitioner || '').trim() || 'the practice',
    city: (values.city || '').trim(),
    location: (values.location || '').trim(),
    duration: values.duration !== undefined && values.duration !== null ? String(values.duration) : '',
    rate: values.rate !== undefined && values.rate !== null ? Number(values.rate).toLocaleString('en-US') : '',
    fee: values.fee !== undefined && values.fee !== null ? Number(values.fee).toLocaleString('en-US') : '',
    providers: (values.providers || '').trim(),
  };

  return template.replace(
    /\{(practice|practitioner|city|location|duration|rate|fee|providers)\}/g,
    (_match, key: string) => map[key] ?? ''
  );
}
