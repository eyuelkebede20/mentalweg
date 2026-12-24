import { env } from '../env';
import { getSettings, normalizeVerifierBaseUrl, type PaymentAccountConfig } from './settings.service';
import { computeSchedulingFeeCents } from './hold.service';

export interface VerifyResult {
  verified: boolean;
  amountCents?: number;
  transactionNumber?: string;
  receiverAccount?: string;
  receiverName?: string;
  date?: string;
  provider?: string;
  code?: string;
  clientBounce?: any;
  raw?: any;
  error?: string;
}

export interface VerifyOptions {
  screenshotPath?: string;
  suffix?: string;
  phoneNumber?: string;
  receiverAccount?: string;
  receiverName?: string;
  html?: string;
}

const PROVIDER_ENDPOINT_MAP: Record<string, string> = {
  telebirr: '/verify-telebirr',
  cbe: '/verify-cbe',
  dashen: '/verify-dashen',
  abyssinia: '/verify-abyssinia',
  awash: '/verify-awash',
  cbebirr: '/verify-cbebirr',
  mpesa: '/verify-mpesa',
};

/**
 * Parses Ethiopian bank timestamps (Telebirr DD-MM-YYYY HH:MM:SS, ISO-8601, etc.)
 * into an accurate Date in EAT (UTC+03:00).
 */
export function parseEthiopianReceiptDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  if (!str) return null;

  // 1. DD-MM-YYYY HH:mm(:ss) (Telebirr / local banks, EAT = UTC+03:00)
  const dmy = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) {
    const [, dd, mm, yyyy, hh = '00', min = '00', ss = '00'] = dmy;
    const d = new Date(`${yyyy}-${mm}-${dd}T${hh.padStart(2, '0')}:${min}:${ss}+03:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // 2. YYYY-MM-DD HH:mm(:ss) without timezone (assume EAT UTC+03:00)
  const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})[\sT](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (ymd) {
    const [, yyyy, mm, dd, hh, min, ss = '00'] = ymd;
    const d = new Date(`${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+03:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // 3. ISO-8601 with timezone or English month format
  const fallback = new Date(str);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function normalizePhone251(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('251')) return digits;
  if (digits.startsWith('09') || digits.startsWith('07')) return `251${digits.slice(1)}`;
  return digits;
}

function inferProviderFromReference(reference: string, selectedProvider: string): string {
  const trimmed = reference.trim();
  const upper = trimmed.toUpperCase();

  if (/transactioninfo\.ethiotelecom\.et/i.test(trimmed)) return 'telebirr';
  if (/mbreciept\.cbe\.com\.et|apps\.cbe\.com\.et/i.test(trimmed)) return 'cbe';
  if (/cs\.bankofabyssinia\.com/i.test(trimmed)) return 'abyssinia';
  if (/receipts?\.dashen(?:banksc|superapp)\.com/i.test(trimmed)) return 'dashen';
  if (/awashpay\.awashbank\.com/i.test(trimmed) || /^-[A-Za-z0-9]+-[A-Za-z0-9]+$/i.test(trimmed)) return 'awash';

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed) || /^(?:v\d{1,2}-|fHCx)/i.test(trimmed)) {
    return 'cbe';
  }
  if (/^FT[0-9A-Z]{8,}/i.test(upper)) {
    return selectedProvider === 'abyssinia' ? 'abyssinia' : 'cbe';
  }
  if (/^DB[0-9A-Z]{8,}$/i.test(upper)) return 'dashen';
  if (/^(?:BOA|APOLLO)[0-9A-Z]{6,}$/i.test(upper)) return 'abyssinia';
  if (/^CB[0-9A-Z]{8,}$/i.test(upper)) return 'cbebirr';
  if (/^TB[0-9A-Z]{6,}$/i.test(upper) || (/^D[A-Z0-9]{9,11}$/.test(upper) && /\d/.test(upper))) {
    return 'telebirr';
  }

  return selectedProvider;
}

