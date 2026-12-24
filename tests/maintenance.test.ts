import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { buildApp } from '../src/app';
import { db } from '../src/db';
import {
  adminSessionsTable,
  adminTable,
  clientsTable,
  holidaysTable,
  paymentsTable,
  pushSubscriptionsTable,
  seriesTable,
  sessionChangesTable,
  sessionsTable,
} from '../src/db/schema';
import { updateSettings } from '../src/services/settings.service';
import { materializeSeries } from '../src/services/series.service';
import { purgeOldReceiptScreenshots } from '../src/services/retention.service';
import { encryptBuffer, decryptBuffer } from '../src/utils/backupCrypto';
import { getPrivateReceiptsDir } from '../src/utils/paths';
import { buildAppointmentIcs } from '../src/services/appointmentEmail.service';
import { loginTestAdmin, getNextWorkingSlotUtc } from './helpers';

const WEEKDAY_HOURS = {
  '1': [{ start: '09:00', end: '17:00' }],
  '2': [{ start: '09:00', end: '17:00' }],
  '3': [{ start: '09:00', end: '17:00' }],
  '4': [{ start: '09:00', end: '17:00' }],
  '5': [{ start: '09:00', end: '17:00' }],
};

function addisDate(daysAhead: number): string {
  const d = new Date(Date.now() + 3 * 3600_000);
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

describe('Nightly maintenance, push and backups', () => {
  let app: any;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
  });

  beforeEach(async () => {
    db.delete(paymentsTable).run();
    db.delete(sessionChangesTable).run();
    db.delete(sessionsTable).run();
    db.delete(seriesTable).run();
    db.delete(clientsTable).run();
    db.delete(holidaysTable).run();
    db.delete(pushSubscriptionsTable).run();
    db.delete(adminSessionsTable).run();
    db.delete(adminTable).run();
    await updateSettings({ workingHours: WEEKDAY_HOURS, bookingHorizonDays: 30, bufferMin: 10 });
  });

  it('materialises a weekly series up to the horizon, flags holidays, and never recreates cancelled dates', async () => {
    const [client] = db.insert(clientsTable).values({
      publicId: 'C-0901', displayName: 'Series Client', phoneE164: '+251911009001',
    }).returning().all();

    // Next Tuesday (weekday 2) in Addis time, 10:00
    const start = addisDate(1);
    const [series] = db.insert(seriesTable).values({
      clientId: client.id, weekday: 2, startLocalTime: '10:00', durationMin: 60, startsOn: start, active: true,
    }).returning().all();

    // Put a holiday on the second Tuesday
    const firstRun = await materializeSeries(series.id);
    expect(firstRun.created).toBeGreaterThanOrEqual(4);
    expect(firstRun.clashes).toHaveLength(0);

    const sessions = db.select().from(sessionsTable).where(eq(sessionsTable.seriesId, series.id)).all();
    expect(sessions).toHaveLength(firstRun.created);
    for (const s of sessions) {
      expect(new Date(new Date(s.startUtc).getTime() + 3 * 3600_000).getUTCHours()).toBe(10);
    }

    // Second run is a no-op
    const secondRun = await materializeSeries(series.id);
    expect(secondRun.created).toBe(0);

    // Cancel one occurrence and delete another: cancelled stays cancelled, deleted one is recreated
    const sorted = sessions.sort((a, b) => +new Date(a.startUtc) - +new Date(b.startUtc));
    db.update(sessionsTable).set({ status: 'cancelled' }).where(eq(sessionsTable.id, sorted[0].id)).run();
    db.delete(sessionsTable).where(eq(sessionsTable.id, sorted[1].id)).run();
    const holidayDate = new Date(new Date(sorted[1].startUtc).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
    db.insert(holidaysTable).values({ date: holidayDate, name: 'Test holiday', active: true }).run();

    const thirdRun = await materializeSeries(series.id);
    expect(thirdRun.created).toBe(0);
    expect(thirdRun.clashes).toHaveLength(1);
    expect(thirdRun.clashes[0].date).toBe(holidayDate);
    const [cancelled] = db.select().from(sessionsTable).where(eq(sessionsTable.id, sorted[0].id)).all();
    expect(cancelled.status).toBe('cancelled');
  });

  it('purges receipt screenshots of verified payments past retention and keeps pending ones', async () => {
    await updateSettings({ receiptRetentionDays: 90 });
    const dir = getPrivateReceiptsDir();
    const oldFile = 'old-receipt-test.png';
    const pendingFile = 'pending-receipt-test.png';
    fs.writeFileSync(path.join(dir, oldFile), 'x');
    fs.writeFileSync(path.join(dir, pendingFile), 'x');

    const longAgo = new Date(Date.now() - 120 * 24 * 3600_000);
    const [oldPay] = db.insert(paymentsTable).values({
      provider: 'telebirr', reference: 'RET-OLD-1', amountCents: 30000, verified: true, status: 'verified', method: 'auto',
      screenshotPath: `/api/admin/receipts/${oldFile}`, createdAt: longAgo,
    }).returning().all();
    const [pendingPay] = db.insert(paymentsTable).values({
      provider: 'telebirr', reference: 'RET-PENDING-1', amountCents: 0, verified: false, status: 'pending', method: 'manual',
      screenshotPath: `/api/admin/receipts/${pendingFile}`, createdAt: longAgo,
    }).returning().all();

    const removed = await purgeOldReceiptScreenshots();
    expect(removed).toBe(1);
    expect(fs.existsSync(path.join(dir, oldFile))).toBe(false);
    expect(fs.existsSync(path.join(dir, pendingFile))).toBe(true);

    const [o] = db.select().from(paymentsTable).where(eq(paymentsTable.id, oldPay.id)).all();
    const [p] = db.select().from(paymentsTable).where(eq(paymentsTable.id, pendingPay.id)).all();
    expect(o.screenshotPath).toBeNull();
    expect(o.amountCents).toBe(30000); // income history kept
    expect(p.screenshotPath).not.toBeNull();
    fs.rmSync(path.join(dir, pendingFile), { force: true });
  });

  it('encrypts backups so they only open with the right key', () => {
    const plain = Buffer.from('SQLite format 3\u0000 test payload');
    const enc = encryptBuffer(plain, 'a-very-long-backup-passphrase-0123456789');
    expect(enc.includes(plain)).toBe(false);
    expect(decryptBuffer(enc, 'a-very-long-backup-passphrase-0123456789').equals(plain)).toBe(true);
    expect(() => decryptBuffer(enc, 'the-wrong-passphrase-0123456789-abcdef')).toThrow();
  });

  it('requires admin auth for push routes and stores one row per device endpoint', async () => {
    const unauth = await app.inject({ method: 'GET', url: '/api/admin/push/public-key' });
    expect(unauth.statusCode).toBe(401);

    const cookies = await loginTestAdmin(app);
    const keyRes = await app.inject({ method: 'GET', url: '/api/admin/push/public-key', cookies });
    expect(keyRes.statusCode).toBe(200);
    const { publicKey } = JSON.parse(keyRes.body);
    expect(publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);

    // Same key on a second call (keys are persisted, not regenerated)
    const again = JSON.parse((await app.inject({ method: 'GET', url: '/api/admin/push/public-key', cookies })).body);
    expect(again.publicKey).toBe(publicKey);

    const sub = { endpoint: 'https://push.example.test/abc', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } };
    for (let i = 0; i < 2; i++) {
      const r = await app.inject({ method: 'POST', url: '/api/admin/push/subscribe', cookies, payload: sub });
      expect(r.statusCode).toBe(200);
    }
    expect(db.select().from(pushSubscriptionsTable).all()).toHaveLength(1);

    const bad = await app.inject({
      method: 'POST', url: '/api/admin/push/subscribe', cookies,
      payload: { endpoint: 'http://insecure.example/x', keys: { p256dh: 'p', auth: 'a' } },
    });
    expect(bad.statusCode).toBe(400);

    await app.inject({ method: 'POST', url: '/api/admin/push/unsubscribe', cookies, payload: { endpoint: sub.endpoint } });
    expect(db.select().from(pushSubscriptionsTable).all()).toHaveLength(0);
  });

  it('sends a strict Content-Security-Policy header', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    const csp = res.headers['content-security-policy'] as string;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it('builds a neutral calendar file for client emails', () => {
    const ics = buildAppointmentIcs({
      sessionId: 7, start: new Date('2027-01-05T07:00:00Z'), durationMin: 90,
      location: 'Bole, Addis Ababa; 2nd floor', host: 'example.test',
    });
    expect(ics).toContain('DTSTART:20270105T070000Z');
    expect(ics).toContain('DTEND:20270105T083000Z');
    expect(ics).toContain('SUMMARY:Appointment');
    expect(ics).toContain('LOCATION:Bole\\, Addis Ababa\\; 2nd floor');
    expect(ics).not.toMatch(/therap|psycholog|counsel|clinic/i);
  });

  it('limits unpaid holds per phone number', async () => {
    const base = getNextWorkingSlotUtc(3); // 13:00 Addis on a weekday
    const hold = (hoursLater: number) => app.inject({
      method: 'POST',
      url: '/api/public/holds',
      payload: {
        clientName: 'Hold Cap',
        clientPhone: '0911000777',
        startUtc: new Date(base.getTime() + hoursLater * 3600_000).toISOString(),
        consentAccepted: true,
        feeNonRefundableAccepted: true,
      },
    });
    expect((await hold(0)).statusCode).toBe(200);
    expect((await hold(-2)).statusCode).toBe(200);
    const third = await hold(-4);
    expect(third.statusCode).toBe(400);
    expect(JSON.parse(third.body).error).toMatch(/waiting for payment/);
  });
});
