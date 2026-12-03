import type { Types } from 'mongoose';
import { HighlightModel } from '../highlights/highlight.model';
import { ItemModel } from '../items/item.model';
import { UserModel } from '../users/user.model';
import { collectionIdsWithRole } from '../collections/access';
import { ApiError } from '../../utils/ApiError';
import { toObjectId } from '../../utils/objectId';
import { DAY_MS, dayKey, intervalDays } from '../../utils/spacedRepetition';

/** Highlights per day, and at most this many from one article so a day isn't one long read. */
export const DAILY_GOAL = 5;
const MAX_PER_ITEM = 2;
const CANDIDATE_POOL = 100;

export type ReviewAction = 'remember' | 'again' | 'retire';

export interface ReviewCard {
  id: string;
  text: string;
  note: string;
  color: string;
  timesReviewed: number;
  item: { id: string; title: string; url: string | null; siteName: string | null; favicon: string | null; type: string };
}

export interface ReviewToday {
  highlights: ReviewCard[];
  reviewedToday: number;
  dailyGoal: number;
  streak: number;
  bestStreak: number;
  /** False until the user has made a highlight that can be reviewed: lets the UI explain the feature. */
  hasHighlights: boolean;
}

async function loadUser(userId: string) {
  const user = await UserModel.findById(userId, { 'preferences.timezone': 1, reviewStats: 1 }).lean();
  return { tz: user?.preferences?.timezone || 'UTC', stats: user?.reviewStats };
}

/** A streak only counts while it is alive: reviewed today or yesterday. */
function liveStreak(stats: { streak?: number | null; lastDay?: string | null } | undefined | null, today: string, yesterday: string) {
  return stats?.lastDay === today || stats?.lastDay === yesterday ? (stats.streak ?? 0) : 0;
}

/** Due = scheduled date has passed, or (for highlights made before scheduling existed) a day old. */
function dueFilter(uid: Types.ObjectId, now: number) {
  return {
    userId: uid,
    'review.retired': { $ne: true },
    $or: [{ 'review.dueAt': { $lte: new Date(now) } }, { 'review.dueAt': null, createdAt: { $lte: new Date(now - DAY_MS) } }],
  };
}

/** Small stable hash so the "surprise" pick stays the same all day and changes the next. */
function seed(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Up to `limit` due highlights: oldest-due first, at most two per article, skipping items the
 * user can no longer open (deleted, private, or a shared collection they left). When there are
 * more due than fit, the last slot is a day-seeded pick from the rest so reviews don't feel fixed.
 */
export async function pickDue(userId: string, limit: number, now = Date.now(), tz = 'UTC'): Promise<ReviewCard[]> {
  if (limit <= 0) return [];
  const uid = toObjectId(userId);
  const candidates = await HighlightModel.find(dueFilter(uid, now), { text: 1, note: 1, color: 1, itemId: 1, review: 1 })
    .sort({ 'review.dueAt': 1, createdAt: 1 })
    .limit(CANDIDATE_POOL)
    .lean();
  if (!candidates.length) return [];

  const [items, viewable] = await Promise.all([
    ItemModel.find(
      { _id: { $in: [...new Set(candidates.map((c) => String(c.itemId)))].map(toObjectId) } },
      { title: 1, url: 1, type: 1, userId: 1, collectionId: 1, isPrivate: 1, 'meta.siteName': 1, 'meta.favicon': 1 },
    ).lean(),
    collectionIdsWithRole(userId, 'viewer'),
  ]);
  const viewableSet = new Set(viewable.map(String));
  const itemById = new Map(
    items
      .filter((i) => !i.isPrivate && (String(i.userId) === userId || (i.collectionId && viewableSet.has(String(i.collectionId)))))
      .map((i) => [String(i._id), i]),
  );

  const perItem = new Map<string, number>();
  const eligible = candidates.filter((c) => {
    const key = String(c.itemId);
    if (!itemById.has(key)) return false;
    const n = perItem.get(key) ?? 0;
    if (n >= MAX_PER_ITEM) return false;
    perItem.set(key, n + 1);
    return true;
  });

  const picks = eligible.slice(0, limit);
  if (limit >= 2 && eligible.length > limit) {
    const rest = eligible.slice(limit - 1);
    picks[limit - 1] = rest[seed(`${userId}:${dayKey(now, tz)}`) % rest.length]!;
  }

  return picks.map((h) => {
    const item = itemById.get(String(h.itemId))!;
    return {
      id: String(h._id),
      text: h.text,
      note: h.note ?? '',
      color: h.color ?? 'yellow',
      timesReviewed: h.review?.timesReviewed ?? 0,
      item: {
        id: String(item._id),
        title: item.title || 'Untitled',
        url: item.url ?? null,
        siteName: item.meta?.siteName ?? null,
        favicon: item.meta?.favicon ?? null,
        type: item.type,
      },
    };
  });
}

/** Today's review: what's left of the daily five, plus progress and streak. */
export async function reviewToday(userId: string, now = Date.now()): Promise<ReviewToday> {
  const { tz, stats } = await loadUser(userId);
  const today = dayKey(now, tz);
  const uid = toObjectId(userId);
  const [reviewedToday, total] = await Promise.all([
    HighlightModel.countDocuments({ userId: uid, 'review.lastReviewedDay': today }),
    HighlightModel.countDocuments({ userId: uid, 'review.retired': { $ne: true } }),
  ]);
  const highlights = await pickDue(userId, Math.max(0, DAILY_GOAL - reviewedToday), now, tz);
  return {
    highlights,
    reviewedToday,
    dailyGoal: DAILY_GOAL,
    streak: liveStreak(stats, today, dayKey(now - DAY_MS, tz)),
    bestStreak: stats?.bestStreak ?? 0,
    hasHighlights: total > 0,
  };
}

/**
 * Records an answer: remember → next interval (3, 7, 21, 60, 120 days), again → tomorrow from
 * the start, retire → never again. Any answer keeps the daily streak going.
 */
export async function answerReview(userId: string, highlightId: string, action: ReviewAction, now = Date.now()) {
  const h = await HighlightModel.findOne({ _id: highlightId, userId });
  if (!h) throw ApiError.notFound('Highlight not found');
  const { tz, stats } = await loadUser(userId);
  const today = dayKey(now, tz);

  const step = h.review?.step ?? 0;
  if (action === 'remember') {
    h.set('review.dueAt', new Date(now + intervalDays(step) * DAY_MS));
    h.set('review.step', step + 1);
  } else if (action === 'again') {
    h.set('review.dueAt', new Date(now + DAY_MS));
    h.set('review.step', 0);
  } else {
    h.set('review.retired', true);
  }
  h.set('review.timesReviewed', (h.review?.timesReviewed ?? 0) + 1);
  h.set('review.lastReviewedAt', new Date(now));
  h.set('review.lastReviewedDay', today);
  await h.save();

  let streak = liveStreak(stats, today, dayKey(now - DAY_MS, tz));
  if (stats?.lastDay !== today) {
    streak += 1;
    const best = Math.max(stats?.bestStreak ?? 0, streak);
    // Conditional on lastDay so two quick answers can't both bump the streak.
    await UserModel.updateOne(
      { _id: toObjectId(userId), 'reviewStats.lastDay': { $ne: today } },
      { $set: { 'reviewStats.streak': streak, 'reviewStats.bestStreak': best, 'reviewStats.lastDay': today } },
    );
  }
  return { nextDueAt: action === 'retire' ? null : h.review!.dueAt!, retired: action === 'retire', streak };
}
