import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

let transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (transporter === undefined) {
    transporter = env.SMTP_HOST
      ? nodemailer.createTransport({
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          secure: env.SMTP_SECURE ?? env.SMTP_PORT === 465,
          auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
        })
      : null;
  }
  return transporter;
}

export const emailEnabled = () => Boolean(getTransporter());

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends via SMTP when configured; otherwise logs (dev) and reports not-sent so the UI can offer a link. */
export async function sendEmail(message: EmailMessage): Promise<{ sent: boolean }> {
  const t = getTransporter();
  if (!t) {
    logger.info({ to: message.to, subject: message.subject }, 'SMTP not configured — email not sent');
    return { sent: false };
  }
  try {
    await t.sendMail({ from: env.EMAIL_FROM, ...message });
    return { sent: true };
  } catch (err) {
    logger.error({ err, to: message.to }, 'Email send failed');
    return { sent: false };
  }
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Simple, inline-styled layout in the Paper & Ink palette (email clients ignore stylesheets). */
export function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#FAF7F2;font-family:Inter,Arial,sans-serif;color:#1F1D1A">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="font-size:20px;font-weight:800;letter-spacing:-0.5px;margin:0 0 24px">Keep<span style="color:#C2410C">Wise</span></p>
<h1 style="font-family:Georgia,serif;font-size:24px;margin:0 0 16px">${escapeHtml(title)}</h1>
${bodyHtml}
<p style="color:#8A8278;font-size:12px;margin-top:32px">You received this because someone used KeepWise to contact you.</p>
</div></body></html>`;
}

export function inviteEmail(opts: { inviter: string; collection: string; role: string; url: string }): Omit<EmailMessage, 'to'> {
  const roleText = opts.role === 'editor' ? 'an editor' : 'a viewer';
  return {
    subject: `${opts.inviter} invited you to “${opts.collection}” on KeepWise`,
    text: `${opts.inviter} invited you to the collection "${opts.collection}" as ${roleText}.\n\nAccept: ${opts.url}\n\nThe link expires in 7 days.`,
    html: layout(
      `Join “${opts.collection}”`,
      `<p style="line-height:1.6">${escapeHtml(opts.inviter)} invited you to collaborate as ${roleText}.</p>
<p style="margin:28px 0"><a href="${escapeHtml(opts.url)}" style="background:#C2410C;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Accept invite</a></p>
<p style="color:#5C564E;font-size:14px">This link expires in 7 days.</p>`,
    ),
  };
}
