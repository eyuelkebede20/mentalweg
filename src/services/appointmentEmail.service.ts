import { eq } from 'drizzle-orm';
import { db } from '../db';
import { clientsTable, sessionsTable } from '../db/schema';
import { getSettings } from './settings.service';
import { sendEmail } from './email.service';

/**
 * Client-facing appointment emails. Wording is deliberately neutral
 * (no "therapy", "psychologist" or "counselling") because a subject line
 * or calendar entry can be seen by other people (CLAUDE.md §10).
 */

function formatAddis(date: Date): { day: string; time: string } {
  const day = date.toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Addis_Ababa',
  });
  const time = date.toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Addis_Ababa',
  });
  return { day, time };
}

function icsEscape(v: string): string {
  return v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

export function buildAppointmentIcs(params: {
  sessionId: number;
  start: Date;
  durationMin: number;
  location: string;
  host: string;
}): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
  const end = new Date(params.start.getTime() + params.durationMin * 60_000);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Appointments//EN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:appointment-${params.sessionId}@${params.host}`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(params.start)}`,
    `DTEND:${fmt(end)}`,
    'SUMMARY:Appointment',
    `LOCATION:${icsEscape(params.location)}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

function hostFromBaseUrl(): string {
  try {
    return new URL(process.env.BASE_URL || 'http://localhost').hostname || 'localhost';
  } catch {
    return 'localhost';
  }
}

async function loadSessionWithClient(sessionId: number) {
  const [row] = db.select({ session: sessionsTable, client: clientsTable })
    .from(sessionsTable)
    .leftJoin(clientsTable, eq(sessionsTable.clientId, clientsTable.id))
    .where(eq(sessionsTable.id, sessionId))
    .all();
  return row;
}

/** Booking confirmation with an .ics attachment. Returns false when the client has no email. */
export async function sendAppointmentConfirmation(sessionId: number): Promise<boolean> {
  const row = await loadSessionWithClient(sessionId);
  if (!row?.client?.email || row.session.status !== 'confirmed') return false;
  const settings = await getSettings();
  const start = new Date(row.session.startUtc);
  const { day, time } = formatAddis(start);
  const location = settings.locationText || '';

  const text = [
    `Hello ${row.client.displayName},`,
    '',
    'Your appointment is confirmed.',
    '',
    `Date: ${day}`,
    `Time: ${time} (Addis Ababa time)`,
    `Length: ${row.session.durationMin} minutes`,
    location ? `Place: ${location}` : '',
    `Reference: ${row.client.publicId}`,
    '',
    'The scheduling fee is non-refundable. A calendar file is attached.',
  ].filter(line => line !== '').join('\n');

  return sendEmail({
    to: row.client.email,
    subject: 'Your appointment is confirmed',
    text,
    attachments: [{
      filename: 'appointment.ics',
      contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
      content: buildAppointmentIcs({
        sessionId: row.session.id,
        start,
        durationMin: row.session.durationMin,
        location,
        host: hostFromBaseUrl(),
      }),
    }],
  });
}

/** Sent automatically when a verified client moves one of their appointments. */
export async function sendRescheduleConfirmation(sessionId: number, previousStart: Date): Promise<boolean> {
  const row = await loadSessionWithClient(sessionId);
  if (!row?.client?.email) return false;
  const settings = await getSettings();
  const start = new Date(row.session.startUtc);
  const now = formatAddis(start);
  const before = formatAddis(previousStart);
  const location = settings.locationText || '';

  const text = [
    `Hello ${row.client.displayName},`,
    '',
    'Your appointment has been moved.',
    '',
    `Was: ${before.day}, ${before.time}`,
    `Now: ${now.day}, ${now.time} (Addis Ababa time)`,
    location ? `Place: ${location}` : '',
    '',
    'An updated calendar file is attached.',
  ].filter(line => line !== '').join('\n');

  return sendEmail({
    to: row.client.email,
    subject: 'Your appointment time has changed',
    text,
    attachments: [{
      filename: 'appointment.ics',
      contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
      content: buildAppointmentIcs({
        sessionId: row.session.id,
        start,
        durationMin: row.session.durationMin,
        location,
        host: hostFromBaseUrl(),
      }),
    }],
  });
}
