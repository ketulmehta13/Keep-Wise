import type { Request, Response } from 'express';
import { toPublicUser, UserModel } from './user.model';
import { ApiError } from '../../utils/ApiError';
import { hashPassword, revokeAllSessions, verifyPassword, createSession } from '../auth/auth.service';
import { clearAuthCookies, setAuthCookies } from '../auth/tokens';
import type { ChangePasswordInput, DeleteAccountInput, UpdateMeInput } from './users.schema';
import { accessLog, deleteAccount, deleteAiData } from './account.service';
import { addSamples, dismissOnboarding, removeSamples, sampleCount } from '../onboarding/onboarding.service';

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

/** Permanently deletes the signed-in account and all of its data. Re-authentication required. */
export async function deleteMe(req: Request<Record<string, string>, unknown, DeleteAccountInput>, res: Response) {
  const user = await UserModel.findById(req.user!.id).select('+passwordHash');
  if (!user) throw ApiError.notFound('User not found');
  if (user.passwordHash) {
    const ok = req.body.password && (await verifyPassword(req.body.password, user.passwordHash));
    if (!ok) throw ApiError.badRequest('Password is incorrect');
  } else if (req.body.confirm !== 'DELETE') {
    throw ApiError.badRequest('Type DELETE to confirm');
  }
  const result = await deleteAccount(String(user._id));
  clearAuthCookies(res);
  res.json({ deleted: true, ...result });
}

/** Strips AI summaries, categories, suggestions and embeddings from all of the user's items. */
export async function removeAiData(req: Request, res: Response) {
  res.json({ items: await deleteAiData(req.user!.id) });
}

export async function myAccessLog(req: Request, res: Response) {
  res.json({ entries: await accessLog(req.user!.id) });
}

export async function addSampleItems(req: Request, res: Response) {
  res.status(201).json(await addSamples(req.user!.id));
}

export async function removeSampleItems(req: Request, res: Response) {
  res.json(await removeSamples(req.user!.id));
}

export async function onboardingStatus(req: Request, res: Response) {
  res.json({ samples: await sampleCount(req.user!.id) });
}

export async function updateOnboarding(req: Request, res: Response) {
  await dismissOnboarding(req.user!.id);
  res.status(204).end();
}
