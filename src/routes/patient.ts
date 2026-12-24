import { FastifyInstance } from 'fastify';
import { sendAppointmentConfirmation } from '../services/appointmentEmail.service';
import { z } from 'zod';
import { db } from '../db';
import { accountRequestsTable, clientsTable, sessionsTable } from '../db/schema';
import { eq, and, gte, inArray, isNull, gt, sql } from 'drizzle-orm';
import { hashPassword, verifyPassword, generateResetToken, shouldUseSecureCookie } from '../services/auth.service';
import { sendPatientPasswordResetEmail } from '../services/email.service';
import { getSettings } from '../services/settings.service';
import { interpolateSiteTokens } from '../utils/siteTokens';
import { assertSlotBookable, SlotValidationError } from '../services/slot.service';
import { computeSchedulingFeeCents } from '../services/hold.service';
import { sanitizeText, sanitizeEmail, normalizeEthiopianPhone } from '../utils/sanitize';
import { getNextClientPublicId } from '../utils/clientSanitize';
import { createRateLimitHook } from '../utils/rateLimit';
import { env } from '../env';
import crypto from 'crypto';

export function getPatientFromSession(req: any): { clientId: number; email: string } | null {
  const cookie = req.cookies?.patient_session;
  if (!cookie) return null;
  const unsigned = req.unsignCookie(cookie);
  if (!unsigned.valid || !unsigned.value) return null;
  try {
    return JSON.parse(unsigned.value);
  } catch {
    return null;
  }
}

async function verifyGoogleCredential(credential: string) {
  // Without a configured client ID we cannot tell our tokens from tokens issued to other sites.
  if (!env.GOOGLE_CLIENT_ID) {
    throw new Error('Google sign-in is not configured.');
  }
  let res: Response;
  try {
    res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
      { signal: AbortSignal.timeout(8000) }
    );
  } catch {
    throw new Error('Could not reach Google authentication service.');
  }

  if (!res.ok) {
    throw new Error('Invalid or expired Google credential.');
  }

  const data: any = await res.json().catch(() => null);
  if (!data || !data.sub || !data.email) {
    throw new Error('Google credential is missing required identity fields.');
  }

  const emailVerified = data.email_verified === true || data.email_verified === 'true';
  if (!emailVerified) {
    throw new Error('Google account email is not verified.');
  }

  if (data.aud !== env.GOOGLE_CLIENT_ID) {
    throw new Error('Google credential audience mismatch.');
  }

  if (
    data.iss &&
    data.iss !== 'https://accounts.google.com' &&
    data.iss !== 'accounts.google.com'
  ) {
    throw new Error('Invalid Google credential issuer.');
  }

  if (data.exp && Number(data.exp) * 1000 <= Date.now()) {
    throw new Error('Google credential has expired.');
  }

  return {
    googleId: String(data.sub),
    email: String(data.email),
    name: String(data.name || data.given_name || 'Patient'),
  };
}

