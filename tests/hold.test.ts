import { describe, it, expect, beforeEach } from 'vitest';
import { createHold } from '../src/services/hold.service';
import { db } from '../src/db';
import { sessionsTable, clientsTable, holidaysTable, settingsTable } from '../src/db/schema';
import { getNextWorkingSlotUtc } from './helpers';

describe('Hold Service', () => {
  beforeEach(async () => {
    db.delete(sessionsTable).run();
    db.delete(clientsTable).run();
    db.delete(holidaysTable).run();
    db.delete(settingsTable).run();
  });

  it('should create a hold successfully within working hours', async () => {
    const futureDate = getNextWorkingSlotUtc(3);
    const { client, session } = await createHold({
      displayName: 'Test User',
      phoneE164: '+251911000000',
      startUtc: futureDate,
      durationMin: 60,
    });

    expect(client.publicId).toMatch(/^C-\d{4}$/);
    expect(client.displayName).toBe('Test User');
    expect(session.status).toBe('held');
    expect(session.feeDueCents).toBeGreaterThan(0);
    expect(session.holdSecret).toBeTruthy();
  });

  it('should prevent holding the same slot twice concurrently', async () => {
    const slotTime = getNextWorkingSlotUtc(4);
    await createHold({
      displayName: 'First User',
      phoneE164: '+251911000001',
      startUtc: slotTime,
      durationMin: 60,
    });

    await expect(
      createHold({
        displayName: 'Second User',
        phoneE164: '+251911000002',
        startUtc: new Date(slotTime.getTime() + 30 * 60000), // Overlaps with the first one + buffer
        durationMin: 60,
      })
    ).rejects.toThrow('Slot is no longer available');
  });

  it('rejects out-of-hours, Sunday, past, and holiday holds', async () => {
    // 1. Past time
    const past = new Date(Date.now() - 2 * 86400000);
    await expect(
      createHold({
        displayName: 'Past User',
        phoneE164: '+251911000003',
        startUtc: past,
        durationMin: 60,
      })
    ).rejects.toThrow();

    // 2. Sunday 03:00 EAT (00:00 UTC)
    const sunday = new Date();
    sunday.setUTCDate(sunday.getUTCDate() + 1);
    while (sunday.getUTCDay() !== 0) sunday.setUTCDate(sunday.getUTCDate() + 1);
    sunday.setUTCHours(0, 0, 0, 0);
    await expect(
      createHold({
        displayName: 'Sunday User',
        phoneE164: '+251911000004',
        startUtc: sunday,
        durationMin: 60,
      })
    ).rejects.toThrow(/working hours/i);

    // 3. Holiday
    const weekday = getNextWorkingSlotUtc(5);
    const localDate = new Date(weekday.getTime() + 3 * 3600000).toISOString().split('T')[0];
    db.insert(holidaysTable).values({ date: localDate, name: 'Test Holiday', active: true }).run();
    await expect(
      createHold({
        displayName: 'Holiday User',
        phoneE164: '+251911000005',
        startUtc: weekday,
        durationMin: 60,
      })
    ).rejects.toThrow(/holiday/i);
  });
});
