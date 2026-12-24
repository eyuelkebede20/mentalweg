import nodemailer from 'nodemailer';
import { env } from '../env';
import { getSettings } from './settings.service';

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

try {
  if (
    env.SMTP_HOST &&
    env.SMTP_USER &&
    env.SMTP_USER !== 'dummy' &&
    env.NODE_ENV !== 'test' &&
    !process.env.VITEST
  ) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
      connectionTimeout: 5000,
    });
  }
} catch (err) {
  console.warn('SMTP transporter initialization skipped/failed:', err);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function safeHostFromBaseUrl(): string {
  try {
    return new URL(env.BASE_URL).hostname || 'localhost';
  } catch {
    return 'localhost';
  }
}

export interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: Array<{ filename: string; content: string; contentType: string }>;
}

export async function sendEmail(options: SendEmailOptions): Promise<boolean> {
  // Never log recipient addresses, full bodies, or tokens (privacy rule §0.4 / §10)
  console.log(`[Email Service] Dispatching email | Subject: "${options.subject}"`);

  if (!transporter) {
    console.log('[Email Service] No SMTP transporter configured. Simulated send succeeded.');
    return true;
  }

  try {
    const settings = await getSettings().catch(() => null);
    const senderLabel = (settings?.practiceName || '').trim() || 'Appointments';
    const fromAddr = env.SMTP_USER || `no-reply@${safeHostFromBaseUrl()}`;
    await transporter.sendMail({
      from: `"${senderLabel.replace(/"/g, '')}" <${fromAddr}>`,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
      attachments: options.attachments,
    });
    return true;
  } catch (err: any) {
    console.error('[Email Service] Failed to deliver email:', err.message);
    return false;
  }
}

export async function sendPatientApprovalEmail(to: string, displayName: string, loginUrl: string): Promise<boolean> {
  const settings = await getSettings().catch(() => null);
  const practiceName = (settings?.practiceName || '').trim();
  const locationText = (settings?.locationText || '').trim();
  const safeName = displayName || 'Client';
  const subject = practiceName ? `Portal Access Approved — ${practiceName}` : 'Portal Access Approved';
  const text = [
    `Hello ${safeName},`,
    '',
    practiceName
      ? `Your account registration at ${practiceName} has been approved.`
      : 'Your portal account registration has been approved.',
    '',
    'You can now log in to view and manage your appointments:',
    loginUrl,
    '',
    practiceName || 'Appointments',
    locationText || '',
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n').trim();

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1c1917; line-height: 1.6;">
      <h2 style="color: #24574a; margin-top: 0;">Portal Access Approved</h2>
      <p>Hello ${escapeHtml(safeName)},</p>
      <p>${practiceName ? `Your registration at <strong>${escapeHtml(practiceName)}</strong> has been approved.` : 'Your portal registration has been approved.'}</p>
      <div style="margin: 28px 0;">
        <a href="${escapeHtml(loginUrl)}" style="background-color: #24574a; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; display: inline-block;">
          Log In to Portal
        </a>
      </div>
      <p style="font-size: 13px; color: #78716c;">
        Or copy and open this link directly in your browser:<br/>
        <a href="${escapeHtml(loginUrl)}" style="color: #24574a;">${escapeHtml(loginUrl)}</a>
      </p>
      ${practiceName || locationText ? `<hr style="border: none; border-top: 1px solid #e7e5e4; margin: 24px 0;" />
      <p style="font-size: 12px; color: #a8a29e; margin: 0;">
        ${escapeHtml([practiceName, locationText].filter(Boolean).join(' · '))}
      </p>` : ''}
    </div>
  `;

  return sendEmail({ to, subject, text, html });
}

export function buildPatientSetPasswordEmail(displayName: string, setPasswordUrl: string): {
  subject: string;
  text: string;
  html: string;
} {
  const safeName = displayName || 'Client';
  const subject = 'Portal Access Approved — Set Your Password';
  const text = `Hello ${safeName},

Your portal access request has been approved.

Please open the link below to set your password and activate your login. This single-use link expires in 24 hours:
${setPasswordUrl}

If you did not expect this message, you can safely ignore it.`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1c1917; line-height: 1.6;">
      <h2 style="color: #24574a; margin-top: 0;">Portal Access Approved</h2>
      <p>Hello ${escapeHtml(safeName)},</p>
      <p>Your portal access request has been approved.</p>
      <div style="margin: 28px 0;">
        <a href="${escapeHtml(setPasswordUrl)}" style="background-color: #24574a; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; display: inline-block;">
          Set Password
        </a>
      </div>
      <p style="font-size: 13px; color: #78716c;">
        This single-use link expires in <strong>24 hours</strong>.<br/>
        Direct link: <a href="${escapeHtml(setPasswordUrl)}" style="color: #24574a;">${escapeHtml(setPasswordUrl)}</a>
      </p>
    </div>
  `;

  return { subject, text, html };
}

export async function sendPatientPasswordResetEmail(to: string, displayName: string, resetUrl: string): Promise<boolean> {
  const settings = await getSettings().catch(() => null);
  const practiceName = (settings?.practiceName || '').trim();
  const safeName = displayName || 'Client';
  const subject = practiceName ? `Password Reset Request — ${practiceName}` : 'Password Reset Request';
  const text = [
    `Hello ${safeName},`,
    '',
    practiceName
      ? `We received a request to reset your password for your ${practiceName} account.`
      : 'We received a request to reset your portal account password.',
    '',
    'Please click the link below to set a new password. This single-use link expires in 30 minutes:',
    resetUrl,
    '',
    'If you did not request this reset, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1c1917; line-height: 1.6;">
      <h2 style="color: #24574a; margin-top: 0;">Password Reset Request</h2>
      <p>Hello ${escapeHtml(safeName)},</p>
      <p>${practiceName ? `We received a request to reset the password for your <strong>${escapeHtml(practiceName)}</strong> account.` : 'We received a request to reset your portal account password.'}</p>
      <div style="margin: 28px 0;">
        <a href="${escapeHtml(resetUrl)}" style="background-color: #24574a; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; display: inline-block;">
          Reset My Password
        </a>
      </div>
      <p style="font-size: 13px; color: #78716c;">
        This single-use link will expire in <strong>30 minutes</strong>.<br/>
        Direct link: <a href="${escapeHtml(resetUrl)}" style="color: #24574a;">${escapeHtml(resetUrl)}</a>
      </p>
      <p style="font-size: 12px; color: #a8a29e; margin-top: 24px;">
        If you did not request a password reset, please disregard this email.
      </p>
    </div>
  `;

  return sendEmail({ to, subject, text, html });
}
