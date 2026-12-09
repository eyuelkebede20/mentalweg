/**
 * Ethiopian Date and Local Time utilities.
 * 
 * In Ethiopia:
 * 1. Timezone is East Africa Time (UTC+3, Africa/Addis_Ababa).
 * 2. Ethiopian Local Time is a 12-hour daytime cycle starting at sunrise (6:00 AM Gregorian = 12:00 morning):
 *    - 06:00 Gregorian = 12:00 Dawn/Morning (ጥዋት 12:00)
 *    - 07:00 Gregorian = 01:00 Morning (ጥዋት 1:00)
 *    - 08:00 Gregorian = 02:00 Morning (ጥዋት 2:00)
 *    - 09:00 Gregorian = 03:00 Morning (ጥዋት 3:00)
 *    - 10:00 Gregorian = 04:00 Morning (ጥዋት 4:00)
 *    - 11:00 Gregorian = 05:00 Morning (ጥዋት 5:00)
 *    - 12:00 Gregorian = 06:00 Noon (ቀን 6:00)
 *    - 13:00 Gregorian = 07:00 Afternoon (ቀን 7:00)
 *    - 14:00 Gregorian = 08:00 Afternoon (ቀን 8:00)
 *    - 15:00 Gregorian = 09:00 Afternoon (ቀን 9:00)
 *    - 16:00 Gregorian = 10:00 Afternoon (ቀን 10:00)
 *    - 17:00 Gregorian = 11:00 Afternoon (ቀን 11:00)
 *    - 18:00 Gregorian = 12:00 Evening (ማታ 12:00)
 */

export type TimeConvention = 'ethiopian' | 'gregorian';

export function getStoredTimeConvention(): TimeConvention {
  // Check cookie first
  const match = document.cookie.match(/(?:^|;\s*)time_pref=([^;]+)/);
  if (match && (match[1] === 'ethiopian' || match[1] === 'gregorian')) {
    return match[1] as TimeConvention;
  }
  // Check localStorage
  const local = localStorage.getItem('time_pref');
  if (local === 'ethiopian' || local === 'gregorian') {
    return local as TimeConvention;
  }
  // Default to ethiopian local time
  return 'ethiopian';
}

export function setStoredTimeConvention(pref: TimeConvention): void {
  // Set cookie with 1 year expiration
  const d = new Date();
  d.setTime(d.getTime() + 365 * 24 * 60 * 60 * 1000);
  document.cookie = `time_pref=${pref};expires=${d.toUTCString()};path=/;SameSite=Lax`;
  localStorage.setItem('time_pref', pref);
}

export function formatTimeSlot(
  utcDate: Date | string,
  convention: TimeConvention,
  durationMin = 60
): { primary: string; secondary: string; localHour: number } {
  const d = typeof utcDate === 'string' ? new Date(utcDate) : utcDate;
  
  // Calculate EAT (UTC+3) hour and minute
  const utcHours = d.getUTCHours();
  const utcMins = d.getUTCMinutes();
  const eatHours = (utcHours + 3) % 24;
  const minsFormatted = utcMins.toString().padStart(2, '0');

  // Gregorian format (12h AM/PM)
  const startTotalMin = eatHours * 60 + utcMins;
  const endTotalMin = (startTotalMin + durationMin) % (24 * 60);
  const endEatHours = Math.floor(endTotalMin / 60);
  const endMinsFormatted = (endTotalMin % 60).toString().padStart(2, '0');

  const gregPeriod = eatHours >= 12 ? 'PM' : 'AM';
  const greg12H = eatHours % 12 === 0 ? 12 : eatHours % 12;
  const gregEnd12H = endEatHours % 12 === 0 ? 12 : endEatHours % 12;
  const gregEndPeriod = endEatHours >= 12 ? 'PM' : 'AM';

  const gregStr = `${greg12H}:${minsFormatted} ${gregPeriod} – ${gregEnd12H}:${endMinsFormatted} ${gregEndPeriod} (GMT+3)`;

  // Ethiopian Local Time
  // Hour starting from 6:00 AM
  let ethStartHour = (eatHours - 6 + 24) % 12;
  if (ethStartHour === 0) ethStartHour = 12;

  let ethPeriod = '';
  if (eatHours >= 6 && eatHours < 12) {
    ethPeriod = 'ጥዋት (Morning)';
  } else if (eatHours >= 12 && eatHours < 18) {
    ethPeriod = 'ቀን (Afternoon)';
  } else if (eatHours >= 18 && eatHours < 24) {
    ethPeriod = 'ማታ (Evening)';
  } else {
    ethPeriod = 'ሌሊት (Night)';
  }

  let ethEndHour = (endEatHours - 6 + 24) % 12;
  if (ethEndHour === 0) ethEndHour = 12;

  const ethStr = `${ethPeriod} ${ethStartHour}:${minsFormatted} – ${ethEndHour}:${endMinsFormatted}`;

  if (convention === 'ethiopian') {
    return {
      primary: ethStr,
      secondary: gregStr,
      localHour: ethStartHour
    };
  } else {
    return {
      primary: gregStr,
      secondary: ethStr,
      localHour: greg12H
    };
  }
}

