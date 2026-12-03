/**
 * "Forgot password": an emailed, single-use link valid for 30 minutes.
 *  - Only a SHA-256 hash of the token is stored; the token itself exists only in the email.
 *  - The link carries the token in the URL fragment (#token=…), so it never reaches server or
 *    hosting request logs.
 *  - Requests always get the same answer and the email is sent after responding, so neither the
 *    response nor its timing reveals whether an account exists.
 *  - Using the link sets the password, marks the email verified (the user proved they own it),
 *    signs out every session, and emails a "password changed" notice.
 */
import crypto from 'node:crypto';
import { UserModel } from '../users/user.model';
import { hashPassword, revokeAllSessions } from './auth.service';
import { emailEnabled, escapeHtml, layout, sendEmail, type EmailMessage } from '../../services/email';
import { ApiError } from '../../utils/ApiError';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

export const RESET_TTL_MS = 30 * 60_000;
/** One email per address per minute, on top of the per-IP auth rate limit. */
const RESEND_AFTER_MS = 60_000;

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const appUrl = () => env.CLIENT_URL.replace(/\/$/, '');

export function resetEmail(name: string, url: string): Omit<EmailMessage, 'to'> {
  const first = name.split(' ')[0] || name;
  return {
    subject: 'Reset your KeepWise password',
    text: `Hi ${first},\n\nSomeone asked to reset the password for your KeepWise account. If it was you, open this link within 30 minutes:\n\n${url}\n\nIf it wasn't you, ignore this email — your password stays the same.`,
    html: layout(
      'Reset your password',
      `<p style="line-height:1.6">Hi ${escapeHtml(first)}, someone asked to reset the password for your KeepWise account. If it was you, choose a new one:</p>
<p style="margin:28px 0"><a href="${escapeHtml(url)}" style="background:#C2410C;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Choose a new password</a></p>
<p style="color:#5C564E;font-size:14px">The link works once and expires in 30 minutes. If you didn’t ask for this, ignore this email — your password stays the same.</p>`,
    ),
  };
}

export function passwordChangedEmail(name: string): Omit<EmailMessage, 'to'> {
  const first = name.split(' ')[0] || name;
  return {
    subject: 'Your KeepWise password was changed',
    text: `Hi ${first},\n\nThe password for your KeepWise account was just reset, and every device was signed out.\n\nIf this wasn't you, reset it again now at ${appUrl()}/forgot-password and check your email account's security.`,
    html: layout(
      'Your password was changed',
      `<p style="line-height:1.6">Hi ${escapeHtml(first)}, the password for your KeepWise account was just reset, and every device was signed out.</p>
<p style="line-height:1.6">If this wasn’t you, <a href="${appUrl()}/forgot-password" style="color:#C2410C">reset it again now</a> and check the security of your email account.</p>`,
    ),
  };
}

/**
 * Issues a reset link if the address belongs to an active account. Resolves once the token is
 * stored; the email itself is sent in the background (returned as `delivery` for tests).
 */
export async function requestPasswordReset(email: string, now = Date.now()): Promise<{ delivery: Promise<void> }> {
  const none = { delivery: Promise.resolve() };
  const user = await UserModel.findOne({ email, isDisabled: { $ne: true } }, { name: 1, email: 1, passwordReset: 1 }).lean();
  if (!user) return none;
  const last = user.passwordReset?.requestedAt;
  if (last && now - new Date(last).getTime() < RESEND_AFTER_MS) return none;

  // A new link replaces any earlier one.
  const token = crypto.randomBytes(32).toString('base64url');
  await UserModel.updateOne(
    { _id: user._id },
    { $set: { passwordReset: { tokenHash: sha256(token), expiresAt: new Date(now + RESET_TTL_MS), requestedAt: new Date(now) } } },
  );

  const url = `${appUrl()}/reset-password#token=${token}`;
  if (!emailEnabled()) {
    // Never shown to the requester. Logged only outside production so local development works.
    if (!env.isProd) logger.warn({ url, to: user.email }, 'SMTP not configured: password reset link (development only)');
    return none;
  }
  const delivery = sendEmail({ to: user.email, ...resetEmail(user.name, url) }).then(() => undefined);
  return { delivery };
}

/** Sets the new password from a valid link. The token is consumed atomically, so it works once. */
export async function resetPassword(token: string, password: string, now = Date.now()): Promise<void> {
  const passwordHash = await hashPassword(password);
  const user = await UserModel.findOneAndUpdate(
    { 'passwordReset.tokenHash': sha256(token), 'passwordReset.expiresAt': { $gt: new Date(now) }, isDisabled: { $ne: true } },
    { $set: { passwordHash, emailVerified: true }, $unset: { passwordReset: 1 } },
    { new: true, projection: { name: 1, email: 1 } },
  );
  if (!user) throw ApiError.badRequest('This reset link is invalid or has expired. Ask for a new one.');
  await revokeAllSessions(String(user._id));
  if (emailEnabled()) void sendEmail({ to: user.email, ...passwordChangedEmail(user.name) });
}
