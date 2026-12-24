import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app';
import { updateSettings } from '../src/services/settings.service';
import { getNextWorkingSlotUtc } from './helpers';

describe('Hold-first booking (T03)', () => {
  let app: any;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
    await updateSettings({
      hourlyRateEtb: 1200,
      schedulingFeePercent: 25,
      durationsOffered: [60, 90],
      paymentAccounts: [{ id: 'a', provider: 'telebirr', accountNumber: '0900000001', holderName: 'Test Holder', active: true }],
    });
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
  });

  const details = { clientName: 'Hold First', clientPhone: '0911222333', consentAccepted: true, feeNonRefundableAccepted: true };
  const hold = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/public/holds', payload });

  it('refuses a hold without both acceptances', async () => {
    const startUtc = getNextWorkingSlotUtc(8).toISOString();
    expect((await hold({ ...details, startUtc, consentAccepted: false })).statusCode).toBe(400);
    expect((await hold({ ...details, startUtc, feeNonRefundableAccepted: undefined })).statusCode).toBe(400);
  });

  it('scales the fee for 90 minutes, reports part payment, then confirms', async () => {
    const res = await hold({ ...details, startUtc: getNextWorkingSlotUtc(9).toISOString(), durationMin: 90 });
    expect(res.statusCode).toBe(200);
    const { sessionId, holdSecret, feeEtb } = JSON.parse(res.body);
    expect(feeEtb).toBe(450);

    const status = (secret: string) => app.inject({ method: 'GET', url: `/api/public/holds/${sessionId}`, headers: { 'x-hold-secret': secret } });
    expect((await status('wrong')).statusCode).toBe(403);

    // The test verifier reports the 60 minute fee (300 ETB) for each TEST reference.
    const pay = (reference: string) => app.inject({
      method: 'POST',
      url: `/api/public/booking/${sessionId}/payment`,
      payload: { holdSecret, provider: 'telebirr', reference },
    });
    const first = JSON.parse((await pay('TEST-PART-ALPHA')).body);
    expect(first.status).toBe('awaiting_payment');
    expect(first.remainingCents).toBe(15000);

    const polled = JSON.parse((await status(holdSecret)).body);
    expect(polled.amountPaidCents).toBe(30000);
    expect(polled.remainingCents).toBe(15000);

    const second = JSON.parse((await pay('TEST-SECOND-OMEGA99')).body);
    expect(second.status).toBe('confirmed');
  });
});
