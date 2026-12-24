import crypto from 'crypto';
import { addMinutes } from 'date-fns';
import { and, eq, gt, inArray } from 'drizzle-orm';
import { db } from '../db';
import { clientsTable, sessionsTable } from '../db/schema';
import { getSettings } from './settings.service';
import { assertSlotBookable, SlotValidationError } from './slot.service';
import { getNextClientPublicId } from '../utils/clientSanitize';

/** At most this many unpaid holds per phone number at once (spec §10: limit active holds per phone). */
export const MAX_ACTIVE_HOLDS_PER_PHONE = 2;

export function computeSchedulingFeeCents(
  hourlyRateEtb: number,
  durationMin: number,
  schedulingFeePercent: number
): number {
  const feeEtb = Math.round(hourlyRateEtb * (durationMin / 60) * (schedulingFeePercent / 100));
  return feeEtb * 100;
}

export async function createHold(data: {
  displayName: string;
  phoneE164: string;
  email?: string;
  guardianName?: string;
  startUtc: Date;
  durationMin: number;
  consentVersion?: string;
}) {
  const settings = await getSettings();

  return db.transaction((tx) => {
    assertSlotBookable(tx, data.startUtc, data.durationMin, { settings });

    const now = new Date();

    // Find or create client
    let [client] = tx.select().from(clientsTable).where(eq(clientsTable.phoneE164, data.phoneE164)).all();

    if (!client) {
      const publicId = getNextClientPublicId(tx);
      const insertResult = tx.insert(clientsTable).values({
        publicId,
        displayName: data.displayName,
        phoneE164: data.phoneE164,
        email: data.email,
        guardianName: data.guardianName,
        approvalStatus: 'none',
      }).returning().all();
      client = insertResult[0];
    } else {
      const activeHolds = tx.select({ id: sessionsTable.id })
        .from(sessionsTable)
        .where(and(
          eq(sessionsTable.clientId, client.id),
          inArray(sessionsTable.status, ['held', 'awaiting_payment']),
          gt(sessionsTable.holdExpiresAt, now),
        ))
        .all();
      if (activeHolds.length >= MAX_ACTIVE_HOLDS_PER_PHONE) {
        throw new SlotValidationError('You already have bookings waiting for payment. Complete them or wait for them to expire, then try again.');
      }
    }

    const feeDueCents = computeSchedulingFeeCents(
      settings.hourlyRateEtb,
      data.durationMin,
      settings.schedulingFeePercent
    );
    const holdExpiresMax = addMinutes(now, settings.holdDurationMin);
    const holdExpiresAt = data.startUtc < holdExpiresMax ? data.startUtc : holdExpiresMax;
    const holdSecret = crypto.randomBytes(24).toString('hex');

    const [session] = tx.insert(sessionsTable).values({
      clientId: client.id,
      startUtc: data.startUtc,
      durationMin: data.durationMin,
      status: 'held',
      source: 'public',
      feeDueCents,
      holdExpiresAt,
      holdSecret,
      originalStartUtc: data.startUtc,
      consentAcceptedAt: data.consentVersion ? now : null,
      consentVersion: data.consentVersion ?? null,
    }).returning().all();

    return { client, session };
  });
}