function resolveSuffixForProvider(
  provider: string,
  explicitSuffix: string | undefined,
  accounts: PaymentAccountConfig[] | undefined
): string | undefined {
  const account = (accounts || []).find(a => a.provider.toLowerCase() === provider.toLowerCase());
  const digits = account?.accountNumber ? account.accountNumber.replace(/\D/g, '') : '';
  if (digits) {
    if (provider === 'cbe' && digits.length >= 8) return digits.slice(-8);
    if (provider === 'abyssinia' && digits.length >= 5) return digits.slice(-5);
  }
  return explicitSuffix;
}

async function tryServerTelebirrBounce(
  baseUrl: string,
  apiKey: string,
  reference: string,
  clientBounce: any
): Promise<VerifyResult | null> {
  const targetUrl = clientBounce?.targetUrl;
  if (!targetUrl || typeof targetUrl !== 'string') return null;

  try {
    const fetchRes = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
      signal: AbortSignal.timeout(4500),
    });

    if (!fetchRes.ok) return null;
    const html = await fetchRes.text();
    if (!html || html.length < 50) return null;

    if (/This request is not correct|Request Not Found/i.test(html)) {
      return {
        verified: false,
        code: 'RECEIPT_NOT_FOUND',
        provider: 'TELEBIRR',
        error: 'Ethio Telecom reported this transaction reference does not exist.',
      };
    }

    const bouncePath = clientBounce?.bounceEndpoint || '/verify-telebirr';
    const bounceUrl = bouncePath.startsWith('http') ? bouncePath : `${baseUrl}${bouncePath}`;
    const bounceRef = clientBounce?.payloadTemplate?.reference || reference;

    const bounceRes = await fetch(bounceUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({ reference: bounceRef, html }),
      signal: AbortSignal.timeout(8000),
    });

    const bounceData = await bounceRes.json().catch(() => null);
    if (bounceRes.ok && bounceData) {
      const parsed = parseVerifierResponse(bounceData);
      if (parsed.verified) return parsed;
    }
    if (bounceData) {
      return {
        verified: false,
        code: bounceData.code,
        provider: bounceData.provider || 'TELEBIRR',
        error: bounceData.error,
        raw: bounceData,
      };
    }
  } catch {
    // Backend itself cannot reach transactioninfo.ethiotelecom.et (geo-blocked/timeout)
  }

  return null;
}

