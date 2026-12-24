import { CheckCircle2, MapPin, Download, ArrowRight, ShieldCheck, Clock } from 'lucide-react';
import { type TimeConvention, formatTimeSlot, formatEthiopianCalendarDate } from '../utils/ethiopianTime';

interface Props {
  bookingResult: {
    sessionId: number;
    clientPublicId: string;
    clientName: string;
    clientPhone: string;
    slotStartUtc: string;
    status: string;
    feeEtb: number;
    message?: string;
    transactionNumber?: string;
    amountPaidEtb?: number;
    timelyRateEtb?: number;
  };
  timeConvention: TimeConvention;
  locationText: string;
  practiceName?: string;
  practitionerName?: string;
  durationMin?: number;
  arriveNote?: string;
  locationNote?: string;
  privacyNote?: string;
  onDone: () => void;
  onOpenConventionModal?: () => void;
}

export default function BookingConfirmation({
  bookingResult,
  timeConvention,
  locationText,
  practiceName = '',
  practitionerName = '',
  durationMin = 60,
  arriveNote,
  locationNote,
  privacyNote,
  onDone,
  onOpenConventionModal,
}: Props) {
  const { sessionId, clientPublicId, clientName, slotStartUtc, status, message } = bookingResult;
  const isConfirmed = status === 'confirmed';
  const timeFormatted = formatTimeSlot(slotStartUtc, timeConvention, durationMin);
  const startDate = new Date(slotStartUtc);
  const ownerLabel = (practitionerName || '').trim() || (practiceName || '').trim() || 'the practice';

  // Generate .ics calendar download
  const handleDownloadIcs = () => {
    const end = new Date(startDate.getTime() + durationMin * 60000);
    const pad = (n: number) => n.toString().padStart(2, '0');
    const toIcsDate = (d: Date) =>
      `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
    const host = typeof window !== 'undefined' && window.location.hostname ? window.location.hostname : 'practice';

    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      `PRODID:-//${(practiceName || 'Appointments').replace(/\r?\n/g, ' ')}//Appointments//EN`,
      'BEGIN:VEVENT',
      `UID:appointment-${sessionId}@${host}`,
      `DTSTAMP:${toIcsDate(new Date())}`,
      `DTSTART:${toIcsDate(startDate)}`,
      `DTEND:${toIcsDate(end)}`,
      `SUMMARY:${practitionerName ? `Appointment with ${practitionerName}` : 'Appointment'}`,
      `DESCRIPTION:${durationMin}-minute appointment. Reference: ${clientPublicId}`,
      ...(locationText ? [`LOCATION:${locationText}`] : []),
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `appointment-${sessionId}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="booking-step-container confirmation-wrapper">
      <div className="confirmation-card">
        <div className="confirmation-icon-wrap">
          <CheckCircle2 className="w-16 h-16 text-emerald" />
        </div>

        <span className="status-badge-chip">
          <CheckCircle2 className="w-4 h-4" />
          <span>{isConfirmed ? 'Appointment Confirmed' : 'Payment Submitted & Under Review'}</span>
        </span>

        <h2>
          {isConfirmed ? 'You are scheduled, ' + clientName : 'Thank You, ' + clientName}
        </h2>
        <p className="confirmation-subtitle">
          {message || (isConfirmed
            ? `Your ${durationMin}-minute appointment with ${ownerLabel} is booked.`
            : `Your payment proof has been submitted. ${ownerLabel} will review the slip and finalize your spot.`)}
        </p>

        <div className="confirmation-meta-box">
          <div className="meta-row">
            <span className="meta-label">Reference ID</span>
            <strong className="meta-value font-mono">{clientPublicId} (Session #{sessionId})</strong>
          </div>

          {bookingResult.transactionNumber && (
            <div className="meta-row">
              <span className="meta-label">Txn Number</span>
              <strong className="meta-value font-mono">{bookingResult.transactionNumber}</strong>
            </div>
          )}

          {bookingResult.amountPaidEtb !== undefined && (
            <div className="meta-row">
              <span className="meta-label">Payment Amount</span>
              <strong className="meta-value font-mono">ETB {bookingResult.amountPaidEtb.toFixed(2)}</strong>
            </div>
          )}

          <div className="meta-row">
            <span className="meta-label">Date</span>
            <strong className="meta-value">
              {startDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
              <span className="eth-sub"> (Ethiopian Date: {formatEthiopianCalendarDate(startDate)})</span>
            </strong>
          </div>

          <div className="meta-row">
            <span className="meta-label">Session Time</span>
            <div className="meta-value-col">
              <strong className="meta-value">{timeFormatted.primary}</strong>
              <span className="meta-secondary">{timeFormatted.secondary}</span>
              {onOpenConventionModal && (
                <button
                  type="button"
                  className="convention-inline-switch-btn mt-1"
                  onClick={onOpenConventionModal}
                >
                  <span>Clock: {timeConvention === 'ethiopian' ? 'የኢትዮጵያ ሰዓት' : 'GMT+3'}</span>
                  <span className="switch-text">Switch ▾</span>
                </button>
              )}
            </div>
          </div>

          {locationText && (
            <div className="meta-row">
              <span className="meta-label">Location</span>
              <strong className="meta-value">{locationText}</strong>
            </div>
          )}
        </div>

        <div className="confirmation-instructions">
          <div className="instruction-item">
            <Clock className="w-5 h-5 text-emerald" />
            <div>
              <strong>Arrive on Time</strong>
              <p>{arriveNote || 'Please arrive a few minutes before your scheduled time.'}</p>
            </div>
          </div>
          {locationText && (
            <div className="instruction-item">
              <MapPin className="w-5 h-5 text-emerald" />
              <div>
                <strong>In-Person Location</strong>
                <p>{locationNote || locationText}</p>
              </div>
            </div>
          )}
          <div className="instruction-item">
            <ShieldCheck className="w-5 h-5 text-emerald" />
            <div>
              <strong>Privacy</strong>
              <p>{privacyNote || 'Your appointment details are kept confidential.'}</p>
            </div>
          </div>
        </div>

        <div className="confirmation-actions">
          <button type="button" className="btn-calendar-download" onClick={handleDownloadIcs}>
            <Download className="w-4 h-4" />
            <span>Add to Calendar (.ics)</span>
          </button>
          <button type="button" className="btn-primary btn-confirm-home" onClick={onDone}>
            <span>Return Home</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
