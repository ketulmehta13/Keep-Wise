import type { Types } from 'mongoose';
import { ItemModel, toItemDTO, type ItemDTO } from '../items/item.model';
import { collectionIdsWithRole, requireCollectionRole } from '../collections/access';
import { normalizeTags } from '../tags/tag.model';
import { getEmbedder } from '../../services/ai';
import { aiEnabledForUser } from '../../services/ai/policy';
import { vectorSearch } from '../../services/ai/vectorSearch';
import { logger } from '../../config/logger';
import { toObjectId } from '../../utils/objectId';
import { parseDateQuery } from './dateQuery';
import type { SearchQuery } from './search.schema';

const RESULT_LIMIT = 30;
const CANDIDATES = 60;
const RRF_K = 60; // reciprocal rank fusion constant
const SEMANTIC_GAP = 0.05;
/** Embedding a query is normally well under a second; on a cold, tiny server it can stall. */
const QUERY_EMBED_TIMEOUT_MS = 8_000;

function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export interface SearchHit extends ItemDTO {
  score: number;
  matchedBy: Array<'keyword' | 'meaning'>;
}

export interface SearchResponse {
  items: SearchHit[];
  query: { text: string; dateLabel: string | null; mode: SearchQuery['mode']; semantic: boolean };
}

/**
 * Hybrid search: MongoDB full-text ranking and embedding similarity are fused with
 * reciprocal-rank fusion, so exact words and "things that mean the same" both count.
 * Time phrases ("from last week") become date filters before searching.
 */
export async function searchItems(userId: string, q: SearchQuery): Promise<SearchResponse> {
  const parsed = parseDateQuery(q.q);
  const text = parsed.text;
  const uid = toObjectId(userId);

  // Scope: own items + collections shared with the user (or one collection, if asked).
  const sharedIds = await collectionIdsWithRole(userId, 'viewer');
  const filters: Record<string, unknown> = { isArchived: q.archived ?? false };
  if (q.collectionId) {
    await requireCollectionRole(q.collectionId, userId, 'viewer');
    filters.collectionId = toObjectId(q.collectionId);
  } else {
    filters.$or = [{ userId: uid }, ...(sharedIds.length ? [{ collectionId: { $in: sharedIds } }] : [])];
  }
  if (q.type) filters.type = q.type;
  if (q.tag) filters.tags = normalizeTags([q.tag])[0];
  if (q.read) filters.isRead = q.read === 'read';
  if (q.favourite !== undefined) filters.isFavourite = q.favourite;
  const from = [parsed.from, q.from].filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0];
  if (from || parsed.to) filters.createdAt = { ...(from ? { $gte: from } : {}), ...(parsed.to ? { $lt: parsed.to } : {}) };

  const fused = new Map<string, { score: number; matchedBy: Set<'keyword' | 'meaning'> }>();
  const add = (id: Types.ObjectId, rank: number, how: 'keyword' | 'meaning') => {
    const key = String(id);
    const entry = fused.get(key) ?? { score: 0, matchedBy: new Set() };
    entry.score += 1 / (RRF_K + rank + 1);
    entry.matchedBy.add(how);
    fused.set(key, entry);
  };

  // With AI turned off, the query isn't embedded either: keyword search only.
  const embedder = (await aiEnabledForUser(userId)) ? getEmbedder() : null;
  let semantic = false;

  if (text) {
    const tasks: Promise<void>[] = [];
    if (q.mode !== 'semantic') {
      tasks.push(
        ItemModel.find({ ...filters, $text: { $search: text } }, { score: { $meta: 'textScore' } })
          .sort({ score: { $meta: 'textScore' } })
          .limit(CANDIDATES)
          .select('_id')
          .lean()
          .then((rows) => rows.forEach((r, i) => add(r._id, i, 'keyword'))),
      );
    }
    if (q.mode !== 'keyword' && embedder) {
      tasks.push(
        (async () => {
          // Too slow (model still loading) → keyword results only; the model keeps loading for next time.
          const [vector] = await withTimeout(embedder.embed([text], 'query', { userId }), QUERY_EMBED_TIMEOUT_MS, 'Query embedding');
          if (!vector) return;
          const hits = await vectorSearch(vector, { userId: uid, collectionIds: sharedIds, embeddingModel: embedder.id, archived: q.archived ?? false }, CANDIDATES);
          // Keep hits above the model's floor AND close to the best one: similarity scores are
          // compressed, so "nearly as good as the top match" separates real matches from noise.
          const floor = Math.max(embedder.minScore ?? 0.75, (hits[0]?.score ?? 0) - SEMANTIC_GAP);
          hits.filter((h) => h.score >= floor).forEach((h, i) => add(h._id, i, 'meaning'));
          semantic = true;
        })().catch((err) => logger.warn({ err: (err as Error).message }, 'Semantic search failed; keyword results only')),
      );
    }
    await Promise.all(tasks);
    if (!fused.size) return { items: [], query: { text, dateLabel: parsed.label ?? null, mode: q.mode, semantic } };
  }

  // Load candidates through the full filter set (dates, type, tags…), trimming content to an excerpt.
  const match = text ? { ...filters, _id: { $in: [...fused.keys()].map(toObjectId) } } : filters;
  const rows = await ItemModel.aggregate([
    { $match: match },
    ...(text ? [] : [{ $sort: { createdAt: -1 as const } }, { $limit: RESULT_LIMIT }]),
    { $project: { embedding: 0, embeddingModel: 0, contentHtml: 0 } },
    { $set: { content: { $substrCP: [{ $ifNull: ['$content', ''] }, 0, 600] } } },
  ]);

  const items: SearchHit[] = rows
    .map((row) => {
      const f = fused.get(String(row._id));
      return { ...toItemDTO(row), score: f?.score ?? 0, matchedBy: f ? [...f.matchedBy] : [] };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, RESULT_LIMIT);

  return { items, query: { text, dateLabel: parsed.label ?? null, mode: q.mode, semantic } };
}
