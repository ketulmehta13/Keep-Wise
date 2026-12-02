import type { Types } from 'mongoose';
import { ItemModel, toItemDTO, type ItemDoc, type ItemDTO } from '../items/item.model';
import { loadItem } from '../items/items.service';
import { collectionIdsWithRole } from '../collections/access';
import { UserModel } from '../users/user.model';
import { getEmbedder } from '../../services/ai';
import { vectorSearch } from '../../services/ai/vectorSearch';
import { normalizeUrl } from '../../utils/url';
import { toObjectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';

const DAY = 86_400_000;
const LIST_PROJECTION = { embedding: 0, embeddingModel: 0, contentHtml: 0, content: 0 };
type Row = Parameters<typeof toItemDTO>[0];

async function loadDTOs(ids: Types.ObjectId[]): Promise<ItemDTO[]> {
  const rows = await ItemModel.find({ _id: { $in: ids } }, LIST_PROJECTION).lean();
  const byId = new Map(rows.map((r) => [String(r._id), r]));
  return ids
    .map((id) => byId.get(String(id)))
    .filter(Boolean)
    .map((r) => toItemDTO(r as Row));
}

/** Items most similar in meaning to this one (own + shared collections). */
export async function relatedItems(userId: string, itemId: string, limit = 6): Promise<ItemDTO[]> {
  const item = await loadItem(itemId, userId, 'viewer');
  const embedder = getEmbedder();
  const full = await ItemModel.findById(item._id, { embedding: 1, embeddingModel: 1 }).select('+embedding +embeddingModel').lean();
  if (!embedder || !full?.embedding?.length || full.embeddingModel !== embedder.id) {
    // No vector yet: fall back to shared tags.
    if (!item.tags.length) return [];
    const rows = await ItemModel.find({ userId: toObjectId(userId), _id: { $ne: item._id }, tags: { $in: item.tags }, isArchived: false }, LIST_PROJECTION)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return rows.map((r) => toItemDTO(r as Row));
  }
  const hits = await vectorSearch(
    full.embedding as number[],
    { userId: toObjectId(userId), collectionIds: await collectionIdsWithRole(userId, 'viewer'), embeddingModel: embedder.id },
    limit + 6,
  );
  const floor = embedder.minScore ?? 0.75;
  return loadDTOs(hits.filter((h) => String(h._id) !== itemId && h.score >= floor).slice(0, limit).map((h) => h._id));
}

/** Other items of yours with the same (normalised) URL. */
export async function findDuplicates(userId: string, url: string, excludeId?: string): Promise<ItemDTO[]> {
  const normalized = normalizeUrl(url);
  if (!normalized) return [];
  const rows = await ItemModel.find(
    { userId: toObjectId(userId), normalizedUrl: normalized, ...(excludeId ? { _id: { $ne: toObjectId(excludeId) } } : {}) },
    LIST_PROJECTION,
  )
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();
  return rows.map((r) => toItemDTO(r as Row));
}

/* ---------------- Resurface (spaced repetition for unread saves) ---------------- */

const RESURFACE_AFTER_DAYS = 14;
const INTERVAL_DAYS = [3, 7, 21, 60, 120];

/** Up to 3 forgotten, unread items for today — stable within a day, rotating across days. */
export async function resurfaceToday(userId: string, now = Date.now()): Promise<ItemDTO[]> {
  const user = await UserModel.findById(userId, { preferences: 1 }).lean();
  if (user?.preferences?.resurfaceEnabled === false) return [];
  const candidates = await ItemModel.find(
    {
      userId: toObjectId(userId),
      isRead: false,
      isArchived: false,
      status: 'ready',
      createdAt: { $lt: new Date(now - RESURFACE_AFTER_DAYS * DAY) },
      $or: [{ 'resurface.nextAt': { $exists: false } }, { 'resurface.nextAt': null }, { 'resurface.nextAt': { $lte: new Date(now) } }],
    },
    LIST_PROJECTION,
  )
    .sort({ 'resurface.timesShown': 1, createdAt: 1 })
    .limit(30)
    .lean();
  if (!candidates.length) return [];
  const start = Math.floor(now / DAY) % candidates.length;
  return [...candidates.slice(start), ...candidates.slice(0, start)].slice(0, 3).map((r) => toItemDTO(r as Row));
}

export async function respondToResurface(userId: string, itemId: string, action: 'later' | 'read' | 'dismiss', now = Date.now()) {
  const item = await loadItem(itemId, userId, 'editor');
  const shown = (item.resurface?.timesShown ?? 0) + 1;
  item.set('resurface.timesShown', shown);
  item.set('resurface.lastShownAt', new Date(now));
  if (action === 'later') item.set('resurface.nextAt', new Date(now + INTERVAL_DAYS[Math.min(shown - 1, INTERVAL_DAYS.length - 1)]! * DAY));
  if (action === 'dismiss') item.set('resurface.nextAt', new Date(now + 365 * DAY));
  if (action === 'read') {
    item.isRead = true;
    item.readAt = new Date(now);
  }
  await item.save();
}

/* ---------------- Smart collections ---------------- */

/**
 * Suggests a collection for an unfiled item when its nearest neighbours mostly live in one
 * collection the owner can edit. Mutates the item (caller saves).
 */
export async function suggestCollection(item: ItemDoc, vector: number[], embedder: { id: string; minScore?: number }): Promise<void> {
  if (item.collectionId) return;
  const userId = String(item.userId);
  const editable = await collectionIdsWithRole(userId, 'editor');
  if (!editable.length) return;
  // Only genuinely similar neighbours get a vote.
  const floor = embedder.minScore ?? 0.75;
  const hits = (await vectorSearch(vector, { userId: item.userId as Types.ObjectId, collectionIds: [], embeddingModel: embedder.id }, 12)).filter(
    (h) => h.score >= floor,
  );
  const neighbours = await ItemModel.find(
    { _id: { $in: hits.map((h) => h._id).filter((id) => String(id) !== String(item._id)) }, collectionId: { $in: editable } },
    { collectionId: 1 },
  ).lean();
  if (neighbours.length < 2) return;
  const scoreOf = new Map(hits.map((h) => [String(h._id), h.score]));
  const votes = new Map<string, number>();
  for (const n of neighbours) votes.set(String(n.collectionId), (votes.get(String(n.collectionId)) ?? 0) + (scoreOf.get(String(n._id)) ?? 0));
  const total = [...votes.values()].reduce((a, b) => a + b, 0);
  const [best, weight] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]!;
  const confidence = weight / total;
  if (confidence >= 0.6) item.set('aiSuggestion', { collectionId: toObjectId(best), confidence: Math.round(confidence * 100) / 100, dismissed: false });
}