export async function patientRoutes(app: FastifyInstance) {
  const authRateLimit = createRateLimitHook({ max: 15, windowMs: 15 * 60 * 1000, keyPrefix: 'patient-auth' });
  const bookRateLimit = createRateLimitHook({ max: 15, windowMs: 15 * 60 * 1000, keyPrefix: 'patient-book' });

  // 1. Patient Registration / Signup (Hidden from landing page, direct link only)
  app.post('/api/patient/signup', { preHandler: authRateLimit }, async (req, reply) => {
    const schema = z.object({
      displayName: z.string().min(2, 'Name must be at least 2 characters').max(100),
      email: z.string().email('Valid email is required'),
      phone: z.string().min(8, 'Phone number is required'),
      password: z.string().min(8, 'Password must be at least 8 characters'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    }

    const cleanName = sanitizeText(parsed.data.displayName);
    const cleanEmail = sanitizeEmail(parsed.data.email);
    if (!cleanEmail) {
      return reply.status(400).send({ error: 'Valid email is required' });
    }
    let normalizedPhone: string;
    try {
      normalizedPhone = normalizeEthiopianPhone(parsed.data.phone);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'Invalid Ethiopian phone format (+251...)' });
    }

    const settings = await getSettings();
    const practitionerLabel = (settings.practitionerName || '').trim() || 'the practice';
    const customSignupNotice = interpolateSiteTokens(settings.siteContent?.portalSignupNotice, {
      practice: settings.practiceName,
      practitioner: settings.practitionerName,
    }).trim();

    const genericSuccess = {
      success: true,
      pending: true,
      message: customSignupNotice || `Your registration has been submitted. Portal accounts require approval by ${practitionerLabel}. You will receive an email once your account is activated.`,
    };

    // Hash before checking for matches so matched and new signups take similar time.
    const pwdHash = await hashPassword(parsed.data.password);

    const existingByPhone = db.select().from(clientsTable).where(
      and(eq(clientsTable.phoneE164, normalizedPhone), isNull(clientsTable.deletedAt))
    ).all()[0];

    const existingByEmail = db.select().from(clientsTable).where(
      and(sql`lower(${clientsTable.email}) = ${cleanEmail}`, isNull(clientsTable.deletedAt))
    ).all()[0];

    const matchedClients: Array<typeof clientsTable.$inferSelect> = [];
    if (existingByPhone) matchedClients.push(existingByPhone);
    if (existingByEmail && existingByEmail.id !== existingByPhone?.id) {
      matchedClients.push(existingByEmail);
    }

    if (matchedClients.length > 0) {
      db.transaction((tx) => {
        for (const matched of matchedClients) {
          tx.insert(accountRequestsTable).values({
            clientId: matched.id,
            email: cleanEmail,
          }).run();
        }
      });
      return genericSuccess;
    }

    const token = crypto.randomBytes(16).toString('hex');

    db.transaction((tx) => {
      const publicId = getNextClientPublicId(tx);
      tx.insert(clientsTable).values({
        publicId,
        displayName: cleanName,
        phoneE164: normalizedPhone,
        email: cleanEmail,
        passwordHash: pwdHash,
        approvalStatus: 'pending',
        isVerified: false,
        bookingToken: token,
      }).run();
    });

    return genericSuccess;
  });

  // 2. Patient Login
  app.post('/api/patient/login', { preHandler: authRateLimit }, async (req, reply) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid login parameters' });
    }

    const cleanEmail = sanitizeEmail(parsed.data.email);
    if (!cleanEmail) {
      return reply.status(401).send({ error: 'Invalid email or password.' });
    }
    const matchingClients = db.select().from(clientsTable).where(
      and(sql`lower(${clientsTable.email}) = ${cleanEmail}`, isNull(clientsTable.deletedAt))
    ).all();
    const client = matchingClients.find(c => Boolean(c.passwordHash)) || matchingClients[0];

    if (!client || !client.passwordHash) {
      return reply.status(401).send({ error: 'Invalid email or password.' });
    }

    const isValid = await verifyPassword(parsed.data.password, client.passwordHash);
    if (!isValid) {
      return reply.status(401).send({ error: 'Invalid email or password.' });
    }

    if (client.approvalStatus === 'pending') {
      const settings = await getSettings();
      const practitionerLabel = (settings.practitionerName || '').trim() || 'the practice';
      const customPending = interpolateSiteTokens(settings.siteContent?.portalPendingNotice, {
        practice: settings.practiceName,
        practitioner: settings.practitionerName,
      }).trim();
      return reply.status(403).send({
        error: customPending || `Your account is currently pending clinical approval by ${practitionerLabel}. You will receive an email notification as soon as your access is activated.`,
        pending: true,
      });
    }

    if (client.approvalStatus === 'rejected') {
      return reply.status(403).send({
        error: 'Your registration was not approved. For inquiries, please contact the practice directly.',
        rejected: true,
      });
    }

    if (client.approvalStatus !== 'approved') {
      return reply.status(401).send({ error: 'Invalid email or password.' });
    }

    const cookiePayload = JSON.stringify({ clientId: client.id, email: client.email });
    reply.setCookie('patient_session', cookiePayload, {
      path: '/',
      httpOnly: true,
      secure: shouldUseSecureCookie(req),
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60,
      signed: true,
    });

    return {
      success: true,
      client: {
        id: client.id,
        publicId: client.publicId,
        displayName: client.displayName,
        email: client.email,
        phoneE164: client.phoneE164,
        isVerified: client.isVerified,
        bookingToken: client.bookingToken,
      }
    };
  });

  // 3. Google OIDC Authentication (verified via Google tokeninfo, never unsigned fallback)
  app.post('/api/patient/auth/google', { preHandler: authRateLimit }, async (req, reply) => {
    const schema = z.object({
      credential: z.string().min(1, 'Google credential token is required'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Missing Google credential' });
    }

    let googleProfile;
    try {
      googleProfile = await verifyGoogleCredential(parsed.data.credential);
    } catch (err: any) {
      return reply.status(401).send({ error: err.message || 'Google verification failed' });
    }

    const { googleId, email, name } = googleProfile;
    const cleanEmail = sanitizeEmail(email);
    const settings = await getSettings();
    const practitionerLabel = (settings.practitionerName || '').trim() || 'the practice';
    const pendingGoogleBody = {
      success: true,
      pending: true,
      message: `Your Google sign-in registration was received. Portal accounts require approval by ${practitionerLabel} before login. You will receive an email upon activation.`,
    };

    let client = db.select().from(clientsTable).where(
      and(eq(clientsTable.googleId, googleId), isNull(clientsTable.deletedAt))
    ).all()[0];

    if (!client) {
      const emailMatches = cleanEmail
        ? db.select().from(clientsTable).where(
            and(sql`lower(${clientsTable.email}) = ${cleanEmail}`, isNull(clientsTable.deletedAt))
          ).all()
        : [];
      const emailMatch =
        emailMatches.find(c => c.approvalStatus === 'approved') ||
        emailMatches.find(c => c.approvalStatus === 'pending') ||
        emailMatches.find(c => c.approvalStatus === 'rejected') ||
        emailMatches[0];

      if (emailMatch) {
        if (emailMatch.approvalStatus === 'approved') {
          // Google-verified email owner supersedes any unverified password or pending reset token.
          const [linked] = db.update(clientsTable).set({
            googleId,
            passwordHash: null,
            resetToken: null,
            resetTokenExpiresAt: null,
          }).where(eq(clientsTable.id, emailMatch.id)).returning().all();
          client = linked;
        } else {
          client = emailMatch;
        }
      } else {
        const token = crypto.randomBytes(16).toString('hex');
        const placeholderPhone = `GOOGLE_${crypto.randomBytes(6).toString('hex')}`;

        db.transaction((tx) => {
          const publicId = getNextClientPublicId(tx);
          tx.insert(clientsTable).values({
            publicId,
            displayName: sanitizeText(name) || 'Patient',
            email: cleanEmail,
            phoneE164: placeholderPhone,
            googleId,
            approvalStatus: 'pending',
            isVerified: false,
            bookingToken: token,
          }).run();
        });

        return reply.status(202).send(pendingGoogleBody);
      }
    }

    if (client.approvalStatus === 'none') {
      db.insert(accountRequestsTable).values({
        clientId: client.id,
        email: cleanEmail || client.email || email.trim().toLowerCase(),
      }).run();
      return reply.status(202).send(pendingGoogleBody);
    }

    if (client.approvalStatus === 'pending') {
      return reply.status(403).send({
        error: `Your account is pending approval by ${practitionerLabel}. You will receive an email once access is granted.`,
        pending: true,
      });
    }

    if (client.approvalStatus === 'rejected') {
      return reply.status(403).send({
        error: `Your account registration was not approved. Please contact ${practitionerLabel} directly.`,
        rejected: true,
      });
    }

    if (client.approvalStatus !== 'approved') {
      return reply.status(403).send({ error: 'Account access is not active.' });
    }

    const cookiePayload = JSON.stringify({ clientId: client.id, email: client.email });
    reply.setCookie('patient_session', cookiePayload, {
      path: '/',
      httpOnly: true,
      secure: shouldUseSecureCookie(req),
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60,
      signed: true,
    });

    return {
      success: true,
      client: {
        id: client.id,
        publicId: client.publicId,
        displayName: client.displayName,
        email: client.email,
        phoneE164: client.phoneE164,
        isVerified: client.isVerified,
        bookingToken: client.bookingToken,
      }
    };
  });

  // 4. Request Password Reset Link
  app.post('/api/patient/forgot-password', { preHandler: authRateLimit }, async (req, reply) => {
    const schema = z.object({ email: z.string().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Valid email is required' });

    const cleanEmail = sanitizeEmail(parsed.data.email);
    if (!cleanEmail) {
      return reply.status(400).send({ error: 'Valid email is required' });
    }
    const matchingApproved = db.select().from(clientsTable).where(
      and(
        sql`lower(${clientsTable.email}) = ${cleanEmail}`,
        eq(clientsTable.approvalStatus, 'approved'),
        isNull(clientsTable.deletedAt)
      )
    ).all();
    const client = matchingApproved.find(c => Boolean(c.passwordHash || c.googleId)) || matchingApproved[0];

    if (client) {
      const resetToken = generateResetToken();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      db.update(clientsTable).set({
        resetToken,
        resetTokenExpiresAt: expiresAt,
      }).where(eq(clientsTable.id, client.id)).run();

      const baseUrl = env.BASE_URL.replace(/\/$/, '');
      const resetUrl = `${baseUrl}/patient/reset?token=${resetToken}`;
      await sendPatientPasswordResetEmail(client.email || cleanEmail, client.displayName || 'Patient', resetUrl);
    }

    return {
      success: true,
      message: 'If an account exists with that email, a password reset link has been dispatched. The link is valid for 30 minutes.',
    };
  });

  // 5. Confirm Password Reset
  app.post('/api/patient/reset-password', { preHandler: authRateLimit }, async (req, reply) => {
    const schema = z.object({
      token: z.string().min(10, 'Reset token is required'),
      newPassword: z.string().min(8, 'New password must be at least 8 characters'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const { token, newPassword } = parsed.data;
    const now = new Date();

    const client = db.select().from(clientsTable).where(
      and(
        eq(clientsTable.resetToken, token),
        gt(clientsTable.resetTokenExpiresAt, now),
        eq(clientsTable.approvalStatus, 'approved'),
        isNull(clientsTable.deletedAt)
      )
    ).all()[0];

    if (!client) {
      return reply.status(400).send({ error: 'Password reset link is invalid or has expired. Please request a new link.' });
    }

    const newHash = await hashPassword(newPassword);

    db.update(clientsTable).set({
      passwordHash: newHash,
      resetToken: null,
      resetTokenExpiresAt: null,
    }).where(eq(clientsTable.id, client.id)).run();

    return {
      success: true,
      message: 'Your password has been successfully reset. You may now log in with your new password.',
    };
  });

  // 6. Current Session Check
  app.get('/api/patient/me', async (req, reply) => {
    const session = getPatientFromSession(req);
    if (!session) {
      return reply.send({ authenticated: false });
    }

    const client = db.select().from(clientsTable).where(
      and(eq(clientsTable.id, session.clientId), isNull(clientsTable.deletedAt))
    ).all()[0];

    if (!client || client.approvalStatus !== 'approved') {
      return reply.send({ authenticated: false });
    }

    return {
      authenticated: true,
      client: {
        id: client.id,
        publicId: client.publicId,
        displayName: client.displayName,
        email: client.email,
        phoneE164: client.phoneE164,
        isVerified: client.isVerified,
        approvalStatus: client.approvalStatus,
        bookingToken: client.bookingToken,
      }
    };
  });

  // 7. Logout
  app.post('/api/patient/logout', async (req, reply) => {
    reply.clearCookie('patient_session', { path: '/' });
    return { success: true };
  });

  // 8. Authenticated Patient Dashboard Data
  app.get('/api/patient/dashboard', async (req, reply) => {
    const session = getPatientFromSession(req);
    if (!session) {
      return reply.status(401).send({ error: 'Authentication required. Please log in.' });
    }

    const client = db.select().from(clientsTable).where(
      and(eq(clientsTable.id, session.clientId), isNull(clientsTable.deletedAt))
    ).all()[0];

    if (!client || client.approvalStatus !== 'approved') {
      return reply.status(401).send({ error: 'Patient account not found.' });
    }

    const settings = await getSettings();
    const now = new Date();

    const upcoming = db.select().from(sessionsTable).where(
      and(
        eq(sessionsTable.clientId, client.id),
        gte(sessionsTable.startUtc, now),
        inArray(sessionsTable.status, ['confirmed', 'held', 'needs_review', 'awaiting_payment'])
      )
    ).all().sort((a, b) => new Date(a.startUtc).getTime() - new Date(b.startUtc).getTime());

    const history = db.select().from(sessionsTable).where(
      and(
        eq(sessionsTable.clientId, client.id),
        inArray(sessionsTable.status, ['attended', 'no_show', 'cancelled'])
      )
    ).all().sort((a, b) => new Date(b.startUtc).getTime() - new Date(a.startUtc).getTime()).slice(0, 10);

    const leadTimeDays = settings.rescheduleLeadTimeDays ?? 7;
    const windowWeeks = settings.rescheduleWindowWeeks ?? 4;
    const allowCancel = settings.allowClientCancellation ?? false;

    const evaluatedUpcoming = upcoming.map(s => {
      const start = new Date(s.startUtc);
      const diffMs = start.getTime() - now.getTime();
      const diffDays = diffMs / (1000 * 60 * 60 * 24);

      const canReschedule = diffDays >= leadTimeDays;
      const canCancel = allowCancel && canReschedule;

      return {
        id: s.id,
        startUtc: s.startUtc,
        durationMin: s.durationMin,
        status: s.status,
        feeDueCents: s.feeDueCents,
        feeWaived: s.feeWaived,
        daysUntilSession: Math.max(0, Math.floor(diffDays)),
        canReschedule,
        canCancel,
        lockReason: !canReschedule ? `Locked within ${leadTimeDays} days of appointment` : null,
      };
    });

    return {
      client: {
        id: client.id,
        publicId: client.publicId,
        displayName: client.displayName,
        phoneE164: client.phoneE164,
        email: client.email,
        isVerified: client.isVerified,
        approvalStatus: client.approvalStatus,
        bookingToken: client.bookingToken,
      },
      policy: {
        rescheduleLeadTimeDays: leadTimeDays,
        rescheduleWindowWeeks: windowWeeks,
        allowClientCancellation: allowCancel,
        cancellationPolicyText: settings.cancellationPolicyText,
      },
      practice: {
        practiceName: settings.practiceName,
        practitionerName: settings.practitionerName,
        locationText: settings.locationText,
        bio: settings.bio,
        siteContent: settings.siteContent,
      },
      upcomingSessions: evaluatedUpcoming,
      pastSessions: history.map(s => ({
        id: s.id,
        startUtc: s.startUtc,
        durationMin: s.durationMin,
        status: s.status,
      })),
    };
  });

  // 9. Instant 1-Click Additional Session Booking for Approved Patient (transactional & race-safe)
  app.post('/api/patient/sessions/book', { preHandler: bookRateLimit }, async (req, reply) => {
    const sessionAuth = getPatientFromSession(req);
    if (!sessionAuth) {
      return reply.status(401).send({ error: 'Please log in to book a session.' });
    }

    const client = db.select().from(clientsTable).where(
      and(eq(clientsTable.id, sessionAuth.clientId), isNull(clientsTable.deletedAt))
    ).all()[0];

    if (!client || client.approvalStatus !== 'approved' || !client.isVerified) {
      return reply.status(403).send({ error: 'Only approved verified patient accounts can book sessions directly.' });
    }

    const schema = z.object({
      startUtc: z.string().min(1),
      durationMin: z.number().int().min(30).max(180).default(60),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid booking parameters' });

    const settings = await getSettings();
    const offeredDurations = settings.durationsOffered?.length ? settings.durationsOffered : [60];
    if (!offeredDurations.includes(parsed.data.durationMin)) {
      return reply.status(400).send({ error: `Unsupported session duration (${parsed.data.durationMin} min).` });
    }

    const startDate = new Date(parsed.data.startUtc);
    if (isNaN(startDate.getTime()) || startDate.getTime() <= Date.now()) {
      return reply.status(400).send({ error: 'Please choose a valid future slot.' });
    }

    const feeDue = computeSchedulingFeeCents(
      settings.hourlyRateEtb,
      parsed.data.durationMin,
      settings.schedulingFeePercent
    );

    try {
      const newSession = db.transaction((tx) => {
        assertSlotBookable(tx, startDate, parsed.data.durationMin, { settings });

        const [inserted] = tx.insert(sessionsTable).values({
          clientId: client.id,
          startUtc: startDate,
          durationMin: parsed.data.durationMin,
          status: 'confirmed',
          source: client.isVerified ? 'manual' : 'public',
          feeDueCents: feeDue,
          feeWaived: client.isVerified,
          originalStartUtc: startDate,
        }).returning().all();

        return inserted;
      });

      sendAppointmentConfirmation(newSession.id).catch(() => {});

      return {
        success: true,
        message: 'Your appointment has been confirmed!',
        session: newSession,
      };
    } catch (err: any) {
      if (err instanceof SlotValidationError) {
        return reply.status(400).send({ error: 'Selected slot is no longer available. Please select another slot.' });
      }
      return reply.status(400).send({ error: err.message || 'Unable to book session.' });
    }
  });
}
