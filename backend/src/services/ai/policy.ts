import { UserModel } from '../../modules/users/user.model';
import { getEmbedder, getLlm } from './index';

/**
 * Per-user AI consent. AI runs only when the server has a provider configured AND the
 * user hasn't turned it off in Settings. Private notes are never sent to AI.
 */
export async function aiEnabledForUser(userId: string): Promise<boolean> {
  if (!getLlm() && !getEmbedder()) return false;
  const user = await UserModel.findById(userId, { 'preferences.aiEnabled': 1 }).lean();
  return user?.preferences?.aiEnabled !== false;
}

export async function aiAllowedForItem(item: { userId: unknown; isPrivate?: boolean | null }): Promise<boolean> {
  if (item.isPrivate) return false;
  return aiEnabledForUser(String(item.userId));
}
