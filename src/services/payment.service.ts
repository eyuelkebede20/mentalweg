import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { paymentsTable, sessionsTable } from '../db/schema';
import { type Settings } from './settings.service';
import { type VerifyResult } from './verifier.service';
import { checkDuplicateOrNearReference } from '../utils/sanitize';

export const ALLOWED_PROVIDERS = [
  'telebirr',
  'cbe',
  'cbebirr',
  'dashen',
  'abyssinia',
  'awash',
  'mpesa',
] as const;

export const PaymentProviderSchema = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v),
  z.enum(ALLOWED_PROVIDERS, {
    error: 'Unsupported payment provider.',
  })
);

export type PaymentProvider = (typeof ALLOWED_PROVIDERS)[number];

export function normalizeAccountDigits(val?: string | null): string {
  return (val || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export function normalizePhoneAccountDigits(val?: string | null): string {
  const digits = (val || '').replace(/\D/g, '');
  if (digits.startsWith('251') && digits.length >= 12) return `0${digits.slice(3)}`;
  return digits;
}

export function normalizeName(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getAllExistingReferences(): string[] {
  return db.select({ reference: paymentsTable.reference })
    .from(paymentsTable)
    .all()
    .map(p => p.reference);
}

export function checkGlobalReferenceDuplicate(reference: string) {
  const existing = getAllExistingReferences();
  return checkDuplicateOrNearReference(reference, existing);
}

export function validateVerifiedReceiver(
  verifyRes: VerifyResult,
  provider: string,
  settings: Settings
): { valid: boolean; reason?: string } {
  const activeAccounts = (settings.paymentAccounts || []).filter(a => a.active);
  if (activeAccounts.length === 0) {
    return {
      valid: false,
      reason: 'No active receiving payment account is configured.',
    };
  }

  const providerAccounts = activeAccounts.filter(
    a => a.provider.toLowerCase() === provider.toLowerCase()
  );
  const candidateAccounts = providerAccounts.length > 0 ? providerAccounts : activeAccounts;

  const returnedAccount = normalizeAccountDigits(verifyRes.receiverAccount);
  const returnedPhoneDigits = normalizePhoneAccountDigits(verifyRes.receiverAccount);
  const returnedName = normalizeName(verifyRes.receiverName);

  if (returnedAccount) {
    const matched = candidateAccounts.some(acc => {
      const cfgRaw = normalizeAccountDigits(acc.accountNumber);
      const cfgPhone = normalizePhoneAccountDigits(acc.accountNumber);
      if (!cfgRaw) return false;
      if (cfgRaw === returnedAccount || (cfgPhone && cfgPhone === returnedPhoneDigits)) {
        return true;
      }
      // Support masked bank accounts like "****67891" or trailing digits >= 4
      const returnedDigitsOnly = returnedAccount.replace(/\D/g, '');
      const cfgDigitsOnly = cfgRaw.replace(/\D/g, '');
      if (returnedDigitsOnly.length >= 4 && cfgDigitsOnly.endsWith(returnedDigitsOnly)) {
        return true;
      }
      if (cfgDigitsOnly.length >= 4 && returnedDigitsOnly.endsWith(cfgDigitsOnly)) {
        return true;
      }
      return false;
    });

    if (!matched) {
      return {
        valid: false,
        reason: 'Payment receiver account does not match an active practice receiving account.',
      };
    }
    return { valid: true };
  }

  if (returnedName) {
    const matchedName = candidateAccounts.some(acc => {
      const holder = normalizeName(acc.holderName);
      return holder && (returnedName.includes(holder) || holder.includes(returnedName));
    });
    if (!matchedName) {
      return {
        valid: false,
        reason: 'Payment receiver name does not match the practice account holder.',
      };
    }
    return { valid: true };
  }

  return {
    valid: false,
    reason: 'Payment receipt did not include verifiable receiver account information.',
  };
}

export function validateVerifiedReceiptDate(
  verifyRes: VerifyResult,
  options: {
    sessionCreatedAt?: Date | null;
    isSubsequentPayment?: boolean;
    holdDurationMin?: number;
    preHoldGraceMin?: number;
  }
): { valid: boolean; paidAt?: Date; reason?: string } {
  if (!verifyRes.date) {
    return {
      valid: false,
      reason: 'Payment receipt did not contain a verifiable transaction timestamp.',
    };
  }

  const parsed = new Date(verifyRes.date);
  if (isNaN(parsed.getTime())) {
    return {
      valid: false,
      reason: 'Payment receipt timestamp could not be parsed.',
    };
  }

  const nowMs = Date.now();
  // Reject future-dated receipts (> 5 min clock skew)
  if (parsed.getTime() > nowMs + 5 * 60 * 1000) {
    return {
      valid: false,
      reason: 'Payment receipt timestamp is in the future.',
    };
  }

  if (options.isSubsequentPayment && options.sessionCreatedAt) {
    const createdMs = new Date(options.sessionCreatedAt).getTime();
    const graceMin = options.preHoldGraceMin ?? 1;
    if (parsed.getTime() < createdMs - graceMin * 60 * 1000) {
      return {
        valid: false,
        reason: 'Receipt timestamp predates this appointment hold.',
      };
    }
  } else {
    // One-shot booking: allow recent transfers within the hold/booking window (e.g. max(holdDurationMin, 30) min)
    const windowMin = Math.max(options.holdDurationMin ?? 20, 30);
    if (parsed.getTime() < nowMs - windowMin * 60 * 1000) {
      return {
        valid: false,
        reason: 'This receipt is too old for a new booking. Please pay after creating your booking.',
      };
    }
  }

  return { valid: true, paidAt: parsed };
}

/**
 * Records a verified payment that cannot be applied to a hold (e.g. expired hold or date mismatch)
 * with sessionId = null so the money trail is preserved for admin review.
 */
export function recordUnappliedPayment(
  tx: any,
  params: {
    provider: string;
    reference: string;
    amountCents: number;
    receiverAccount: string | null;
    paidAt: Date | null;
    rawResponseJson: string;
    screenshotPath?: string;
  }
) {
  const [payment] = tx.insert(paymentsTable).values({
    sessionId: null,
    provider: params.provider,
    reference: params.reference,
    amountCents: params.amountCents,
    receiverAccount: params.receiverAccount,
    paidAt: params.paidAt,
    verified: true,
    status: 'verified',
    overpaid: false,
    method: 'auto',
    rawResponseJson: params.rawResponseJson,
    screenshotPath: params.screenshotPath,
  }).returning().all();
  return payment;
}

export function applyVerifiedPaymentToSession(
  tx: any,
  params: {
    sessionId: number;
    expectedCents: number;
    provider: string;
    reference: string;
    amountCents: number;
    receiverAccount: string | null;
    paidAt: Date;
    method: 'auto' | 'manual';
    rawResponseJson: string;
    screenshotPath?: string;
  }
) {
  const existingVerified = tx.select()
    .from(paymentsTable)
    .where(and(eq(paymentsTable.sessionId, params.sessionId), eq(paymentsTable.verified, true)))
    .all();

  const previousVerifiedCents = existingVerified.reduce(
    (sum: number, p: any) => sum + p.amountCents,
    0
  );
  const totalVerifiedCents = previousVerifiedCents + params.amountCents;
  const overpaid = totalVerifiedCents > params.expectedCents;
  const isConfirmed = totalVerifiedCents >= params.expectedCents;

  const [payment] = tx.insert(paymentsTable).values({
    sessionId: params.sessionId,
    provider: params.provider,
    reference: params.reference,
    amountCents: params.amountCents,
    receiverAccount: params.receiverAccount,
    paidAt: params.paidAt,
    verified: true,
    status: 'verified',
    overpaid,
    method: params.method,
    rawResponseJson: params.rawResponseJson,
    screenshotPath: params.screenshotPath,
  }).returning().all();

  const finalStatus = isConfirmed ? 'confirmed' : 'awaiting_payment';
  tx.update(sessionsTable)
    .set({
      status: finalStatus,
      ...(isConfirmed ? { holdExpiresAt: null } : {}),
    })
    .where(eq(sessionsTable.id, params.sessionId))
    .run();

  return { payment, finalStatus, totalVerifiedCents, overpaid };
}
