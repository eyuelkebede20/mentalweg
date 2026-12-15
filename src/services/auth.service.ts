import argon2 from 'argon2';
import crypto from 'crypto';
import { FastifyReply, FastifyRequest } from 'fastify';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db';
import { adminSessionsTable, adminTable } from '../db/schema';
import { env } from '../env';

const ADMIN_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function generateResetToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function shouldUseSecureCookie(req: FastifyRequest): boolean {
  if (env.NODE_ENV === 'production') {
    return req.protocol === 'https' || env.BASE_URL.startsWith('https://');
  }
  return req.protocol === 'https';
}

export function createAdminSession(adminId: number): string {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_MS);
  db.insert(adminSessionsTable).values({
    id: sessionId,
    adminId,
    expiresAt,
  }).run();
  return sessionId;
}

export function revokeAdminSession(sessionId: string): void {
  db.delete(adminSessionsTable).where(eq(adminSessionsTable.id, sessionId)).run();
}

export function revokeAllAdminSessions(adminId: number): void {
  db.delete(adminSessionsTable).where(eq(adminSessionsTable.adminId, adminId)).run();
}

export interface AuthenticatedAdmin {
  adminId: number;
  email: string;
  sessionId: string;
}

export function getAdminFromRequest(req: FastifyRequest): AuthenticatedAdmin | null {
  const cookie = req.cookies?.admin_session;
  if (!cookie) return null;

  const unsigned = req.unsignCookie(cookie);
  if (!unsigned.valid || !unsigned.value) return null;

  let parsed: { adminId?: number; sessionId?: string };
  try {
    parsed = JSON.parse(unsigned.value);
  } catch {
    return null;
  }

  if (!parsed.adminId || !parsed.sessionId) return null;

  const now = new Date();
  const row = db.select({
    session: adminSessionsTable,
    admin: adminTable,
  })
    .from(adminSessionsTable)
    .innerJoin(adminTable, eq(adminSessionsTable.adminId, adminTable.id))
    .where(and(
      eq(adminSessionsTable.id, parsed.sessionId),
      eq(adminSessionsTable.adminId, parsed.adminId),
      gt(adminSessionsTable.expiresAt, now)
    ))
    .all()[0];

  if (!row) return null;

  return {
    adminId: row.admin.id,
    email: row.admin.email,
    sessionId: row.session.id,
  };
}

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return reply.status(401).send({ error: 'Authentication required' });
  }
  (req as any).admin = admin;
}