export async function verifyReceipt(
  provider: string,
  reference: string,
  screenshotPathOrOptions?: string | VerifyOptions
): Promise<VerifyResult> {
  const options: VerifyOptions = typeof screenshotPathOrOptions === 'string'
    ? { screenshotPath: screenshotPathOrOptions }
    : (screenshotPathOrOptions || {});

  const trimmedRef = reference.trim();
  const normalizedProvider = provider.toLowerCase().trim();

  const settings = await getSettings().catch(() => null);

  // 1. Instant check for test/mock references ONLY in automated test environments
  const isTestEnv = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';
  if (
    isTestEnv &&
    (trimmedRef.toUpperCase().startsWith('TEST') || trimmedRef.toUpperCase().startsWith('MOCK'))
  ) {
    const activeAcc = (settings?.paymentAccounts || []).find(
      a => a.active && a.provider.toLowerCase() === normalizedProvider
    );
    const feeCents = settings
      ? computeSchedulingFeeCents(
          settings.hourlyRateEtb,
          settings.durationsOffered?.[0] ?? 60,
          settings.schedulingFeePercent
        )
      : 0;
    return {
      verified: true,
      amountCents: feeCents,
      transactionNumber: trimmedRef,
      receiverAccount: options.receiverAccount || activeAcc?.accountNumber || '',
      receiverName: options.receiverName || activeAcc?.holderName || '',
      date: new Date().toISOString(),
      raw: { test: true, reference: trimmedRef, provider: normalizedProvider }
    };
  }

  const primaryBaseUrl = normalizeVerifierBaseUrl(settings?.verifierBaseUrl);
  const envBaseUrl = normalizeVerifierBaseUrl(env.VERIFIER_BASE_URL);
  const apiKey = (settings?.verifierApiKey || env.VERIFIER_API_KEY || '').trim();

  const candidateUrls = [primaryBaseUrl, envBaseUrl].filter(
    (url, index, arr) => Boolean(url) && arr.indexOf(url) === index
  );
  if (candidateUrls.length === 0) {
    return {
      verified: false,
      code: 'UPSTREAM_UNAVAILABLE',
      error: 'Automatic payment verification is not configured. Submitted for manual review.',
    };
  }

  const effectiveProvider = inferProviderFromReference(trimmedRef, normalizedProvider);
  const useUniversalFirst = effectiveProvider !== normalizedProvider || !PROVIDER_ENDPOINT_MAP[effectiveProvider];
  const resolvedSuffix = resolveSuffixForProvider(effectiveProvider, options.suffix, settings?.paymentAccounts);

  const payload: Record<string, any> = {
    reference: trimmedRef,
  };

  if (resolvedSuffix) {
    payload.suffix = resolvedSuffix;
    payload.accountSuffix = resolvedSuffix;
  }
  if (options.phoneNumber) {
    payload.phoneNumber = effectiveProvider === 'cbebirr'
      ? normalizePhone251(options.phoneNumber)
      : options.phoneNumber;
  }
  if (options.html) {
    payload.html = options.html;
  }
  if (effectiveProvider === 'cbebirr') {
    payload.receiptNumber = trimmedRef;
  }

  const DEFINITIVE_CODES = new Set([
    'RECEIPT_NOT_FOUND',
    'INVALID_REFERENCE',
    'ASSERTION_FAILED',
    'PARSE_FAILED',
    'UNAUTHORIZED',
  ]);

  let lastFailure: VerifyResult | null = null;

  for (const baseUrl of candidateUrls) {
    const primaryEndpoint = useUniversalFirst
      ? `${baseUrl}/verify`
      : `${baseUrl}${PROVIDER_ENDPOINT_MAP[effectiveProvider]}`;

    const endpointsToTry = [primaryEndpoint];
    if (primaryEndpoint !== `${baseUrl}/verify`) {
      endpointsToTry.push(`${baseUrl}/verify`);
    }

    let networkErrorOnBase = false;

    for (const endpoint of endpointsToTry) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        });

        const data: any = await res.json().catch(() => null);

        if (res.status === 401 || res.status === 403) {
          return {
            verified: false,
            code: 'UNAUTHORIZED',
            error: data?.error || 'Verifier rejected the API key (HTTP 401/403).',
            raw: data,
          };
        }

        if (res.ok && data) {
          const parsed = parseVerifierResponse(data);
          if (parsed.verified) {
            return parsed;
          }
          return {
            verified: false,
            code: data.code,
            error: data.error || parsed.error,
            provider: data.provider,
            raw: data,
          };
        }

        if (data?.code === 'GEO_BLOCKED' && data?.clientBounce?.required) {
          const bounceAttempt = await tryServerTelebirrBounce(baseUrl, apiKey, trimmedRef, data.clientBounce);
          if (bounceAttempt) {
            return bounceAttempt;
          }
          return {
            verified: false,
            code: 'GEO_BLOCKED',
            provider: data.provider || 'TELEBIRR',
            error: data.error || 'Ethio Telecom receipt portal timed out or is geo-blocked from the server.',
            clientBounce: data.clientBounce,
            raw: data,
          };
        }

        if (data?.code && DEFINITIVE_CODES.has(data.code)) {
          return {
            verified: false,
            code: data.code,
            provider: data.provider,
            error: data.error || 'Verification failed.',
            raw: data,
          };
        }

        lastFailure = {
          verified: false,
          code: data?.code,
          provider: data?.provider,
          error: data?.error || `Verifier endpoint returned HTTP ${res.status}`,
          raw: data,
        };
      } catch (err: any) {
        networkErrorOnBase = true;
        lastFailure = {
          verified: false,
          code: 'UPSTREAM_UNAVAILABLE',
          error: err?.message || 'Failed to reach Verifier microservice.',
        };
      }
    }

    if (!networkErrorOnBase && lastFailure) {
      return lastFailure;
    }
  }

  return lastFailure || {
    verified: false,
    raw: { message: 'Verifier did not confirm transaction automatically' }
  };
}

