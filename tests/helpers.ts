import { db } from '../src/db';
import { adminTable } from '../src/db/schema';
import { hashPassword } from '../src/services/auth.service';
import { eq } from 'drizzle-orm';

export async function loginTestAdmin(app: any): Promise<Record<string, string>> {
  const email = 'test-admin@yerasweg.et';
  const password = 'TestAdminPassword123!';

  const existing = db.select().from(adminTable).where(eq(adminTable.email, email)).all();
  if (existing.length === 0) {
    const passwordHash = await hashPassword(password);
    db.insert(adminTable).values({ email, passwordHash }).run();
  }

  const res = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password },
  });

  if (res.statusCode !== 200) {
    throw new Error(`Test admin login failed: ${res.statusCode} ${res.body}`);
  }

  const adminCookie = res.cookies.find((c: any) => c.name === 'admin_session');
  if (!adminCookie) {
    throw new Error('admin_session cookie missing from login response');
  }

  return { admin_session: adminCookie.value };
}

/**
 * Returns a future weekday (Monday-Friday) at 10:00 UTC (13:00 EAT),
 * guaranteed to fall inside default 09:00-17:00 EAT working hours.
 */
export function getNextWorkingSlotUtc(daysAhead = 3): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  d.setUTCHours(10, 0, 0, 0);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d;
}
