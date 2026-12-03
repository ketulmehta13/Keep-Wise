import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import * as authService from './auth.service';
import { fetchGoogleProfile, googleAuthUrl } from './google';
import {
  OAUTH_STATE_COOKIE,
  REFRESH_COOKIE,
  clearAuthCookies,
  oauthStateCookieOptions,
  setAuthCookies,
} from './tokens';
import { toPublicUser, UserModel } from '../users/user.model';
import { ApiError } from '../../utils/ApiError';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { ForgotPasswordInput, LoginInput, RegisterInput, ResetPasswordInput } from './auth.schema';
import { requestPasswordReset, resetPassword as resetPasswordWithToken } from './passwordReset';
import { emailEnabled } from '../../services/email';

function clientInfo(req: Request): authService.ClientInfo {
  return { userAgent: req.get('user-agent'), ip: req.ip };
}

export async function register(req: Request<Record<string, string>, unknown, RegisterInput>, res: Response) {
  const { user, tokens } = await authService.register(req.body, clientInfo(req));
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
  res.status(201).json({ user: toPublicUser(user) });
}

export async function login(req: Request<Record<string, string>, unknown, LoginInput>, res: Response) {
  const { user, tokens } = await authService.login(req.body, clientInfo(req));
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
  res.json({ user: toPublicUser(user) });
}

export async function refresh(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) throw ApiError.unauthorized('No refresh token');
  try {
    const { user, tokens } = await authService.refresh(token);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.json({ user: toPublicUser(user) });
  } catch (err) {
    clearAuthCookies(res);
    throw err;
  }
}

export async function logout(req: Request, res: Response) {
  await authService.logout(req.cookies?.[REFRESH_COOKIE] as string | undefined);
  clearAuthCookies(res);
  res.status(204).end();
}

export async function logoutAll(req: Request, res: Response) {
  await authService.revokeAllSessions(req.user!.id);
  clearAuthCookies(res);
  res.status(204).end();
}

export async function me(req: Request, res: Response) {
  const user = await UserModel.findById(req.user!.id);
  if (!user) throw ApiError.unauthorized();
  res.json({ user: toPublicUser(user) });
}

export function providers(_req: Request, res: Response) {
  // Reset links need email; in development they're logged to the server console instead.
  res.json({ google: env.googleEnabled, passwordReset: emailEnabled() || !env.isProd });
}

/** Always the same answer, whether or not the address has an account. */
export async function forgotPassword(req: Request<Record<string, string>, unknown, ForgotPasswordInput>, res: Response) {
  const { delivery } = await requestPasswordReset(req.body.email);
  res.status(202).json({ ok: true });
  delivery.catch((err) => logger.error({ err }, 'Password reset email failed'));
}

export async function resetPassword(req: Request<Record<string, string>, unknown, ResetPasswordInput>, res: Response) {
  await resetPasswordWithToken(req.body.token, req.body.password);
  // Every session (including any on this browser) was revoked: start clean.
  clearAuthCookies(res);
  res.json({ ok: true });
}

export function googleStart(_req: Request, res: Response) {
  if (!env.googleEnabled) throw ApiError.notFound('Google sign-in is not configured');
  const state = crypto.randomBytes(24).toString('base64url');
  res.cookie(OAUTH_STATE_COOKIE, state, oauthStateCookieOptions());
  res.redirect(googleAuthUrl(state));
}

export async function googleCallback(req: Request, res: Response) {
  const fail = (reason: string) => res.redirect(`${env.CLIENT_URL}/login?error=${encodeURIComponent(reason)}`);
  if (!env.googleEnabled) return fail('google_disabled');

  const { code, state, error } = req.query as { code?: string; state?: string; error?: string };
  const expected = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;
  res.clearCookie(OAUTH_STATE_COOKIE, { ...oauthStateCookieOptions(), maxAge: undefined });

  if (error || !code || !state || !expected) return fail('oauth_cancelled');
  const a = Buffer.from(state);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return fail('oauth_state');

  try {
    const profile = await fetchGoogleProfile(code);
    const user = await authService.upsertGoogleUser(profile);
    const tokens = await authService.createSession(user, clientInfo(req));
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.redirect(`${env.CLIENT_URL}/app`);
  } catch (err) {
    logger.warn({ err }, 'Google OAuth failed');
    fail(err instanceof ApiError && err.statusCode === 403 ? 'account_disabled' : 'oauth_failed');
  }
}
