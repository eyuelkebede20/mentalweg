import { useEffect, useState } from 'react';
import { ShieldCheck, Upload, X, Copy, Check, AlertCircle, ArrowLeft, CreditCard, Clock } from 'lucide-react';
import { type TimeConvention, formatTimeSlot } from '../utils/ethiopianTime';
import { clearPendingHold, loadPendingHold, savePendingHold, type PendingHold } from '../utils/pendingHold';

interface PaymentAccount {
  id: string;
  provider: string;
  accountNumber: string;
  holderName: string;
  instructions?: string;
}

interface Props {
  slot: { startUtc: string; durationMin: number };
  timeConvention: TimeConvention;
  feeEtb: number;
  paymentAccounts: PaymentAccount[];
  practitionerName?: string;
  subtitleText?: string;
  privacyNote?: string;
  consentText?: string;
  cancellationPolicyText?: string;
  locationText?: string;
  contactPhone?: string;
  contactEmail?: string;
  lateNoticeHours?: number;
  onSuccess: (bookingResult: any) => void;
  onBack: () => void;
  onOpenConventionModal?: () => void;
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export default function BookingPaymentForm({
  slot,
  timeConvention,
  feeEtb,
  paymentAccounts,
  practitionerName,
  subtitleText,
  privacyNote,
  consentText,
  cancellationPolicyText,
  locationText,
  contactPhone,
  contactEmail,
  lateNoticeHours = 3,
  onSuccess,
  onBack,
  onOpenConventionModal,
}: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isMinor, setIsMinor] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [feeAccepted, setFeeAccepted] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  const [hold, setHold] = useState<PendingHold | null>(() => loadPendingHold(slot.startUtc));
  const [now, setNow] = useState(() => Date.now());
  const [paidCents, setPaidCents] = useState(0);
  const [remainingCents, setRemainingCents] = useState<number | null>(null);

  const [provider, setProvider] = useState('');
  const [reference, setReference] = useState('');
  const [screenshotBase64, setScreenshotBase64] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentAccount = paymentAccounts.find(a => a.provider === provider) || paymentAccounts[0];
  const msLeft = hold ? new Date(hold.holdExpiresAt).getTime() - now : 0;
  const expired = Boolean(hold) && msLeft <= 0;

  useEffect(() => {
    if (!hold) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hold]);

