import { useState } from 'react';
import { 
  X, 
  CheckCircle, 
  XCircle, 
  AlertTriangle, 
  Eye, 
  Copy, 
  Check, 
  ExternalLink, 
  Calendar, 
  Clock, 
  User, 
  Phone, 
  Mail, 
  FileText,
  Maximize2,
  RefreshCw
} from 'lucide-react';

export interface PaymentReviewDetails {
  id: number;
  provider: string;
  reference: string;
  amountCents: number;
  paidAt?: string | null;
  screenshotPath?: string | null;
  timing?: {
    receiptDate: string | null;
    receiptDateFormatted: string;
    timeAgoText: string;
    elapsedMinutes: number | null;
    elapsedHours: number | null;
    isStale: boolean;
    isFuture: boolean;
  } | null;
  client?: {
    displayName?: string | null;
    phoneE164?: string | null;
    email?: string | null;
    publicId?: string | null;
  } | null;
  session?: {
    id?: number | null;
    startUtc?: string | Date | null;
    durationMin?: number | null;
    status?: string | null;
    feeDueCents?: number | null;
  } | null;
}

interface PaymentReviewModalProps {
  payment: PaymentReviewDetails | null;
  isOpen: boolean;
  onClose: () => void;
  onPaymentConfirmed?: (paymentId: number) => void;
  onPaymentRejected?: (paymentId: number) => void;
}

const REJECTION_REASONS = [
  'Stale / Old Receipt (payment time is too old for this booking)',
  'Payment not received on bank statement',
  'Duplicate or already applied receipt',
  'Invalid or unverified reference code',
  'Amount transferred is incorrect',
  'Counterfeit or altered screenshot',
  'Other (specify note below)',
];

function getClientPaymentTiming(paidAt?: string | null, serverTiming?: any) {
  if (serverTiming && serverTiming.timeAgoText && serverTiming.receiptDateFormatted) {
    return serverTiming;
  }
  if (!paidAt) {
    return {
      receiptDateFormatted: 'Time not available',
      timeAgoText: 'Unknown',
      isStale: false,
      isFuture: false,
    };
  }
  const d = new Date(paidAt);
  if (isNaN(d.getTime())) {
    return {
      receiptDateFormatted: 'Invalid date format',
      timeAgoText: 'Unknown',
      isStale: false,
      isFuture: false,
    };
  }
  const diffMs = Date.now() - d.getTime();
  const mins = Math.round(diffMs / 60000);
  const hrs = parseFloat((diffMs / 3600000).toFixed(1));
  const isFuture = diffMs < -60000;
  const isStale = hrs > 24;

  let timeAgoText = '';
  if (isFuture) timeAgoText = 'Post-dated timestamp';
  else if (mins < 1) timeAgoText = 'Just now (< 1 min ago)';
  else if (mins < 60) timeAgoText = `${mins} min${mins === 1 ? '' : 's'} ago`;
  else if (hrs < 24) timeAgoText = `${Math.floor(mins / 60)}h ${mins % 60}m ago`;
  else timeAgoText = `${Math.floor(hrs / 24)} days ago`;

  return {
    receiptDateFormatted: d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Africa/Addis_Ababa',
    }),
    timeAgoText,
    isStale,
    isFuture,
  };
}

