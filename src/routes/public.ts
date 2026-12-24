import { FastifyInstance } from 'fastify';
import { env } from '../env';
import { z } from 'zod';
import { db } from '../db';
import { sessionsTable, clientsTable, paymentsTable, postsTable, materialsTable, sessionChangesTable } from '../db/schema';
import { eq, and, desc, sql, gte, isNull, inArray } from 'drizzle-orm';
import { getSettings } from '../services/settings.service';
import { createHold, computeSchedulingFeeCents } from '../services/hold.service';
import { verifyReceipt } from '../services/verifier.service';
import { assertSlotBookable, getAvailableSlots, SlotValidationError } from '../services/slot.service';
import { assertValidSessionTransition } from '../services/sessionState.service';
import {
  PaymentProviderSchema,
  checkGlobalReferenceDuplicate,
  validateVerifiedReceiver,
  validateVerifiedReceiptDate,
  applyVerifiedPaymentToSession,
} from '../services/payment.service';
import { sendPushNotification } from '../services/notification.service';
import { sendAppointmentConfirmation, sendRescheduleConfirmation } from '../services/appointmentEmail.service';
import { sanitizeText, sanitizeEmail, normalizeEthiopianPhone } from '../utils/sanitize';
import { saveReceiptScreenshot } from '../utils/upload';
import { createRateLimitHook } from '../utils/rateLimit';
import crypto from 'crypto';

function formatUnverifiedBookingError(verifyRes: any): string {
  if (verifyRes?.code === 'GEO_BLOCKED') {
    return 'Telebirr automatic lookup is blocked from the server (Ethio Telecom geo-restriction). Please upload a clear Telebirr receipt screenshot for manual verification.';
  }
  if (verifyRes?.error) {
    return `${verifyRes.error} Please check your reference number or upload a clear receipt screenshot for manual verification.`;
  }
  return 'The payment reference could not be verified automatically by the banking system. Please upload a clear receipt screenshot for manual verification, or check your reference number.';
}

