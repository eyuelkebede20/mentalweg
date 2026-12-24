import { describe, it, expect, beforeEach, beforeAll, afterAll, vi, onTestFinished } from 'vitest';
import { db, rawSqlite, runDbUpgrades } from '../src/db';
import { accountRequestsTable, clientsTable, patientSessionsTable, sessionsTable, sessionChangesTable } from '../src/db/schema';
import { buildApp } from '../src/app';
import { updateSettings } from '../src/services/settings.service';
import { createHold } from '../src/services/hold.service';
import * as emailService from '../src/services/email.service';
import * as authService from '../src/services/auth.service';
import { clearRateLimitsForTests } from '../src/utils/rateLimit';
import { hashPassword } from '../src/services/auth.service';
import { loginTestAdmin, getNextWorkingSlotUtc } from './helpers';
import { env } from '../src/env';
import { eq } from 'drizzle-orm';

describe('Patient Authentication, Approval, and Dashboard System', () => {
  let app: any;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
  });

  beforeEach(async () => {
    await updateSettings({
      rescheduleLeadTimeDays: 7,
      rescheduleWindowWeeks: 4,
      allowClientCancellation: false,
      workingHours: {
        '1': [{ start: '09:00', end: '17:00' }],
        '2': [{ start: '09:00', end: '17:00' }],
        '3': [{ start: '09:00', end: '17:00' }],
        '4': [{ start: '09:00', end: '17:00' }],
        '5': [{ start: '09:00', end: '17:00' }],
      }
    });

    clearRateLimitsForTests();
    await db.delete(patientSessionsTable);
    await db.delete(accountRequestsTable);
    await db.delete(sessionChangesTable);
    await db.delete(sessionsTable);
    await db.delete(clientsTable);
  });

  it('allows a patient to register in pending approval status', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Mahlet Solomon',
        email: 'mahlet@example.com',
        phone: '0911445566',
        password: 'Password123!',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.success).toBe(true);
    expect(body.pending).toBe(true);
    expect(body.message).toContain('awaiting approval by the practice');

    // Verify record in database has approvalStatus = 'pending'
    const clients = await db.select().from(clientsTable);
    expect(clients.length).toBe(1);
    expect(clients[0].displayName).toBe('Mahlet Solomon');
    expect(clients[0].approvalStatus).toBe('pending');
    expect(clients[0].phoneE164).toBe('+251911445566');
    expect(clients[0].passwordHash).toBeDefined();
  });

  it('rejects login while account is pending clinical approval', async () => {
    // Register patient
    await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Tewodros Kassahun',
        email: 'teddy@example.com',
        phone: '0911778899',
        password: 'Password123!',
      },
    });

    // Attempt login before approval
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: {
        email: 'teddy@example.com',
        password: 'Password123!',
      },
    });

    expect(loginRes.statusCode).toBe(403);
    const body = JSON.parse(loginRes.body);
    expect(body.pending).toBe(true);
    expect(body.error).toContain('pending approval');
  });

  it('allows admin to approve patient registration, and patient can then log in', async () => {
    // 1. Signup
    const signupRes = await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Aster Aweke',
        email: 'aster@example.com',
        phone: '0911223344',
        password: 'Password123!',
      },
    });
    expect(signupRes.statusCode).toBe(200);

    const [client] = await db.select().from(clientsTable);
    const adminCookies = await loginTestAdmin(app);

    // 2. Admin views pending patients
    const pendingRes = await app.inject({
      method: 'GET',
      url: '/api/admin/patients/pending',
      cookies: adminCookies,
    });
    expect(pendingRes.statusCode).toBe(200);
    const pendingList = JSON.parse(pendingRes.body);
    expect(pendingList.length).toBe(1);
    expect(pendingList[0].id).toBe(client.id);

    // 3. Admin approves patient
    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/admin/patients/${client.id}/approve`,
      cookies: adminCookies,
    });
    expect(approveRes.statusCode).toBe(200);

    // 4. Patient now logs in successfully
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: {
        email: 'aster@example.com',
        password: 'Password123!',
      },
    });

    expect(loginRes.statusCode).toBe(200);
    const loginBody = JSON.parse(loginRes.body);
    expect(loginBody.success).toBe(true);
    expect(loginBody.client.displayName).toBe('Aster Aweke');

    // Cookie is returned
    const cookieHeader = loginRes.headers['set-cookie'];
    expect(cookieHeader).toBeDefined();
    expect(cookieHeader).toContain('patient_session');
  });

  it('handles password reset request and password update', async () => {
    // Create approved patient
    await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Kassahun Worku',
        email: 'kassahun@example.com',
        phone: '0911334455',
        password: 'InitialPassword123!',
      },
    });

    const [client] = await db.select().from(clientsTable);
    const adminCookies = await loginTestAdmin(app);
    await app.inject({ method: 'POST', url: `/api/admin/patients/${client.id}/approve`, cookies: adminCookies });

    // 1. Request forgot password
    const forgotRes = await app.inject({
      method: 'POST',
      url: '/api/patient/forgot-password',
      payload: { email: 'kassahun@example.com' },
    });
    expect(forgotRes.statusCode).toBe(200);

    // Verify reset token stored
    const [updatedClient] = await db.select().from(clientsTable);
    expect(updatedClient.resetToken).toBeDefined();

    // 2. Submit new password with reset token
    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/patient/reset-password',
      payload: {
        token: updatedClient.resetToken,
        newPassword: 'BrandNewPassword456!',
      },
    });

    expect(resetRes.statusCode).toBe(200);
    const resetBody = JSON.parse(resetRes.body);
    expect(resetBody.success).toBe(true);

    // 3. Login with new password
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: {
        email: 'kassahun@example.com',
        password: 'BrandNewPassword456!',
      },
    });
    expect(loginRes.statusCode).toBe(200);
  });

  it('supports Google OIDC signup via verified tokeninfo and rejects unsigned JWTs', async () => {
    const prevClientId = env.GOOGLE_CLIENT_ID;
    (env as any).GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
    onTestFinished(() => { (env as any).GOOGLE_CLIENT_ID = prevClientId; });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // 1. Unsigned / rejected by Google tokeninfo must fail 401
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'invalid_token' }), { status: 400 }));
    const forgedJwt = `header.${Buffer.from(JSON.stringify({
      sub: 'forged-sub',
      email: 'victim@example.com',
      name: 'Attacker',
    })).toString('base64')}.sig`;

    const forgedRes = await app.inject({
      method: 'POST',
      url: '/api/patient/auth/google',
      payload: { credential: forgedJwt },
    });
    expect(forgedRes.statusCode).toBe(401);

    // 2. Valid tokeninfo response creates pending patient
    const validProfile = {
      sub: 'google-sub-id-998877',
      email: 'drhana_patient@gmail.com',
      email_verified: true,
      iss: 'https://accounts.google.com',
      aud: 'test-client.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
      name: 'Google Patient User',
    };

    // A real Google token issued to a different site (wrong audience) must be refused
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ ...validProfile, aud: 'other-site.apps.googleusercontent.com' }), { status: 200 }));
    const otherAudRes = await app.inject({
      method: 'POST',
      url: '/api/patient/auth/google',
      payload: { credential: 'token-for-another-site' },
    });
    expect(otherAudRes.statusCode).toBe(401);

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(validProfile), { status: 200 }));

    const googleRes = await app.inject({
      method: 'POST',
      url: '/api/patient/auth/google',
      payload: { credential: 'valid-google-id-token' },
    });

    expect(googleRes.statusCode).toBe(202);
    const googleBody = JSON.parse(googleRes.body);
    expect(googleBody.pending).toBe(true);

    // 3. Admin approves patient
    const [googleClient] = await db.select().from(clientsTable);
    expect(googleClient.googleId).toBe('google-sub-id-998877');
    const adminCookies = await loginTestAdmin(app);

    await app.inject({
      method: 'POST',
      url: `/api/admin/patients/${googleClient.id}/approve`,
      cookies: adminCookies,
    });

    // 4. Google sign-in after approval logs in directly
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(validProfile), { status: 200 }));
    const loginGoogleRes = await app.inject({
      method: 'POST',
      url: '/api/patient/auth/google',
      payload: { credential: 'valid-google-id-token' },
    });

    expect(loginGoogleRes.statusCode).toBe(200);
    const loginBody = JSON.parse(loginGoogleRes.body);
    expect(loginBody.success).toBe(true);
    expect(loginBody.client.email).toBe('drhana_patient@gmail.com');

    fetchSpy.mockRestore();
  });

  it('allows approved patient to book an additional session directly from dashboard', async () => {
    // Create & approve patient
    await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Solomon Bogale',
        email: 'solomon@example.com',
        phone: '0911990011',
        password: 'Password123!',
      },
    });

    const [client] = await db.select().from(clientsTable);
    const adminCookies = await loginTestAdmin(app);
    await app.inject({ method: 'POST', url: `/api/admin/patients/${client.id}/approve`, cookies: adminCookies });

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'solomon@example.com', password: 'Password123!' },
    });

    const cookies = loginRes.cookies;

    // Pick upcoming Monday 10:00 AM UTC (1:00 PM EAT)
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + 7);
    targetDate.setUTCHours(10, 0, 0, 0);
    while (targetDate.getUTCDay() !== 1) {
      targetDate.setDate(targetDate.getDate() + 1);
    }

    // 1-click book session from dashboard
    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/patient/sessions/book',
      cookies: { patient_session: cookies[0].value },
      payload: {
        startUtc: targetDate.toISOString(),
        durationMin: 60,
      },
    });

    expect(bookRes.statusCode).toBe(200);
    const bookBody = JSON.parse(bookRes.body);
    expect(bookBody.success).toBe(true);
    expect(bookBody.session.status).toBe('confirmed');

    // Verify session shows up on patient dashboard
    const dashRes = await app.inject({
      method: 'GET',
      url: '/api/patient/dashboard',
      cookies: { patient_session: cookies[0].value },
    });

    expect(dashRes.statusCode).toBe(200);
    const dashBody = JSON.parse(dashRes.body);
    expect(dashBody.upcomingSessions.length).toBe(1);
    expect(dashBody.upcomingSessions[0].canReschedule).toBe(true);
  });

  it('sets approvalStatus="none" for guest holds and admin-created clients, and runs the one-time upgrade', async () => {
    const slot = getNextWorkingSlotUtc(4);
    const { client: guestClient } = await createHold({
      displayName: 'Guest Hold Client',
      phoneE164: '+251911000101',
      email: 'guest-hold@example.com',
      startUtc: slot,
      durationMin: 60,
    });
    expect(guestClient.approvalStatus).toBe('none');

    const adminCookies = await loginTestAdmin(app);
    const adminCreateRes = await app.inject({
      method: 'POST',
      url: '/api/admin/clients',
      cookies: adminCookies,
      payload: {
        displayName: 'Admin Created Client',
        phoneE164: '0911000102',
        email: 'admin-created@example.com',
        isVerified: true,
      },
    });
    expect(adminCreateRes.statusCode).toBe(200);
    expect(JSON.parse(adminCreateRes.body).approvalStatus).toBe('none');

    const selfBookSlot = getNextWorkingSlotUtc(5);
    const selfBookRes = await app.inject({
      method: 'POST',
      url: '/api/admin/sessions/self-book',
      cookies: adminCookies,
      payload: {
        clientName: 'Self Book Client',
        clientPhone: '0911000103',
        clientEmail: 'self-book@example.com',
        startUtc: selfBookSlot.toISOString(),
        durationMin: 60,
      },
    });
    expect(selfBookRes.statusCode).toBe(200);
    expect(JSON.parse(selfBookRes.body).client.approvalStatus).toBe('none');

    // Simulate legacy pre-T01 database rows with user_version = 0
    const [legacyGuest] = db.insert(clientsTable).values({
      publicId: 'C-9001',
      displayName: 'Legacy Guest',
      phoneE164: '+251911009001',
      email: 'legacy-guest@example.com',
      approvalStatus: 'approved',
      isVerified: false,
    }).returning().all();

    const [legacyVerified] = db.insert(clientsTable).values({
      publicId: 'C-9003',
      displayName: 'Legacy Verified',
      phoneE164: '+251911009003',
      email: 'legacy-verified@example.com',
      approvalStatus: 'approved',
      isVerified: true,
    }).returning().all();

    const [legacyPortal] = db.insert(clientsTable).values({
      publicId: 'C-9002',
      displayName: 'Legacy Portal',
      phoneE164: '+251911009002',
      email: 'legacy-portal@example.com',
      passwordHash: await hashPassword('LegacyPass123!'),
      approvalStatus: 'approved',
      isVerified: false,
    }).returning().all();

    rawSqlite.pragma('user_version = 0');
    runDbUpgrades();

    const [upgradedGuest] = db.select().from(clientsTable).where(eq(clientsTable.id, legacyGuest.id)).all();
    const [upgradedVerified] = db.select().from(clientsTable).where(eq(clientsTable.id, legacyVerified.id)).all();
    const [untouchedPortal] = db.select().from(clientsTable).where(eq(clientsTable.id, legacyPortal.id)).all();
    expect(upgradedGuest.approvalStatus).toBe('none');
    expect(upgradedVerified.approvalStatus).toBe('none');
    expect(untouchedPortal.approvalStatus).toBe('approved');
    expect(rawSqlite.pragma('user_version', { simple: true })).toBe(2);

    // Second run must be a no-op because user_version >= 1
    db.update(clientsTable).set({ approvalStatus: 'approved' }).where(eq(clientsTable.id, legacyGuest.id)).run();
    runDbUpgrades();
    const [afterSecondRun] = db.select().from(clientsTable).where(eq(clientsTable.id, legacyGuest.id)).all();
    expect(afterSecondRun.approvalStatus).toBe('approved');
  });

  it('blocks account takeover via signup matching phone or email and returns an identical response (I-01)', async () => {
    const [victim] = db.insert(clientsTable).values({
      publicId: 'C-0100',
      displayName: 'Victim Verified',
      phoneE164: '+251911556677',
      email: 'victim@example.com',
      approvalStatus: 'none',
      isVerified: true,
      bookingToken: 'victim-booking-token',
    }).returning().all();

    // Baseline new signup response for comparison
    const freshSignupRes = await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Brand New User',
        email: 'fresh@example.com',
        phone: '0911000222',
        password: 'FreshPassword123!',
      },
    });
    expect(freshSignupRes.statusCode).toBe(200);
    const freshBody = JSON.parse(freshSignupRes.body);

    // 1. Phone match takeover attempt
    const phoneTakeoverRes = await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Attacker Name',
        email: 'attacker@evil.com',
        phone: '0911556677',
        password: 'EvilPassword123!',
      },
    });
    expect(phoneTakeoverRes.statusCode).toBe(200);
    expect(JSON.parse(phoneTakeoverRes.body)).toEqual(freshBody);

    // 2. Email match takeover attempt (different phone, victim's email)
    const emailTakeoverRes = await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Attacker Two',
        email: 'VICTIM@example.com',
        phone: '0911998877',
        password: 'EvilPassword123!',
      },
    });
    expect(emailTakeoverRes.statusCode).toBe(200);
    expect(JSON.parse(emailTakeoverRes.body)).toEqual(freshBody);

    // Victim record must remain completely untouched
    const [victimAfter] = db.select().from(clientsTable).where(eq(clientsTable.id, victim.id)).all();
    expect(victimAfter.passwordHash).toBeNull();
    expect(victimAfter.email).toBe('victim@example.com');
    expect(victimAfter.approvalStatus).toBe('none');
    expect(victimAfter.bookingToken).toBe('victim-booking-token');

    // Requests stored in account_requests without password
    const requests = db.select().from(accountRequestsTable).where(eq(accountRequestsTable.clientId, victim.id)).all();
    expect(requests.length).toBe(2);
    expect(requests.map(r => r.email).sort()).toEqual(['attacker@evil.com', 'victim@example.com']);

    // Login fails for attacker
    const loginVictimEmail = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'victim@example.com', password: 'EvilPassword123!' },
    });
    expect(loginVictimEmail.statusCode).toBe(401);

    const loginAttackerEmail = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'attacker@evil.com', password: 'EvilPassword123!' },
    });
    expect(loginAttackerEmail.statusCode).toBe(401);
  });

  it('lists matched account requests in pending, sends set-password link ONLY to stored email, and deletes on reject', async () => {
    const [existingWithEmail] = db.insert(clientsTable).values({
      publicId: 'C-0201',
      displayName: 'Stored Email Client',
      phoneE164: '+251911667788',
      email: 'stored-real@example.com',
      approvalStatus: 'none',
      isVerified: false,
    }).returning().all();

    const [existingNoEmail] = db.insert(clientsTable).values({
      publicId: 'C-0202',
      displayName: 'No Email Client',
      phoneE164: '+251911778800',
      email: null,
      approvalStatus: 'none',
      isVerified: false,
    }).returning().all();

    await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Requester One',
        email: 'typed-attacker@evil.com',
        phone: '0911667788',
        password: 'EvilPassword123!',
      },
    });

    await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Requester Two',
        email: 'typed-two@evil.com',
        phone: '0911778800',
        password: 'EvilPassword123!',
      },
    });

    const adminCookies = await loginTestAdmin(app);

    // Pending list and Today endpoint include existing-client requests labelled with C-....
    const pendingRes = await app.inject({
      method: 'GET',
      url: '/api/admin/patients/pending',
      cookies: adminCookies,
    });
    expect(pendingRes.statusCode).toBe(200);
    const pendingList = JSON.parse(pendingRes.body);
    expect(pendingList.length).toBe(2);

    const reqWithEmailItem = pendingList.find((i: any) => i.publicId === 'C-0201');
    const reqNoEmailItem = pendingList.find((i: any) => i.publicId === 'C-0202');
    expect(reqWithEmailItem.requestType).toBe('existing_client_request');
    expect(reqWithEmailItem.matchesExistingClient).toBe(true);
    expect(reqWithEmailItem.storedEmail).toBe('stored-real@example.com');
    expect(reqWithEmailItem.requestedEmail).toBe('typed-attacker@evil.com');

    const todayRes = await app.inject({ method: 'GET', url: '/api/admin/today', cookies: adminCookies });
    expect(todayRes.statusCode).toBe(200);
    const todayBody = JSON.parse(todayRes.body);
    expect(todayBody.pendingPatientApprovals.some((p: any) => p.publicId === 'C-0201' && p.matchesExistingClient)).toBe(true);

    const sendEmailSpy = vi.spyOn(emailService, 'sendEmail');
    onTestFinished(() => sendEmailSpy.mockRestore());

    // Approving a client with NO stored email returns clear guidance and keeps request
    const approveNoEmailRes = await app.inject({
      method: 'POST',
      url: `/api/admin/account-requests/${reqNoEmailItem.requestId}/approve`,
      cookies: adminCookies,
    });
    expect(approveNoEmailRes.statusCode).toBe(400);
    expect(JSON.parse(approveNoEmailRes.body).error).toMatch(/phone.*email/i);
    expect(sendEmailSpy).not.toHaveBeenCalled();

    // Rejecting deletes the request without touching the client
    const rejectRes = await app.inject({
      method: 'POST',
      url: `/api/admin/account-requests/${reqNoEmailItem.requestId}/reject`,
      cookies: adminCookies,
    });
    expect(rejectRes.statusCode).toBe(200);
    expect(db.select().from(accountRequestsTable).where(eq(accountRequestsTable.id, reqNoEmailItem.requestId)).all().length).toBe(0);
    const [afterRejectClient] = db.select().from(clientsTable).where(eq(clientsTable.id, existingNoEmail.id)).all();
    expect(afterRejectClient.approvalStatus).toBe('none');

    // Approving a client WITH stored email sends set-password link ONLY to stored email
    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/admin/account-requests/${reqWithEmailItem.requestId}/approve`,
      cookies: adminCookies,
    });
    expect(approveRes.statusCode).toBe(200);
    expect(sendEmailSpy).toHaveBeenCalledTimes(1);
    expect(sendEmailSpy.mock.calls[0][0].to).toBe('stored-real@example.com');
    expect(sendEmailSpy.mock.calls[0][0].to).not.toBe('typed-attacker@evil.com');

    // Request row is removed after approval
    expect(db.select().from(accountRequestsTable).where(eq(accountRequestsTable.id, reqWithEmailItem.requestId)).all().length).toBe(0);

    // Real owner uses the set-password link token and logs in
    const [approvedClient] = db.select().from(clientsTable).where(eq(clientsTable.id, existingWithEmail.id)).all();
    expect(approvedClient.approvalStatus).toBe('approved');
    expect(approvedClient.resetToken).toBeTruthy();

    const setPwdRes = await app.inject({
      method: 'POST',
      url: '/api/patient/reset-password',
      payload: {
        token: approvedClient.resetToken,
        newPassword: 'RealOwnerPassword123!',
      },
    });
    expect(setPwdRes.statusCode).toBe(200);

    const ownerLoginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: {
        email: 'stored-real@example.com',
        password: 'RealOwnerPassword123!',
      },
    });
    expect(ownerLoginRes.statusCode).toBe(200);
  });

  it('blocks guest + forgot-password + reset + login (I-02)', async () => {
    const slot = getNextWorkingSlotUtc(4);
    const { client: guest } = await createHold({
      displayName: 'Guest Booker',
      phoneE164: '+251911889911',
      email: 'guest-only@example.com',
      startUtc: slot,
      durationMin: 60,
    });
    expect(guest.approvalStatus).toBe('none');

    const sendEmailSpy = vi.spyOn(emailService, 'sendEmail');
    const sendResetEmailSpy = vi.spyOn(emailService, 'sendPatientPasswordResetEmail');
    onTestFinished(() => {
      sendEmailSpy.mockRestore();
      sendResetEmailSpy.mockRestore();
    });

    // Forgot-password returns generic 200 but issues no token and sends no email
    const forgotRes = await app.inject({
      method: 'POST',
      url: '/api/patient/forgot-password',
      payload: { email: 'guest-only@example.com' },
    });
    expect(forgotRes.statusCode).toBe(200);
    expect(sendEmailSpy).not.toHaveBeenCalled();
    expect(sendResetEmailSpy).not.toHaveBeenCalled();

    const [guestAfterForgot] = db.select().from(clientsTable).where(eq(clientsTable.id, guest.id)).all();
    expect(guestAfterForgot.resetToken).toBeNull();

    // Even if a resetToken existed on a 'none' client, reset-password rejects it
    db.update(clientsTable).set({
      resetToken: 'injected-token-123456',
      resetTokenExpiresAt: new Date(Date.now() + 600_000),
    }).where(eq(clientsTable.id, guest.id)).run();

    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/patient/reset-password',
      payload: { token: 'injected-token-123456', newPassword: 'GuestHackPassword123!' },
    });
    expect(resetRes.statusCode).toBe(400);

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'guest-only@example.com', password: 'GuestHackPassword123!' },
    });
    expect(loginRes.statusCode).toBe(401);
  });

  it('requires approved AND isVerified on /api/patient/sessions/book and enforces rate limit', async () => {
    const pwdHash = await hashPassword('UnverifiedPass123!');
    db.insert(clientsTable).values({
      publicId: 'C-0301',
      displayName: 'Approved Unverified',
      phoneE164: '+251911330011',
      email: 'unverified-portal@example.com',
      passwordHash: pwdHash,
      approvalStatus: 'approved',
      isVerified: false,
    }).run();

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'unverified-portal@example.com', password: 'UnverifiedPass123!' },
    });
    expect(loginRes.statusCode).toBe(200);
    const cookieVal = loginRes.cookies[0].value;

    const slot = getNextWorkingSlotUtc(6);
    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/patient/sessions/book',
      cookies: { patient_session: cookieVal },
      payload: { startUtc: slot.toISOString(), durationMin: 60 },
    });
    expect(bookRes.statusCode).toBe(403);

    // Rate limit enforcement
    let lastStatus = 0;
    for (let i = 0; i < 16; i++) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/patient/sessions/book',
        headers: { 'x-enforce-rate-limit': 'true' },
        cookies: { patient_session: cookieVal },
        payload: { startUtc: slot.toISOString(), durationMin: 60 },
      });
      lastStatus = r.statusCode;
    }
    expect(lastStatus).toBe(429);
  });

  it('prevents Google sign-in from linking to or unlocking a client with status="none"', async () => {
    const prevClientId = env.GOOGLE_CLIENT_ID;
    (env as any).GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
    onTestFinished(() => { (env as any).GOOGLE_CLIENT_ID = prevClientId; });

    const [guest] = db.insert(clientsTable).values({
      publicId: 'C-0401',
      displayName: 'Guest With Email',
      phoneE164: '+251911440099',
      email: 'guest-google@example.com',
      approvalStatus: 'none',
      isVerified: false,
      googleId: null,
    }).returning().all();

    const validProfile = {
      sub: 'attacker-google-sub-777',
      email: 'guest-google@example.com',
      email_verified: true,
      iss: 'https://accounts.google.com',
      aud: 'test-client.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
      name: 'Google Attacker',
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(validProfile), { status: 200 })
    );
    onTestFinished(() => fetchSpy.mockRestore());

    const googleRes = await app.inject({
      method: 'POST',
      url: '/api/patient/auth/google',
      payload: { credential: 'valid-google-token' },
    });
    expect(googleRes.statusCode).toBe(202);
    expect(JSON.parse(googleRes.body).pending).toBe(true);

    // Client must NOT have googleId attached or approvalStatus changed
    const [guestAfter] = db.select().from(clientsTable).where(eq(clientsTable.id, guest.id)).all();
    expect(guestAfter.googleId).toBeNull();
    expect(guestAfter.approvalStatus).toBe('none');

    // Request recorded in account_requests
    const reqs = db.select().from(accountRequestsTable).where(eq(accountRequestsTable.clientId, guest.id)).all();
    expect(reqs.length).toBe(1);
    expect(reqs[0].email).toBe('guest-google@example.com');
  });

  it('links Google sign-in to an approved email-matched client, clears password/reset tokens, and returns 403 for pending/rejected without creating requests', async () => {
    const prevClientId = env.GOOGLE_CLIENT_ID;
    (env as any).GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
    onTestFinished(() => { (env as any).GOOGLE_CLIENT_ID = prevClientId; });

    const [approvedClient] = db.insert(clientsTable).values({
      publicId: 'C-0402',
      displayName: 'Approved Email Client',
      phoneE164: '+251911440100',
      email: 'approved-google@example.com',
      passwordHash: await hashPassword('OldPassword123!'),
      resetToken: 'stale-reset-token-12345',
      resetTokenExpiresAt: new Date(Date.now() + 600_000),
      approvalStatus: 'approved',
      isVerified: true,
      googleId: null,
    }).returning().all();

    const [pendingClient] = db.insert(clientsTable).values({
      publicId: 'C-0403',
      displayName: 'Pending Email Client',
      phoneE164: '+251911440101',
      email: 'pending-google@example.com',
      approvalStatus: 'pending',
      isVerified: false,
      googleId: null,
    }).returning().all();

    const [rejectedClient] = db.insert(clientsTable).values({
      publicId: 'C-0404',
      displayName: 'Rejected Email Client',
      phoneE164: '+251911440102',
      email: 'rejected-google@example.com',
      approvalStatus: 'rejected',
      isVerified: false,
      googleId: null,
    }).returning().all();

    const makeProfile = (sub: string, email: string) => ({
      sub,
      email,
      email_verified: true,
      iss: 'https://accounts.google.com',
      aud: 'test-client.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
      name: 'Google User',
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    onTestFinished(() => fetchSpy.mockRestore());

    // 1. Approved client without googleId gets linked, password/reset cleared, and logged in
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(makeProfile('approved-google-sub-1', 'approved-google@example.com')), { status: 200 })
    );
    const approvedRes = await app.inject({
      method: 'POST',
      url: '/api/patient/auth/google',
      payload: { credential: 'valid-approved-google-token' },
    });
    expect(approvedRes.statusCode).toBe(200);
    const approvedBody = JSON.parse(approvedRes.body);
    expect(approvedBody.success).toBe(true);
    expect(approvedBody.client.id).toBe(approvedClient.id);
    expect(approvedRes.headers['set-cookie']).toContain('patient_session');

    const [linkedAfter] = db.select().from(clientsTable).where(eq(clientsTable.id, approvedClient.id)).all();
    expect(linkedAfter.googleId).toBe('approved-google-sub-1');
    expect(linkedAfter.passwordHash).toBeNull();
    expect(linkedAfter.resetToken).toBeNull();
    expect(linkedAfter.resetTokenExpiresAt).toBeNull();

    // Old password login must fail now that passwordHash was cleared
    const oldLoginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'approved-google@example.com', password: 'OldPassword123!' },
    });
    expect(oldLoginRes.statusCode).toBe(401);

    // 2. Pending client returns 403 pending body and records no request
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(makeProfile('pending-google-sub-2', 'pending-google@example.com')), { status: 200 })
    );
    const pendingRes = await app.inject({
      method: 'POST',
      url: '/api/patient/auth/google',
      payload: { credential: 'valid-pending-google-token' },
    });
    expect(pendingRes.statusCode).toBe(403);
    expect(JSON.parse(pendingRes.body).pending).toBe(true);
    expect(db.select().from(accountRequestsTable).where(eq(accountRequestsTable.clientId, pendingClient.id)).all().length).toBe(0);

    // 3. Rejected client returns 403 rejected body and records no request
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(makeProfile('rejected-google-sub-3', 'rejected-google@example.com')), { status: 200 })
    );
    const rejectedRes = await app.inject({
      method: 'POST',
      url: '/api/patient/auth/google',
      payload: { credential: 'valid-rejected-google-token' },
    });
    expect(rejectedRes.statusCode).toBe(403);
    expect(JSON.parse(rejectedRes.body).rejected).toBe(true);
    expect(db.select().from(accountRequestsTable).where(eq(accountRequestsTable.clientId, rejectedClient.id)).all().length).toBe(0);
  });

  it('allows an approved client with no passwordHash or googleId to recover via forgot-password', async () => {
    const [stuckClient] = db.insert(clientsTable).values({
      publicId: 'C-0501',
      displayName: 'Stuck Approved Client',
      phoneE164: '+251911550011',
      email: 'stuck-approved@example.com',
      passwordHash: null,
      googleId: null,
      approvalStatus: 'approved',
      isVerified: true,
    }).returning().all();

    const forgotRes = await app.inject({
      method: 'POST',
      url: '/api/patient/forgot-password',
      payload: { email: 'stuck-approved@example.com' },
    });
    expect(forgotRes.statusCode).toBe(200);

    const [withToken] = db.select().from(clientsTable).where(eq(clientsTable.id, stuckClient.id)).all();
    expect(withToken.resetToken).toBeTruthy();

    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/patient/reset-password',
      payload: { token: withToken.resetToken, newPassword: 'RecoveredPassword123!' },
    });
    expect(resetRes.statusCode).toBe(200);

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'stuck-approved@example.com', password: 'RecoveredPassword123!' },
    });
    expect(loginRes.statusCode).toBe(200);
  });

  it('keeps the account request row and returns 502 when sendEmail fails on approval, allowing retry', async () => {
    const [client] = db.insert(clientsTable).values({
      publicId: 'C-0601',
      displayName: 'Retry Email Client',
      phoneE164: '+251911660011',
      email: 'retry-stored@example.com',
      approvalStatus: 'none',
      isVerified: false,
    }).returning().all();

    const [reqRow] = db.insert(accountRequestsTable).values({
      clientId: client.id,
      email: 'typed@example.com',
    }).returning().all();

    const adminCookies = await loginTestAdmin(app);
    const sendEmailSpy = vi.spyOn(emailService, 'sendEmail');
    onTestFinished(() => sendEmailSpy.mockRestore());

    sendEmailSpy.mockResolvedValueOnce(false);
    const failRes = await app.inject({
      method: 'POST',
      url: `/api/admin/account-requests/${reqRow.id}/approve`,
      cookies: adminCookies,
    });
    expect(failRes.statusCode).toBe(502);
    const failBody = JSON.parse(failRes.body);
    expect(failBody.error).toMatch(/retry/i);

    // Request row must still exist so she can retry
    expect(db.select().from(accountRequestsTable).where(eq(accountRequestsTable.id, reqRow.id)).all().length).toBe(1);
    const [unchangedClient] = db.select().from(clientsTable).where(eq(clientsTable.id, client.id)).all();
    expect(unchangedClient.approvalStatus).toBe('none');

    // Retry succeeds when email delivery succeeds
    sendEmailSpy.mockResolvedValueOnce(true);
    const retryRes = await app.inject({
      method: 'POST',
      url: `/api/admin/account-requests/${reqRow.id}/approve`,
      cookies: adminCookies,
    });
    expect(retryRes.statusCode).toBe(200);
    expect(db.select().from(accountRequestsTable).where(eq(accountRequestsTable.id, reqRow.id)).all().length).toBe(0);
    const [approvedAfterRetry] = db.select().from(clientsTable).where(eq(clientsTable.id, client.id)).all();
    expect(approvedAfterRetry.approvalStatus).toBe('approved');
  });

  it('hashes the password during signup even when matching an existing client', async () => {
    db.insert(clientsTable).values({
      publicId: 'C-0701',
      displayName: 'Existing Client',
      phoneE164: '+251911770011',
      email: 'timing-match@example.com',
      approvalStatus: 'none',
      isVerified: false,
    }).run();

    const hashSpy = vi.spyOn(authService, 'hashPassword');
    onTestFinished(() => hashSpy.mockRestore());

    const res = await app.inject({
      method: 'POST',
      url: '/api/patient/signup',
      payload: {
        displayName: 'Requester',
        email: 'timing-match@example.com',
        phone: '0911770011',
        password: 'SomePassword123!',
      },
    });
    expect(res.statusCode).toBe(200);
    expect(hashSpy).toHaveBeenCalledTimes(1);
  });

  it('stores only the session id in the signed cookie, checks expiry server-side, and rejects old JSON cookies (T02)', async () => {
    const pwdHash = await hashPassword('SessionPass123!');
    const [client] = db.insert(clientsTable).values({
      publicId: 'C-0801',
      displayName: 'Session Cookie Client',
      phoneE164: '+251911880101',
      email: 'session-cookie@example.com',
      passwordHash: pwdHash,
      approvalStatus: 'approved',
      isVerified: true,
    }).returning().all();

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'session-cookie@example.com', password: 'SessionPass123!' },
    });
    expect(loginRes.statusCode).toBe(200);

    const cookieValue = loginRes.cookies.find((c: any) => c.name === 'patient_session')?.value;
    expect(cookieValue).toBeTruthy();

    const unsigned = app.unsignCookie(cookieValue!);
    expect(unsigned.valid).toBe(true);
    expect(unsigned.value).toMatch(/^[0-9a-f-]{36}$/i);

    const sessionRows = db.select().from(patientSessionsTable).where(eq(patientSessionsTable.clientId, client.id)).all();
    expect(sessionRows.length).toBe(1);
    expect(sessionRows[0].id).toBe(unsigned.value);

    // Valid server-side session works
    const dashOk = await app.inject({
      method: 'GET',
      url: '/api/patient/dashboard',
      cookies: { patient_session: cookieValue! },
    });
    expect(dashOk.statusCode).toBe(200);

    // Old-style JSON cookie payload (even when validly signed) is rejected
    const oldStyleCookie = app.signCookie(JSON.stringify({ clientId: client.id, email: client.email }));
    const oldDashRes = await app.inject({
      method: 'GET',
      url: '/api/patient/dashboard',
      cookies: { patient_session: oldStyleCookie },
    });
    expect(oldDashRes.statusCode).toBe(401);

    const oldMeRes = await app.inject({
      method: 'GET',
      url: '/api/patient/me',
      cookies: { patient_session: oldStyleCookie },
    });
    expect(oldMeRes.statusCode).toBe(200);
    expect(JSON.parse(oldMeRes.body).authenticated).toBe(false);

    const oldBookRes = await app.inject({
      method: 'POST',
      url: '/api/patient/sessions/book',
      cookies: { patient_session: oldStyleCookie },
      payload: { startUtc: getNextWorkingSlotUtc(6).toISOString(), durationMin: 60 },
    });
    expect(oldBookRes.statusCode).toBe(401);

    // Server-side expiry invalidates the session even with a valid cookie
    db.update(patientSessionsTable)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(patientSessionsTable.id, sessionRows[0].id))
      .run();

    const expiredDashRes = await app.inject({
      method: 'GET',
      url: '/api/patient/dashboard',
      cookies: { patient_session: cookieValue! },
    });
    expect(expiredDashRes.statusCode).toBe(401);

    const expiredMeRes = await app.inject({
      method: 'GET',
      url: '/api/patient/me',
      cookies: { patient_session: cookieValue! },
    });
    expect(JSON.parse(expiredMeRes.body).authenticated).toBe(false);
  });

  it('revokes the logged-out session without invalidating other sessions (T02)', async () => {
    const pwdHash = await hashPassword('LogoutPass123!');
    const [client] = db.insert(clientsTable).values({
      publicId: 'C-0802',
      displayName: 'Multi Session Client',
      phoneE164: '+251911880102',
      email: 'multi-session@example.com',
      passwordHash: pwdHash,
      approvalStatus: 'approved',
      isVerified: true,
    }).returning().all();

    const login1 = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'multi-session@example.com', password: 'LogoutPass123!' },
    });
    const login2 = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'multi-session@example.com', password: 'LogoutPass123!' },
    });

    const cookie1 = login1.cookies.find((c: any) => c.name === 'patient_session')!.value;
    const cookie2 = login2.cookies.find((c: any) => c.name === 'patient_session')!.value;

    expect(db.select().from(patientSessionsTable).where(eq(patientSessionsTable.clientId, client.id)).all().length).toBe(2);

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/patient/logout',
      cookies: { patient_session: cookie1 },
    });
    expect(logoutRes.statusCode).toBe(200);

    // Replaying logged-out cookie1 fails
    const dash1After = await app.inject({
      method: 'GET',
      url: '/api/patient/dashboard',
      cookies: { patient_session: cookie1 },
    });
    expect(dash1After.statusCode).toBe(401);

    // Other session cookie2 stays valid
    const dash2After = await app.inject({
      method: 'GET',
      url: '/api/patient/dashboard',
      cookies: { patient_session: cookie2 },
    });
    expect(dash2After.statusCode).toBe(200);
  });

  it('returns 401 on /api/patient/dashboard after reject, password reset, and client delete (I-06, T02)', async () => {
    const adminCookies = await loginTestAdmin(app);
    const pwdHash = await hashPassword('RevokeTest123!');

    // 1. Reject revokes active session
    const [rejectClient] = db.insert(clientsTable).values({
      publicId: 'C-0803',
      displayName: 'Reject Target',
      phoneE164: '+251911880103',
      email: 'reject-target@example.com',
      passwordHash: pwdHash,
      approvalStatus: 'approved',
      isVerified: true,
    }).returning().all();

    const rejectLogin = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'reject-target@example.com', password: 'RevokeTest123!' },
    });
    const rejectCookie = rejectLogin.cookies.find((c: any) => c.name === 'patient_session')!.value;
    expect((await app.inject({ method: 'GET', url: '/api/patient/dashboard', cookies: { patient_session: rejectCookie } })).statusCode).toBe(200);

    const rejectRes = await app.inject({
      method: 'POST',
      url: `/api/admin/patients/${rejectClient.id}/reject`,
      cookies: adminCookies,
    });
    expect(rejectRes.statusCode).toBe(200);
    expect(db.select().from(patientSessionsTable).where(eq(patientSessionsTable.clientId, rejectClient.id)).all().length).toBe(0);

    expect((await app.inject({ method: 'GET', url: '/api/patient/dashboard', cookies: { patient_session: rejectCookie } })).statusCode).toBe(401);
    expect(JSON.parse((await app.inject({ method: 'GET', url: '/api/patient/me', cookies: { patient_session: rejectCookie } })).body).authenticated).toBe(false);
    expect((await app.inject({
      method: 'POST',
      url: '/api/patient/sessions/book',
      cookies: { patient_session: rejectCookie },
      payload: { startUtc: getNextWorkingSlotUtc(6).toISOString(), durationMin: 60 },
    })).statusCode).toBe(401);

    // 2. Password reset revokes active session
    const [resetClient] = db.insert(clientsTable).values({
      publicId: 'C-0804',
      displayName: 'Reset Target',
      phoneE164: '+251911880104',
      email: 'reset-target@example.com',
      passwordHash: pwdHash,
      approvalStatus: 'approved',
      isVerified: true,
    }).returning().all();

    const resetLogin = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'reset-target@example.com', password: 'RevokeTest123!' },
    });
    const resetCookie = resetLogin.cookies.find((c: any) => c.name === 'patient_session')!.value;
    expect((await app.inject({ method: 'GET', url: '/api/patient/dashboard', cookies: { patient_session: resetCookie } })).statusCode).toBe(200);

    await app.inject({
      method: 'POST',
      url: '/api/patient/forgot-password',
      payload: { email: 'reset-target@example.com' },
    });
    const [withResetToken] = db.select().from(clientsTable).where(eq(clientsTable.id, resetClient.id)).all();
    expect(withResetToken.resetToken).toBeTruthy();

    const doResetRes = await app.inject({
      method: 'POST',
      url: '/api/patient/reset-password',
      payload: { token: withResetToken.resetToken, newPassword: 'BrandNewPassword789!' },
    });
    expect(doResetRes.statusCode).toBe(200);
    expect(db.select().from(patientSessionsTable).where(eq(patientSessionsTable.clientId, resetClient.id)).all().length).toBe(0);

    expect((await app.inject({ method: 'GET', url: '/api/patient/dashboard', cookies: { patient_session: resetCookie } })).statusCode).toBe(401);

    // New login works after password reset
    const relogin = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'reset-target@example.com', password: 'BrandNewPassword789!' },
    });
    expect(relogin.statusCode).toBe(200);
    const reloginCookie = relogin.cookies.find((c: any) => c.name === 'patient_session')!.value;
    expect((await app.inject({ method: 'GET', url: '/api/patient/dashboard', cookies: { patient_session: reloginCookie } })).statusCode).toBe(200);

    // 3. Client delete revokes active session
    const [deleteClient] = db.insert(clientsTable).values({
      publicId: 'C-0805',
      displayName: 'Delete Target',
      phoneE164: '+251911880105',
      email: 'delete-target@example.com',
      passwordHash: pwdHash,
      approvalStatus: 'approved',
      isVerified: true,
    }).returning().all();

    const deleteLogin = await app.inject({
      method: 'POST',
      url: '/api/patient/login',
      payload: { email: 'delete-target@example.com', password: 'RevokeTest123!' },
    });
    const deleteCookie = deleteLogin.cookies.find((c: any) => c.name === 'patient_session')!.value;
    expect((await app.inject({ method: 'GET', url: '/api/patient/dashboard', cookies: { patient_session: deleteCookie } })).statusCode).toBe(200);

    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/api/admin/clients/${deleteClient.id}`,
      cookies: adminCookies,
    });
    expect(deleteRes.statusCode).toBe(200);
    expect(db.select().from(patientSessionsTable).where(eq(patientSessionsTable.clientId, deleteClient.id)).all().length).toBe(0);

    expect((await app.inject({ method: 'GET', url: '/api/patient/dashboard', cookies: { patient_session: deleteCookie } })).statusCode).toBe(401);
    expect(JSON.parse((await app.inject({ method: 'GET', url: '/api/patient/me', cookies: { patient_session: deleteCookie } })).body).authenticated).toBe(false);
    expect((await app.inject({
      method: 'POST',
      url: '/api/patient/sessions/book',
      cookies: { patient_session: deleteCookie },
      payload: { startUtc: getNextWorkingSlotUtc(6).toISOString(), durationMin: 60 },
    })).statusCode).toBe(401);
  });
});
