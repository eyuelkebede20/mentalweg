import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '../src/db';
import { sessionsTable, paymentsTable, clientsTable, settingsTable } from '../src/db/schema';
import { getSettings } from '../src/services/settings.service';
import { verifyReceipt, parseEthiopianReceiptDate } from '../src/services/verifier.service';
import { checkDuplicateOrNearReference, calculatePaymentTiming } from '../src/utils/sanitize';
import { eq, and } from 'drizzle-orm';

describe('Payment Verifier & Timely Rate Verification Flow', () => {
  beforeEach(async () => {
    // Clear test tables
    db.delete(paymentsTable).run();
    db.delete(sessionsTable).run();
    db.delete(clientsTable).run();
  });

  it('saves transaction number, date, and money when verifier returns okay, and confirms session when meeting timely rate', async () => {
    const settings = await getSettings();
    // Default hourly rate = 1200 ETB, scheduling fee = 25% -> 300 ETB (30,000 cents)
    const timelyRateCents = Math.round(settings.hourlyRateEtb * 100 * (60 / 60) * (settings.schedulingFeePercent / 100));

    // 1. Create client and session on hold
    const [client] = db.insert(clientsTable).values({
      publicId: 'C-0099',
      displayName: 'Yonas Test',
      phoneE164: '+251911223344',
      email: 'yonas@test.et',
    }).returning().all();

    const [session] = db.insert(sessionsTable).values({
      clientId: client.id,
      startUtc: new Date(Date.now() + 86400000),
      durationMin: 60,
      status: 'held',
      source: 'public',
      feeDueCents: timelyRateCents,
      holdExpiresAt: new Date(Date.now() + 20 * 60000),
    }).returning().all();

    // 2. Call verifier with mock/test reference
    const testReference = 'TEST-TXN-12345';
    const verifyRes = await verifyReceipt('telebirr', testReference, {
      receiverAccount: '0911234567',
      receiverName: 'Dr. Hana Almaz',
    });

    expect(verifyRes.verified).toBe(true);
    expect(verifyRes.amountCents).toBeDefined();
    expect(verifyRes.date).toBeDefined();

    const txNumber = (verifyRes.transactionNumber || testReference).trim();
    const txDate = verifyRes.date ? new Date(verifyRes.date) : new Date();
    const verifiedAmountCents = verifyRes.amountCents || 0;

    // 3. Save each transaction number, date, and money into payments table
    const [payment] = db.insert(paymentsTable).values({
      sessionId: session.id,
      provider: 'telebirr',
      reference: txNumber,
      amountCents: verifiedAmountCents,
      receiverAccount: verifyRes.receiverAccount || '0911234567',
      paidAt: txDate,
      verified: true,
      method: 'auto',
      rawResponseJson: JSON.stringify(verifyRes.raw || {}),
    }).returning().all();

    // Verify fields saved in DB
    const [savedPayment] = db.select().from(paymentsTable).where(eq(paymentsTable.id, payment.id)).all();
    expect(savedPayment.reference).toBe('TEST-TXN-12345');
    expect(savedPayment.amountCents).toBe(verifiedAmountCents);
    expect(savedPayment.paidAt).toBeInstanceOf(Date);
    expect(savedPayment.verified).toBe(true);
    expect(savedPayment.method).toBe('auto');

    // 4. Check with the timely rate
    const meetsTimelyRate = savedPayment.amountCents >= session.feeDueCents;
    expect(meetsTimelyRate).toBe(true);

    if (meetsTimelyRate) {
      db.update(sessionsTable)
        .set({ status: 'confirmed', holdExpiresAt: null })
        .where(eq(sessionsTable.id, session.id))
        .run();
    }

    const [updatedSession] = db.select().from(sessionsTable).where(eq(sessionsTable.id, session.id)).all();
    expect(updatedSession.status).toBe('confirmed');
    expect(updatedSession.holdExpiresAt).toBeNull();
  });

  it('keeps status awaiting_payment when verified money is below the timely rate', async () => {
    const timelyRateCents = 30000; // 300 ETB

    const [client] = db.insert(clientsTable).values({
      publicId: 'C-0100',
      displayName: 'Bethlehem Test',
      phoneE164: '+251922334455',
    }).returning().all();

    const [session] = db.insert(sessionsTable).values({
      clientId: client.id,
      startUtc: new Date(Date.now() + 86400000),
      durationMin: 60,
      status: 'held',
      source: 'public',
      feeDueCents: timelyRateCents,
      holdExpiresAt: new Date(Date.now() + 20 * 60000),
    }).returning().all();

    // Simulated short payment (e.g. 150 ETB instead of 300 ETB timely rate)
    const partialPaymentCents = 15000;
    const partialTxDate = new Date('2026-11-01T10:30:00Z');

    const [payment] = db.insert(paymentsTable).values({
      sessionId: session.id,
      provider: 'cbe',
      reference: 'CBE-SHORT-001',
      amountCents: partialPaymentCents,
      paidAt: partialTxDate,
      verified: true,
      method: 'auto',
    }).returning().all();

    // Check with the timely rate
    const totalPaid = payment.amountCents;
    const meetsTimelyRate = totalPaid >= session.feeDueCents;
    expect(meetsTimelyRate).toBe(false);

    // Timely rate not met: status remains awaiting_payment
    const finalStatus = meetsTimelyRate ? 'confirmed' : 'awaiting_payment';
    db.update(sessionsTable)
      .set({ status: finalStatus })
      .where(eq(sessionsTable.id, session.id))
      .run();

    const [checkedSession] = db.select().from(sessionsTable).where(eq(sessionsTable.id, session.id)).all();
    expect(checkedSession.status).toBe('awaiting_payment');
    expect(session.feeDueCents - totalPaid).toBe(15000); // 150 ETB remaining
  });

  it('rejects near-duplicate references where an attacker just changes one letter', () => {
    const existingReferences = [
      'TB-9876543210',
      'FT26305XYZ89',
      'CBE-100029384756',
    ];

    // 1. Exact match (case insensitive & stripped whitespace/dashes)
    const exact1 = checkDuplicateOrNearReference('TB-9876543210', existingReferences);
    expect(exact1.isDuplicate).toBe(true);

    const exact2 = checkDuplicateOrNearReference('tb9876543210', existingReferences);
    expect(exact2.isDuplicate).toBe(true);

    // 2. Changed just one letter/digit (Levenshtein distance = 1)
    const oneLetterChanged = checkDuplicateOrNearReference('TB-9876543211', existingReferences);
    expect(oneLetterChanged.isDuplicate).toBe(false);
    expect(oneLetterChanged.isNearDuplicate).toBe(true);
    expect(oneLetterChanged.matchedRef).toBe('TB-9876543210');

    const oneLetterChanged2 = checkDuplicateOrNearReference('FT26305XYZ88', existingReferences);
    expect(oneLetterChanged2.isNearDuplicate).toBe(true);
    expect(oneLetterChanged2.matchedRef).toBe('FT26305XYZ89');

    // 3. Changed two letters on a long reference
    const twoLettersChanged = checkDuplicateOrNearReference('CBE-100029384799', existingReferences);
    expect(twoLettersChanged.isNearDuplicate).toBe(true);

    // 4. Completely different authentic reference
    const completelyDifferent = checkDuplicateOrNearReference('DASHEN-5544332211', existingReferences);
    expect(completelyDifferent.isDuplicate).toBe(false);
    expect(completelyDifferent.isNearDuplicate).toBe(false);
  });

  it('accurately calculates time of payment (now - receipt time) and flags stale receipts', () => {
    const now = Date.now();

    // 1. Payment made 15 minutes ago
    const fifteenMinsAgo = new Date(now - 15 * 60000);
    const timing1 = calculatePaymentTiming(fifteenMinsAgo);
    expect(timing1.timeAgoText).toBe('15 mins ago');
    expect(timing1.elapsedMinutes).toBe(15);
    expect(timing1.isStale).toBe(false);

    // 2. Payment made 2 hours and 30 minutes ago
    const twoHoursAgo = new Date(now - (2 * 3600000 + 30 * 60000));
    const timing2 = calculatePaymentTiming(twoHoursAgo);
    expect(timing2.timeAgoText).toBe('2h 30m ago');
    expect(timing2.isStale).toBe(false);

    // 3. Stale payment made 3 days ago (e.g. reused old receipt)
    const threeDaysAgo = new Date(now - 3 * 24 * 3600000);
    const timing3 = calculatePaymentTiming(threeDaysAgo);
    expect(timing3.timeAgoText).toBe('3 days ago');
    expect(timing3.isStale).toBe(true);

    // 4. Formatted date is populated
    expect(timing1.receiptDateFormatted).toBeDefined();
    expect(timing1.receiptDate).toBe(fifteenMinsAgo.toISOString());
  });

  it('parses Ethiopian DD-MM-YYYY HH:MM:SS timestamps in EAT (+03:00) without month/day swap', () => {
    const parsed = parseEthiopianReceiptDate('07-12-2026 15:10:11');
    expect(parsed).not.toBeNull();
    expect(parsed!.toISOString()).toBe('2026-12-07T12:10:11.000Z');
  });

  it('routes FT references via /verify with CBE 8-digit suffix, normalizes .org -> .com, and preserves errors', async () => {
    db.delete(settingsTable).run();
    db.insert(settingsTable).values({
      data: {
        verifierBaseUrl: 'https://verifier.senaycreatives.org',
        verifierApiKey: 'sn_live_test_key',
        paymentAccounts: [
          { id: 'acc-1', provider: 'telebirr', accountNumber: '0911234567', holderName: 'Dr. Hana Almaz', active: true },
          { id: 'acc-2', provider: 'cbe', accountNumber: '1000234567891', holderName: 'Dr. Hana Almaz', active: true },
        ],
      },
    }).run();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({
        success: true,
        provider: 'CBE',
        data: {
          receiptNo: 'FT26248NF4T4',
          amount: 300,
          receiverAccount: '1000234567891',
          receiverName: 'Dr. Hana Almaz',
          paymentDate: '07-12-2026 15:10:11',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    );

    const res = await verifyReceipt('telebirr', 'FT26248NF4T4', {
      suffix: '34567',
      phoneNumber: '+251954956260',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe('https://verifier.senaycreatives.com/verify');
    expect((calledInit?.headers as Record<string, string>)['x-api-key']).toBe('sn_live_test_key');
    const sentBody = JSON.parse(String(calledInit?.body));
    expect(sentBody.suffix).toBe('34567891');
    expect(sentBody.accountSuffix).toBe('34567891');

    expect(res.verified).toBe(true);
    expect(res.amountCents).toBe(30000);
    expect(res.transactionNumber).toBe('FT26248NF4T4');
    expect(res.date).toBe('2026-12-07T12:10:11.000Z');

    // Verify error and clientBounce preservation on GEO_BLOCKED
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({
        success: false,
        code: 'GEO_BLOCKED',
        provider: 'TELEBIRR',
        error: 'Could not reach Ethio Telecom receipt portal.',
        clientBounce: {
          required: true,
          targetUrl: 'https://transactioninfo.ethiotelecom.et/receipt/DL768S2IVE',
          bounceEndpoint: '/verify-telebirr',
          payloadTemplate: { reference: 'DL768S2IVE', html: '<RAW_HTML>' },
        },
      }), { status: 502, headers: { 'Content-Type': 'application/json' } })
    ).mockRejectedValueOnce(new Error('timeout'));

    const blockedRes = await verifyReceipt('telebirr', 'DL768S2IVE');
    expect(blockedRes.verified).toBe(false);
    expect(blockedRes.code).toBe('GEO_BLOCKED');
    expect(blockedRes.error).toContain('Ethio Telecom');
    expect(blockedRes.clientBounce?.targetUrl).toBe('https://transactioninfo.ethiotelecom.et/receipt/DL768S2IVE');

    fetchSpy.mockRestore();
  });
});