export function formatEthiopianCalendarDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-u-ca-ethiopic', {
      month: 'short',
      day: 'numeric'
    }).format(date);
  } catch {
    return '';
  }
}

function format12HourClock(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 9;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m.toString().padStart(2, '0')} ${period}`;
}

function formatEthClockShort(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 9;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  let ethH = (h - 6 + 24) % 12;
  if (ethH === 0) ethH = 12;
  const period = h >= 6 && h < 12 ? 'ጥዋት' : h >= 12 && h < 18 ? 'ቀን' : h >= 18 ? 'ማታ' : 'ሌሊት';
  return `${period} ${ethH}:${m.toString().padStart(2, '0')}`;
}

export interface WorkingHoursGroup {
  daysLabel: string;
  gregorianRange: string;
  ethiopianRange: string;
}

export function formatWorkingHoursSummary(
  workingHours?: Record<string, Array<{ start: string; end: string }>>,
  fallbackStart = '09:00',
  fallbackEnd = '17:00'
): WorkingHoursGroup[] {
  const dayOrder = [
    { key: '1', short: 'Mon' },
    { key: '2', short: 'Tue' },
    { key: '3', short: 'Wed' },
    { key: '4', short: 'Thu' },
    { key: '5', short: 'Fri' },
    { key: '6', short: 'Sat' },
    { key: '0', short: 'Sun' },
  ];

  const activeEntries = dayOrder
    .map(d => {
      const slot = workingHours?.[d.key]?.[0];
      return slot ? { ...d, start: slot.start, end: slot.end } : null;
    })
    .filter((x): x is { key: string; short: string; start: string; end: string } => Boolean(x));

  if (activeEntries.length === 0) {
    return [{
      daysLabel: 'Mon – Sat',
      gregorianRange: `${format12HourClock(fallbackStart)} – ${format12HourClock(fallbackEnd)}`,
      ethiopianRange: `${formatEthClockShort(fallbackStart)} – ${formatEthClockShort(fallbackEnd)}`,
    }];
  }

  const groups: Array<{ days: string[]; start: string; end: string }> = [];
  for (const entry of activeEntries) {
    const last = groups[groups.length - 1];
    if (last && last.start === entry.start && last.end === entry.end) {
      last.days.push(entry.short);
    } else {
      groups.push({ days: [entry.short], start: entry.start, end: entry.end });
    }
  }

  return groups.map(g => ({
    daysLabel: g.days.length > 2 ? `${g.days[0]} – ${g.days[g.days.length - 1]}` : g.days.join(', '),
    gregorianRange: `${format12HourClock(g.start)} – ${format12HourClock(g.end)}`,
    ethiopianRange: `${formatEthClockShort(g.start)} – ${formatEthClockShort(g.end)}`,
  }));
}
