// Month keys for income grouping, always in Addis Ababa time.
// Ethiopian months use the ICU 'ethiopic' calendar (13 months: Meskerem ... Pagume).

const TZ = 'Africa/Addis_Ababa';

const gregKeyFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit' });
const gregLabelFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: 'short' });
const ethKeyFmt = new Intl.DateTimeFormat('en-u-ca-ethiopic', { timeZone: TZ, year: 'numeric', month: 'numeric' });
const ethLabelFmt = new Intl.DateTimeFormat('en-u-ca-ethiopic', { timeZone: TZ, year: 'numeric', month: 'long' });

function part(parts: Intl.DateTimeFormatPart[], type: string): string {
  return parts.find((p) => p.type === type)?.value ?? '';
}

export interface MonthKey {
  key: string; // sortable, e.g. "2026-12" or "2019-04"
  label: string; // e.g. "Dec 2026" or "Tahsas 2019"
}

export function gregorianMonth(d: Date): MonthKey {
  const p = gregKeyFmt.formatToParts(d);
  return { key: `${part(p, 'year')}-${part(p, 'month')}`, label: gregLabelFmt.format(d) };
}

export function ethiopianMonth(d: Date): MonthKey {
  const p = ethKeyFmt.formatToParts(d);
  const lp = ethLabelFmt.formatToParts(d);
  // ICU may emit the year as "2019" with an "ERA1" era; keep digits only.
  const year = part(p, 'year').replace(/\D/g, '');
  const month = part(p, 'month').padStart(2, '0');
  const monthName = part(lp, 'month');
  return { key: `${year}-${month}`, label: `${monthName} ${year}` };
}

export interface MonthBucket extends MonthKey {
  amountCents: number;
  count: number;
}

export function groupByMonth(
  items: { at: Date; amountCents: number }[],
  keyFn: (d: Date) => MonthKey,
): MonthBucket[] {
  const map = new Map<string, MonthBucket>();
  for (const { at, amountCents } of items) {
    const k = keyFn(at);
    const b = map.get(k.key) ?? { ...k, amountCents: 0, count: 0 };
    b.amountCents += amountCents;
    b.count += 1;
    map.set(k.key, b);
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}