function parseVerifierResponse(data: any): VerifyResult {
  if (!data) return { verified: false };

  const isSuccess = data.success === true || data.status === 'success' || data.status === 'ok';
  if (!isSuccess) {
    return { verified: false, code: data.code, raw: data, error: data.error };
  }

  const details = data.data || data;

  // Amount extraction across Telebirr, CBE, Dashen, Abyssinia, Awash, CBE Birr, M-Pesa
  let amountCents: number | undefined;
  if (typeof details.amount === 'number') {
    amountCents = Math.round(details.amount * 100);
  } else if (typeof details.transactionAmount === 'number') {
    amountCents = Math.round(details.transactionAmount * 100);
  } else if (typeof details.total === 'number') {
    amountCents = Math.round(details.total * 100);
  } else if (typeof data.amount === 'number') {
    amountCents = Math.round(data.amount * 100);
  } else if (typeof data.total === 'number') {
    amountCents = Math.round(data.total * 100);
  } else if (typeof data.transactionAmount === 'number') {
    amountCents = Math.round(data.transactionAmount * 100);
  } else if (details.settledAmount) {
    const num = parseFloat(String(details.settledAmount).replace(/[^\d.]/g, ''));
    if (!isNaN(num)) amountCents = Math.round(num * 100);
  } else if (details.totalPaidAmount) {
    const num = parseFloat(String(details.totalPaidAmount).replace(/[^\d.]/g, ''));
    if (!isNaN(num)) amountCents = Math.round(num * 100);
  } else if (details.amountFormatted) {
    const num = parseFloat(String(details.amountFormatted).replace(/[^\d.]/g, ''));
    if (!isNaN(num)) amountCents = Math.round(num * 100);
  } else if (details.amount) {
    const num = parseFloat(String(details.amount).replace(/[^\d.]/g, ''));
    if (!isNaN(num)) amountCents = Math.round(num * 100);
  }

  const receiverAccount =
    details.receiverAccount ||
    details.creditedPartyAccountNo ||
    details.creditAccountNo ||
    details.creditAccount ||
    details.phoneNo ||
    data.receiverAccount;
  const receiverName =
    details.receiver ||
    details.receiverName ||
    details.creditedPartyName ||
    details.creditAccountHolder ||
    data.receiver ||
    data.receiverName;
  const rawDate =
    details.date ||
    details.paymentDate ||
    details.transactionDate ||
    details.transactionTime ||
    details.dateTime ||
    details.timestamp ||
    data.date ||
    data.transactionDate;
  const transactionNumber =
    details.receiptNo ||
    details.transactionReference ||
    details.transactionId ||
    details.transactionNumber ||
    details.transNo ||
    details.reference ||
    details.receiptNumber ||
    details.txnId ||
    data.receiptNo ||
    data.transactionId ||
    data.reference;

  const parsedDate = parseEthiopianReceiptDate(rawDate);
  const parsedDateIso = parsedDate ? parsedDate.toISOString() : undefined;

  return {
    verified: true,
    amountCents,
    transactionNumber: transactionNumber ? String(transactionNumber).trim() : undefined,
    receiverAccount,
    receiverName,
    provider: data.provider || details.provider,
    date: parsedDateIso,
    raw: data
  };
}
