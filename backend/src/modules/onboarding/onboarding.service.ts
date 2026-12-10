import { logger } from '../../config/logger';
import { enqueueItem } from '../../jobs';
import { toObjectId } from '../../utils/objectId';
import { normalizeUrl } from '../../utils/url';
import { ItemModel } from '../items/item.model';
import { ensureTags } from '../tags/tags.service';
import { UserModel } from '../users/user.model';
import { emitLibraryChanged } from '../../realtime';
import { SAMPLE_KEYS, SEED_ITEMS, seedItemFields } from './samples';

export type OnboardingStep = 'saved' | 'searched' | 'asked';

/**
 * Ticks a checklist step the first time the user does it. Fire-and-forget: never
 * throws and never slows the request it was called from.
 */
export function markStep(userId: string, step: OnboardingStep): void {
  UserModel.updateOne({ _id: toObjectId(userId), [`onboarding.${step}`]: { $ne: true } }, { $set: { [`onboarding.${step}`]: true } })
    .exec()
    .catch((err: unknown) => logger.warn({ err, step }, 'Could not record onboarding step'));
}

export async function dismissOnboarding(userId: string): Promise<void> {
  await UserModel.updateOne({ _id: toObjectId(userId) }, { $set: { 'onboarding.dismissed': true } });
}

/** True when this item was created by "Add sample items" (or the demo seed). */
const sampleFilter = (userId: string) => ({ userId: toObjectId(userId), source: 'seed' as const });

/**
 * Adds the three sample items. Idempotent: samples the user already has are not added
 * again. Samples arrive summarised and tagged; only a local embedding is computed, so
 * this never calls a paid AI API.
 */
export async function addSamples(userId: string): Promise<{ added: number; total: number }> {
  const existing = await ItemModel.find(sampleFilter(userId), { title: 1 }).lean();
  const have = new Set(existing.map((i) => i.title));
  const seeds = SEED_ITEMS.filter((s) => (SAMPLE_KEYS as readonly string[]).includes(s.key) && !have.has(s.title));
  if (!seeds.length) return { added: 0, total: existing.length };

  const docs = await ItemModel.insertMany(
    seeds.map((s, i) => ({
      ...seedItemFields(s),
      userId: toObjectId(userId),
      collectionId: null,
      normalizedUrl: s.url ? (normalizeUrl(s.url) ?? undefined) : undefined,
      // Newest first in the library, in the order listed.
      createdAt: new Date(Date.now() - i * 1000),
      updatedAt: new Date(),
      aiStatus: 'done',
    })),
  );
  await ensureTags(userId, [...new Set(seeds.flatMap((s) => s.tags))]);
  for (const doc of docs) enqueueItem(String(doc._id), 'embed');
  emitLibraryChanged(userId);
  return { added: docs.length, total: existing.length + docs.length };
}

/** Removes every sample item the user still has. Their own saves are never touched. */
export async function removeSamples(userId: string): Promise<{ removed: number }> {
  const samples = await ItemModel.find(sampleFilter(userId), { _id: 1 }).lean();
  if (!samples.length) return { removed: 0 };
  const { deletedCount } = await ItemModel.deleteMany({ _id: { $in: samples.map((s) => s._id) }, ...sampleFilter(userId) });
  emitLibraryChanged(userId);
  return { removed: deletedCount };
}

export async function sampleCount(userId: string): Promise<number> {
  return ItemModel.countDocuments(sampleFilter(userId));
}
