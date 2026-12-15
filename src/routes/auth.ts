import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db';
import { adminTable } from '../db/schema';
import {
  createAdminSession,
  generateResetToken,
  getAdminFromRequest,
  hashPassword,
  revokeAdminSession,
  revokeAllAdminSessions,
  shouldUseSecureCookie,
  verifyPassword,
} from '../services/auth.service';
import { sendEmail } from '../services/email.service';
import { logAudit } from '../services/audit.service';
import { createRateLimitHook } from '../utils/rateLimit';
import { env } from '../env';

export async function authRoutes(app: FastifyInstance) {
  const authRateLimit = createRateLimitHook({ max: 10, windowMs: 15 * 60 * 1000, keyPrefix: 'admin-auth' });

  app.get('/auth/me', async (req) => {
    const admin = getAdminFromRequest(req);
    if (!admin) {
      return { authenticated: false };
    }
    return {
      authenticated: true,
      admin: { id: admin.adminId, email: admin.email },
    };
  });

  app.post('/auth/login', { preHandler: authRateLimit }, async (req, reply) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid input' });
    }

    const { email, password } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();

    const [admin] = db.select().from(adminTable).where(eq(adminTable.email, normalizedEmail)).all()
      .length > 0
      ? db.select().from(adminTable).where(eq(adminTable.email, normalizedEmail)).all()
      : db.select().from(adminTable).where(eq(adminTable.email, email.trim())).all();

    if (!admin) {
      return reply.status(401).send({ error: 'Invalid credentials' });
    }

    const isValid = await verifyPassword(password, admin.passwordHash);
    if (!isValid) {
      return reply.status(401).send({ error: 'Invalid credentials' });
    }

    const sessionId = createAdminSession(admin.id);
    const cookieData = JSON.stringify({ adminId: admin.id, sessionId });

    reply.setCookie('admin_session', cookieData, {
      path: '/',
      httpOnly: true,
      secure: shouldUseSecureCookie(req),
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60, // 30 days
      signed: true,
    });

    logAudit('admin', 'login', 'admin', admin.id);
    return { success: true, admin: { id: admin.id, email: admin.email } };
  });

  app.post('/auth/logout', async (req, reply) => {
    const admin = getAdminFromRequest(req);
    if (admin) {
      revokeAdminSession(admin.sessionId);
      logAudit('admin', 'logout', 'admin', admin.adminId);
    }
    reply.clearCookie('admin_session', { path: '/' });
    return { success: true };
  });

  app.post('/auth/forgot', { preHandler: authRateLimit }, async (req, reply) => {
    const schema = z.object({
      email: z.string().email(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Valid email is required' });
    }

    const emailInput = parsed.data.email.trim();
    const [admin] = db.select().from(adminTable).where(eq(adminTable.email, emailInput)).all();

    if (admin) {
      const resetToken = generateResetToken();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      db.update(adminTable).set({
        resetToken,
        resetTokenExpiresAt: expiresAt,
      }).where(eq(adminTable.id, admin.id)).run();

      const baseUrl = env.BASE_URL.replace(/\/$/, '');
      const resetUrl = `${baseUrl}/adminme/?resetToken=${resetToken}`;
      await sendEmail({
        to: admin.email,
        subject: 'Account Password Reset',
        text: `A password reset was requested for your admin account.\n\nUse this single-use link within 30 minutes:\n${resetUrl}\n\nIf you did not request this, ignore this message.`,
      });
      logAudit('admin', 'forgot_password', 'admin', admin.id);
    }

    return { success: true, message: 'If an account exists, a link was sent.' };
  });

  app.post('/auth/reset', { preHandler: authRateLimit }, async (req, reply) => {
    const schema = z.object({
      token: z.string().min(10),
      newPassword: z.string().min(8, 'Password must be at least 8 characters'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const now = new Date();
    const [admin] = db.select().from(adminTable).where(and(
      eq(adminTable.resetToken, parsed.data.token),
      gt(adminTable.resetTokenExpiresAt, now)
    )).all();

    if (!admin) {
      return reply.status(400).send({ error: 'Reset link is invalid or expired' });
    }

    const passwordHash = await hashPassword(parsed.data.newPassword);
    db.update(adminTable).set({
      passwordHash,
      resetToken: null,
      resetTokenExpiresAt: null,
    }).where(eq(adminTable.id, admin.id)).run();

    revokeAllAdminSessions(admin.id);
    logAudit('admin', 'reset_password', 'admin', admin.id);

    return { success: true };
  });
}