  // After returning from a banking app, ask the server where this hold stands.
  useEffect(() => {
    if (!hold) return;
    fetch(`/api/public/holds/${hold.sessionId}`, { headers: { 'x-hold-secret': hold.holdSecret } })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data) return;
        if (data.status === 'confirmed' || data.status === 'needs_review') {
          finish({ sessionId: hold.sessionId, clientPublicId: hold.clientPublicId, status: data.status });
          return;
        }
        setPaidCents(data.amountPaidCents);
        if (data.amountPaidCents > 0) setRemainingCents(data.remainingCents);
      })
      .catch(() => {});
    // Only when a different hold is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hold?.sessionId]);

  const finish = (result: any) => {
    clearPendingHold();
    onSuccess({
      ...result,
      clientName: hold?.clientName || name.trim(),
      clientPhone: hold?.clientPhone || phone.trim(),
      slotStartUtc: slot.startUtc,
      feeEtb: hold?.feeEtb ?? feeEtb,
    });
  };

  const chooseAnotherTime = () => {
    clearPendingHold();
    onBack();
  };

  const showError = (message: string) => {
    setError(message);
    window.scrollTo({ top: 100, behavior: 'smooth' });
  };

  const handleCopyAccount = () => {
    if (currentAccount?.accountNumber) {
      navigator.clipboard.writeText(currentAccount.accountNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file (PNG, JPG, WebP).');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setError('Image must be under 15MB.');
      return;
    }

    setPreviewName(file.name);

    // Auto-compress and downscale image using Canvas to ensure fast upload and avoid payload limits
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const MAX_DIM = 1280;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedBase64 = canvas.toDataURL('image/jpeg', 0.85);
          setScreenshotBase64(compressedBase64);
        } else {
          // Fallback to raw FileReader
          const reader = new FileReader();
          reader.onload = () => setScreenshotBase64(reader.result as string);
          reader.readAsDataURL(file);
        }
      } catch {
        const reader = new FileReader();
        reader.onload = () => setScreenshotBase64(reader.result as string);
        reader.readAsDataURL(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => setScreenshotBase64(reader.result as string);
      reader.readAsDataURL(file);
    };
    img.src = objectUrl;
  };

  const handleHold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const digits = phone.replace(/[\s\-().]/g, '');
    if (!/^(\+251|00251|251|0)?[97]\d{8}$/.test(digits)) {
      showError('Please enter a valid Ethiopian mobile number (e.g. 09XXXXXXXX or 07XXXXXXXX).');
      return;
    }
    if (isMinor && !guardianName.trim()) {
      showError('Please enter the parent or guardian name.');
      return;
    }
    if (!termsAccepted || !feeAccepted) {
      showError('Please tick both boxes to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/holds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName: name.trim(),
          clientPhone: phone.trim(),
          clientEmail: email.trim() || undefined,
          guardianName: isMinor ? guardianName.trim() : undefined,
          startUtc: slot.startUtc,
          durationMin: slot.durationMin,
          consentAccepted: true,
          feeNonRefundableAccepted: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || 'This time could not be held. Please try another.');

      const next: PendingHold = {
        sessionId: data.sessionId,
        holdSecret: data.holdSecret,
        holdExpiresAt: data.holdExpiresAt,
        clientPublicId: data.clientPublicId,
        clientName: name.trim(),
        clientPhone: phone.trim(),
        feeEtb: data.feeEtb,
        startUtc: slot.startUtc,
        durationMin: slot.durationMin,
      };
      savePendingHold(next);
      setNow(Date.now());
      setHold(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      showError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !hold) return;
    setError(null);
    if (!reference.trim()) {
      showError('Please enter the transaction reference.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/booking/${hold.sessionId}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          holdSecret: hold.holdSecret,
          provider: currentAccount?.provider,
          reference: reference.trim(),
          screenshotBase64: screenshotBase64 || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || 'The payment could not be checked. Please try again.');

      if (data.status === 'awaiting_payment') {
        setPaidCents(data.amountPaidCents);
        setRemainingCents(data.remainingCents);
        setReference('');
        setScreenshotBase64(null);
        setPreviewName(null);
        return;
      }
      finish(data);
    } catch (err: any) {
      showError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const formattedTime = formatTimeSlot(slot.startUtc, timeConvention, slot.durationMin);
  const contactOwner = (practitionerName || '').trim() || 'the practice';
  const fee = hold?.feeEtb ?? feeEtb;
  const hoursAway = (new Date(slot.startUtc).getTime() - now) / 3600000;
  const unavailable = !hold && paymentAccounts.length === 0;

  return (
    <div className="booking-step-container">
      <div className="step-header">
        <button type="button" className="text-back-button" onClick={chooseAnotherTime}>
          <ArrowLeft className="w-4 h-4" />
          <span>Choose another time</span>
        </button>
        <span className="step-badge">Step 3 of 3</span>
        <h2>{hold ? 'Pay the scheduling fee' : 'Your details'}</h2>
        {subtitleText && <p className="step-subtitle">{subtitleText}</p>}
      </div>

      {/* Selected Session Summary Card */}
      <div className="session-summary-card">
        <div className="summary-left">
          <div className="summary-badge-row">
            <span className="summary-label">Selected Appointment</span>
            {onOpenConventionModal && (
              <button
                type="button"
                className="convention-inline-switch-btn"
                onClick={onOpenConventionModal}
              >
                <span>Clock: {timeConvention === 'ethiopian' ? 'የኢትዮጵያ ሰዓት' : 'GMT+3'}</span>
                <span className="switch-text">Switch ▾</span>
              </button>
            )}
          </div>
          <h4 className="summary-date">
            {new Date(slot.startUtc).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </h4>
          <p className="summary-time">{formattedTime.primary}</p>
          <span className="summary-secondary">{formattedTime.secondary} · {slot.durationMin} minutes, in person</span>
        </div>
        <div className="summary-right">
          <span className="fee-label">Scheduling Fee</span>
          <span className="fee-amount">ETB {fee}</span>
          <span className="fee-note">Non-refundable</span>
        </div>
      </div>

      {hoursAway <= lateNoticeHours && !expired && (
        <div className="form-alert-error" role="note">
          <Clock className="w-5 h-5 flex-shrink-0" />
          <span>
            This appointment starts soon, at {formattedTime.primary}.{locationText ? ` Address: ${locationText}.` : ''} Only book if you can arrive on time. The fee is non-refundable.
          </span>
        </div>
      )}

      {error && (
        <div className="form-alert-error" role="alert">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {unavailable ? (
        <div className="booking-form-card">
          <h3>Online booking is not available right now</h3>
          <p className="form-subtext">
            Please contact {contactOwner}{contactPhone ? ` on ${contactPhone}` : ''}{contactEmail ? ` or at ${contactEmail}` : ''}.
          </p>
        </div>
      ) : !hold ? (
        <form onSubmit={handleHold} className="booking-form-card">
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="pref-name">Preferred Name <span className="req">*</span></label>
              <input id="pref-name" type="text" required autoComplete="name" placeholder="Full name" value={name} onChange={e => setName(e.target.value)} maxLength={80} />
            </div>
            <div className="form-group">
              <label htmlFor="phone-num">Phone Number <span className="req">*</span></label>
              <input id="phone-num" type="tel" required autoComplete="tel" placeholder="09XXXXXXXX or +2519XXXXXXXX" value={phone} onChange={e => setPhone(e.target.value)} maxLength={20} />
            </div>
            <div className="form-group full-width">
              <label htmlFor="email-addr">Email Address <span className="opt">(Optional)</span></label>
              <input id="email-addr" type="email" autoComplete="email" placeholder="e.g. yourname@example.com" value={email} onChange={e => setEmail(e.target.value)} maxLength={120} />
              <span className="field-hint">For the confirmation and calendar invite.</span>
            </div>

            <label className="consent-row full-width">
              <input type="checkbox" checked={isMinor} onChange={e => setIsMinor(e.target.checked)} />
              <span>I am booking for someone under 18</span>
            </label>
            {isMinor && (
              <div className="form-group full-width">
                <label htmlFor="guardian-name">Parent or Guardian Name <span className="req">*</span></label>
                <input id="guardian-name" type="text" required value={guardianName} onChange={e => setGuardianName(e.target.value)} maxLength={100} />
              </div>
            )}

            <label className="consent-row full-width">
              <input type="checkbox" required checked={termsAccepted} onChange={e => setTermsAccepted(e.target.checked)} />
              <span>
                I accept the{' '}
                <button type="button" className="consent-link" onClick={() => setTermsOpen(true)}>terms</button>
              </span>
            </label>
            <label className="consent-row full-width">
              <input type="checkbox" required checked={feeAccepted} onChange={e => setFeeAccepted(e.target.checked)} />
              <span>I understand the scheduling fee is non-refundable</span>
            </label>
          </div>

          {privacyNote && (
            <div className="security-guarantee-note">
              <ShieldCheck className="w-5 h-5 text-emerald flex-shrink-0" />
              <span>{privacyNote}</span>
            </div>
          )}

          <div className="form-actions-row">
            <button type="button" className="btn-secondary" onClick={onBack} disabled={submitting}>Back</button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Holding your time...' : 'Hold this time and pay'}
            </button>
          </div>
        </form>
      ) : expired ? (
        <div className="booking-form-card">
          <h3>Your hold has expired</h3>
          <p className="form-subtext">
            The time was released. If you already paid, keep your reference and contact {contactOwner}. Otherwise please choose a time again.
          </p>
          <div className="form-actions-row">
            <button type="button" className="btn-primary" onClick={chooseAnotherTime}>Choose a new time</button>
          </div>
        </div>
      ) : (
        <>
          <div className="hold-countdown" role="timer">
            <Clock className="w-4 h-4" />
            <span>Time held for you: <strong>{formatCountdown(msLeft)}</strong></span>
          </div>

          {remainingCents !== null && remainingCents > 0 && (
            <div className="partial-payment-note" role="status">
              You have paid ETB {paidCents / 100} of ETB {fee}. Send the remaining <strong>ETB {remainingCents / 100}</strong> and enter that reference below.
            </div>
          )}

          <div className="payment-instructions-card">
            <div className="instruction-header">
              <CreditCard className="w-5 h-5 text-emerald" />
              <h3>Send the payment</h3>
            </div>
            <p className="instruction-text">
              Transfer <strong>ETB {remainingCents ? remainingCents / 100 : fee}</strong> to this account, then enter the reference you receive.
            </p>
        {paymentAccounts.length > 1 && (
          <div className="provider-select-row">
            {paymentAccounts.map(acc => (
              <button
                key={acc.id}
                type="button"
                className={`provider-tab-btn ${currentAccount?.provider === acc.provider ? 'active' : ''}`}
                onClick={() => setProvider(acc.provider)}
              >
                {acc.provider.toUpperCase()}
              </button>
            ))}
          </div>
        )}

        {currentAccount && (
          <div className="account-details-box">
            <div className="account-field">
              <span className="acc-lbl">Provider:</span>
              <strong className="acc-val uppercase">{currentAccount.provider}</strong>
            </div>
            <div className="account-field">
              <span className="acc-lbl">Account Number:</span>
              <span className="acc-number-row">
                <strong className="acc-val font-mono">{currentAccount.accountNumber}</strong>
                <button
                  type="button"
                  className="btn-copy"
                  onClick={handleCopyAccount}
                  title="Copy account number"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </span>
            </div>
            <div className="account-field">
              <span className="acc-lbl">Account Holder:</span>
              <strong className="acc-val">{currentAccount.holderName}</strong>
            </div>
            {currentAccount.instructions && (
              <p className="acc-extra-info">{currentAccount.instructions}</p>
            )}
          </div>
        )}
          </div>

          <form onSubmit={handleProof} className="booking-form-card">
            <div className="form-grid">
              <div className="form-group full-width">
                <label htmlFor="trans-ref">Transaction Reference <span className="req">*</span></label>
                <input id="trans-ref" type="text" required value={reference} onChange={e => setReference(e.target.value)} maxLength={100} />
                <span className="field-hint">The reference number in your bank or Telebirr message.</span>
              </div>

          {/* QR / Receipt Screenshot Upload */}
          <div className="form-group full-width">
            <label>
              Upload Payment Screenshot or QR Slip <span className="opt">(Recommended for faster validation)</span>
            </label>

            {!screenshotBase64 ? (
              <label className="upload-dropzone" htmlFor="receipt-upload">
                <Upload className="w-8 h-8 text-emerald mb-2" />
                <span className="dropzone-text">Click or drag receipt image here to upload</span>
                <span className="dropzone-hint">PNG, JPG, or WebP up to 5MB</span>
                <input
                  id="receipt-upload"
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                  className="hidden-file-input"
                />
              </label>
            ) : (
              <div className="screenshot-preview-box">
                <img src={screenshotBase64} alt="Receipt preview" className="preview-img" />
                <div className="preview-meta">
                  <span className="preview-name">{previewName || 'Receipt image attached'}</span>
                  <button
                    type="button"
                    className="btn-remove-preview"
                    onClick={() => {
                      setScreenshotBase64(null);
                      setPreviewName(null);
                    }}
                  >
                    <X className="w-4 h-4" />
                    <span>Change / Remove Image</span>
                  </button>
                </div>
              </div>
            )}
          </div>
            </div>

            <div className="form-actions-row">
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? 'Checking payment...' : 'Check payment'}
              </button>
            </div>
          </form>
        </>
      )}

      {termsOpen && (
        <div className="terms-overlay" role="dialog" aria-modal="true" aria-label="Terms" onClick={() => setTermsOpen(false)}>
          <div className="terms-dialog" onClick={e => e.stopPropagation()}>
            <h3>Terms</h3>
            {consentText && <p>{consentText}</p>}
            {cancellationPolicyText && <p>{cancellationPolicyText}</p>}
            <p>The scheduling fee is non-refundable.</p>
            <div className="form-actions-row">
              <button type="button" className="btn-secondary" onClick={() => setTermsOpen(false)}>Close</button>
              <button type="button" className="btn-primary" onClick={() => { setTermsAccepted(true); setTermsOpen(false); }}>Accept</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