export async function answerSuggestion(userId: string, itemId: string, accept: boolean) {
  const item = await loadItem(itemId, userId, 'editor');
  const target = item.aiSuggestion?.collectionId;
  if (!target) throw ApiError.badRequest('There is no suggestion for this item');
  if (accept) {
    const editable = await collectionIdsWithRole(userId, 'editor');
    if (!editable.some((id) => String(id) === String(target))) throw ApiError.forbidden('You can no longer add items to that collection');
    item.collectionId = target;
  }
  item.set('aiSuggestion.dismissed', true);
  await item.save();
  return toItemDTO(item.toObject());
}

/** Groups of related unfiled items that could become a new collection. */
export async function collectionSuggestions(userId: string) {
  const embedder = getEmbedder();
  if (!embedder) return [];
  const items = await ItemModel.find(
    { userId: toObjectId(userId), collectionId: null, isArchived: false, embeddingModel: embedder.id },
    { title: 1, tags: 1, category: 1, embedding: 1 },
  )
    .sort({ createdAt: -1 })
    .limit(300)
    .lean();
  const used = new Set<number>();
  const groups: Array<{ name: string; itemIds: string[]; titles: string[] }> = [];
  const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);
  // minScore is on the (1 + cos) / 2 scale; convert to cosine and be a bit stricter than search.
  const threshold = 2 * (embedder.minScore ?? 0.75) - 1 + 0.08;
  for (let i = 0; i < items.length && groups.length < 3; i++) {
    if (used.has(i)) continue;
    const seed = items[i]!.embedding as number[];
    const members = items
      .map((it, j) => ({ j, s: used.has(j) ? -1 : cos(seed, it.embedding as number[]) }))
      .filter((m) => m.s >= threshold);
    if (members.length < 3) continue;
    const tagCounts = new Map<string, number>();
    members.forEach(({ j }) => items[j]!.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)));
    const [topTag, count] = [...tagCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    const name = topTag && count! >= members.length / 2 ? topTag.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : items[i]!.category;
    if (!name) continue;
    members.forEach(({ j }) => used.add(j));
    groups.push({ name, itemIds: members.map(({ j }) => String(items[j]!._id)), titles: members.slice(0, 3).map(({ j }) => items[j]!.title) });
  }
  return groups;
}