function safeCompareSecret(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function publicRoutes(app: FastifyInstance) {
  const slotsRateLimit = createRateLimitHook({ max: 60, windowMs: 60 * 1000, keyPrefix: 'pub-slots' });
  const bookingRateLimit = createRateLimitHook({ max: 15, windowMs: 5 * 60 * 1000, keyPrefix: 'pub-book' });

  // Public practice config for landing page & booking
  app.get('/api/public/config', async (req, reply) => {
    reply.header('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    reply.header('Pragma', 'no-cache');
    reply.header('Expires', '0');
    const settings = await getSettings();
    const durationsOffered = settings.durationsOffered?.length ? settings.durationsOffered : [60];
    const feesByDuration: Record<number, number> = {};
    for (const d of durationsOffered) {
      feesByDuration[d] = Math.round(
        computeSchedulingFeeCents(settings.hourlyRateEtb, d, settings.schedulingFeePercent) / 100
      );
    }
    const primaryDuration = durationsOffered[0];
    return {
      googleClientId: env.GOOGLE_CLIENT_ID || null,
      practiceName: settings.practiceName,
      iconUrl: settings.iconUrl,
      practitionerName: settings.practitionerName,
      practitionerCredentials: settings.practitionerCredentials,
      practitionerImageUrl: settings.practitionerImageUrl,
      quote: settings.quote,
      quoteAuthor: settings.quoteAuthor,
      bio: settings.bio,
      locationText: settings.locationText,
      contactPhone: settings.contactPhone,
      contactEmail: settings.contactEmail,
      googleMapsUrl: settings.googleMapsUrl,
      accentColor: settings.accentColor,
      shiftStart: settings.shiftStart,
      shiftEnd: settings.shiftEnd,
      workingHours: settings.workingHours,
      durationsOffered,
      hourlyRateEtb: settings.hourlyRateEtb,
      schedulingFeePercent: settings.schedulingFeePercent,
      feeEtb: feesByDuration[primaryDuration],
      feesByDuration,
      trainingPosters: settings.trainingPosters,
      paymentAccounts: (settings.paymentAccounts || []).filter(a => a.active),
      rescheduleLeadTimeDays: settings.rescheduleLeadTimeDays,
      rescheduleWindowWeeks: settings.rescheduleWindowWeeks,
      allowClientCancellation: settings.allowClientCancellation,
      cancellationPolicyText: settings.cancellationPolicyText,
      consentText: settings.consentText,
      consentVersion: settings.consentVersion,
      siteContent: settings.siteContent,
    };
  });

  // Get available slots
  app.get('/api/public/slots', { preHandler: slotsRateLimit }, async (req, reply) => {
    const querySchema = z.object({
      from: z.string(),
      to: z.string(),
      duration: z.coerce.number().int().min(30).max(180).default(60),
    });

    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid slot query parameters' });

    const { from, to, duration } = parsed.data;
    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      return reply.status(400).send({ error: 'Invalid date range' });
    }
    const slots = await getAvailableSlots(fromDate, toDate, duration);
    return slots;
  });

  // Hold-first endpoint (creates a race-safe hold and returns holdSecret + fee + accounts)
  app.post('/api/public/holds', { preHandler: bookingRateLimit }, async (req, reply) => {
    const schema = z.object({
      clientName: z.string().min(1, 'Name is required').max(100),
      clientPhone: z.string().min(1, 'Phone is required').max(30),
      clientEmail: z.string().optional(),
      guardianName: z.string().max(100).optional(),
      startUtc: z.string().min(1, 'Start time is required'),
      durationMin: z.number().int().optional(),
      consentAccepted: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const cleanName = sanitizeText(parsed.data.clientName);
    const cleanEmail = sanitizeEmail(parsed.data.clientEmail);
    const cleanGuardian = parsed.data.guardianName ? sanitizeText(parsed.data.guardianName) : undefined;
    let normalizedPhone: string;
    try {
      normalizedPhone = normalizeEthiopianPhone(parsed.data.clientPhone);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'Invalid Ethiopian phone number' });
    }
    if (!cleanName) {
      return reply.status(400).send({ error: 'Please provide a valid name.' });
    }

    const settings = await getSettings();
    const offeredDurations = settings.durationsOffered?.length ? settings.durationsOffered : [60];
    const requestedDuration = parsed.data.durationMin ?? offeredDurations[0];
    if (!offeredDurations.includes(requestedDuration)) {
      return reply.status(400).send({ error: `Unsupported session duration (${requestedDuration} min).` });
    }

    try {
      const { client, session } = await createHold({
        displayName: cleanName,
        phoneE164: normalizedPhone,
        email: cleanEmail,
        guardianName: cleanGuardian,
        startUtc: new Date(parsed.data.startUtc),
        durationMin: requestedDuration,
        consentVersion: parsed.data.consentAccepted ? settings.consentVersion : undefined,
      });

      return {
        success: true,
        sessionId: session.id,
        holdSecret: session.holdSecret,
        holdExpiresAt: session.holdExpiresAt,
        clientPublicId: client.publicId,
        feeDueCents: session.feeDueCents,
        feeEtb: Math.round(session.feeDueCents / 100),
        paymentAccounts: (settings.paymentAccounts || []).filter(a => a.active),
      };
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'The chosen slot is no longer available.' });
    }
  });

  // Book a session with payment proof & sanitized details
  app.post('/api/public/booking', { preHandler: bookingRateLimit }, async (req, reply) => {
    const schema = z.object({
      clientName: z.string().min(1, 'Name is required').max(100),
      clientPhone: z.string().min(1, 'Phone is required').max(30),
      clientEmail: z.string().optional(),
      guardianName: z.string().max(100).optional(),
      startUtc: z.string().min(1, 'Start time is required'),
      durationMin: z.number().int().optional(),
      provider: PaymentProviderSchema,
      reference: z.string().min(1, 'Payment reference is required').max(100),
      screenshotBase64: z.string().optional(),
      consentAccepted: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const { clientName, clientPhone, clientEmail, guardianName, startUtc, provider, reference, screenshotBase64 } = parsed.data;

    // 1. Sanitize text and normalize phone
    const cleanName = sanitizeText(clientName);
    const cleanReference = sanitizeText(reference);
    const cleanEmail = sanitizeEmail(clientEmail);
    const cleanGuardian = guardianName ? sanitizeText(guardianName) : undefined;
    let normalizedPhone: string;
    try {
      normalizedPhone = normalizeEthiopianPhone(clientPhone);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'Invalid Ethiopian phone number' });
    }

    if (!cleanName) {
      return reply.status(400).send({ error: 'Please provide a valid name.' });
    }
    if (!cleanReference) {
      return reply.status(400).send({ error: 'Please provide a valid payment reference.' });
    }

    // 2. Global Replay & Near-Duplicate protection across ALL providers
    const dupCheck = checkGlobalReferenceDuplicate(cleanReference);
    if (dupCheck.isDuplicate) {
      return reply.status(400).send({ error: 'This payment reference has already been submitted.' });
    }
    if (dupCheck.isNearDuplicate) {
      return reply.status(400).send({
        error: 'Invalid or duplicate reference. This reference is too similar to an already registered transaction (differing by only 1-2 characters). Please check your receipt.'
      });
    }

    // 3. Validate & store optional screenshot strictly in private receipts directory
    let screenshotPath: string | undefined = undefined;
    if (screenshotBase64) {
      try {
        screenshotPath = saveReceiptScreenshot(screenshotBase64);
      } catch (err: any) {
        return reply.status(400).send({ error: err.message || 'Invalid receipt screenshot.' });
      }
    }

    // 4. Create Hold & Client (enforces working hours, holidays, blocks, horizon, overlap)
    const settings = await getSettings();
    const offeredDurations = settings.durationsOffered?.length ? settings.durationsOffered : [60];
    const durationMin = parsed.data.durationMin ?? offeredDurations[0];
    if (!offeredDurations.includes(durationMin)) {
      return reply.status(400).send({ error: `Unsupported session duration (${durationMin} min).` });
    }

    const startDate = new Date(startUtc);
    let holdResult;
    try {
      holdResult = await createHold({
        displayName: cleanName,
        phoneE164: normalizedPhone,
        email: cleanEmail,
        guardianName: cleanGuardian,
        startUtc: startDate,
        durationMin,
        consentVersion: parsed.data.consentAccepted ? settings.consentVersion : undefined,
      });
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'The chosen slot is no longer available.' });
    }

    const { client, session } = holdResult;
    const expectedCents = session.feeDueCents;

    const currentAccount = (settings.paymentAccounts || []).find(a => a.provider.toLowerCase() === provider);
    const accountDigits = currentAccount?.accountNumber ? currentAccount.accountNumber.replace(/\D/g, '') : '';
    const suffix = provider === 'cbe' ? accountDigits.slice(-8) : accountDigits.slice(-5);

    // 5. Verify payment through verifier service
    let verifyRes: any = { verified: false, amountCents: 0 };
    try {
      verifyRes = await verifyReceipt(provider, cleanReference, {
        screenshotPath,
        suffix: suffix || undefined,
        phoneNumber: normalizedPhone,
        receiverAccount: currentAccount?.accountNumber,
        receiverName: currentAccount?.holderName
      });
    } catch {
      verifyRes = { verified: false, amountCents: 0 };
    }

    // Validate receiver & date when verifier reports verified
    if (verifyRes.verified) {
      if (verifyRes.transactionNumber) {
        const canonicalDup = checkGlobalReferenceDuplicate(verifyRes.transactionNumber);
        if (canonicalDup.isDuplicate) {
          db.delete(sessionsTable).where(eq(sessionsTable.id, session.id)).run();
          return reply.status(400).send({ error: 'This payment transaction has already been registered on another booking.' });
        }
      }

      const activeAccounts = (settings.paymentAccounts || []).filter(a => a.active);
      if (activeAccounts.length === 0) {
        // Fail closed into manual review when no receiving account is configured
        verifyRes = {
          verified: false,
          error: 'Receiving payment accounts are not configured for automatic confirmation.',
          raw: verifyRes.raw,
        };
      } else {
        const receiverCheck = validateVerifiedReceiver(verifyRes, provider, settings);
        if (!receiverCheck.valid) {
          db.delete(sessionsTable).where(eq(sessionsTable.id, session.id)).run();
          return reply.status(400).send({ error: receiverCheck.reason });
        }

        const dateCheck = validateVerifiedReceiptDate(verifyRes, {
          isSubsequentPayment: false,
          holdDurationMin: settings.holdDurationMin,
        });
        if (!dateCheck.valid) {
          db.delete(sessionsTable).where(eq(sessionsTable.id, session.id)).run();
          return reply.status(400).send({ error: dateCheck.reason });
        }
      }
    }

    // If verifier could not confirm transaction and no screenshot was uploaded, reject immediately
    if (!verifyRes.verified && !screenshotPath) {
      db.delete(sessionsTable).where(eq(sessionsTable.id, session.id)).run();
      return reply.status(400).send({
        error: formatUnverifiedBookingError(verifyRes),
        code: verifyRes.code,
      });
    }

    const txNumber = (verifyRes.verified && verifyRes.transactionNumber ? verifyRes.transactionNumber : cleanReference).trim();
    const txDate = verifyRes.verified && verifyRes.date ? new Date(verifyRes.date) : new Date();
    const verifiedAmountCents = typeof verifyRes.amountCents === 'number' ? verifyRes.amountCents : 0;
    const receiverAccount = verifyRes.receiverAccount || currentAccount?.accountNumber || null;
    const rawResponseJson = JSON.stringify(verifyRes.raw || {});

    try {
      const txResult = db.transaction((tx) => {
        if (verifyRes.verified) {
          const applied = applyVerifiedPaymentToSession(tx, {
            sessionId: session.id,
            expectedCents,
            provider,
            reference: txNumber,
            amountCents: verifiedAmountCents,
            receiverAccount,
            paidAt: txDate,
            method: 'auto',
            rawResponseJson,
            screenshotPath,
          });

          const message = applied.finalStatus === 'confirmed'
            ? 'Your booking is confirmed!'
            : `You have paid ${(applied.totalVerifiedCents / 100).toFixed(0)} ETB of ${(expectedCents / 100).toFixed(0)} ETB (timely rate). Please transfer the remaining ${((expectedCents - applied.totalVerifiedCents) / 100).toFixed(0)} ETB to complete confirmation.`;

          return {
            payment: applied.payment,
            finalStatus: applied.finalStatus,
            message,
          };
        }

        // Unverified with screenshot -> needs_review, store amountCents = 0 until verified/confirmed
        const [payment] = tx.insert(paymentsTable).values({
          sessionId: session.id,
          provider,
          reference: txNumber,
          amountCents: 0,
          receiverAccount,
          paidAt: null,
          verified: false,
          status: 'pending',
          overpaid: false,
          method: 'manual',
          rawResponseJson,
          screenshotPath,
        }).returning().all();

        tx.update(sessionsTable)
          .set({ status: 'needs_review' })
          .where(eq(sessionsTable.id, session.id))
          .run();

        return {
          payment,
          finalStatus: 'needs_review',
          message: 'Your booking proof has been submitted and is pending verification.',
        };
      });

      if (txResult.finalStatus === 'confirmed') {
        sendAppointmentConfirmation(session.id).catch(() => {});
      }

      return {
        success: true,
        sessionId: session.id,
        holdSecret: session.holdSecret,
        status: txResult.finalStatus,
        clientPublicId: client.publicId,
        message: txResult.message,
        paymentId: txResult.payment.id,
        slotStartUtc: session.startUtc,
        amountPaidEtb: txResult.payment.amountCents / 100,
        timelyRateEtb: expectedCents / 100,
        transactionNumber: txNumber,
        transactionDate: txDate.toISOString(),
      };
    } catch (err: any) {
      db.delete(sessionsTable).where(eq(sessionsTable.id, session.id)).run();
      if (String(err?.message || '').includes('UNIQUE')) {
        return reply.status(400).send({ error: 'This payment reference has already been submitted.' });
      }
      throw err;
    }
  });

  // Submit an additional or subsequent payment for an existing held/awaiting_payment session
  app.post('/api/public/booking/:id/payment', { preHandler: bookingRateLimit }, async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid session ID' });

    const schema = z.object({
      holdSecret: z.string().min(10, 'Hold verification token is required'),
      provider: PaymentProviderSchema,
      reference: z.string().min(1, 'Payment reference is required').max(100),
      phoneNumber: z.string().optional(),
      screenshotBase64: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const sessionId = params.data.id;
    const [session] = db.select().from(sessionsTable).where(eq(sessionsTable.id, sessionId)).all();
    if (!session) return reply.status(404).send({ error: 'Session not found' });

    if (!safeCompareSecret(session.holdSecret, parsed.data.holdSecret)) {
      return reply.status(403).send({ error: 'Invalid or missing hold authorization token.' });
    }

    if (session.status !== 'held' && session.status !== 'awaiting_payment') {
      return reply.status(400).send({ error: `Cannot attach payment to a session with status "${session.status}".` });
    }

    const [client] = db.select().from(clientsTable).where(eq(clientsTable.id, session.clientId)).all();
    const { provider, reference, phoneNumber, screenshotBase64 } = parsed.data;
    const cleanReference = sanitizeText(reference);
    if (!cleanReference) return reply.status(400).send({ error: 'Invalid reference' });

    // Global Replay & Near-Duplicate protection across all providers
    const dupCheck = checkGlobalReferenceDuplicate(cleanReference);
    if (dupCheck.isDuplicate) {
      return reply.status(400).send({ error: 'This payment reference has already been submitted.' });
    }
    if (dupCheck.isNearDuplicate) {
      return reply.status(400).send({
        error: 'Invalid or duplicate reference. This reference is too similar to an already registered transaction (differing by only 1-2 characters). Please check your receipt.'
      });
    }

    let screenshotPath: string | undefined = undefined;
    if (screenshotBase64) {
      try {
        screenshotPath = saveReceiptScreenshot(screenshotBase64);
      } catch (err: any) {
        return reply.status(400).send({ error: err.message || 'Invalid receipt screenshot.' });
      }
    }

    const settings = await getSettings();
    const expectedCents = session.feeDueCents;
    const currentAccount = (settings.paymentAccounts || []).find(a => a.provider.toLowerCase() === provider);
    const accountDigits = currentAccount?.accountNumber ? currentAccount.accountNumber.replace(/\D/g, '') : '';
    const suffix = provider === 'cbe' ? accountDigits.slice(-8) : accountDigits.slice(-5);

    let verifyRes: any = { verified: false, amountCents: 0 };
    try {
      verifyRes = await verifyReceipt(provider, cleanReference, {
        screenshotPath,
        suffix: suffix || undefined,
        phoneNumber: phoneNumber || client?.phoneE164,
        receiverAccount: currentAccount?.accountNumber,
        receiverName: currentAccount?.holderName,
      });
    } catch {
      verifyRes = { verified: false, amountCents: 0 };
    }

    // Check hold expiration AFTER verifying receipt so verified late money is recorded as unapplied
    const isExpired = Boolean(session.holdExpiresAt && new Date(session.holdExpiresAt).getTime() < Date.now());
    if (isExpired) {
      db.update(sessionsTable)
        .set({ status: 'expired' })
        .where(eq(sessionsTable.id, session.id))
        .run();

      if (verifyRes.verified) {
        const canonicalTx = (verifyRes.transactionNumber || cleanReference).trim();
        const canonicalDup = checkGlobalReferenceDuplicate(canonicalTx);
        const receiverCheck = validateVerifiedReceiver(verifyRes, provider, settings);
        const dateCheck = validateVerifiedReceiptDate(verifyRes, {
          sessionCreatedAt: session.createdAt,
          isSubsequentPayment: true,
        });

        if (!canonicalDup.isDuplicate && receiverCheck.valid && dateCheck.valid) {
          db.insert(paymentsTable).values({
            sessionId: null, // unapplied payment: hold expired
            provider,
            reference: canonicalTx,
            amountCents: typeof verifyRes.amountCents === 'number' ? verifyRes.amountCents : 0,
            receiverAccount: verifyRes.receiverAccount || currentAccount?.accountNumber || null,
            paidAt: dateCheck.paidAt || new Date(),
            verified: true,
            status: 'verified',
            overpaid: false,
            method: 'auto',
            rawResponseJson: JSON.stringify({
              ...(verifyRes.raw || {}),
              unappliedReason: 'hold_expired',
              originalSessionId: session.id,
              clientId: session.clientId,
            }),
            screenshotPath,
          }).run();

          return reply.status(400).send({
            error: 'Your hold expired before confirmation. Your verified payment has been saved as an unapplied payment for review — please start a new booking or contact the practice.',
          });
        }
      }

      return reply.status(400).send({ error: 'This session hold has expired. Please book a new slot.' });
    }

    if (verifyRes.verified) {
      if (verifyRes.transactionNumber) {
        const canonicalDup = checkGlobalReferenceDuplicate(verifyRes.transactionNumber);
        if (canonicalDup.isDuplicate) {
          return reply.status(400).send({ error: 'This payment transaction has already been registered on another booking.' });
        }
      }

      const activeAccounts = (settings.paymentAccounts || []).filter(a => a.active);
      if (activeAccounts.length === 0) {
        verifyRes = {
          verified: false,
          error: 'Receiving payment accounts are not configured for automatic confirmation.',
          raw: verifyRes.raw,
        };
      } else {
        const receiverCheck = validateVerifiedReceiver(verifyRes, provider, settings);
        if (!receiverCheck.valid) {
          return reply.status(400).send({ error: receiverCheck.reason });
        }

        const dateCheck = validateVerifiedReceiptDate(verifyRes, {
          sessionCreatedAt: session.createdAt,
          isSubsequentPayment: true,
        });
        if (!dateCheck.valid) {
          return reply.status(400).send({ error: dateCheck.reason });
        }
      }
    }

    if (!verifyRes.verified && !screenshotPath) {
      return reply.status(400).send({
        error: formatUnverifiedBookingError(verifyRes),
        code: verifyRes.code,
      });
    }

    const txNumber = (verifyRes.verified && verifyRes.transactionNumber ? verifyRes.transactionNumber : cleanReference).trim();
    const txDate = verifyRes.verified && verifyRes.date ? new Date(verifyRes.date) : new Date();
    const verifiedAmountCents = typeof verifyRes.amountCents === 'number' ? verifyRes.amountCents : 0;
    const receiverAccount = verifyRes.receiverAccount || currentAccount?.accountNumber || null;
    const rawResponseJson = JSON.stringify(verifyRes.raw || {});

    try {
      const txResult = db.transaction((tx) => {
        if (verifyRes.verified) {
          const applied = applyVerifiedPaymentToSession(tx, {
            sessionId: session.id,
            expectedCents,
            provider,
            reference: txNumber,
            amountCents: verifiedAmountCents,
            receiverAccount,
            paidAt: txDate,
            method: 'auto',
            rawResponseJson,
            screenshotPath,
          });
          const message = applied.finalStatus === 'confirmed'
            ? 'Your booking is confirmed!'
            : `You have paid ${(applied.totalVerifiedCents / 100).toFixed(0)} ETB of ${(expectedCents / 100).toFixed(0)} ETB (timely rate). Please transfer the remaining ${((expectedCents - applied.totalVerifiedCents) / 100).toFixed(0)} ETB to complete your confirmation.`;
          return { payment: applied.payment, finalStatus: applied.finalStatus, message };
        }

        const [payment] = tx.insert(paymentsTable).values({
          sessionId: session.id,
          provider,
          reference: txNumber,
          amountCents: 0,
          receiverAccount,
          paidAt: null,
          verified: false,
          status: 'pending',
          overpaid: false,
          method: 'manual',
          rawResponseJson,
          screenshotPath,
        }).returning().all();

        tx.update(sessionsTable)
          .set({ status: 'needs_review' })
          .where(eq(sessionsTable.id, session.id))
          .run();

        return {
          payment,
          finalStatus: 'needs_review',
          message: 'Your payment proof has been submitted and is pending verification.',
        };
      });

      if (txResult.finalStatus === 'confirmed') {
        sendAppointmentConfirmation(session.id).catch(() => {});
      }

      return {
        success: true,
        sessionId: session.id,
        status: txResult.finalStatus,
        clientPublicId: client?.publicId,
        message: txResult.message,
        paymentId: txResult.payment.id,
        amountPaidEtb: txResult.payment.amountCents / 100,
        timelyRateEtb: expectedCents / 100,
        transactionNumber: txNumber,
        transactionDate: txDate.toISOString(),
      };
    } catch (err: any) {
      if (String(err?.message || '').includes('UNIQUE')) {
        return reply.status(400).send({ error: 'This payment reference has already been submitted.' });
      }
      throw err;
    }
  });

  // Public Blog Articles
  app.get('/api/public/posts', async () => {
    return db.select().from(postsTable)
      .where(eq(postsTable.published, true))
      .orderBy(desc(postsTable.createdAt))
      .all();
  });

  app.get('/api/public/posts/:slug', async (req, reply) => {
    const paramsSchema = z.object({ slug: z.string() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid slug' });

    const [post] = db.select().from(postsTable)
      .where(and(eq(postsTable.slug, params.data.slug), eq(postsTable.published, true)))
      .all();

    if (!post) return reply.status(404).send({ error: 'Article not found' });
    return post;
  });

  // Public Clinical Materials & Documents
  app.get('/api/public/materials', async () => {
    return db.select().from(materialsTable)
      .where(eq(materialsTable.published, true))
      .orderBy(desc(materialsTable.createdAt))
      .all();
  });

  app.post('/api/public/materials/:id/download', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    const [material] = db.select().from(materialsTable).where(eq(materialsTable.id, params.data.id)).all();
    if (!material) return reply.status(404).send({ error: 'Material not found' });

    db.update(materialsTable)
      .set({ downloadCount: sql`${materialsTable.downloadCount} + 1` })
      .where(eq(materialsTable.id, params.data.id))
      .run();

    return {
      success: true,
      fileUrl: material.fileUrl,
      fileName: material.fileName,
      downloadCount: material.downloadCount + 1,
    };
  });

  // --- VERIFIED CLIENT PORTAL & RESCHEDULING API ---

  // 1. Get verified client profile and upcoming sessions with cancellation/reschedule eligibility
  app.get('/api/m/:token', async (req, reply) => {
    const paramsSchema = z.object({ token: z.string().min(1) });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid token' });

    const client = db.select().from(clientsTable).where(
      and(
        eq(clientsTable.bookingToken, params.data.token),
        eq(clientsTable.isVerified, true),
        isNull(clientsTable.deletedAt)
      )
    ).all()[0];

    if (!client) {
      return reply.status(404).send({ error: 'Verified access link not found or invalid.' });
    }

    const settings = await getSettings();
    const now = new Date();

    const upcomingSessions = db.select().from(sessionsTable).where(
      and(
        eq(sessionsTable.clientId, client.id),
        gte(sessionsTable.startUtc, now),
        inArray(sessionsTable.status, ['confirmed', 'held', 'needs_review', 'awaiting_payment'])
      )
    ).all().sort((a, b) => new Date(a.startUtc).getTime() - new Date(b.startUtc).getTime());

    const leadTimeDays = settings.rescheduleLeadTimeDays ?? 7;
    const windowWeeks = settings.rescheduleWindowWeeks ?? 4;
    const allowCancel = settings.allowClientCancellation ?? false;

    const evaluatedSessions = upcomingSessions.map(s => {
      const sessionStart = new Date(s.startUtc);
      const diffMs = sessionStart.getTime() - now.getTime();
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
        lockReason: !canReschedule
          ? `Changes locked within ${leadTimeDays} days of appointment`
          : null,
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
      sessions: evaluatedSessions,
    };
  });

  // 2. Get available slots for verified client rescheduling
  app.get('/api/m/:token/slots', async (req, reply) => {
    const paramsSchema = z.object({ token: z.string().min(1) });
    const querySchema = z.object({
      duration: z.coerce.number().int().min(30).max(180).default(60),
    });

    const params = paramsSchema.safeParse(req.params);
    const query = querySchema.safeParse(req.query);
    if (!params.success || !query.success) {
      return reply.status(400).send({ error: 'Invalid parameters' });
    }

    const client = db.select().from(clientsTable).where(
      and(
        eq(clientsTable.bookingToken, params.data.token),
        eq(clientsTable.isVerified, true),
        isNull(clientsTable.deletedAt)
      )
    ).all()[0];

    if (!client) {
      return reply.status(404).send({ error: 'Verified access link not found or invalid.' });
    }

    const settings = await getSettings();
    const windowWeeks = settings.rescheduleWindowWeeks ?? 4;
    const fromDate = new Date();
    const toDate = new Date();
    toDate.setDate(toDate.getDate() + (windowWeeks * 7));

    const slots = await getAvailableSlots(fromDate, toDate, query.data.duration);
    return { slots, windowWeeks };
  });

  // 3. Reschedule an appointment (transactional, validates slot rules, preserves status)
  app.post('/api/m/:token/sessions/:id/reschedule', async (req, reply) => {
    const paramsSchema = z.object({
      token: z.string().min(1),
      id: z.coerce.number().int(),
    });
    const bodySchema = z.object({
      newStartUtc: z.string().min(1),
    });

    const params = paramsSchema.safeParse(req.params);
    const body = bodySchema.safeParse(req.body);

    if (!params.success || !body.success) {
      return reply.status(400).send({ error: 'Invalid reschedule parameters' });
    }

    const client = db.select().from(clientsTable).where(
      and(
        eq(clientsTable.bookingToken, params.data.token),
        eq(clientsTable.isVerified, true),
        isNull(clientsTable.deletedAt)
      )
    ).all()[0];

    if (!client) {
      return reply.status(404).send({ error: 'Verified access link not found or invalid.' });
    }

    const settings = await getSettings();
    const leadTimeDays = settings.rescheduleLeadTimeDays ?? 7;
    const windowWeeks = settings.rescheduleWindowWeeks ?? 4;
    const newStart = new Date(body.data.newStartUtc);

    try {
      const result = db.transaction((tx) => {
        const session = tx.select().from(sessionsTable).where(
          and(
            eq(sessionsTable.id, params.data.id),
            eq(sessionsTable.clientId, client.id)
          )
        ).all()[0];

        if (!session) {
          throw Object.assign(new Error('Session not found for this client.'), { statusCode: 404 });
        }
        if (session.status === 'cancelled' || session.status === 'expired' || session.status === 'attended') {
          throw Object.assign(new Error(`Sessions with status "${session.status}" cannot be rescheduled.`), { statusCode: 400 });
        }

        const now = new Date();
        const sessionStart = new Date(session.startUtc);
        const diffDays = (sessionStart.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
        if (diffDays < leadTimeDays) {
          throw Object.assign(
            new Error(`Appointments cannot be rescheduled within ${leadTimeDays} days of the scheduled time. Rescheduling is currently locked online. Please contact the practice directly.`),
            { statusCode: 400, locked: true, leadTimeDays }
          );
        }

        if (isNaN(newStart.getTime()) || newStart.getTime() <= now.getTime()) {
          throw Object.assign(new Error('Please choose a valid future appointment time.'), { statusCode: 400 });
        }

        assertSlotBookable(tx, newStart, session.durationMin, {
          excludeSessionId: session.id,
          settings,
          maxHorizonDays: windowWeeks * 7,
          skipNotice: true,
        });

        const oldStartUtc = session.startUtc;

        // Preserve status (never promote unpaid sessions to confirmed on reschedule)
        tx.update(sessionsTable)
          .set({ startUtc: newStart })
          .where(eq(sessionsTable.id, session.id))
          .run();

        tx.insert(sessionChangesTable).values({
          sessionId: session.id,
          fromStartUtc: oldStartUtc,
          toStartUtc: newStart,
          by: 'client',
          at: new Date(),
        }).run();

        return { sessionId: session.id, oldStartUtc };
      });

      // Notify practitioner (neutral text, no PII)
      sendPushNotification({
        title: 'Appointment Rescheduled',
        body: 'A client rescheduled an upcoming appointment. Open Today to review.',
        data: { sessionId: result.sessionId, url: '/adminme/' },
      }).catch(() => {});
      sendRescheduleConfirmation(result.sessionId, new Date(result.oldStartUtc)).catch(() => {});

      return {
        success: true,
        message: 'Your appointment has been successfully rescheduled.',
        sessionId: result.sessionId,
        previousStartUtc: result.oldStartUtc,
        newStartUtc: newStart,
      };
    } catch (err: any) {
      if (err instanceof SlotValidationError) {
        return reply.status(400).send({
          error: 'The selected slot is unavailable or clashes with operating hours/buffer. Please select another slot.',
        });
      }
      return reply.status(err.statusCode || 400).send({
        error: err.message || 'Unable to reschedule appointment.',
        ...(err.locked ? { locked: true, leadTimeDays: err.leadTimeDays } : {}),
      });
    }
  });

  // 4. Cancel an appointment (if permitted by policy)
  app.post('/api/m/:token/sessions/:id/cancel', async (req, reply) => {
    const paramsSchema = z.object({
      token: z.string().min(1),
      id: z.coerce.number().int(),
    });

    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid parameters' });

    const client = db.select().from(clientsTable).where(
      and(
        eq(clientsTable.bookingToken, params.data.token),
        eq(clientsTable.isVerified, true),
        isNull(clientsTable.deletedAt)
      )
    ).all()[0];

    if (!client) {
      return reply.status(404).send({ error: 'Verified access link not found or invalid.' });
    }

    const session = db.select().from(sessionsTable).where(
      and(
        eq(sessionsTable.id, params.data.id),
        eq(sessionsTable.clientId, client.id)
      )
    ).all()[0];

    if (!session) {
      return reply.status(404).send({ error: 'Session not found for this client.' });
    }

    const settings = await getSettings();
    if (!settings.allowClientCancellation) {
      return reply.status(400).send({
        error: 'Online cancellations are disabled by practice policy. Please contact your therapist directly or reschedule to a different slot.',
      });
    }

    const leadTimeDays = settings.rescheduleLeadTimeDays ?? 7;
    const now = new Date();
    const sessionStart = new Date(session.startUtc);
    const diffDays = (sessionStart.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);

    if (diffDays < leadTimeDays) {
      return reply.status(400).send({
        error: `Appointments cannot be cancelled within ${leadTimeDays} days of the scheduled time. Cancellations are currently locked online. Please contact the practice directly.`,
        locked: true,
      });
    }

    try {
      assertValidSessionTransition(session.status, 'cancelled');
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }

    db.transaction((tx) => {
      tx.update(sessionsTable)
        .set({ status: 'cancelled' })
        .where(eq(sessionsTable.id, session.id))
        .run();

      tx.insert(sessionChangesTable).values({
        sessionId: session.id,
        fromStartUtc: session.startUtc,
        toStartUtc: session.startUtc,
        by: 'client',
        at: new Date(),
      }).run();
    });

    return {
      success: true,
      message: 'Your appointment has been cancelled.',
      sessionId: session.id,
    };
  });
}
