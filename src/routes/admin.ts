import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db';
import { 
  sessionsTable, 
  clientsTable, 
  accountRequestsTable,
  paymentsTable, 
  pushSubscriptionsTable, 
  blocksTable,
  remindersTable,
  sessionChangesTable,
  seriesTable,
  holidaysTable,
  postsTable,
  materialsTable
} from '../db/schema';
import { eq, and, ne, gte, lt, desc, isNull, sql, inArray } from 'drizzle-orm';
import { getSettings, updateSettings, normalizeVerifierBaseUrl, SettingsSchema, SiteContentSchema } from '../services/settings.service';
import { gregorianMonth, ethiopianMonth, groupByMonth } from '../utils/calendarMonth';
import { sanitizeText, sanitizeEmail, normalizeEthiopianPhone, calculatePaymentTiming } from '../utils/sanitize';
import { sendEmail, sendPatientApprovalEmail, buildPatientSetPasswordEmail } from '../services/email.service';
import { verifyReceipt } from '../services/verifier.service';
import { requireAdmin, generateResetToken, revokeAllPatientSessions } from '../services/auth.service';
import { materializeSeries } from '../services/series.service';
import { sendAppointmentConfirmation } from '../services/appointmentEmail.service';
import { getVapidPublicKey, saveSubscription, removeSubscription, countSubscriptions, sendPushNotification } from '../services/notification.service';
import { logAudit } from '../services/audit.service';
import { assertSlotBookable, SlotValidationError } from '../services/slot.service';
import { assertValidSessionTransition, isValidSessionStatus } from '../services/sessionState.service';
import {
  checkGlobalReferenceDuplicate,
  validateVerifiedReceiver,
  validateVerifiedReceiptDate,
} from '../services/payment.service';
import { sanitizeClientForAdmin, getNextClientPublicId } from '../utils/clientSanitize';
import { saveAdminImageUpload, saveAdminDocumentUpload } from '../utils/upload';
import { env } from '../env';
import { seedHolidays } from '../db/seedHolidays';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getPrivateReceiptsDir } from '../utils/paths';

