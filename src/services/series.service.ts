import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { seriesTable, sessionsTable } from '../db/schema';
import { getSettings } from './settings.service';
import { assertSlotBookable } from './slot.service';

export type SeriesClash = { date: string; startUtc: string; reason: string };

const EAT_OFFSET_HOURS = 3;

/**
 * Creates the missing occurrences of one weekly series, from its start date
 * (or today) up to the booking horizon. Dates that already have an occurrence
 * for this series (in any status, including cancelled) are skipped, so the
 * nightly run never brings back a session she cancelled or moved.
 * A holiday, block or clash is reported, never silently dropped or forced.
 */
export async function materializeSeries(seriesId: number): Promise<{ created: number; clashes: SeriesClash[] }> {
  const [series] = db.select().from(seriesTable).where(eq(seriesTable.id, seriesId)).all();
  if (!series || !series.active) return { created: 0, clashes: [] };

  const settings = await getSettings();
  const now = new Date();
  const horizon = new Date(now);
  horizon.setUTCDate(horizon.getUTCDate() + (settings.bookingHorizonDays || 30));

  const endDate = series.endsOn ? new Date(`${series.endsOn.slice(0, 10)}T23:59:59Z`) : horizon;
  const finalEnd = endDate < horizon ? endDate : horizon;

  const existingStarts = new Set(
    db.select({ originalStartUtc: sessionsTable.originalStartUtc, startUtc: sessionsTable.startUtc })
      .from(sessionsTable)
      .where(eq(sessionsTable.seriesId, series.id))
      .all()
      .map(s => new Date(s.originalStartUtc ?? s.startUtc).getTime())
  );

  const [timeH, timeM] = series.startLocalTime.split(':').map(Number);
  const cur = new Date(`${series.startsOn.slice(0, 10)}T00:00:00Z`);
  let created = 0;
  const clashes: SeriesClash[] = [];

  while (cur <= finalEnd) {
    if (cur.getUTCDay() === series.weekday) {
      const sessionUtc = new Date(Date.UTC(
        cur.getUTCFullYear(), cur.getUTCMonth(), cur.getUTCDate(), timeH - EAT_OFFSET_HOURS, timeM, 0
      ));

      if (sessionUtc > now && !existingStarts.has(sessionUtc.getTime())) {
        try {
          db.transaction((tx) => {
            assertSlotBookable(tx, sessionUtc, series.durationMin, { settings, maxHorizonDays: Infinity });
            tx.insert(sessionsTable).values({
              clientId: series.clientId,
              seriesId: series.id,
              startUtc: sessionUtc,
              durationMin: series.durationMin,
              status: 'confirmed',
              source: 'series',
              feeDueCents: 0,
              feeWaived: true,
              originalStartUtc: sessionUtc,
            }).run();
          });
          created++;
        } catch (err: any) {
          clashes.push({
            date: cur.toISOString().slice(0, 10),
            startUtc: sessionUtc.toISOString(),
            reason: err?.message || 'Slot clash or holiday',
          });
        }
      }
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return { created, clashes };
}

/** Nightly: extend every active series up to the horizon. Returns totals only (no client data). */
export async function materializeAllSeries(): Promise<{ created: number; clashes: number }> {
  const active = db.select({ id: seriesTable.id }).from(seriesTable).where(and(eq(seriesTable.active, true))).all();
  let created = 0;
  let clashes = 0;
  for (const { id } of active) {
    const r = await materializeSeries(id);
    created += r.created;
    clashes += r.clashes.length;
  }
  return { created, clashes };
}
