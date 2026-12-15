import { db } from '../db';
import { holidaysTable, blocksTable, sessionsTable } from '../db/schema';
import { getSettings, type Settings } from './settings.service';
import { and, gte, gt, lt, eq, ne, or } from 'drizzle-orm';
import { addMinutes } from 'date-fns';

export interface Slot {
  startUtc: Date;
  durationMin: number;
}

export class SlotValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SlotValidationError';
  }
}

export interface AssertSlotOptions {
  excludeSessionId?: number;
  settings?: Settings;
  allowPast?: boolean;
  skipNotice?: boolean;
  maxHorizonDays?: number;
  override?: boolean;
}

/**
 * Synchronous, transaction-safe slot validation helper.
 * Call inside db.transaction((tx) => ...) on every session write path.
 */
export function assertSlotBookable(
  tx: any,
  startUtc: Date,
  durationMin: number,
  options: AssertSlotOptions = {}
): void {
  if (!(startUtc instanceof Date) || isNaN(startUtc.getTime())) {
    throw new SlotValidationError('Invalid appointment start time.');
  }
  if (!Number.isInteger(durationMin) || durationMin < 30 || durationMin > 180) {
    throw new SlotValidationError('Invalid session duration (must be between 30 and 180 minutes).');
  }

  if (options.override) {
    return;
  }

  const settings = options.settings;
  if (!settings) {
    throw new Error('Settings must be provided to assertSlotBookable');
  }

  const now = new Date();

  // 1. Past & minimum notice check
  if (!options.allowPast) {
    const noticeMin = options.skipNotice ? 0 : (settings.minimumNoticeMin ?? 0);
    const minTime = addMinutes(now, noticeMin);
    if (startUtc.getTime() < minTime.getTime()) {
      throw new SlotValidationError('Cannot book or move an appointment into the past or inside minimum notice.');
    }
  }

  // 2. Booking horizon check
  const horizonDays = options.maxHorizonDays ?? settings.bookingHorizonDays;
  if (Number.isFinite(horizonDays)) {
    const horizonTime = addMinutes(now, horizonDays * 24 * 60);
    if (startUtc.getTime() > horizonTime.getTime()) {
      throw new SlotValidationError(`Appointment time exceeds the ${horizonDays}-day booking horizon.`);
    }
  }

  const slotEnd = addMinutes(startUtc, durationMin);
  const slotEndWithBuffer = addMinutes(slotEnd, settings.bufferMin);

  // 3. Holiday & working hours check in Africa/Addis_Ababa (UTC+3)
  const localStart = addMinutes(startUtc, 3 * 60);
  const localEnd = addMinutes(slotEnd, 3 * 60);
  const localDateStr = localStart.toISOString().split('T')[0];
  const endDateStr = localEnd.toISOString().split('T')[0];
  const weekday = localStart.getUTCDay().toString();
  const startMins = localStart.getUTCHours() * 60 + localStart.getUTCMinutes();
  const endMins = localEnd.getUTCHours() * 60 + localEnd.getUTCMinutes();

  const holidays = tx.select()
    .from(holidaysTable)
    .where(and(eq(holidaysTable.active, true), eq(holidaysTable.date, localDateStr)))
    .all();

  if (holidays.length > 0) {
    throw new SlotValidationError(`Selected date (${localDateStr}) is a blocked holiday.`);
  }

  const dayHours = settings.workingHours?.[weekday];
  let withinHours = false;
  if (dayHours && localDateStr === endDateStr && endMins > startMins) {
    for (const h of dayHours) {
      const [hStartHr, hStartMin] = h.start.split(':').map(Number);
      const [hEndHr, hEndMin] = h.end.split(':').map(Number);
      const hStartTotal = hStartHr * 60 + hStartMin;
      const hEndTotal = hEndHr * 60 + hEndMin;
      if (startMins >= hStartTotal && endMins <= hEndTotal) {
        withinHours = true;
        break;
      }
    }
  }

  if (!withinHours) {
    throw new SlotValidationError('Selected time is outside working hours.');
  }

  // 4. Blocks overlap check
  const blocks = tx.select()
    .from(blocksTable)
    .where(and(lt(blocksTable.startUtc, slotEnd), gt(blocksTable.endUtc, startUtc)))
    .all();

  if (blocks.length > 0) {
    throw new SlotValidationError('Selected time overlaps a blocked period.');
  }

  // 5. Existing session + buffer overlap check
  const conditions: any[] = [
    lt(sessionsTable.startUtc, slotEndWithBuffer),
    gte(sessionsTable.startUtc, addMinutes(startUtc, -(180 + settings.bufferMin))),
    or(
      eq(sessionsTable.status, 'held'),
      eq(sessionsTable.status, 'awaiting_payment'),
      eq(sessionsTable.status, 'confirmed'),
      eq(sessionsTable.status, 'needs_review')
    ),
  ];

  if (options.excludeSessionId !== undefined) {
    conditions.push(ne(sessionsTable.id, options.excludeSessionId));
  }

  const overlaps = tx.select().from(sessionsTable).where(and(...conditions)).all();
  const nowMs = now.getTime();

  const hasOverlap = overlaps.some((s: any) => {
    if (
      (s.status === 'held' || s.status === 'awaiting_payment') &&
      s.holdExpiresAt &&
      new Date(s.holdExpiresAt).getTime() < nowMs
    ) {
      return false;
    }
    const sStart = new Date(s.startUtc);
    const sEndWithBuffer = addMinutes(sStart, s.durationMin + settings.bufferMin);
    return startUtc < sEndWithBuffer && slotEndWithBuffer > sStart;
  });

  if (hasOverlap) {
    throw new SlotValidationError('Slot is no longer available');
  }
}

