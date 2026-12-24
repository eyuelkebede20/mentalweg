import nodemailer from 'nodemailer';
import { env } from '../env';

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
    await transporter.sendMail({
      from: `"Practice Appointments" <${env.SMTP_USER || 'no-reply@yerasweg.et'}>`,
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
  const subject = 'Portal Access Approved — YerasWEg';
  const text = `Hello ${displayName},

Your account registration at YerasWEg Practice has been approved.

You can now log in to manage appointments and view your schedule:
${loginUrl}

Warm regards,
YerasWEg Practice
Addis Ababa, Ethiopia`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1c1917; line-height: 1.6;">
      <h2 style="color: #24574a; margin-top: 0;">Portal Access Approved</h2>
      <p>Hello ${displayName},</p>
      <p>Your registration at <strong>YerasWEg Practice</strong> has been approved.</p>
      <div style="margin: 28px 0;">
        <a href="${loginUrl}" style="background-color: #24574a; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; display: inline-block;">
          Log In to Portal
        </a>
      </div>
      <p style="font-size: 13px; color: #78716c;">
        Or copy and open this link directly in your browser:<br/>
        <a href="${loginUrl}" style="color: #24574a;">${loginUrl}</a>
      </p>
      <hr style="border: none; border-top: 1px solid #e7e5e4; margin: 24px 0;" />
      <p style="font-size: 12px; color: #a8a29e; margin: 0;">
        YerasWEg Practice · Addis Ababa
      </p>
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
      <p>Hello ${safeName},</p>
      <p>Your portal access request has been approved.</p>
      <div style="margin: 28px 0;">
        <a href="${setPasswordUrl}" style="background-color: #24574a; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; display: inline-block;">
          Set Password
        </a>
      </div>
      <p style="font-size: 13px; color: #78716c;">
        This single-use link expires in <strong>24 hours</strong>.<br/>
        Direct link: <a href="${setPasswordUrl}" style="color: #24574a;">${setPasswordUrl}</a>
      </p>
    </div>
  `;

  return { subject, text, html };
}

export async function sendPatientPasswordResetEmail(to: string, displayName: string, resetUrl: string): Promise<boolean> {
  const subject = 'Password Reset Request — YerasWEg Portal';
  const text = `Hello ${displayName},

We received a request to reset your password for your YerasWEg account.

Please click the link below to set a new password. This single-use link expires in 30 minutes:
${resetUrl}

If you did not request this reset, you can safely ignore this email.

Warm regards,
YerasWEg Practice`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1c1917; line-height: 1.6;">
      <h2 style="color: #24574a; margin-top: 0;">Password Reset Request</h2>
      <p>Hello ${displayName},</p>
      <p>We received a request to reset the password for your YerasWEg account.</p>
      <div style="margin: 28px 0;">
        <a href="${resetUrl}" style="background-color: #24574a; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; display: inline-block;">
          Reset My Password
        </a>
      </div>
      <p style="font-size: 13px; color: #78716c;">
        This single-use link will expire in <strong>30 minutes</strong>.<br/>
        Direct link: <a href="${resetUrl}" style="color: #24574a;">${resetUrl}</a>
      </p>
      <p style="font-size: 12px; color: #a8a29e; margin-top: 24px;">
        If you did not request a password reset, please disregard this email.
      </p>
    </div>
  `;

  return sendEmail({ to, subject, text, html });
}
