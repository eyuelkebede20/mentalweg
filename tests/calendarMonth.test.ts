import { describe, it, expect } from 'vitest';
import { ethiopianMonth, gregorianMonth, groupByMonth } from '../src/utils/calendarMonth';

describe('Income month grouping (Addis time)', () => {
  it('uses Addis time at month boundaries', () => {
    // 2026-12-31 22:00 UTC is 01:00 on 1 Jan 2027 in Addis
    expect(gregorianMonth(new Date('2026-12-31T22:00:00Z')).key).toBe('2027-01');
  });

  it('maps Ethiopian new year and Pagume', () => {
    // 11 Sep 2026 00:30 Addis = Meskerem 1, 2019 EC
    expect(ethiopianMonth(new Date('2026-09-10T21:30:00Z'))).toEqual({ key: '2019-01', label: 'Meskerem 2019' });
    expect(ethiopianMonth(new Date('2026-12-16T12:00:00Z')).label).toBe('Tahsas 2019');
    expect(ethiopianMonth(new Date('2027-09-06T09:00:00Z')).key).toBe('2019-13');
  });

  it('sums integer cents per month in order', () => {
    const rows = [
      { at: new Date('2026-12-20T09:00:00Z'), amountCents: 25000 },
      { at: new Date('2026-11-20T09:00:00Z'), amountCents: 10000 },
      { at: new Date('2026-12-21T09:00:00Z'), amountCents: 5000 },
    ];
    const g = groupByMonth(rows, gregorianMonth);
    expect(g.map((b) => [b.key, b.amountCents, b.count])).toEqual([
      ['2026-11', 10000, 1],
      ['2026-12', 30000, 2],
    ]);
  });
});
