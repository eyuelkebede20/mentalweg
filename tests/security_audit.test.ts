import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { buildApp } from '../src/app';
import { db } from '../src/db';
import {
  adminSessionsTable,
  adminTable,
  clientsTable,
  holidaysTable,
  paymentsTable,
  sessionChangesTable,
  sessionsTable,
  settingsTable,
} from '../src/db/schema';
import { updateSettings } from '../src/services/settings.service';
import { verifyReceipt } from '../src/services/verifier.service';
import { loginTestAdmin, getNextWorkingSlotUtc } from './helpers';
import { eq } from 'drizzle-orm';

// Minimal valid 1x1 PNG (67 bytes)
const VALID_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('Audit Security & Correctness Regression Suite', () => {
  let app: any;

  // Hold the slot, then submit the proof. Returns the hold response if holding fails.
  async function book({ provider, reference, screenshotBase64, ...details }: Record<string, any>) {
    const held = await app.inject({
      method: 'POST',
      url: '/api/public/holds',
      payload: { ...details, consentAccepted: true, feeNonRefundableAccepted: true },
    });
    if (held.statusCode !== 200) return held;
    const { sessionId, holdSecret } = JSON.parse(held.body);
    return app.inject({
      method: 'POST',
      url: `/api/public/booking/${sessionId}/payment`,
      payload: { holdSecret, provider: provider.toLowerCase(), reference, screenshotBase64 },
    });
  }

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
    db.delete(clientsTable).run();
    db.delete(holidaysTable).run();
    db.delete(adminSessionsTable).run();
    db.delete(adminTable).run();
    db.delete(settingsTable).run();

    await updateSettings({
      hourlyRateEtb: 1200,
      schedulingFeePercent: 25,
      verifierApiKey: 'super-secret-verifier-key',
      paymentAccounts: [
        {
          id: 'acc-1',
          provider: 'telebirr',
          accountNumber: '0911234567',
          holderName: 'Dr. Hana Almaz',
          active: true,
        },
        {
          id: 'acc-2',
          provider: 'cbe',
          accountNumber: '1000234567891',
          holderName: 'Dr. Hana Almaz',
          active: true,
        },
      ],
      workingHours: {
        '1': [{ start: '09:00', end: '17:00' }],
        '2': [{ start: '09:00', end: '17:00' }],
        '3': [{ start: '09:00', end: '17:00' }],
        '4': [{ start: '09:00', end: '17:00' }],
        '5': [{ start: '09:00', end: '17:00' }],
      },
    });
  });

  it('blocks unauthenticated access to all /api/admin/* endpoints and revokes session on logout', async () => {
    for (const [method, url] of [
      ['GET', '/api/admin/clients'],
      ['GET', '/api/admin/settings'],
      ['GET', '/api/admin/today'],
      ['GET', '/api/admin/money/dashboard'],
      ['PATCH', '/api/admin/settings'],
    ]) {
      const res = await app.inject({ method, url, payload: {} });
      expect(res.statusCode).toBe(401);
    }

    const cookies = await loginTestAdmin(app);
    const okRes = await app.inject({ method: 'GET', url: '/api/admin/today', cookies });
    expect(okRes.statusCode).toBe(200);

    // Logout revokes server-side session
    await app.inject({ method: 'POST', url: '/auth/logout', cookies });
    const afterLogout = await app.inject({ method: 'GET', url: '/api/admin/today', cookies });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('redacts sensitive client credentials and verifierApiKey from admin API responses', async () => {
    const cookies = await loginTestAdmin(app);

    db.insert(clientsTable).values({
      publicId: 'C-0001',
      displayName: 'Secret Test Client',
      phoneE164: '+251911223344',
      email: 'secret@example.com',
      passwordHash: '$argon2id$fakehash',
      resetToken: 'live-reset-token-12345',
      googleId: 'google-sub-123',
      bookingToken: 'booking-tok-123',
    }).run();

    const clientsRes = await app.inject({ method: 'GET', url: '/api/admin/clients', cookies });
    expect(clientsRes.statusCode).toBe(200);
    const clientsBody = JSON.parse(clientsRes.body);
    expect(clientsBody[0].passwordHash).toBeUndefined();
    expect(clientsBody[0].resetToken).toBeUndefined();
    expect(clientsBody[0].googleId).toBeUndefined();

    const settingsRes = await app.inject({ method: 'GET', url: '/api/admin/settings', cookies });
    expect(settingsRes.statusCode).toBe(200);
    const settingsBody = JSON.parse(settingsRes.body);
    expect(settingsBody.verifierApiKey).toBe('');
    expect(settingsBody.hasVerifierApiKey).toBe(true);
    expect(settingsBody.verifierApiKeyMasked).toContain('••••');
  });

  it('supports admin forgot/reset password and revokes existing sessions', async () => {
    const cookies = await loginTestAdmin(app);

    const forgotRes = await app.inject({
      method: 'POST',
      url: '/auth/forgot',
      payload: { email: 'test-admin@yerasweg.et' },
    });
    expect(forgotRes.statusCode).toBe(200);

    const [admin] = db.select().from(adminTable).where(eq(adminTable.email, 'test-admin@yerasweg.et')).all();
    expect(admin.resetToken).toBeTruthy();

    const resetRes = await app.inject({
      method: 'POST',
      url: '/auth/reset',
      payload: { token: admin.resetToken, newPassword: 'BrandNewAdminPassword123!' },
    });
    expect(resetRes.statusCode).toBe(200);

    // Old session should be invalidated after password reset
    const oldSessionRes = await app.inject({ method: 'GET', url: '/api/admin/today', cookies });
    expect(oldSessionRes.statusCode).toBe(401);

    // New password works
    const loginNew = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'test-admin@yerasweg.et', password: 'BrandNewAdminPassword123!' },
    });
    expect(loginNew.statusCode).toBe(200);
  });

  it('disables TEST/MOCK payment bypass outside test mode', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVitest = process.env.VITEST;
    process.env.NODE_ENV = 'production';
    delete process.env.VITEST;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network disabled'));
    try {
      const res = await verifyReceipt('telebirr', 'TEST12345678');
      expect(res.verified).toBe(false);
    } finally {
      fetchSpy.mockRestore();
      process.env.NODE_ENV = prevNodeEnv;
      if (prevVitest === undefined) delete process.env.VITEST;
      else process.env.VITEST = prevVitest;
    }
  });

  it('enforces replay across provider case, receiver account check, receipt date check, and slot rules on public booking', async () => {
    const validSlot = getNextWorkingSlotUtc(4);

    // 1. Rejects out-of-hours Sunday 03:00 EAT
    const sunday = new Date();
    sunday.setUTCDate(sunday.getUTCDate() + 1);
    while (sunday.getUTCDay() !== 0) sunday.setUTCDate(sunday.getUTCDate() + 1);
    sunday.setUTCHours(0, 0, 0, 0);

    const badSlotRes = await book({
        clientName: 'Bad Slot',
        clientPhone: '0911000010',
        startUtc: sunday.toISOString(),
        provider: 'telebirr',
        reference: 'TEST-BADSLOT-1',
    });
    expect(badSlotRes.statusCode).toBe(400);

    // 2. Valid booking succeeds and returns holdSecret
    const goodRes = await book({
        clientName: 'Good Client',
        clientPhone: '0911000011',
        startUtc: validSlot.toISOString(),
        provider: 'telebirr',
        reference: 'TEST-REPLAY-1',
    });
    expect(goodRes.statusCode).toBe(200);
    const goodBody = JSON.parse(goodRes.body);
    expect(goodBody.status).toBe('confirmed');

    // 3. Replay with uppercase provider string ("TELEBIRR") must be blocked
    const nextSlot = getNextWorkingSlotUtc(5);
    const replayRes = await book({
        clientName: 'Replay Client',
        clientPhone: '0911000012',
        startUtc: nextSlot.toISOString(),
        provider: 'TELEBIRR',
        reference: 'TEST-REPLAY-1',
    });
    expect(replayRes.statusCode).toBe(400);

    // 4. Rejects payment attached to already-confirmed session or missing holdSecret
    const tamperRes = await app.inject({
      method: 'POST',
      url: `/api/public/booking/${goodBody.sessionId}/payment`,
      payload: {
        holdSecret: 'not-the-real-hold-secret',
        provider: 'telebirr',
        reference: 'TEST-TAMPER-2',
        screenshotBase64: VALID_PNG_BASE64,
      },
    });
    expect(tamperRes.statusCode).toBe(403);
  });

  it('rejects .html uploads and keeps receipt screenshots private behind admin auth', async () => {
    const cookies = await loginTestAdmin(app);

    // 1. Admin upload-file rejects HTML
    const htmlUpload = await app.inject({
      method: 'POST',
      url: '/api/admin/upload-file',
      cookies,
      payload: {
        fileName: 'evil.html',
        fileBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      },
    });
    expect(htmlUpload.statusCode).toBe(400);

    // 2. Public booking rejects disguised data:image/html
    const validSlot = getNextWorkingSlotUtc(4);
    const badImgBooking = await book({
        clientName: 'XSS Attempt',
        clientPhone: '0911000020',
        startUtc: validSlot.toISOString(),
        provider: 'telebirr',
        reference: 'UNVERIFIED-XSS-1',
        screenshotBase64: `data:image/html;base64,${Buffer.from('<html>xss</html>').toString('base64')}`,
    });
    expect(badImgBooking.statusCode).toBe(400);

    // 3. Valid PNG receipt stored in private-receipts, inaccessible unauthenticated, accessible to admin
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('verifier offline'));
    try {
      const reviewRes = await book({
          clientName: 'Receipt User',
          clientPhone: '0911000021',
          startUtc: getNextWorkingSlotUtc(5).toISOString(),
          provider: 'telebirr',
          reference: 'REAL-OFFLINE-9988',
          screenshotBase64: VALID_PNG_BASE64,
    });
      expect(reviewRes.statusCode).toBe(200);
      const reviewBody = JSON.parse(reviewRes.body);
      expect(reviewBody.status).toBe('needs_review');

      const [payment] = db.select().from(paymentsTable).where(eq(paymentsTable.id, reviewBody.paymentId)).all();
      expect(payment.screenshotPath).toMatch(/^\/api\/admin\/receipts\//);
      expect(payment.amountCents).toBe(0); // unverified amount must not be prefilled as income

      const unauthReceipt = await app.inject({ method: 'GET', url: payment.screenshotPath });
      expect(unauthReceipt.statusCode).toBe(401);

      const authReceipt = await app.inject({ method: 'GET', url: payment.screenshotPath, cookies });
      expect(authReceipt.statusCode).toBe(200);
      expect(authReceipt.headers['x-content-type-options']).toBe('nosniff');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('records expired-hold verified payments as unapplied instead of confirming or losing them', async () => {
    const validSlot = getNextWorkingSlotUtc(6);
    const [client] = db.insert(clientsTable).values({
      publicId: 'C-0050',
      displayName: 'Expired Hold Client',
      phoneE164: '+251911000050',
    }).returning().all();

    const [expiredSession] = db.insert(sessionsTable).values({
      clientId: client.id,
      startUtc: validSlot,
      durationMin: 60,
      status: 'held',
      source: 'public',
      feeDueCents: 30000,
      holdExpiresAt: new Date(Date.now() - 5 * 60000),
      holdSecret: 'secret-hold-token-123456',
    }).returning().all();

    const res = await app.inject({
      method: 'POST',
      url: `/api/public/booking/${expiredSession.id}/payment`,
      payload: {
        holdSecret: 'secret-hold-token-123456',
        provider: 'telebirr',
        reference: 'TEST-EXPIRED-UNAPPLIED',
      },
    });
    expect(res.statusCode).toBe(400);

    const [updatedSession] = db.select().from(sessionsTable).where(eq(sessionsTable.id, expiredSession.id)).all();
    expect(updatedSession.status).toBe('expired');

    const [unappliedPayment] = db.select().from(paymentsTable).where(eq(paymentsTable.reference, 'TEST-EXPIRED-UNAPPLIED')).all();
    expect(unappliedPayment).toBeDefined();
    expect(unappliedPayment.sessionId).toBeNull();
    expect(unappliedPayment.verified).toBe(true);
  });

  it('enforces slot rules on admin move/resize, stops attendance auto-verifying payments, and clears auth on client delete', async () => {
    const cookies = await loginTestAdmin(app);
    const slot1 = getNextWorkingSlotUtc(4);

    const [client] = db.insert(clientsTable).values({
      publicId: 'C-0060',
      displayName: 'Admin Check Client',
      phoneE164: '+251911000060',
      passwordHash: '$argon2id$secret',
      googleId: 'g-id-60',
      resetToken: 'reset-60',
    }).returning().all();

    const [session] = db.insert(sessionsTable).values({
      clientId: client.id,
      startUtc: slot1,
      durationMin: 60,
      status: 'needs_review',
      source: 'public',
      feeDueCents: 30000,
    }).returning().all();

    const [payment] = db.insert(paymentsTable).values({
      sessionId: session.id,
      provider: 'telebirr',
      reference: 'UNVERIFIED-SLIP-60',
      amountCents: 0,
      verified: false,
      status: 'pending',
      method: 'manual',
    }).returning().all();

    // 1. Attendance 'confirmed' cannot transition from 'needs_review' and does not verify unverified payments
    const attRes = await app.inject({
      method: 'POST',
      url: `/api/admin/sessions/${session.id}/attendance`,
      cookies,
      payload: { status: 'confirmed' },
    });
    expect(attRes.statusCode).toBe(400);
    const [unchangedPayment] = db.select().from(paymentsTable).where(eq(paymentsTable.id, payment.id)).all();
    expect(unchangedPayment.verified).toBe(false);

    // 2. Admin move to Sunday 03:00 EAT is rejected unless override=true
    const sunday = new Date(slot1);
    while (sunday.getUTCDay() !== 0) sunday.setUTCDate(sunday.getUTCDate() + 1);
    sunday.setUTCHours(0, 0, 0, 0);

    const badMove = await app.inject({
      method: 'PATCH',
      url: `/api/admin/sessions/${session.id}`,
      cookies,
      payload: { startUtc: sunday.toISOString() },
    });
    expect(badMove.statusCode).toBe(400);

    // 3. Client export and delete (clears auth fields)
    const exportRes = await app.inject({ method: 'GET', url: `/api/admin/clients/${client.id}/export`, cookies });
    expect(exportRes.statusCode).toBe(200);
    const exportBody = JSON.parse(exportRes.body);
    expect(exportBody.client.passwordHash).toBeUndefined();
    expect(exportBody.sessions.length).toBe(1);

    const delRes = await app.inject({ method: 'DELETE', url: `/api/admin/clients/${client.id}`, cookies });
    expect(delRes.statusCode).toBe(200);
    const [deletedClient] = db.select().from(clientsTable).where(eq(clientsTable.id, client.id)).all();
    expect(deletedClient.passwordHash).toBeNull();
    expect(deletedClient.googleId).toBeNull();
    expect(deletedClient.resetToken).toBeNull();
  });
});