export async function adminRoutes(app: FastifyInstance) {
  // Enforce authenticated admin session on ALL /api/admin/* routes
  app.addHook('preHandler', requireAdmin);

  // Serve private receipt screenshots only to authenticated admin
  app.get('/api/admin/receipts/:filename', async (req, reply) => {
    const paramsSchema = z.object({
      filename: z.string().regex(/^[a-zA-Z0-9._-]+$/, 'Invalid filename'),
    });
    const parsed = paramsSchema.safeParse(req.params);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid receipt filename' });
    }

    const receiptsDir = getPrivateReceiptsDir();
    const targetPath = path.resolve(receiptsDir, parsed.data.filename);
    if (!targetPath.startsWith(receiptsDir + path.sep) && targetPath !== receiptsDir) {
      return reply.status(403).send({ error: 'Forbidden' });
    }
    if (!fs.existsSync(targetPath)) {
      return reply.status(404).send({ error: 'Receipt not found' });
    }

    const ext = path.extname(targetPath).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'private, no-store');
    reply.type(mimeMap[ext] || 'application/octet-stream');
    return fs.createReadStream(targetPath);
  });

  // 1. Settings Routes
  app.get('/api/admin/settings', async () => {
    const settings = await getSettings();
    const rawKey = (settings.verifierApiKey || '').trim();
    return {
      ...settings,
      verifierApiKey: '',
      hasVerifierApiKey: Boolean(rawKey),
      verifierApiKeyMasked: rawKey ? `••••${rawKey.slice(-4)}` : '',
    };
  });

  const handleUpdateSettings = async (req: any, reply: any) => {
    try {
      const partialSchema = SettingsSchema.partial().extend({
        siteContent: SiteContentSchema.partial().optional(),
        clearVerifierApiKey: z.boolean().optional(),
      });
      const parsed = partialSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid settings payload' });
      }
      const { clearVerifierApiKey, ...rest } = parsed.data;
      if (clearVerifierApiKey) {
        rest.verifierApiKey = '';
      } else if (!rest.verifierApiKey || rest.verifierApiKey.startsWith('••••')) {
        delete rest.verifierApiKey;
      }

      const updated = await updateSettings(rest);
      logAudit('admin', 'update_settings', 'settings', 1);
      const rawKey = (updated.verifierApiKey || '').trim();
      return {
        ...updated,
        verifierApiKey: '',
        hasVerifierApiKey: Boolean(rawKey),
        verifierApiKeyMasked: rawKey ? `••••${rawKey.slice(-4)}` : '',
      };
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'Failed to update settings' });
    }
  };

  app.put('/api/admin/settings', handleUpdateSettings);
  app.patch('/api/admin/settings', handleUpdateSettings);

  // Verifier Microservice Connection & API Key Probe
  app.post('/api/admin/verifier/test', async (req, reply) => {
    const { baseUrl, apiKey } = (req.body as any) || {};
    const settings = await getSettings().catch(() => null);
    const targetUrl = normalizeVerifierBaseUrl(baseUrl || settings?.verifierBaseUrl);
    if (!targetUrl) {
      return reply.status(400).send({
        success: false,
        error: 'Verifier Base URL is not configured.',
      });
    }
    const key = (typeof apiKey === 'string' && apiKey.trim()
      ? apiKey
      : (settings?.verifierApiKey || env.VERIFIER_API_KEY || '')).trim();

    const start = performance.now();
    try {
      // 1. Ping health check
      const healthRes = await fetch(`${targetUrl}/health`, { signal: AbortSignal.timeout(5000) });
      const latencyMs = Math.round(performance.now() - start);

      if (!healthRes.ok) {
        return reply.status(502).send({
          success: false,
          latencyMs,
          error: `Verifier health endpoint responded with HTTP ${healthRes.status}.`
        });
      }

      // 2. Validate API Key authorization via mock verification
      const verifyRes = await fetch(`${targetUrl}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key
        },
        body: JSON.stringify({ reference: 'TEST12345678' }),
        signal: AbortSignal.timeout(5000)
      });

      if (verifyRes.status === 401 || verifyRes.status === 403) {
        return reply.status(401).send({
          success: false,
          latencyMs,
          error: 'Verifier rejected the API key (HTTP 401/403). Please verify the key is valid and active.'
        });
      }

      if (!verifyRes.ok) {
        const errorText = await verifyRes.text().catch(() => '');
        return reply.status(502).send({
          success: false,
          latencyMs,
          error: `Verifier endpoint returned HTTP ${verifyRes.status}: ${errorText || 'Unknown error'}`
        });
      }

      const verifyData = await verifyRes.json();
      return {
        success: true,
        latencyMs,
        url: targetUrl,
        keyAuthorized: true,
        message: 'Successfully connected and authenticated with Verifier microservice!',
        details: verifyData
      };
    } catch (err: any) {
      return reply.status(502).send({
        success: false,
        error: `Failed to reach Verifier at ${targetUrl}: ${err.message || 'Connection timed out or network error'}`
      });
    }
  });

  // 2. Sessions & Calendar (deduped across multiple payments per session)
  app.get('/api/admin/sessions', async (req, reply) => {
    const schema = z.object({
      start: z.string().optional(),
      end: z.string().optional(),
    });

    const parsed = schema.safeParse(req.query);
    if (!parsed.success) return reply.status(400).send(parsed.error);

    const fromDate = parsed.data.start ? new Date(parsed.data.start) : new Date(Date.now() - 30 * 86400000);
    const toDate = parsed.data.end ? new Date(parsed.data.end) : new Date(Date.now() + 60 * 86400000);

    const rows = db.select({
      session: sessionsTable,
      client: clientsTable,
    })
    .from(sessionsTable)
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(
      and(
        gte(sessionsTable.startUtc, fromDate),
        lt(sessionsTable.startUtc, toDate)
      )
    )
    .all();

    const sessionIds = rows.map(r => r.session.id);
    const allPayments = sessionIds.length
      ? db.select().from(paymentsTable).where(inArray(paymentsTable.sessionId, sessionIds)).all()
      : [];
    const paymentsBySession = new Map<number, typeof allPayments>();
    for (const p of allPayments) {
      if (p.sessionId == null) continue;
      const list = paymentsBySession.get(p.sessionId) || [];
      list.push(p);
      paymentsBySession.set(p.sessionId, list);
    }

    return rows.map(({ session, client }) => {
      const sessionPayments = paymentsBySession.get(session.id) || [];
      const activePayments = sessionPayments.filter(p => p.status !== 'rejected' && p.method !== 'rejected');
      const primaryPayment =
        activePayments.find(p => p.status === 'pending' && !p.verified) ||
        activePayments.find(p => p.verified) ||
        sessionPayments[0];

      return {
        id: session.id,
        title: client ? `${client.displayName} (${session.status})` : `Session #${session.id}`,
        start: session.startUtc,
        durationMin: session.durationMin,
        status: session.status,
        source: session.source,
        feeDueCents: session.feeDueCents,
        feeWaived: session.feeWaived,
        clientId: session.clientId,
        clientName: client?.displayName || 'Unknown Client',
        clientPhone: client?.phoneE164 || '',
        clientEmail: client?.email || '',
        isVerified: client?.isVerified || false,
        paymentId: primaryPayment?.id,
        paymentProvider: primaryPayment?.provider,
        paymentReference: primaryPayment?.reference,
        paymentScreenshotPath: primaryPayment?.screenshotPath,
        paymentVerified: activePayments.some(p => p.verified),
        paymentMethod: primaryPayment?.method,
        paymentPaidAt: primaryPayment?.paidAt,
        paymentCount: activePayments.length,
        overpaid: activePayments.some(p => p.overpaid),
      };
    });
  });

  // Self-book / Manual booking (No payment verification needed)
  app.post('/api/admin/sessions/self-book', async (req, reply) => {
    const schema = z.object({
      clientId: z.number().int().optional(),
      clientName: z.string().optional(),
      clientPhone: z.string().optional(),
      clientEmail: z.string().optional(),
      isVerified: z.boolean().optional(),
      startUtc: z.string(),
      durationMin: z.number().int().min(30).max(180).default(60),
      note: z.string().optional(),
      override: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid request' });

    const settings = await getSettings();
    const startDate = new Date(parsed.data.startUtc);

    try {
      const result = db.transaction((tx) => {
        assertSlotBookable(tx, startDate, parsed.data.durationMin, {
          settings,
          allowPast: true,
          maxHorizonDays: Infinity,
          override: Boolean(parsed.data.override),
        });

        let clientId = parsed.data.clientId;
        if (!clientId) {
          if (!parsed.data.clientName || !parsed.data.clientPhone) {
            throw new Error('Client Name and Phone are required for new bookings');
          }

          const cleanName = sanitizeText(parsed.data.clientName);
          let normPhone: string;
          try {
            normPhone = normalizeEthiopianPhone(parsed.data.clientPhone);
          } catch {
            normPhone = parsed.data.clientPhone.trim();
          }

          const [existingClient] = tx.select().from(clientsTable).where(eq(clientsTable.phoneE164, normPhone)).all();
          if (existingClient) {
            clientId = existingClient.id;
          } else {
            const publicId = getNextClientPublicId(tx);
            const isVer = !!parsed.data.isVerified;
            const [newClient] = tx.insert(clientsTable).values({
              publicId,
              displayName: cleanName,
              phoneE164: normPhone,
              email: sanitizeEmail(parsed.data.clientEmail),
              note: parsed.data.note ? sanitizeText(parsed.data.note) : undefined,
              isVerified: isVer,
              approvalStatus: 'none',
              bookingToken: isVer ? crypto.randomBytes(16).toString('hex') : undefined,
            }).returning().all();
            clientId = newClient.id;
          }
        }

        const [session] = tx.insert(sessionsTable).values({
          clientId,
          startUtc: startDate,
          durationMin: parsed.data.durationMin,
          status: 'confirmed',
          source: 'manual',
          feeDueCents: 0,
          feeWaived: true,
          originalStartUtc: startDate,
        }).returning().all();

        const [client] = tx.select().from(clientsTable).where(eq(clientsTable.id, clientId)).all();
        return { session, client: sanitizeClientForAdmin(client) };
      });

      logAudit('admin', parsed.data.override ? 'self_book_override' : 'self_book', 'session', result.session.id);
      return { success: true, session: result.session, client: result.client };
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'Could not schedule session' });
    }
  });

  // Standard session create (alias to manual booking)
  app.post('/api/admin/sessions', async (req, reply) => {
    const schema = z.object({
      clientId: z.number().int(),
      startUtc: z.string(),
      durationMin: z.number().int().min(30).max(180).default(60),
      feeWaived: z.boolean().default(true),
      override: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send(parsed.error);

    const settings = await getSettings();
    const startDate = new Date(parsed.data.startUtc);

    try {
      const session = db.transaction((tx) => {
        assertSlotBookable(tx, startDate, parsed.data.durationMin, {
          settings,
          allowPast: true,
          maxHorizonDays: Infinity,
          override: Boolean(parsed.data.override),
        });

        const [inserted] = tx.insert(sessionsTable).values({
          clientId: parsed.data.clientId,
          startUtc: startDate,
          durationMin: parsed.data.durationMin,
          status: 'confirmed',
          source: 'manual',
          feeDueCents: 0,
          feeWaived: parsed.data.feeWaived,
          originalStartUtc: startDate,
        }).returning().all();
        return inserted;
      });

      logAudit('admin', parsed.data.override ? 'create_session_override' : 'create_session', 'session', session.id);
      return session;
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'Could not schedule session' });
    }
  });

  app.patch('/api/admin/sessions/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const bodySchema = z.object({
      startUtc: z.string().optional(),
      durationMin: z.number().int().min(30).max(180).optional(),
      status: z.string().optional(),
      override: z.boolean().optional(),
    });

    const params = paramsSchema.safeParse(req.params);
    const body = bodySchema.safeParse(req.body);

    if (!params.success || !body.success) return reply.status(400).send({ error: 'Invalid request' });
    if (body.data.status && !isValidSessionStatus(body.data.status)) {
      return reply.status(400).send({ error: `Invalid session status "${body.data.status}"` });
    }

    const settings = await getSettings();

    try {
      const session = db.transaction((tx) => {
        const [existing] = tx.select().from(sessionsTable).where(eq(sessionsTable.id, params.data.id)).all();
        if (!existing) {
          throw Object.assign(new Error('Session not found'), { statusCode: 404 });
        }

        if (body.data.status) {
          assertValidSessionTransition(existing.status, body.data.status);
        }

        const nextStart = body.data.startUtc ? new Date(body.data.startUtc) : new Date(existing.startUtc);
        const nextDuration = body.data.durationMin ?? existing.durationMin;

        // Enforce working hours, holidays, blocks, and buffer clashes on drag/move/resize
        if (body.data.startUtc !== undefined || body.data.durationMin !== undefined) {
          assertSlotBookable(tx, nextStart, nextDuration, {
            excludeSessionId: existing.id,
            settings,
            allowPast: true,
            maxHorizonDays: Infinity,
            override: Boolean(body.data.override),
          });
        }

        const updateData: any = {};
        if (body.data.startUtc) updateData.startUtc = nextStart;
        if (body.data.durationMin) updateData.durationMin = nextDuration;
        if (body.data.status) updateData.status = body.data.status;

        const [updated] = tx.update(sessionsTable)
          .set(updateData)
          .where(eq(sessionsTable.id, params.data.id))
          .returning()
          .all();

        if (body.data.startUtc && new Date(existing.startUtc).getTime() !== nextStart.getTime()) {
          tx.insert(sessionChangesTable).values({
            sessionId: params.data.id,
            fromStartUtc: existing.startUtc,
            toStartUtc: nextStart,
            by: 'admin',
            at: new Date(),
          }).run();
        }

        return updated;
      });

      logAudit('admin', body.data.override ? 'update_session_override' : 'update_session', 'session', session.id);
      return session;
    } catch (err: any) {
      if (err instanceof SlotValidationError) {
        return reply.status(400).send({ error: err.message });
      }
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to update session' });
    }
  });

  // Remove/Cancel allotted time or session
  app.delete('/api/admin/sessions/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send('Invalid request');

    const [existing] = db.select().from(sessionsTable).where(eq(sessionsTable.id, params.data.id)).all();
    if (existing) {
      db.update(sessionsTable)
        .set({ status: 'cancelled' })
        .where(eq(sessionsTable.id, params.data.id))
        .run();

      db.insert(sessionChangesTable).values({
        sessionId: params.data.id,
        fromStartUtc: existing.startUtc,
        toStartUtc: existing.startUtc,
        by: 'admin',
        at: new Date(),
      }).run();
      logAudit('admin', 'cancel_session', 'session', params.data.id);
    }

    return { success: true };
  });

  // 3. Blocks (Removing/blocking custom time ranges)
  app.get('/api/admin/blocks', async () => {
    return db.select().from(blocksTable).all();
  });

  app.post('/api/admin/blocks', async (req, reply) => {
    const schema = z.object({
      startUtc: z.string(),
      endUtc: z.string(),
      reason: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send(parsed.error);

    const [block] = db.insert(blocksTable).values({
      startUtc: new Date(parsed.data.startUtc),
      endUtc: new Date(parsed.data.endUtc),
      reason: parsed.data.reason ? sanitizeText(parsed.data.reason) : 'Blocked Time',
    }).returning().all();

    return block;
  });

  app.delete('/api/admin/blocks/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send('Invalid request');

    db.delete(blocksTable).where(eq(blocksTable.id, params.data.id)).run();
    return { success: true };
  });

  // 4. Clients (strip auth secrets from all responses)
  app.get('/api/admin/clients', async () => {
    const clients = db.select().from(clientsTable).orderBy(desc(clientsTable.id)).all();
    const sessions = db.select().from(sessionsTable).all();
    
    const sessionCountMap: Record<number, number> = {};
    sessions.forEach(s => {
      sessionCountMap[s.clientId] = (sessionCountMap[s.clientId] || 0) + 1;
    });

    return clients.map(c => ({
      ...sanitizeClientForAdmin(c),
      totalSessions: sessionCountMap[c.id] || 0,
    }));
  });

  app.post('/api/admin/clients', async (req, reply) => {
    const schema = z.object({
      displayName: z.string().min(1),
      phoneE164: z.string().min(1),
      email: z.string().optional(),
      note: z.string().optional(),
      isVerified: z.boolean().default(false),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send(parsed.error);

    let normPhone: string;
    try {
      normPhone = normalizeEthiopianPhone(parsed.data.phoneE164);
    } catch {
      normPhone = parsed.data.phoneE164.trim();
    }

    const [existing] = db.select().from(clientsTable).where(eq(clientsTable.phoneE164, normPhone)).all();
    if (existing) {
      return reply.status(409).send({
        error: `A client with phone ${normPhone} is already registered (${existing.displayName}, ${existing.publicId}).`,
        client: sanitizeClientForAdmin(existing),
      });
    }

    const client = db.transaction((tx) => {
      const publicId = getNextClientPublicId(tx);
      const [inserted] = tx.insert(clientsTable).values({
        publicId,
        displayName: sanitizeText(parsed.data.displayName),
        phoneE164: normPhone,
        email: sanitizeEmail(parsed.data.email),
        note: parsed.data.note ? sanitizeText(parsed.data.note) : undefined,
        isVerified: parsed.data.isVerified,
        approvalStatus: 'none',
        bookingToken: parsed.data.isVerified ? crypto.randomBytes(16).toString('hex') : undefined,
      }).returning().all();
      return inserted;
    });

    logAudit('admin', 'create_client', 'client', client.id);
    return sanitizeClientForAdmin(client);
  });

  app.patch('/api/admin/clients/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const bodySchema = z.object({
      displayName: z.string().optional(),
      phoneE164: z.string().optional(),
      email: z.string().optional(),
      isVerified: z.boolean().optional(),
      note: z.string().optional()
    });

    const params = paramsSchema.safeParse(req.params);
    const body = bodySchema.safeParse(req.body);
    if (!params.success || !body.success) return reply.status(400).send('Invalid');

    const updateData: any = {};
    if (body.data.displayName) updateData.displayName = sanitizeText(body.data.displayName);
    if (body.data.phoneE164) {
      try {
        updateData.phoneE164 = normalizeEthiopianPhone(body.data.phoneE164);
      } catch {
        updateData.phoneE164 = body.data.phoneE164.trim();
      }
    }
    if (body.data.email !== undefined) {
      if (body.data.email.trim() === '') {
        updateData.email = null;
      } else {
        const clean = sanitizeEmail(body.data.email);
        if (!clean) {
          return reply.status(400).send({ error: 'Invalid email address' });
        }
        updateData.email = clean;
      }
    }
    if (body.data.isVerified !== undefined) {
      updateData.isVerified = body.data.isVerified;
      if (body.data.isVerified) {
        const [existing] = db.select().from(clientsTable).where(eq(clientsTable.id, params.data.id)).all();
        if (existing && !existing.bookingToken) {
          updateData.bookingToken = crypto.randomBytes(16).toString('hex');
        }
      }
    }
    if (body.data.note !== undefined) updateData.note = sanitizeText(body.data.note);

    const [client] = db.update(clientsTable)
      .set(updateData)
      .where(eq(clientsTable.id, params.data.id))
      .returning()
      .all();

    logAudit('admin', 'update_client', 'client', params.data.id);
    return sanitizeClientForAdmin(client);
  });

  function getPendingPatientRequests() {
    const newSignups = db.select().from(clientsTable).where(
      and(eq(clientsTable.approvalStatus, 'pending'), isNull(clientsTable.deletedAt))
    ).orderBy(desc(clientsTable.createdAt)).all().map(c => ({
      ...sanitizeClientForAdmin(c),
      requestType: 'new_signup' as const,
      requestId: null as number | null,
      requestedEmail: c.email || null,
      storedEmail: c.email || null,
      matchesExistingClient: false,
      createdAt: c.createdAt,
    }));

    const existingRequests = db.select({
      request: accountRequestsTable,
      client: clientsTable,
    })
      .from(accountRequestsTable)
      .innerJoin(clientsTable, eq(accountRequestsTable.clientId, clientsTable.id))
      .where(isNull(clientsTable.deletedAt))
      .orderBy(desc(accountRequestsTable.createdAt))
      .all()
      .map(({ request, client }) => ({
        ...sanitizeClientForAdmin(client),
        requestType: 'existing_client_request' as const,
        requestId: request.id,
        clientId: client.id,
        requestedEmail: request.email,
        storedEmail: client.email || null,
        matchesExistingClient: true,
        createdAt: request.createdAt,
      }));

    return [...newSignups, ...existingRequests].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  // Patient Registration Approval Endpoints
  app.get('/api/admin/patients/pending', async () => {
    return getPendingPatientRequests();
  });

  app.post('/api/admin/patients/:id/approve', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    const client = db.select().from(clientsTable).where(
      and(eq(clientsTable.id, params.data.id), isNull(clientsTable.deletedAt))
    ).all()[0];
    if (!client) return reply.status(404).send({ error: 'Client not found' });
    if (client.approvalStatus === 'none') {
      return reply.status(400).send({ error: 'This client has not submitted a portal signup.' });
    }

    const token = client.bookingToken || crypto.randomBytes(16).toString('hex');
    const [updated] = db.update(clientsTable).set({
      approvalStatus: 'approved',
      isVerified: true,
      bookingToken: token,
    }).where(eq(clientsTable.id, params.data.id)).returning().all();

    if (client.email) {
      const baseUrl = env.BASE_URL.replace(/\/$/, '');
      const loginUrl = `${baseUrl}/patient/login`;
      await sendPatientApprovalEmail(client.email, client.displayName, loginUrl);
    }

    logAudit('admin', 'approve_patient', 'client', params.data.id);
    return { success: true, client: sanitizeClientForAdmin(updated) };
  });

  app.post('/api/admin/patients/:id/reject', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    const updated = db.transaction((tx) => {
      const [u] = tx.update(clientsTable).set({
        approvalStatus: 'rejected',
      }).where(eq(clientsTable.id, params.data.id)).returning().all();
      revokeAllPatientSessions(params.data.id, tx);
      return u;
    });

    logAudit('admin', 'reject_patient', 'client', params.data.id);
    return { success: true, client: sanitizeClientForAdmin(updated) };
  });

  app.post('/api/admin/account-requests/:id/approve', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    const request = db.select().from(accountRequestsTable).where(eq(accountRequestsTable.id, params.data.id)).all()[0];
    if (!request) return reply.status(404).send({ error: 'Account request not found' });

    const client = db.select().from(clientsTable).where(
      and(eq(clientsTable.id, request.clientId), isNull(clientsTable.deletedAt))
    ).all()[0];
    if (!client) return reply.status(404).send({ error: 'Client not found' });

    if (!client.email || !client.email.trim()) {
      return reply.status(400).send({
        error: `Client ${client.publicId} has no email address on record. Please confirm their identity by phone and add their email address first.`,
      });
    }

    const storedEmail = client.email.trim();
    const resetToken = generateResetToken();
    const resetTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const token = client.bookingToken || crypto.randomBytes(16).toString('hex');

    const baseUrl = env.BASE_URL.replace(/\/$/, '');
    const setPasswordUrl = `${baseUrl}/patient/reset?token=${resetToken}`;
    const emailContent = buildPatientSetPasswordEmail(client.displayName, setPasswordUrl);
    let sent = false;
    try {
      sent = await sendEmail({
        to: storedEmail,
        ...emailContent,
      });
    } catch {
      sent = false;
    }

    if (!sent) {
      return reply.status(502).send({
        error: 'Could not send the set-password email. The request was kept so you can check email settings and retry.',
      });
    }

    const updated = db.transaction((tx) => {
      const [u] = tx.update(clientsTable).set({
        approvalStatus: 'approved',
        isVerified: true,
        bookingToken: token,
        resetToken,
        resetTokenExpiresAt,
      }).where(eq(clientsTable.id, client.id)).returning().all();

      tx.delete(accountRequestsTable).where(eq(accountRequestsTable.id, request.id)).run();
      return u;
    });

    logAudit('admin', 'approve_account_request', 'client', client.id);
    return { success: true, client: sanitizeClientForAdmin(updated) };
  });

  app.post('/api/admin/account-requests/:id/reject', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    const request = db.select().from(accountRequestsTable).where(eq(accountRequestsTable.id, params.data.id)).all()[0];
    if (!request) return reply.status(404).send({ error: 'Account request not found' });

    db.delete(accountRequestsTable).where(eq(accountRequestsTable.id, request.id)).run();
    logAudit('admin', 'reject_account_request', 'account_request', request.id);
    return { success: true };
  });

  // 5. Payments
  app.get('/api/admin/payments/pending', async () => {
    const pending = db.select({
      payment: paymentsTable,
      session: sessionsTable,
      client: clientsTable
    })
    .from(paymentsTable)
    .leftJoin(sessionsTable, eq(paymentsTable.sessionId, sessionsTable.id))
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(and(
      eq(paymentsTable.verified, false),
      ne(paymentsTable.status, 'rejected'),
      ne(paymentsTable.method, 'rejected')
    ))
    .all();

    return pending.map(p => ({
      id: p.payment.id,
      provider: p.payment.provider,
      reference: p.payment.reference,
      amountCents: p.payment.amountCents,
      screenshotPath: p.payment.screenshotPath,
      paidAt: p.payment.paidAt,
      timing: calculatePaymentTiming(p.payment.paidAt, p.payment.createdAt),
      session: p.session,
      client: sanitizeClientForAdmin(p.client),
    }));
  });

  app.get('/api/admin/payments/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid request' });

    const [row] = db.select({
      payment: paymentsTable,
      session: sessionsTable,
      client: clientsTable,
    })
    .from(paymentsTable)
    .leftJoin(sessionsTable, eq(paymentsTable.sessionId, sessionsTable.id))
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(eq(paymentsTable.id, params.data.id))
    .all();

    if (!row) return reply.status(404).send({ error: 'Payment not found' });

    return {
      id: row.payment.id,
      provider: row.payment.provider,
      reference: row.payment.reference,
      amountCents: row.payment.amountCents,
      screenshotPath: row.payment.screenshotPath,
      paidAt: row.payment.paidAt,
      timing: calculatePaymentTiming(row.payment.paidAt, row.payment.createdAt),
      verified: row.payment.verified,
      status: row.payment.status,
      overpaid: row.payment.overpaid,
      method: row.payment.method,
      session: row.session,
      client: sanitizeClientForAdmin(row.client),
    };
  });

  app.post('/api/admin/payments/:id/reverify', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid request' });

    const bodySchema = z.object({
      html: z.string().optional(),
      reference: z.string().optional(),
      provider: z.string().optional(),
      suffix: z.string().optional(),
    }).optional();
    const parsedBody = bodySchema.safeParse(req.body);
    const bodyData = parsedBody.success && parsedBody.data ? parsedBody.data : {};

    const paymentId = params.data.id;
    const [row] = db.select({
      payment: paymentsTable,
      session: sessionsTable,
      client: clientsTable,
    })
    .from(paymentsTable)
    .leftJoin(sessionsTable, eq(paymentsTable.sessionId, sessionsTable.id))
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(eq(paymentsTable.id, paymentId))
    .all();

    if (!row) return reply.status(404).send({ error: 'Payment not found' });

    const effectiveProvider = (bodyData.provider || row.payment.provider).trim().toLowerCase();
    const effectiveReference = (bodyData.reference || row.payment.reference).trim();

    const settings = await getSettings();
    const currentAccount = (settings.paymentAccounts || []).find(
      a => a.active && a.provider.toLowerCase() === effectiveProvider
    );
    const accountDigits = currentAccount?.accountNumber ? currentAccount.accountNumber.replace(/\D/g, '') : '';
    const defaultSuffix = effectiveProvider === 'cbe' ? accountDigits.slice(-8) : accountDigits.slice(-5);
    const suffix = bodyData.suffix?.trim() || defaultSuffix;

    let verifyRes;
    try {
      verifyRes = await verifyReceipt(effectiveProvider, effectiveReference, {
        screenshotPath: row.payment.screenshotPath || undefined,
        suffix: suffix || undefined,
        phoneNumber: row.client?.phoneE164,
        receiverAccount: currentAccount?.accountNumber,
        receiverName: currentAccount?.holderName,
        html: bodyData.html,
      });
    } catch (e: any) {
      return reply.status(500).send({ error: e.message || 'Verifier service request failed' });
    }

    if (!verifyRes.verified) {
      return reply.status(422).send({
        verified: false,
        code: verifyRes.code,
        provider: verifyRes.provider,
        message: verifyRes.error || 'Verifier did not confirm transaction automatically.',
        clientBounce: verifyRes.clientBounce,
        raw: verifyRes.raw,
      });
    }

    const receiverCheck = validateVerifiedReceiver(verifyRes, effectiveProvider, settings);
    if (!receiverCheck.valid) {
      return reply.status(422).send({
        verified: false,
        message: receiverCheck.reason,
        raw: verifyRes.raw,
      });
    }

    const dateCheck = validateVerifiedReceiptDate(verifyRes, {
      sessionCreatedAt: row.session?.createdAt,
      isSubsequentPayment: Boolean(row.session),
      holdDurationMin: settings.holdDurationMin,
      preHoldGraceMin: Math.max(settings.holdDurationMin ?? 20, 30),
    });
    if (!dateCheck.valid) {
      return reply.status(422).send({
        verified: false,
        message: dateCheck.reason,
        raw: verifyRes.raw,
      });
    }

    const txNumber = (verifyRes.transactionNumber || effectiveReference).trim();
    if (txNumber !== row.payment.reference) {
      const canonicalDup = checkGlobalReferenceDuplicate(txNumber);
      if (canonicalDup.isDuplicate) {
        return reply.status(400).send({ error: 'This verified transaction number is already linked to another payment.' });
      }
    }

    const txDate = dateCheck.paidAt || new Date();
    const verifiedAmountCents = typeof verifyRes.amountCents === 'number' ? verifyRes.amountCents : row.payment.amountCents;
    const receiverAccount = verifyRes.receiverAccount || currentAccount?.accountNumber || row.payment.receiverAccount;
    const rawResponseJson = JSON.stringify(verifyRes.raw || {});

    const txResult = db.transaction((tx) => {
      let overpaid = false;
      let sessionConfirmed = false;

      if (row.session) {
        const otherVerified = tx.select()
          .from(paymentsTable)
          .where(and(
            eq(paymentsTable.sessionId, row.session.id),
            eq(paymentsTable.verified, true),
            ne(paymentsTable.id, paymentId)
          ))
          .all();
        const totalPaidCents = otherVerified.reduce((sum, p) => sum + p.amountCents, 0) + verifiedAmountCents;
        overpaid = totalPaidCents > row.session.feeDueCents;

        if (totalPaidCents >= row.session.feeDueCents) {
          tx.update(sessionsTable)
            .set({ status: 'confirmed', holdExpiresAt: null })
            .where(eq(sessionsTable.id, row.session.id))
            .run();
          sessionConfirmed = true;
        }
      }

      const [updatedPayment] = tx.update(paymentsTable)
        .set({
          provider: effectiveProvider,
          reference: txNumber,
          amountCents: verifiedAmountCents,
          paidAt: txDate,
          receiverAccount,
          verified: true,
          status: 'verified',
          overpaid,
          method: 'auto',
          rawResponseJson,
        })
        .where(eq(paymentsTable.id, paymentId))
        .returning()
        .all();

      return { updatedPayment, sessionConfirmed };
    });

    logAudit('admin', 'reverify_payment', 'payment', paymentId);
    if (txResult.sessionConfirmed && row.session) {
      sendAppointmentConfirmation(row.session.id).catch(() => {});
    }
    return {
      success: true,
      verified: true,
      message: txResult.sessionConfirmed
        ? 'Transaction verified successfully via API and appointment confirmed!'
        : 'Transaction verified successfully via API.',
      payment: txResult.updatedPayment,
      sessionConfirmed: txResult.sessionConfirmed,
    };
  });

  app.post('/api/admin/payments/:id/confirm', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid request' });

    const paymentId = params.data.id;
    const [payment] = db.select().from(paymentsTable).where(eq(paymentsTable.id, paymentId)).all();
    if (!payment) return reply.status(404).send({ error: 'Payment not found' });

    const confirmedSessionId = db.transaction((tx) => {
      let confirmedId: number | null = null;
      let amountToSave = payment.amountCents;
      if (payment.sessionId) {
        const [session] = tx.select().from(sessionsTable).where(eq(sessionsTable.id, payment.sessionId)).all();
        if (session && amountToSave === 0) {
          amountToSave = session.feeDueCents;
        }
        if (session && ['held', 'awaiting_payment', 'needs_review'].includes(session.status)) {
          tx.update(sessionsTable)
            .set({ status: 'confirmed', holdExpiresAt: null })
            .where(eq(sessionsTable.id, payment.sessionId))
            .run();
          confirmedId = payment.sessionId;
        }
      }

      tx.update(paymentsTable)
        .set({
          verified: true,
          status: 'verified',
          method: 'manual',
          amountCents: amountToSave,
          paidAt: payment.paidAt || new Date(),
        })
        .where(eq(paymentsTable.id, paymentId))
        .run();
      return confirmedId;
    });

    logAudit('admin', 'confirm_payment', 'payment', paymentId);
    if (confirmedSessionId) {
      sendAppointmentConfirmation(confirmedSessionId).catch(() => {});
    }
    return { success: true, message: 'Payment confirmed and session confirmed.' };
  });

  app.post('/api/admin/payments/:id/reject', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid request' });

    const bodySchema = z.object({
      reason: z.string().optional(),
    }).optional();
    const parsedBody = bodySchema.safeParse(req.body);
    const reason = parsedBody.success && parsedBody.data?.reason ? sanitizeText(parsedBody.data.reason) : 'Payment rejected by administrator';

    const paymentId = params.data.id;
    const [payment] = db.select().from(paymentsTable).where(eq(paymentsTable.id, paymentId)).all();
    if (!payment) return reply.status(404).send({ error: 'Payment not found' });

    let sessionCancelled = false;
    db.transaction((tx) => {
      tx.update(paymentsTable)
        .set({
          verified: false,
          status: 'rejected',
          method: 'rejected',
          rawResponseJson: JSON.stringify({
            rejectedAt: new Date().toISOString(),
            reason,
          }),
        })
        .where(eq(paymentsTable.id, paymentId))
        .run();

      if (payment.sessionId) {
        const [session] = tx.select().from(sessionsTable).where(eq(sessionsTable.id, payment.sessionId)).all();
        const otherVerified = tx.select()
          .from(paymentsTable)
          .where(and(
            eq(paymentsTable.sessionId, payment.sessionId),
            eq(paymentsTable.verified, true),
            ne(paymentsTable.id, paymentId)
          ))
          .all();

        // Only cancel session if it is still pending/unconfirmed and has no other verified payments
        if (
          session &&
          otherVerified.length === 0 &&
          ['held', 'awaiting_payment', 'needs_review'].includes(session.status)
        ) {
          tx.update(sessionsTable)
            .set({ status: 'cancelled', holdExpiresAt: null })
            .where(eq(sessionsTable.id, payment.sessionId))
            .run();
          sessionCancelled = true;
        }
      }
    });

    logAudit('admin', 'reject_payment', 'payment', paymentId);
    return {
      success: true,
      sessionCancelled,
      message: sessionCancelled
        ? 'Payment rejected and session slot cancelled.'
        : 'Payment marked as rejected.',
    };
  });

  app.get('/api/admin/money', async () => {
    const verifiedPayments = db.select({
      payment: paymentsTable,
      client: clientsTable
    })
    .from(paymentsTable)
    .leftJoin(sessionsTable, eq(paymentsTable.sessionId, sessionsTable.id))
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(eq(paymentsTable.verified, true))
    .all();

    return verifiedPayments.map(p => ({
      id: p.payment.id,
      provider: p.payment.provider,
      reference: p.payment.reference,
      amountCents: p.payment.amountCents,
      method: p.payment.method,
      paidAt: p.payment.paidAt,
      clientName: p.client?.displayName || 'Unknown'
    }));
  });

  // 6. Image Uploads (magic-byte validated, PNG/JPG/WebP, 5MB max)
  app.post('/api/admin/upload', async (req, reply) => {
    const schema = z.object({
      imageBase64: z.string(),
      fileName: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Image base64 data is required' });

    try {
      const url = saveAdminImageUpload(parsed.data.imageBase64, parsed.data.fileName);
      return { url };
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'Upload failed' });
    }
  });

  // 7. Push notifications: key, subscribe (upsert), unsubscribe, test
  app.get('/api/admin/push/public-key', async (req, reply) => {
    const publicKey = getVapidPublicKey();
    if (!publicKey) return reply.status(503).send({ error: 'Push is not configured on the server.' });
    return { publicKey, devices: countSubscriptions() };
  });

  const pushSubscriptionSchema = z.object({
    endpoint: z.string().url().max(2048).refine(u => u.startsWith('https://'), 'Endpoint must be https'),
    keys: z.object({
      p256dh: z.string().min(1).max(256),
      auth: z.string().min(1).max(128),
    }),
  });

  app.post('/api/admin/push/subscribe', async (req, reply) => {
    const parsed = pushSubscriptionSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid push subscription' });
    const id = saveSubscription(parsed.data.endpoint, parsed.data.keys);
    logAudit('admin', 'push_subscribe', 'push_subscription', id);
    return { success: true };
  });

  app.post('/api/admin/push/unsubscribe', async (req, reply) => {
    const parsed = z.object({ endpoint: z.string().max(2048) }).safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid request' });
    removeSubscription(parsed.data.endpoint);
    return { success: true };
  });

  app.post('/api/admin/push/test', async () => {
    const delivered = await sendPushNotification({
      title: 'Notifications are on',
      body: 'You will get a prompt 4 hours before each appointment.',
      data: { url: '/adminme/' },
    });
    return { delivered };
  });

  // 8. Today Screen & Dashboard Data
  app.get('/api/admin/today', async () => {
    const nowUtc = new Date();
    // Addis Ababa is UTC+3
    const eatOffsetMs = 3 * 60 * 60 * 1000;
    const eatNow = new Date(nowUtc.getTime() + eatOffsetMs);
    const startOfTodayUtc = new Date(Date.UTC(eatNow.getUTCFullYear(), eatNow.getUTCMonth(), eatNow.getUTCDate()) - eatOffsetMs);
    const endOfTodayUtc = new Date(startOfTodayUtc.getTime() + 24 * 60 * 60 * 1000);

    const rawSessions = db.select({
      session: sessionsTable,
      client: clientsTable
    })
    .from(sessionsTable)
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(
      and(
        gte(sessionsTable.startUtc, startOfTodayUtc),
        lt(sessionsTable.startUtc, endOfTodayUtc)
      )
    )
    .all();

    const sessionIds = rawSessions.map(s => s.session.id);
    const sentReminders = sessionIds.length > 0 
      ? db.select().from(remindersTable).all().filter(r => sessionIds.includes(r.sessionId))
      : [];

    const sessions = rawSessions
      .filter(s => s.session.status !== 'cancelled')
      .map(({ session, client }) => {
        const startMs = new Date(session.startUtc).getTime();
        const diffHours = (startMs - nowUtc.getTime()) / (1000 * 60 * 60);
        const isReminderDue = session.status === 'confirmed' && diffHours >= -1 && diffHours <= 4;
        const remindersForThis = sentReminders.filter(r => r.sessionId === session.id);

        return {
          id: session.id,
          startUtc: session.startUtc,
          durationMin: session.durationMin,
          status: session.status,
          source: session.source,
          feeWaived: session.feeWaived,
          client: client ? {
            id: client.id,
            publicId: client.publicId,
            displayName: client.displayName,
            phoneE164: client.phoneE164,
            email: client.email,
            isVerified: client.isVerified,
          } : null,
          isReminderDue,
          remindersSent: remindersForThis.map(r => ({ channel: r.channel, sentAt: r.sentAt })),
        };
      })
      .sort((a, b) => new Date(a.startUtc).getTime() - new Date(b.startUtc).getTime());

    // Pending payment reviews
    const pendingPayments = db.select({
      payment: paymentsTable,
      session: sessionsTable,
      client: clientsTable,
    })
    .from(paymentsTable)
    .leftJoin(sessionsTable, eq(paymentsTable.sessionId, sessionsTable.id))
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(and(
      eq(paymentsTable.verified, false),
      ne(paymentsTable.status, 'rejected'),
      ne(paymentsTable.method, 'rejected')
    ))
    .all()
    .map(p => ({
      id: p.payment.id,
      provider: p.payment.provider,
      reference: p.payment.reference,
      amountCents: p.payment.amountCents,
      screenshotPath: p.payment.screenshotPath,
      paidAt: p.payment.paidAt,
      timing: calculatePaymentTiming(p.payment.paidAt, p.payment.createdAt),
      session: p.session,
      client: sanitizeClientForAdmin(p.client),
    }));

    // Unapplied payments (payments where sessionId is null, e.g. paid after hold expired)
    const unappliedPayments = db.select({
      payment: paymentsTable,
    })
    .from(paymentsTable)
    .where(and(
      isNull(paymentsTable.sessionId),
      ne(paymentsTable.status, 'rejected'),
      ne(paymentsTable.method, 'rejected')
    ))
    .all()
    .map(p => ({
      id: p.payment.id,
      provider: p.payment.provider,
      reference: p.payment.reference,
      amountCents: p.payment.amountCents,
      verified: p.payment.verified,
      paidAt: p.payment.paidAt,
      screenshotPath: p.payment.screenshotPath,
    }));

    // Recent reschedules / changes
    const recentChanges = db.select({
      change: sessionChangesTable,
      session: sessionsTable,
      client: clientsTable,
    })
    .from(sessionChangesTable)
    .leftJoin(sessionsTable, eq(sessionChangesTable.sessionId, sessionsTable.id))
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .orderBy(desc(sessionChangesTable.at))
    .all()
    .slice(0, 10)
    .map(c => ({
      id: c.change.id,
      sessionId: c.change.sessionId,
      fromStartUtc: c.change.fromStartUtc,
      toStartUtc: c.change.toStartUtc,
      by: c.change.by,
      at: c.change.at,
      clientName: c.client?.displayName || 'Client',
      clientPhone: c.client?.phoneE164 || '',
    }));

    // Pending patient registration approvals & existing-client account requests
    const pendingPatientApprovals = getPendingPatientRequests();

    return {
      dateEAT: eatNow.toISOString().slice(0, 10),
      sessions,
      pendingPayments,
      unappliedPayments,
      pendingPatientApprovals,
      recentChanges,
      stats: {
        totalToday: sessions.length,
        confirmedToday: sessions.filter(s => s.status === 'confirmed').length,
        attendedToday: sessions.filter(s => s.status === 'attended').length,
        pendingReviewsCount: pendingPayments.length,
      }
    };
  });

  // 9. Session Attendance Status Update (validates state transition; never auto-verifies payments)
  app.post('/api/admin/sessions/:id/attendance', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const bodySchema = z.object({ status: z.enum(['attended', 'no_show', 'confirmed', 'cancelled']) });

    const params = paramsSchema.safeParse(req.params);
    const body = bodySchema.safeParse(req.body);

    if (!params.success || !body.success) return reply.status(400).send({ error: 'Invalid status update parameters' });

    const [existing] = db.select().from(sessionsTable).where(eq(sessionsTable.id, params.data.id)).all();
    if (!existing) return reply.status(404).send({ error: 'Session not found' });

    if (
      body.data.status === 'confirmed' &&
      ['held', 'awaiting_payment', 'needs_review'].includes(existing.status)
    ) {
      return reply.status(400).send({
        error: 'Use Payment Review to confirm unpaid or pending-review bookings.',
      });
    }

    try {
      assertValidSessionTransition(existing.status, body.data.status);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }

    const [updated] = db.update(sessionsTable)
      .set({
        status: body.data.status,
        ...(body.data.status === 'confirmed' ? { holdExpiresAt: null } : {})
      })
      .where(eq(sessionsTable.id, params.data.id))
      .returning()
      .all();

    if (body.data.status === 'cancelled' && updated) {
      db.insert(sessionChangesTable).values({
        sessionId: params.data.id,
        fromStartUtc: updated.startUtc,
        toStartUtc: updated.startUtc,
        by: 'admin',
        at: new Date(),
      }).run();
    }

    logAudit('admin', `attendance_${body.data.status}`, 'session', params.data.id);
    return { success: true, session: updated };
  });

  // 10. Client 4-hour Reminder Trigger (Email or SMS)
  app.post('/api/admin/sessions/:id/notify', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const bodySchema = z.object({ channel: z.enum(['email', 'sms']) });

    const params = paramsSchema.safeParse(req.params);
    const body = bodySchema.safeParse(req.body);

    if (!params.success || !body.success) {
      return reply.status(400).send({ error: 'Invalid notification parameters' });
    }

    const [row] = db.select({
      session: sessionsTable,
      client: clientsTable,
    })
    .from(sessionsTable)
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(eq(sessionsTable.id, params.data.id))
    .all();

    if (!row || !row.session || !row.client) {
      return reply.status(404).send({ error: 'Session or client not found' });
    }

    const { session, client } = row;
    const settings = await getSettings();
    const practiceName = (settings.practiceName || '').trim();
    const location = (settings.locationText || '').trim();

    const sessionDate = new Date(session.startUtc);
    const timeStr = sessionDate.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Africa/Addis_Ababa',
    });
    const dateStr = sessionDate.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      timeZone: 'Africa/Addis_Ababa',
    });

    if (body.data.channel === 'email') {
      if (!client.email) {
        return reply.status(400).send({ error: 'Client does not have an email address recorded.' });
      }

      const emailSubject = `Appointment Reminder - ${dateStr} at ${timeStr}`;
      const emailBody = [
        `Dear ${client.displayName},`,
        '',
        `This is a neutral reminder of your scheduled appointment on ${dateStr} at ${timeStr}.`,
        ...(location ? ['', `Location: ${location}`] : []),
        '',
        'If you have any questions or require directions upon arrival, please contact the practice.',
        '',
        'Warm regards,',
        practiceName || 'Appointments',
      ].join('\n');

      const delivered = await sendEmail({
        to: client.email,
        subject: emailSubject,
        text: emailBody,
      });

      db.insert(remindersTable).values({
        sessionId: session.id,
        dueAt: session.startUtc,
        sentAt: new Date(),
        channel: 'email',
      }).run();

      return {
        success: true,
        channel: 'email',
        delivered,
        message: delivered ? `Reminder email sent to ${client.email}` : `Simulated reminder logged for ${client.email}`,
      };
    }

    if (body.data.channel === 'sms') {
      const locationPart = location ? ` Location: ${location}.` : '';
      const smsText = `Hello ${client.displayName}, this is a reminder for your appointment today at ${timeStr}.${locationPart} Please contact us if you need directions.`;
      const cleanPhone = client.phoneE164.replace(/\s+/g, '');
      const smsUrl = `sms:${cleanPhone}?&body=${encodeURIComponent(smsText)}`;

      db.insert(remindersTable).values({
        sessionId: session.id,
        dueAt: session.startUtc,
        sentAt: new Date(),
        channel: 'sms',
      }).run();

      return {
        success: true,
        channel: 'sms',
        smsUrl,
        body: smsText,
        phone: cleanPhone,
      };
    }
  });

  // 11. Client Detail View (History, Sessions, Payments)
  app.get('/api/admin/clients/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid client ID' });

    const [client] = db.select().from(clientsTable).where(eq(clientsTable.id, params.data.id)).all();
    if (!client) return reply.status(404).send({ error: 'Client not found' });

    const sessions = db.select().from(sessionsTable)
      .where(eq(sessionsTable.clientId, client.id))
      .orderBy(desc(sessionsTable.startUtc))
      .all();

    const payments = db.select({
      payment: paymentsTable,
    })
    .from(paymentsTable)
    .leftJoin(sessionsTable, eq(paymentsTable.sessionId, sessionsTable.id))
    .where(eq(sessionsTable.clientId, client.id))
    .all()
    .map(p => p.payment);

    const sessionIds = sessions.map(s => s.id);
    const changes = sessionIds.length > 0
      ? db.select().from(sessionChangesTable).all().filter(c => sessionIds.includes(c.sessionId))
      : [];

    const accountRequests = db.select().from(accountRequestsTable)
      .where(eq(accountRequestsTable.clientId, client.id))
      .orderBy(desc(accountRequestsTable.createdAt))
      .all();

    return {
      ...sanitizeClientForAdmin(client),
      sessions,
      payments,
      changes,
      accountRequests,
    };
  });

  // 11b. Client Data Export (JSON or CSV)
  app.get('/api/admin/clients/:id/export', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const querySchema = z.object({ format: z.enum(['json', 'csv']).default('json') });
    const params = paramsSchema.safeParse(req.params);
    const query = querySchema.safeParse(req.query);
    if (!params.success || !query.success) return reply.status(400).send({ error: 'Invalid export parameters' });

    const [client] = db.select().from(clientsTable).where(eq(clientsTable.id, params.data.id)).all();
    if (!client) return reply.status(404).send({ error: 'Client not found' });

    const sessions = db.select().from(sessionsTable)
      .where(eq(sessionsTable.clientId, client.id))
      .orderBy(desc(sessionsTable.startUtc))
      .all();

    const payments = db.select({ payment: paymentsTable })
      .from(paymentsTable)
      .leftJoin(sessionsTable, eq(paymentsTable.sessionId, sessionsTable.id))
      .where(eq(sessionsTable.clientId, client.id))
      .all()
      .map(p => p.payment);

    const safeClient = sanitizeClientForAdmin(client);
    logAudit('admin', 'export_client', 'client', client.id);

    if (query.data.format === 'csv') {
      const header = 'recordType,id,dateUtc,statusOrProvider,amountOrDuration,reference\n';
      const sessionRows = sessions.map(s =>
        `session,${s.id},${new Date(s.startUtc).toISOString()},${s.status},${s.durationMin}min,`
      );
      const paymentRows = payments.map(p =>
        `payment,${p.id},${p.paidAt ? new Date(p.paidAt).toISOString() : ''},${p.provider},${(p.amountCents / 100).toFixed(2)},${p.reference}`
      );
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="${client.publicId}-export.csv"`);
      return header + [...sessionRows, ...paymentRows].join('\n');
    }

    reply.header('Content-Disposition', `attachment; filename="${client.publicId}-export.json"`);
    return {
      exportedAt: new Date().toISOString(),
      client: safeClient,
      sessions,
      payments,
    };
  });

  // 12. Client Delete & Anonymization (clears all PII and auth credentials, keeps income totals)
  app.delete('/api/admin/clients/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid client ID' });

    db.transaction((tx) => {
      tx.update(clientsTable)
        .set({
          displayName: 'Deleted Client',
          phoneE164: `DELETED_${params.data.id}_${Date.now()}`,
          email: null,
          note: null,
          guardianName: null,
          bookingToken: null,
          passwordHash: null,
          googleId: null,
          resetToken: null,
          resetTokenExpiresAt: null,
          deletedAt: new Date(),
        })
        .where(eq(clientsTable.id, params.data.id))
        .run();

      revokeAllPatientSessions(params.data.id, tx);
      tx.delete(accountRequestsTable).where(eq(accountRequestsTable.clientId, params.data.id)).run();
    });

    logAudit('admin', 'delete_client', 'client', params.data.id);
    return { success: true, message: 'Client anonymized and deleted' };
  });

  // 13. Money Dashboard Analytics
  app.get('/api/admin/money/dashboard', async () => {
    const payments = db.select({
      payment: paymentsTable,
      client: clientsTable,
    })
    .from(paymentsTable)
    .leftJoin(sessionsTable, eq(paymentsTable.sessionId, sessionsTable.id))
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(eq(paymentsTable.verified, true))
    .orderBy(desc(paymentsTable.paidAt))
    .all();

    const now = new Date();
    const eatOffsetMs = 3 * 60 * 60 * 1000;
    const eatNow = new Date(now.getTime() + eatOffsetMs);
    const startOfTodayUtc = new Date(Date.UTC(eatNow.getUTCFullYear(), eatNow.getUTCMonth(), eatNow.getUTCDate()) - eatOffsetMs);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000);
    const startOfMonth = new Date(Date.UTC(eatNow.getUTCFullYear(), eatNow.getUTCMonth(), 1) - eatOffsetMs);
    const thirtyDaysAgo = new Date(startOfTodayUtc.getTime() - 29 * 86400000);
    const currentEthMonthKey = ethiopianMonth(now).key;
    let ethMonthCents = 0;
    const dated: { at: Date; amountCents: number }[] = [];

    let totalCents = 0;
    let todayCents = 0;
    let weekCents = 0;
    let monthCents = 0;
    const providerMap: Record<string, { totalCents: number; count: number }> = {};
    const dailyMap: Record<string, { amountCents: number; count: number }> = {};

    payments.forEach(({ payment }) => {
      const amount = payment.amountCents;
      totalCents += amount;

      let paidDate = new Date();
      if (payment.paidAt) {
        const d = new Date(payment.paidAt);
        if (!isNaN(d.getTime())) paidDate = d;
      } else if (payment.createdAt) {
        const d = new Date(payment.createdAt);
        if (!isNaN(d.getTime())) paidDate = d;
      }

      if (paidDate >= startOfTodayUtc) todayCents += amount;
      if (paidDate >= sevenDaysAgo) weekCents += amount;
      if (paidDate >= startOfMonth) monthCents += amount;
      if (ethiopianMonth(paidDate).key === currentEthMonthKey) ethMonthCents += amount;
      dated.push({ at: paidDate, amountCents: amount });

      if (!providerMap[payment.provider]) {
        providerMap[payment.provider] = { totalCents: 0, count: 0 };
      }
      providerMap[payment.provider].totalCents += amount;
      providerMap[payment.provider].count += 1;

      if (paidDate < thirtyDaysAgo) return;
      const dayKey = new Date(paidDate.getTime() + eatOffsetMs).toISOString().slice(0, 10);
      if (!dailyMap[dayKey]) {
        dailyMap[dayKey] = { amountCents: 0, count: 0 };
      }
      dailyMap[dayKey].amountCents += amount;
      dailyMap[dayKey].count += 1;
    });

    return {
      totals: {
        todayCents,
        weekCents,
        monthCents,
        ethMonthCents,
        totalCents,
        count: payments.length,
      },
      providerBreakdown: providerMap,
      monthlySeries: {
        gregorian: groupByMonth(dated, gregorianMonth),
        ethiopian: groupByMonth(dated, ethiopianMonth),
      },
      dailySeries: Object.entries(dailyMap).map(([date, data]) => ({
        date,
        amountEtb: data.amountCents / 100,
        count: data.count,
      })).sort((a, b) => a.date.localeCompare(b.date)),
      payments: payments.map(p => ({
        id: p.payment.id,
        provider: p.payment.provider,
        reference: p.payment.reference,
        amountCents: p.payment.amountCents,
        method: p.payment.method,
        overpaid: p.payment.overpaid,
        paidAt: p.payment.paidAt,
        clientName: p.client?.displayName || 'Unknown Client',
        clientPublicId: p.client?.publicId || '-',
      }))
    };
  });

  // 14. Recurring Weekly Series Creation (Addis-time UTC+3 math + clash/holiday flagging)
  app.post('/api/admin/series', async (req, reply) => {
    const schema = z.object({
      clientId: z.number().int(),
      weekday: z.number().int().min(0).max(6),
      startLocalTime: z.string().regex(/^\d{2}:\d{2}$/),
      durationMin: z.number().int().min(30).max(180).default(60),
      startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
      endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid series configuration' });

    const [series] = db.insert(seriesTable).values({
      clientId: parsed.data.clientId,
      weekday: parsed.data.weekday,
      startLocalTime: parsed.data.startLocalTime,
      durationMin: parsed.data.durationMin,
      startsOn: parsed.data.startsOn,
      endsOn: parsed.data.endsOn,
      active: true,
    }).returning().all();

    const { created, clashes } = await materializeSeries(series.id);

    logAudit('admin', 'create_series', 'series', series.id);
    return {
      success: true,
      series,
      materializedCount: created,
      clashes,
    };
  });

  // 15. Holidays Management
  app.get('/api/admin/holidays', async () => {
    return db.select().from(holidaysTable).all();
  });

  app.post('/api/admin/holidays/seed', async () => {
    await seedHolidays();
    return db.select().from(holidaysTable).all();
  });

  app.post('/api/admin/holidays/preload', async () => {
    await seedHolidays();
    const holis = db.select().from(holidaysTable).all();
    return { holidays: holis };
  });

  app.post('/api/admin/holidays', async (req, reply) => {
    const schema = z.object({
      date: z.string(),
      name: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid holiday' });

    const [h] = db.insert(holidaysTable).values({
      date: parsed.data.date,
      name: sanitizeText(parsed.data.name),
      active: true,
    }).returning().all();
    return h;
  });

  app.delete('/api/admin/holidays/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });
    db.delete(holidaysTable).where(eq(holidaysTable.id, params.data.id)).run();
    return { success: true };
  });

  // 16. Universal File & Document Upload (allow-listed + magic-byte validated + 5MB max)
  app.post('/api/admin/upload-file', async (req, reply) => {
    const schema = z.object({
      fileBase64: z.string(),
      fileName: z.string(),
      fileType: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'fileBase64 and fileName are required' });

    try {
      return saveAdminDocumentUpload(parsed.data.fileBase64, parsed.data.fileName);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || 'File upload failed' });
    }
  });

  // 17. Blog Posts Management
  app.get('/api/admin/posts', async () => {
    return db.select().from(postsTable).orderBy(desc(postsTable.createdAt)).all();
  });

  app.post('/api/admin/posts', async (req, reply) => {
    const schema = z.object({
      title: z.string().min(1),
      slug: z.string().optional(),
      excerpt: z.string().optional(),
      content: z.string().min(1),
      category: z.string().default('Therapy & Insights'),
      authorName: z.string().optional(),
      coverImageUrl: z.string().optional(),
      readTimeMin: z.number().int().default(4),
      published: z.boolean().default(true),
      tags: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Title and content are required' });

    let slug = parsed.data.slug ? parsed.data.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-') : '';
    if (!slug) {
      slug = parsed.data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `post-${Date.now()}`;
    }

    // Ensure unique slug
    const existing = db.select().from(postsTable).where(eq(postsTable.slug, slug)).all();
    if (existing.length > 0) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const settings = await getSettings();
    const resolvedAuthor = parsed.data.authorName !== undefined && parsed.data.authorName.trim() !== ''
      ? sanitizeText(parsed.data.authorName)
      : sanitizeText((settings.practitionerName || '').trim() || (settings.practiceName || '').trim());

    const [post] = db.insert(postsTable).values({
      title: sanitizeText(parsed.data.title),
      slug,
      excerpt: parsed.data.excerpt ? sanitizeText(parsed.data.excerpt) : null,
      content: parsed.data.content,
      category: sanitizeText(parsed.data.category),
      authorName: resolvedAuthor,
      coverImageUrl: parsed.data.coverImageUrl || null,
      readTimeMin: parsed.data.readTimeMin,
      published: parsed.data.published,
      tags: parsed.data.tags ? sanitizeText(parsed.data.tags) : null,
    }).returning().all();

    return post;
  });

  app.put('/api/admin/posts/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    const schema = z.object({
      title: z.string().optional(),
      slug: z.string().optional(),
      excerpt: z.string().optional(),
      content: z.string().optional(),
      category: z.string().optional(),
      authorName: z.string().optional(),
      coverImageUrl: z.string().optional(),
      readTimeMin: z.number().int().optional(),
      published: z.boolean().optional(),
      tags: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid update data' });

    const updates: any = {};
    if (parsed.data.title !== undefined) updates.title = sanitizeText(parsed.data.title);
    if (parsed.data.slug !== undefined) updates.slug = parsed.data.slug.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (parsed.data.excerpt !== undefined) updates.excerpt = sanitizeText(parsed.data.excerpt);
    if (parsed.data.content !== undefined) updates.content = parsed.data.content;
    if (parsed.data.category !== undefined) updates.category = sanitizeText(parsed.data.category);
    if (parsed.data.authorName !== undefined) updates.authorName = sanitizeText(parsed.data.authorName);
    if (parsed.data.coverImageUrl !== undefined) updates.coverImageUrl = parsed.data.coverImageUrl;
    if (parsed.data.readTimeMin !== undefined) updates.readTimeMin = parsed.data.readTimeMin;
    if (parsed.data.published !== undefined) updates.published = parsed.data.published;
    if (parsed.data.tags !== undefined) updates.tags = sanitizeText(parsed.data.tags);

    const [updated] = db.update(postsTable)
      .set(updates)
      .where(eq(postsTable.id, params.data.id))
      .returning()
      .all();

    return updated;
  });

  app.delete('/api/admin/posts/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    db.delete(postsTable).where(eq(postsTable.id, params.data.id)).run();
    return { success: true };
  });

  // 18. Patient Materials & Documents Management
  app.get('/api/admin/materials', async () => {
    return db.select().from(materialsTable).orderBy(desc(materialsTable.createdAt)).all();
  });

  app.post('/api/admin/materials', async (req, reply) => {
    const schema = z.object({
      title: z.string().min(1),
      description: z.string().optional(),
      fileUrl: z.string().min(1),
      fileName: z.string().min(1),
      fileSize: z.string().default('1.0 MB'),
      fileType: z.string().default('pdf'),
      category: z.string().default('Clinical Worksheet'),
      published: z.boolean().default(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Title, fileUrl, and fileName are required' });

    const [material] = db.insert(materialsTable).values({
      title: sanitizeText(parsed.data.title),
      description: parsed.data.description ? sanitizeText(parsed.data.description) : null,
      fileUrl: parsed.data.fileUrl,
      fileName: sanitizeText(parsed.data.fileName),
      fileSize: parsed.data.fileSize,
      fileType: parsed.data.fileType.toLowerCase(),
      category: sanitizeText(parsed.data.category),
      published: parsed.data.published,
      downloadCount: 0,
    }).returning().all();

    return material;
  });

  app.put('/api/admin/materials/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    const schema = z.object({
      title: z.string().optional(),
      description: z.string().optional(),
      fileUrl: z.string().optional(),
      fileName: z.string().optional(),
      fileSize: z.string().optional(),
      fileType: z.string().optional(),
      category: z.string().optional(),
      published: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid update data' });

    const updates: any = {};
    if (parsed.data.title !== undefined) updates.title = sanitizeText(parsed.data.title);
    if (parsed.data.description !== undefined) updates.description = sanitizeText(parsed.data.description);
    if (parsed.data.fileUrl !== undefined) updates.fileUrl = parsed.data.fileUrl;
    if (parsed.data.fileName !== undefined) updates.fileName = sanitizeText(parsed.data.fileName);
    if (parsed.data.fileSize !== undefined) updates.fileSize = parsed.data.fileSize;
    if (parsed.data.fileType !== undefined) updates.fileType = parsed.data.fileType.toLowerCase();
    if (parsed.data.category !== undefined) updates.category = sanitizeText(parsed.data.category);
    if (parsed.data.published !== undefined) updates.published = parsed.data.published;

    const [updated] = db.update(materialsTable)
      .set(updates)
      .where(eq(materialsTable.id, params.data.id))
      .returning()
      .all();

    return updated;
  });

  app.delete('/api/admin/materials/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.coerce.number().int() });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid ID' });

    db.delete(materialsTable).where(eq(materialsTable.id, params.data.id)).run();
    return { success: true };
  });

  // 19. Dynamic Workshops & Training Posters Management
  app.get('/api/admin/workshops', async () => {
    const settings = await getSettings();
    return settings.trainingPosters || [];
  });

  app.post('/api/admin/workshops', async (req, reply) => {
    const schema = z.object({
      title: z.string().min(1),
      date: z.string().min(1),
      category: z.enum(['latest', 'previous']).default('latest'),
      imageUrl: z.string().min(1),
      description: z.string().default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Title, date, and image URL are required' });
    }

    const settings = await getSettings();
    const newWorkshop = {
      id: `poster-${Date.now()}`,
      title: sanitizeText(parsed.data.title),
      date: sanitizeText(parsed.data.date),
      category: parsed.data.category,
      imageUrl: parsed.data.imageUrl.trim(),
      description: sanitizeText(parsed.data.description),
    };

    const updated = await updateSettings({
      trainingPosters: [newWorkshop, ...(settings.trainingPosters || [])],
    });
    return { workshop: newWorkshop, workshops: updated.trainingPosters };
  });

  app.put('/api/admin/workshops/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.string().min(1) });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid workshop ID' });

    const schema = z.object({
      title: z.string().min(1).optional(),
      date: z.string().min(1).optional(),
      category: z.enum(['latest', 'previous']).optional(),
      imageUrl: z.string().min(1).optional(),
      description: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Invalid workshop update data' });

    const settings = await getSettings();
    const list = settings.trainingPosters || [];
    const idx = list.findIndex(w => w.id === params.data.id);
    if (idx === -1) return reply.status(404).send({ error: 'Workshop not found' });

    const updatedItem = {
      ...list[idx],
      ...(parsed.data.title !== undefined ? { title: sanitizeText(parsed.data.title) } : {}),
      ...(parsed.data.date !== undefined ? { date: sanitizeText(parsed.data.date) } : {}),
      ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
      ...(parsed.data.imageUrl !== undefined ? { imageUrl: parsed.data.imageUrl.trim() } : {}),
      ...(parsed.data.description !== undefined ? { description: sanitizeText(parsed.data.description) } : {}),
    };

    const nextList = [...list];
    nextList[idx] = updatedItem;
    const updated = await updateSettings({ trainingPosters: nextList });
    return { workshop: updatedItem, workshops: updated.trainingPosters };
  });

  app.delete('/api/admin/workshops/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.string().min(1) });
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'Invalid workshop ID' });

    const settings = await getSettings();
    const nextList = (settings.trainingPosters || []).filter(w => w.id !== params.data.id);
    const updated = await updateSettings({ trainingPosters: nextList });
    return { success: true, workshops: updated.trainingPosters };
  });
}
