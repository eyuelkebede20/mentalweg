import cron from 'node-cron';
import { db } from './db';
import { sessionsTable, clientsTable, remindersTable } from './db/schema';
import { sendPushNotification } from './services/notification.service';
import { eq, and, gt, lt, inArray } from 'drizzle-orm';
import { addHours, addMinutes } from 'date-fns';
import { materializeAllSeries } from './services/series.service';
import { purgeOldReceiptScreenshots } from './services/retention.service';
import { runEncryptedBackup } from './services/backup.service';

/** Nightly maintenance: extend series, purge old receipts, encrypted backup. IDs and counts only in logs. */
export async function runNightlyMaintenance() {
  try {
    const r = await materializeAllSeries();
    console.log(`[Nightly] Series: ${r.created} occurrences created, ${r.clashes} clashes need review.`);
  } catch (err) {
    console.error('[Nightly] Series materialisation failed:', (err as Error).message);
  }
  try {
    const removed = await purgeOldReceiptScreenshots();
    if (removed > 0) console.log(`[Nightly] Removed ${removed} expired receipt screenshots.`);
  } catch (err) {
    console.error('[Nightly] Receipt retention failed:', (err as Error).message);
  }
  try {
    const file = await runEncryptedBackup();
    console.log(file ? '[Nightly] Encrypted backup written.' : '[Nightly] Backup skipped: BACKUP_KEY not set.');
  } catch (err) {
    console.error('[Nightly] Backup failed:', (err as Error).message);
  }
}

export function startCronJobs() {
  console.log('Starting cron jobs...');

  // 02:00 Addis time every night
  cron.schedule('0 2 * * *', () => { void runNightlyMaintenance(); }, { timezone: 'Africa/Addis_Ababa' });

  // Run every minute
  cron.schedule('* * * * *', async () => {
    const now = new Date();

    // 1. Auto-expire outdated holds (both 'held' and 'awaiting_payment')
    try {
      db.update(sessionsTable)
        .set({ status: 'expired' })
        .where(and(
          inArray(sessionsTable.status, ['held', 'awaiting_payment']),
          lt(sessionsTable.holdExpiresAt, now)
        ))
        .run();
    } catch (err) {
      console.error('[Cron] Failed to expire outdated holds:', err);
    }

    // 2. 4-hour reminder push (deduped via reminders table, neutral text, Addis time)
    const fourHoursAhead = addHours(now, 4);
    const upcomingSessions = db.select({
      session: sessionsTable,
      client: clientsTable,
    })
      .from(sessionsTable)
      .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
      .where(
        and(
          eq(sessionsTable.status, 'confirmed'),
          gt(sessionsTable.startUtc, now),
          lt(sessionsTable.startUtc, fourHoursAhead)
        )
      )
      .all();

    for (const { session } of upcomingSessions) {
      const existingPush = db.select()
        .from(remindersTable)
        .where(and(
          eq(remindersTable.sessionId, session.id),
          eq(remindersTable.channel, 'push')
        ))
        .all();

      if (existingPush.length > 0) continue;

      const timeStr = new Date(session.startUtc).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Africa/Addis_Ababa',
      });

      await sendPushNotification({
        title: 'Appointment Reminder',
        body: `Appointment at ${timeStr} today. Remind client?`,
        data: { sessionId: session.id, url: '/adminme/' },
      });

      db.insert(remindersTable).values({
        sessionId: session.id,
        dueAt: session.startUtc,
        notifiedAt: now,
        channel: 'push',
      }).run();
    }

    // 3. Morning summary at 07:00 EAT (04:00 UTC) with real counts & times, no PII
    const eatNow = addMinutes(now, 3 * 60);
    if (eatNow.getUTCHours() === 7 && eatNow.getUTCMinutes() === 0) {
      const eatOffsetMs = 3 * 60 * 60 * 1000;
      const startOfTodayUtc = new Date(
        Date.UTC(eatNow.getUTCFullYear(), eatNow.getUTCMonth(), eatNow.getUTCDate()) - eatOffsetMs
      );
      const endOfTodayUtc = new Date(startOfTodayUtc.getTime() + 24 * 60 * 60 * 1000);

      const todaysConfirmed = db.select()
        .from(sessionsTable)
        .where(and(
          eq(sessionsTable.status, 'confirmed'),
          gt(sessionsTable.startUtc, startOfTodayUtc),
          lt(sessionsTable.startUtc, endOfTodayUtc)
        ))
        .all()
        .sort((a, b) => new Date(a.startUtc).getTime() - new Date(b.startUtc).getTime());

      const count = todaysConfirmed.length;
      const times = todaysConfirmed.map(s =>
        new Date(s.startUtc).toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
          timeZone: 'Africa/Addis_Ababa',
        })
      );

      const summaryBody = count === 0
        ? 'No confirmed appointments scheduled today.'
        : `${count} appointment${count === 1 ? '' : 's'} today: ${times.join(', ')}.`;

      await sendPushNotification({
        title: 'Morning Schedule Summary',
        body: summaryBody,
        data: { url: '/adminme/' },
      });
    }
  });
}
