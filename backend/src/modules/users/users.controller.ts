import type { Request, Response } from 'express';
import { toPublicUser, UserModel } from './user.model';
import { ApiError } from '../../utils/ApiError';
import { hashPassword, revokeAllSessions, verifyPassword, createSession } from '../auth/auth.service';
import { setAuthCookies } from '../auth/tokens';
import type { ChangePasswordInput, UpdateMeInput } from './users.schema';

export async function updateMe(req: Request<Record<string, string>, unknown, UpdateMeInput>, res: Response) {
  const { name, avatarUrl, preferences } = req.body;
  const $set: Record<string, unknown> = {};
  if (name !== undefined) $set.name = name;
  if (avatarUrl !== undefined) $set.avatarUrl = avatarUrl;
  for (const [key, value] of Object.entries(preferences ?? {})) {
    if (value !== undefined) $set[`preferences.${key}`] = value;
  }

  const user = await UserModel.findByIdAndUpdate(req.user!.id, { $set }, { new: true, runValidators: true });
  if (!user) throw ApiError.notFound('User not found');
  res.json({ user: toPublicUser(user) });
}

/** Changes (or, for Google-only accounts, sets) the password and signs out other devices. */
export async function changePassword(req: Request<Record<string, string>, unknown, ChangePasswordInput>, res: Response) {
  const user = await UserModel.findById(req.user!.id).select('+passwordHash');
  if (!user) throw ApiError.notFound('User not found');

  if (user.passwordHash) {
    const ok = req.body.currentPassword && (await verifyPassword(req.body.currentPassword, user.passwordHash));
    if (!ok) throw ApiError.badRequest('Current password is incorrect');
  }

  user.passwordHash = await hashPassword(req.body.newPassword);
  await user.save();

  await revokeAllSessions(String(user._id));
  const tokens = await createSession(user, { userAgent: req.get('user-agent'), ip: req.ip });
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
  res.json({ user: toPublicUser(user) });
}
