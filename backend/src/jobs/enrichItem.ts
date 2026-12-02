import { ItemModel, type ItemDoc } from '../modules/items/item.model';
import { TagModel, normalizeTags, MAX_TAGS_PER_ITEM } from '../modules/tags/tag.model';
import { ensureTags } from '../modules/tags/tags.service';
import { logger } from '../config/logger';
import { AiPermanentError, getEmbedder, getLlm, type ItemForAnalysis } from '../services/ai';
import { readStoredFile } from '../services/storage';
import { applyRules } from '../modules/rules/rules.engine';
import { suggestCollection } from '../modules/discover/discover.service';
import { UnrecoverableError, type JobContext } from './queue';
import { emitItemChanged } from '../realtime';
import { aiAllowedForItem } from '../services/ai/policy';

const announce = (item: ItemDoc) =>
  emitItemChanged({ itemId: String(item._id), userId: String(item.userId), collectionIds: [item.collectionId ? String(item.collectionId) : null], action: 'updated' });

const MAX_AI_TAGS = 6;
const VISION_MAX_BYTES = 4.5 * 1024 * 1024;
const VISION_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

/** Text the embedding represents: what the item is about, most informative fields first. */
export function embeddingText(item: Pick<ItemDoc, 'title' | 'summary' | 'tags' | 'description' | 'note' | 'content'>): string {
  return [item.title, item.summary, item.tags?.length ? `Tags: ${item.tags.join(', ')}` : '', item.description, item.note, item.content?.slice(0, 1500)]
    .filter(Boolean)
    .join('\n')
    .trim();
}

async function userTagNames(userId: string): Promise<string[]> {
  const tags = await TagModel.find({ userId }, { name: 1 }).sort({ updatedAt: -1 }).limit(300).lean();
  return tags.map((t) => t.name);
}

async function visionInput(item: ItemDoc): Promise<ItemForAnalysis['image']> {
  if (item.type !== 'image' || !item.file || item.file.size > VISION_MAX_BYTES || !VISION_TYPES.has(item.file.mimeType)) return undefined;
  try {
    return { data: await readStoredFile(item.file), mediaType: item.file.mimeType as NonNullable<ItemForAnalysis['image']>['mediaType'] };
  } catch (err) {
    logger.warn({ err, itemId: String(item._id) }, 'Could not load image for vision analysis');
    return undefined;
  }
}

function hasSomethingToAnalyse(item: ItemDoc, image: unknown): boolean {
  const text = `${item.content ?? ''} ${item.description ?? ''} ${item.note ?? ''}`.trim();
  return Boolean(image) || text.length >= 40 || (item.type !== 'image' && item.title.length > 10);
}

/**
 * Claude reads the item and writes a summary, picks a category and suggests tags
 * (merged with the user's own); then an embedding is stored for semantic search.
 * AI problems never make the item itself unusable — only `aiStatus` reflects them.
 */
export async function enrichItem(itemId: string, ctx: JobContext, opts: { embedOnly?: boolean } = {}): Promise<void> {
  const item = await ItemModel.findById(itemId);
  if (!item) return;
  // Consent can change between queueing and running (AI turned off, note made private).
  if (!(await aiAllowedForItem(item))) {
    if (item.aiStatus === 'pending') {
      item.aiStatus = 'skipped';
      await item.save();
      announce(item);
    }
    return;
  }
  const userId = String(item.userId);
  const llm = getLlm();
  const embedder = getEmbedder();

  try {
    if (!opts.embedOnly && llm) {
      const image = await visionInput(item);
      if (hasSomethingToAnalyse(item, image)) {
        const analysis = await llm.analyzeItem(
          {
            type: item.type,
            title: item.title,
            url: item.url,
            siteName: item.meta?.siteName,
            description: item.description,
            note: item.note,
            content: item.content,
            image,
            existingTags: await userTagNames(userId),
          },
          { userId, itemId },
        );
        const aiTags = normalizeTags(analysis.tags).slice(0, MAX_AI_TAGS);
        const added = aiTags.filter((t) => !item.tags.includes(t));
        item.tags = normalizeTags([...item.tags, ...aiTags]).slice(0, MAX_TAGS_PER_ITEM);
        item.summary = analysis.summary.trim().slice(0, 2000);
        item.category = analysis.category;
        await ensureTags(userId, added, true);
      }
    }

    if (embedder) {
      const [vector] = await embedder.embed([embeddingText(item)], 'document', { userId, itemId });
      if (vector?.length) {
        item.set('embedding', vector);
        item.set('embeddingModel', embedder.id);
      }
    }

    if (!opts.embedOnly) {
      // User rules run after AI so they can use the category and AI tags.
      await applyRules(item);
      const vector = item.get('embedding') as number[] | undefined;
      if (embedder && vector?.length && !item.aiSuggestion?.collectionId) await suggestCollection(item, vector, embedder);
    }

    item.aiStatus = llm || embedder ? 'done' : 'skipped';
    item.aiError = undefined;
    await item.save();
    announce(item);
  } catch (err) {
    const permanent = err instanceof AiPermanentError;
    if (!llm && (permanent || ctx.isFinalAttempt)) {
      // Only the (on-server) embedding step was running: don't show users an AI error —
      // the item simply stays keyword-searchable.
      await ItemModel.updateOne({ _id: item._id }, { $set: { aiStatus: 'skipped' }, $unset: { aiError: 1 } });
      announce(item);
      logger.warn({ itemId, err: (err as Error).message }, 'Embedding failed; item kept without a search vector');
      return;
    }
    if (permanent || ctx.isFinalAttempt) {
      await ItemModel.updateOne(
        { _id: item._id },
        { $set: { aiStatus: 'failed', aiError: (permanent ? (err as Error).message : 'AI is unavailable right now. Try again later.').slice(0, 300) } },
      );
      announce(item);
    }
    logger.warn({ itemId, attempt: ctx.attempt, err: (err as Error).message }, 'AI enrichment failed');
    throw permanent ? new UnrecoverableError((err as Error).message) : err;
  }
}