export function PaymentReviewModal({
  payment,
  isOpen,
  onClose,
  onPaymentConfirmed,
  onPaymentRejected,
}: PaymentReviewModalProps) {
  const [copiedRef, setCopiedRef] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState(REJECTION_REASONS[0]);
  const [customRejectNote, setCustomRejectNote] = useState('');
  const [actionLoading, setActionLoading] = useState<'accept' | 'reject' | 'reverify' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reverifyFeedback, setReverifyFeedback] = useState<string | null>(null);
  const [telebirrBounce, setTelebirrBounce] = useState<{ targetUrl: string } | null>(null);
  const [bounceHtml, setBounceHtml] = useState('');
  const [isZoomed, setIsZoomed] = useState(false);

  if (!isOpen || !payment) return null;

  const timing = getClientPaymentTiming(payment.paidAt, payment.timing);

  const handleCopyReference = () => {
    navigator.clipboard.writeText(payment.reference);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  };

  const handleReverify = async (bouncedHtml?: string) => {
    try {
      setActionLoading('reverify');
      setErrorMessage(null);
      setReverifyFeedback(null);
      const res = await fetch(`/api/admin/payments/${payment.id}/reverify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bouncedHtml ? { html: bouncedHtml } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.verified) {
        if (data.code === 'GEO_BLOCKED' && data.clientBounce?.targetUrl) {
          setTelebirrBounce({ targetUrl: data.clientBounce.targetUrl });
        }
        throw new Error(data.message || data.error || 'Re-verification failed. Slip could not be verified automatically.');
      }
      setTelebirrBounce(null);
      setBounceHtml('');
      setReverifyFeedback(data.message || 'Payment verified automatically via Verifier API!');
      setTimeout(() => {
        onPaymentConfirmed?.(payment.id);
        onClose();
      }, 1400);
    } catch (err: any) {
      setErrorMessage(err.message || 'Error running automatic verification');
    } finally {
      setActionLoading(null);
    }
  };

  const handleAccept = async () => {
    try {
      setActionLoading('accept');
      setErrorMessage(null);
      const res = await fetch(`/api/admin/payments/${payment.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to confirm payment.');
      }
      onPaymentConfirmed?.(payment.id);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Error confirming payment');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async () => {
    try {
      setActionLoading('reject');
      setErrorMessage(null);
      const finalReason = rejectReason === 'Other (specify note below)'
        ? (customRejectNote.trim() || 'Payment rejected by administrator')
        : rejectReason;

      const res = await fetch(`/api/admin/payments/${payment.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: finalReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reject payment.');
      }
      onPaymentRejected?.(payment.id);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Error rejecting payment');
    } finally {
      setActionLoading(null);
    }
  };

  const normalizedScreenshotUrl = payment.screenshotPath
    ? (payment.screenshotPath.startsWith('/') ? payment.screenshotPath : `/${payment.screenshotPath}`)
    : null;

  const formatSessionTime = (utcStr?: string | Date | null, durationMin = 60) => {
    if (!utcStr) return 'No appointment slot attached';
    const d = new Date(utcStr);
    return `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Africa/Addis_Ababa' })} · ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Addis_Ababa' })} (${durationMin} min)`;
  };

  const providerUpper = payment.provider.toUpperCase();
  const getProviderBadgeColor = (p: string) => {
    const low = p.toLowerCase();
    if (low.includes('telebirr')) return { bg: '#e0f2fe', text: '#0284c7', border: '#bae6fd' };
    if (low.includes('cbe')) return { bg: '#f3e8ff', text: '#7e22ce', border: '#e9d5ff' };
    if (low.includes('dashen')) return { bg: '#dbeafe', text: '#1d4ed8', border: 'color-mix(in srgb, var(--info) 40%, transparent)' };
    if (low.includes('abyssinia') || low.includes('boa')) return { bg: '#fef9c3', text: '#a16207', border: 'color-mix(in srgb, var(--warning) 40%, transparent)' };
    return { bg: 'var(--off)', text: 'var(--ink)', border: 'var(--line)' };
  };
  const providerColors = getProviderBadgeColor(payment.provider);

  return (
    <div className="admin-modal-backdrop" onClick={onClose} style={{ zIndex: 10000 }}>
      <div 
        className="admin-modal-card" role="dialog" aria-modal="true" 
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: '820px',
          width: '94%',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '12px',
          overflow: 'hidden',
          boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
        }}
      >
        {/* HEADER */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid var(--line)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--card)',
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--ink)' }}>
                Verify & Review Payment Receipt
              </h2>
              <span style={{
                fontSize: '11px',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: '12px',
                background: 'var(--warning-bg)',
                color: 'var(--warning)',
                border: '1px solid color-mix(in srgb, var(--warning) 40%, transparent)',
              }}>
                Needs Decision
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--mut)' }}>
              Inspect the client's transfer details and slip before confirming or cancelling this appointment.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--mut)',
              padding: '6px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ERROR BANNER */}
        {errorMessage && (
          <div style={{
            padding: '10px 1.5rem',
            background: 'var(--danger-bg)',
            borderBottom: '1px solid color-mix(in srgb, var(--danger) 40%, transparent)',
            color: 'var(--danger)',
            fontSize: '13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
            {telebirrBounce && (
              <div style={{
                background: 'var(--card)',
                border: '1px solid color-mix(in srgb, var(--danger) 40%, transparent)',
                borderRadius: '8px',
                padding: '10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                color: '#1e293b',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 600 }}>
                    Ethio Telecom geo-blocked cloud lookup. Open the official receipt, copy all text (Ctrl+A, Ctrl+C), and paste below:
                  </span>
                  <a
                    href={telebirrBounce.targetUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color: 'var(--info)',
                      textDecoration: 'underline',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Open Ethio Telecom Receipt
                  </a>
                </div>
                <textarea
                  rows={3}
                  placeholder="Paste copied Telebirr receipt text or HTML here..."
                  value={bounceHtml}
                  onChange={(e) => setBounceHtml(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    fontFamily: 'monospace',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    disabled={actionLoading !== null || !bounceHtml.trim()}
                    onClick={() => handleReverify(bounceHtml.trim())}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '6px',
                      border: 'none',
                      background: '#0284c7',
                      color: '#fff',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: actionLoading !== null || !bounceHtml.trim() ? 'not-allowed' : 'pointer',
                      opacity: actionLoading !== null || !bounceHtml.trim() ? 0.6 : 1,
                    }}
                  >
                    {actionLoading === 'reverify' ? 'Verifying...' : 'Verify Pasted Receipt'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* RE-VERIFY SUCCESS BANNER */}
        {reverifyFeedback && (
          <div style={{
            padding: '10px 1.5rem',
            background: 'var(--success-bg)',
            borderBottom: '1px solid color-mix(in srgb, var(--success) 40%, transparent)',
            color: 'var(--success)',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}>
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
            <span>{reverifyFeedback}</span>
          </div>
        )}

        {/* BODY */}
        <div style={{
          padding: '1.25rem 1.5rem',
          overflowY: 'auto',
          flex: 1,
          display: 'grid',
          gridTemplateColumns: normalizedScreenshotUrl ? 'repeat(auto-fit, minmax(320px, 1fr))' : '1fr',
          gap: '1.25rem',
        }}>
          {/* LEFT: PAYMENT & APPOINTMENT DETAILS */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Transfer Summary Card */}
            <div style={{
              background: 'var(--off)',
              border: '1px solid var(--line)',
              borderRadius: '8px',
              padding: '1rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{
                  padding: '3px 8px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  background: providerColors.bg,
                  color: providerColors.text,
                  border: `1px solid ${providerColors.border}`,
                }}>
                  {providerUpper}
                </span>

                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '11px', color: 'var(--mut)', display: 'block' }}>Payment Amount</span>
                  <strong style={{ fontSize: '18px', color: 'var(--acc)', fontWeight: 800 }}>
                    ETB {(payment.amountCents / 100).toFixed(2)}
                  </strong>
                </div>
              </div>

              {/* Reference */}
              <div style={{
                background: 'var(--card)',
                border: '1px solid var(--line)',
                borderRadius: '6px',
                padding: '8px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: '8px',
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--mut)', fontWeight: 600, textTransform: 'uppercase' }}>
                    Reference Number
                  </div>
                  <code style={{ fontSize: '14px', fontWeight: 700, color: 'var(--ink)' }}>
                    {payment.reference}
                  </code>
                </div>

                <button
                  type="button"
                  onClick={handleCopyReference}
                  style={{
                    background: copiedRef ? 'var(--success-bg)' : 'var(--off)',
                    border: `1px solid ${copiedRef ? 'color-mix(in srgb, var(--success) 40%, transparent)' : 'var(--line)'}`,
                    color: copiedRef ? '#059669' : 'var(--ink)',
                    padding: '5px 10px',
                    borderRadius: '5px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                  title="Copy reference code"
                >
                  {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedRef ? 'Copied' : 'Copy'}
                </button>
              </div>

              {/* Time of Payment (Now - Time on Receipt) */}
              <div style={{
                marginTop: '10px',
                padding: '10px 12px',
                borderRadius: '8px',
                background: timing.isStale ? 'var(--danger-bg)' : 'var(--success-bg)',
                border: `1px solid ${timing.isStale ? 'color-mix(in srgb, var(--danger) 40%, transparent)' : 'color-mix(in srgb, var(--success) 40%, transparent)'}`,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Clock className="w-4 h-4 text-mut" /> Time of Payment:
                  </span>
                  <strong style={{ fontSize: '13px', color: timing.isStale ? 'var(--danger)' : 'var(--success)' }}>
                    {timing.timeAgoText}
                  </strong>
                </div>

                <div style={{ fontSize: '11px', color: 'var(--mut)', marginTop: '4px' }}>
                  Time on receipt: <strong>{timing.receiptDateFormatted}</strong>
                </div>

                {timing.isStale && (
                  <div style={{ marginTop: '6px', fontSize: '11px', fontWeight: 600, color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                    Warning: Receipt is {timing.timeAgoText}. Verify whether this payment was made for this specific booking.
                  </div>
                )}
              </div>

              {payment.session?.feeDueCents !== undefined && payment.session?.feeDueCents !== null && (
                <div style={{ 
                  fontSize: '12px', 
                  marginTop: '8px', 
                  padding: '6px 10px', 
                  borderRadius: '6px', 
                  background: payment.amountCents >= payment.session.feeDueCents ? 'var(--success-bg)' : 'var(--warning-bg)',
                  color: payment.amountCents >= payment.session.feeDueCents ? 'var(--success)' : 'var(--warning)',
                  border: `1px solid ${payment.amountCents >= payment.session.feeDueCents ? 'color-mix(in srgb, var(--success) 40%, transparent)' : 'color-mix(in srgb, var(--warning) 40%, transparent)'}`,
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between',
                }}>
                  <span>Timely Rate Required:</span>
                  <strong>ETB {(payment.session.feeDueCents / 100).toFixed(2)}</strong>
                </div>
              )}
            </div>

            {/* Client Info Card */}
            <div style={{
              background: 'var(--card)',
              border: '1px solid var(--line)',
              borderRadius: '8px',
              padding: '1rem',
            }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--mut)', textTransform: 'uppercase', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <User className="w-3.5 h-3.5" /> Client Information
              </div>

              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--ink)', marginBottom: '4px' }}>
                {payment.client?.displayName || 'Client Booking'}
              </div>

              {payment.client?.phoneE164 && (
                <div style={{ fontSize: '13px', color: 'var(--ink)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Phone className="w-3.5 h-3.5 text-mut" />
                  <a href={`tel:${payment.client.phoneE164}`} style={{ color: 'var(--acc)', textDecoration: 'none', fontWeight: 600 }}>
                    {payment.client.phoneE164}
                  </a>
                </div>
              )}

              {payment.client?.email && (
                <div style={{ fontSize: '13px', color: 'var(--ink)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Mail className="w-3.5 h-3.5 text-mut" />
                  <a href={`mailto:${payment.client.email}`} style={{ color: 'var(--ink)', textDecoration: 'none' }}>
                    {payment.client.email}
                  </a>
                </div>
              )}
            </div>

            {/* Appointment Slot Details */}
            {payment.session && (
              <div style={{
                background: 'var(--card)',
                border: '1px solid var(--line)',
                borderRadius: '8px',
                padding: '1rem',
              }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--mut)', textTransform: 'uppercase', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Calendar className="w-3.5 h-3.5" /> Appointment Reserved Slot
                </div>

                <div style={{ fontSize: '13px', color: 'var(--ink)', fontWeight: 600 }}>
                  {formatSessionTime(payment.session.startUtc, payment.session.durationMin || 60)}
                </div>

                <div style={{ fontSize: '12px', color: 'var(--mut)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>Status:</span>
                  <span style={{
                    textTransform: 'capitalize',
                    fontWeight: 600,
                    color: payment.session.status === 'confirmed' ? 'var(--success)' : 'var(--warning)',
                  }}>
                    {payment.session.status?.replace('_', ' ')}
                  </span>
                  <span>·</span>
                  <span>Fee due: ETB {((payment.session.feeDueCents || payment.amountCents) / 100).toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: RECEIPT IMAGE PREVIEW */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--mut)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Eye className="w-3.5 h-3.5" /> Receipt Screenshot Slip
              </span>

              {normalizedScreenshotUrl && (
                <a
                  href={normalizedScreenshotUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    fontSize: '12px',
                    color: 'var(--acc)',
                    textDecoration: 'none',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Full Image
                </a>
              )}
            </div>

            {normalizedScreenshotUrl ? (
              <button type="button" className="reset-button" aria-label={isZoomed ? "Zoom out of receipt" : "Zoom in on receipt"} 
                style={{
                  background: '#0f1714',
                  borderRadius: '8px',
                  border: '1px solid var(--line)',
                  padding: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '260px',
                  maxHeight: '380px',
                  overflow: 'hidden',
                  position: 'relative',
                  cursor: 'pointer',
                }}
                onClick={() => setIsZoomed(!isZoomed)}
                title="Click to toggle zoom"
              >
                <img
                  src={normalizedScreenshotUrl}
                  alt="Client Transfer Receipt Slip"
                  style={{
                    maxWidth: '100%',
                    maxHeight: isZoomed ? '500px' : '360px',
                    objectFit: 'contain',
                    borderRadius: '4px',
                    transition: 'all 0.2s ease',
                  }}
                />
                <div style={{
                  position: 'absolute',
                  bottom: '8px',
                  right: '8px',
                  background: 'rgba(0,0,0,0.65)',
                  color: '#fff',
                  borderRadius: '4px',
                  padding: '4px 8px',
                  fontSize: '11px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  backdropFilter: 'blur(2px)',
                }}>
                  <Maximize2 className="w-3 h-3" />
                  {isZoomed ? 'Fit to box' : 'Zoom in'}
                </div>
              </button>
            ) : (
              <div style={{
                background: 'var(--off)',
                border: '1px dashed var(--line)',
                borderRadius: '8px',
                padding: '2.5rem 1.5rem',
                textAlign: 'center',
                color: 'var(--mut)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                height: '100%',
                minHeight: '220px',
              }}>
                <FileText className="w-10 h-10" style={{ strokeWidth: 1.5, marginBottom: '10px', opacity: 0.6 }} />
                <strong style={{ color: 'var(--ink)', fontSize: '14px', marginBottom: '4px' }}>
                  No Image Slip Uploaded
                </strong>
                <p style={{ margin: 0, fontSize: '12px', maxWidth: '280px', lineHeight: 1.4 }}>
                  The client submitted their booking with a bank reference code only without attaching a screenshot image.
                </p>
                <p style={{ margin: '8px 0 0', fontSize: '11px', color: 'var(--mut)' }}>
                  Verify this reference in your <strong>{providerUpper}</strong> transactions list before confirming.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* REJECTION REASON SELECTION PANEL (Reveals if admin clicks Reject) */}
        {showRejectForm && (
          <div style={{
            padding: '1rem 1.5rem',
            background: 'var(--danger-bg)',
            borderTop: '1px solid #fecdd3',
            borderBottom: '1px solid #fecdd3',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--danger)', fontWeight: 700, fontSize: '13px', marginBottom: '8px' }}>
              <AlertTriangle className="w-4 h-4" />
              Specify Rejection Reason (Cancels Session Reservation)
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <select
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  border: '1px solid #f43f5e',
                  background: 'var(--card)',
                  fontSize: '13px',
                  color: '#1e293b',
                }}
              >
                {REJECTION_REASONS.map(r => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>

              {rejectReason === 'Other (specify note below)' && (
                <input
                  type="text"
                  placeholder="Enter rejection explanation for practice records..."
                  value={customRejectNote}
                  onChange={(e) => setCustomRejectNote(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '6px',
                    border: '1px solid #f43f5e',
                    fontSize: '13px',
                  }}
                />
              )}

              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#9f1239' }}>
                Rejecting will mark the transfer invalid and cancel the slot, allowing other clients to book it.
              </p>
            </div>
          </div>
        )}

        {/* FOOTER ACTIONS */}
        <div style={{
          padding: '1rem 1.5rem',
          background: 'var(--off)',
          borderTop: '1px solid var(--line)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}>
          <div>
            <button
              type="button"
              onClick={onClose}
              disabled={actionLoading !== null}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: '1px solid var(--line)',
                background: 'var(--card)',
                color: 'var(--ink)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel / Close
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {!showRejectForm ? (
              <button
                type="button"
                onClick={() => setShowRejectForm(true)}
                disabled={actionLoading !== null}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: '1px solid color-mix(in srgb, var(--danger) 40%, transparent)',
                  background: 'var(--card)',
                  color: 'var(--danger)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <XCircle className="w-4 h-4" /> Cancel Booking & Reject
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowRejectForm(false)}
                  disabled={actionLoading !== null}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--line)',
                    background: 'var(--card)',
                    fontSize: '13px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={actionLoading !== null}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#dc2626',
                    color: '#fff',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <XCircle className="w-4 h-4" />
                  {actionLoading === 'reject' ? 'Rejecting...' : 'Confirm Rejection & Cancel Slot'}
                </button>
              </div>
            )}

            {!showRejectForm && (
              <>
                <button
                  type="button"
                  onClick={() => handleReverify()}
                  disabled={actionLoading !== null}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: '1px solid var(--line)',
                    background: 'var(--card)',
                    color: 'var(--ink)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                  title="Query the verifier API directly to verify this receipt automatically"
                >
                  <RefreshCw className={`w-4 h-4 ${actionLoading === 'reverify' ? 'animate-spin' : ''}`} />
                  {actionLoading === 'reverify' ? 'Verifying...' : 'Re-verify with API'}
                </button>

                <button
                  type="button"
                  onClick={handleAccept}
                  disabled={actionLoading !== null}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'var(--acc)',
                    color: 'var(--on-acc)',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 6px rgba(22, 91, 56, 0.25)',
                  }}
                >
                  <CheckCircle className="w-4 h-4" />
                  {actionLoading === 'accept' ? 'Accepting...' : 'Accept Payment & Confirm Booking'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