export async function getAvailableSlots(fromUtc: Date, toUtc: Date, durationMin: number): Promise<Slot[]> {
  const settings = await getSettings();

  // Enforce horizon and minimum notice
  const now = new Date();
  const minNoticeTime = addMinutes(now, settings.minimumNoticeMin);
  const horizonTime = addMinutes(now, settings.bookingHorizonDays * 24 * 60);

  const effectiveFrom = new Date(Math.max(fromUtc.getTime(), minNoticeTime.getTime()));
  const effectiveTo = new Date(Math.min(toUtc.getTime(), horizonTime.getTime()));

  if (effectiveFrom >= effectiveTo) return [];

  // Fetch constraints from DB
  const holidays = await db.select().from(holidaysTable).where(eq(holidaysTable.active, true));
  const holidayDates = new Set(holidays.map(h => h.date)); // 'YYYY-MM-DD'

  const blocks = await db.select().from(blocksTable)
    .where(and(lt(blocksTable.startUtc, effectiveTo), gte(blocksTable.endUtc, effectiveFrom)));

  const sessions = await db.select().from(sessionsTable)
    .where(and(
      lt(sessionsTable.startUtc, effectiveTo),
      gte(sessionsTable.startUtc, addMinutes(effectiveFrom, -(180 + settings.bufferMin))),
    ));

  const nowTimestamp = now.getTime();
  const activeSessions = sessions.filter(s => {
    if (['cancelled', 'expired'].includes(s.status)) return false;
    if (
      (s.status === 'held' || s.status === 'awaiting_payment') &&
      s.holdExpiresAt &&
      new Date(s.holdExpiresAt).getTime() < nowTimestamp
    ) {
      return false;
    }
    return true;
  });

  const slots: Slot[] = [];
  const intervalMin = 30;

  let current = new Date(effectiveFrom);
  const remainder = current.getMinutes() % intervalMin;
  if (remainder !== 0) {
    current = addMinutes(current, intervalMin - remainder);
  }
  current.setSeconds(0, 0);

  while (current < effectiveTo) {
    const slotEnd = addMinutes(current, durationMin);
    const slotEndWithBuffer = addMinutes(slotEnd, settings.bufferMin);

    const localTime = addMinutes(current, 3 * 60);
    const localDateStr = localTime.toISOString().split('T')[0];
    const weekday = localTime.getUTCDay().toString();
    const localHours = localTime.getUTCHours();
    const localMins = localTime.getUTCMinutes();
    const startMins = localHours * 60 + localMins;

    const endLocalTime = addMinutes(slotEnd, 3 * 60);
    const endDateStr = endLocalTime.toISOString().split('T')[0];
    const endHours = endLocalTime.getUTCHours();
    const endMins = endLocalTime.getUTCMinutes();
    const endMinsTotal = endHours * 60 + endMins;

    if (holidayDates.has(localDateStr)) {
      current = addMinutes(current, intervalMin);
      continue;
    }

    const dayHours = settings.workingHours[weekday];
    let withinHours = false;
    if (dayHours && localDateStr === endDateStr && endMinsTotal > startMins) {
      for (const h of dayHours) {
        const [hStartHr, hStartMin] = h.start.split(':').map(Number);
        const [hEndHr, hEndMin] = h.end.split(':').map(Number);
        const hStartTotal = hStartHr * 60 + hStartMin;
        const hEndTotal = hEndHr * 60 + hEndMin;

        if (startMins >= hStartTotal && endMinsTotal <= hEndTotal) {
          withinHours = true;
          break;
        }
      }
    }

    if (!withinHours) {
      current = addMinutes(current, intervalMin);
      continue;
    }

    const overlapsBlock = blocks.some(b => {
      return (current < b.endUtc && slotEnd > b.startUtc);
    });
    if (overlapsBlock) {
      current = addMinutes(current, intervalMin);
      continue;
    }

    const overlapsSession = activeSessions.some(s => {
      const sStart = s.startUtc;
      const sEnd = addMinutes(sStart, s.durationMin + settings.bufferMin);
      return (current < sEnd && slotEndWithBuffer > sStart);
    });

    if (!overlapsSession) {
      slots.push({
        startUtc: new Date(current),
        durationMin,
      });
    }

    current = addMinutes(current, intervalMin);
  }

  return slots;
}
