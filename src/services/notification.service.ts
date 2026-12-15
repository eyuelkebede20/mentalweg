import webpush from 'web-push';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { pushSubscriptionsTable } from '../db/schema';

type VapidKeys = { publicKey: string; privateKey: string };

let vapidKeys: VapidKeys | null = null;

function vapidFilePath(): string {
  const base = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp' : process.cwd());
  return path.resolve(base, 'vapid.json');
}

/**
 * VAPID keys must stay the same across restarts, otherwise every saved
 * subscription silently stops working. Prefer env keys; otherwise generate
 * once and persist them next to the database.
 */
function loadVapidKeys(): VapidKeys | null {
  const envPublic = process.env.VAPID_PUBLIC_KEY;
  const envPrivate = process.env.VAPID_PRIVATE_KEY;
  if (envPublic && envPrivate) return { publicKey: envPublic, privateKey: envPrivate };

  const file = vapidFilePath();
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed?.publicKey && parsed?.privateKey) return parsed;
    }
    const generated = webpush.generateVAPIDKeys();
    fs.writeFileSync(file, JSON.stringify(generated), { mode: 0o600 });
    console.warn('[Push] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set; generated keys and saved them in DATA_DIR/vapid.json.');
    return generated;
  } catch (err) {
    console.warn('[Push] Could not load or persist VAPID keys; push disabled.', (err as Error).message);
    return null;
  }
}

function ensureVapid(): VapidKeys | null {
  if (vapidKeys) return vapidKeys;
  vapidKeys = loadVapidKeys();
  if (vapidKeys) {
    const subject = process.env.VAPID_SUBJECT || `mailto:no-reply@${safeHost()}`;
    webpush.setVapidDetails(subject, vapidKeys.publicKey, vapidKeys.privateKey);
  }
  return vapidKeys;
}

function safeHost(): string {
  try {
    return new URL(process.env.BASE_URL || 'http://localhost').hostname || 'localhost';
  } catch {
    return 'localhost';
  }
}

export function getVapidPublicKey(): string | null {
  return ensureVapid()?.publicKey ?? null;
}

export function saveSubscription(endpoint: string, keys: { p256dh: string; auth: string }) {
  const existing = db.select().from(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.endpoint, endpoint)).all();
  if (existing.length > 0) {
    db.update(pushSubscriptionsTable)
      .set({ keysJson: JSON.stringify(keys) })
      .where(eq(pushSubscriptionsTable.endpoint, endpoint))
      .run();
    return existing[0].id;
  }
  const [row] = db.insert(pushSubscriptionsTable).values({ endpoint, keysJson: JSON.stringify(keys) }).returning().all();
  return row.id;
}

export function removeSubscription(endpoint: string) {
  db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.endpoint, endpoint)).run();
}

export function countSubscriptions(): number {
  return db.select().from(pushSubscriptionsTable).all().length;
}

export type PushPayload = {
  title: string;
  body: string;
  data?: { url?: string; sessionId?: number };
};

/**
 * Sends to every saved device. Returns how many deliveries the push service accepted.
 * Payloads are never logged (they can contain appointment times).
 */
export async function sendPushNotification(payload: PushPayload): Promise<number> {
  if (!ensureVapid()) return 0;
  const subscriptions = db.select().from(pushSubscriptionsTable).all();
  let delivered = 0;

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: JSON.parse(sub.keysJson) },
        JSON.stringify(payload),
        { TTL: 4 * 60 * 60 }
      );
      delivered++;
    } catch (err: any) {
      const status = err?.statusCode;
      if (status === 404 || status === 410) {
        // Subscription expired or the app was removed from the device.
        db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.id, sub.id)).run();
        console.warn(`[Push] Removed expired subscription id=${sub.id}`);
      } else {
        console.error(`[Push] Delivery failed for subscription id=${sub.id} status=${status ?? 'n/a'}`);
      }
    }
  }
  return delivered;
}
