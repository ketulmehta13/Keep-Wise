import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { env } from '../../config/env';
import { ApiError } from '../../utils/ApiError';
import { idParams, toObjectId } from '../../utils/objectId';
import { ItemModel, ITEM_TYPES } from '../items/item.model';
import { HighlightModel } from '../highlights/highlight.model';
import { UserModel } from '../users/user.model';
import { loadItem } from '../items/items.service';
import { buildDigest, digestEmail } from '../digest/digest.service';
import { sendEmail } from '../../services/email';
import { checkLink } from './linkHealth';

const DAY = 86_400_000;
const WEEKS = 12;

export const insightsRouter = Router();
insightsRouter.use(requireAuth);

/** Personal reading & saving insights — only ever the signed-in user's own items. */
insightsRouter.get('/', async (req: Request, res: Response) => {
  const uid = toObjectId(req.user!.id);
  const now = Date.now();
  // Weeks start on Monday (UTC) so the chart buckets line up.
  const today = new Date(now);
  const monday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - ((today.getUTCDay() + 6) % 7) * DAY;
  const firstWeek = new Date(monday - (WEEKS - 1) * 7 * DAY);

  const [facets] = await ItemModel.aggregate<{
    totals: Array<{ all: number; unread: number; favourites: number; archived: number; privateNotes: number; timeSpentSec: number }>;
    weeks: Array<{ _id: Date; count: number }>;
    types: Array<{ _id: string; count: number }>;
    tags: Array<{ _id: string; count: number }>;
    sites: Array<{ _id: string; count: number }>;
    categories: Array<{ _id: string; count: number }>;
    read30: Array<{ count: number }>;
    dead: Array<{ _id: unknown; title: string; url: string; httpStatus?: number; lastCheckedAt?: Date }>;
  }>([
    { $match: { userId: uid } },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              all: { $sum: 1 },
              unread: { $sum: { $cond: [{ $and: [{ $eq: ['$isRead', false] }, { $eq: ['$isArchived', false] }] }, 1, 0] } },
              favourites: { $sum: { $cond: ['$isFavourite', 1, 0] } },
              archived: { $sum: { $cond: ['$isArchived', 1, 0] } },
              privateNotes: { $sum: { $cond: ['$isPrivate', 1, 0] } },
              timeSpentSec: { $sum: { $ifNull: ['$timeSpentSec', 0] } },
            },
          },
        ],
        weeks: [
          { $match: { createdAt: { $gte: firstWeek } } },
          { $group: { _id: { $dateTrunc: { date: '$createdAt', unit: 'week', startOfWeek: 'monday' } }, count: { $sum: 1 } } },
        ],
        types: [{ $group: { _id: '$type', count: { $sum: 1 } } }],
        tags: [{ $unwind: '$tags' }, { $group: { _id: '$tags', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }, { $limit: 10 }],
        sites: [
          { $match: { 'meta.siteName': { $nin: [null, ''] } } },
          { $group: { _id: '$meta.siteName', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 8 },
        ],
        categories: [{ $match: { category: { $nin: [null, ''] } } }, { $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 8 }],
        read30: [{ $match: { readAt: { $gte: new Date(now - 30 * DAY) } } }, { $count: 'count' }],
        dead: [
          { $match: { 'linkHealth.status': 'dead' } },
          { $sort: { 'linkHealth.lastCheckedAt': -1 } },
          { $limit: 20 },
          { $project: { title: 1, url: 1, httpStatus: '$linkHealth.httpStatus', lastCheckedAt: '$linkHealth.lastCheckedAt' } },
        ],
      },
    },
  ]);

  const byWeek = new Map(facets!.weeks.map((w) => [new Date(w._id).getTime(), w.count]));
  const totals = facets!.totals[0] ?? { all: 0, unread: 0, favourites: 0, archived: 0, privateNotes: 0, timeSpentSec: 0 };
  const highlights = await HighlightModel.countDocuments({ userId: uid });

  res.json({
    totals: { ...totals, highlights, readLast30d: facets!.read30[0]?.count ?? 0 },
    savesByWeek: Array.from({ length: WEEKS }, (_, i) => {
      const start = monday - (WEEKS - 1 - i) * 7 * DAY;
      return { weekStart: new Date(start).toISOString().slice(0, 10), count: byWeek.get(start) ?? 0 };
    }),
    byType: Object.fromEntries(ITEM_TYPES.map((t) => [t, facets!.types.find((x) => x._id === t)?.count ?? 0])),
    topTags: facets!.tags.map((t) => ({ name: t._id, count: t.count })),
    topSites: facets!.sites.map((s) => ({ name: s._id, count: s.count })),
    categories: facets!.categories.map((c) => ({ name: c._id, count: c.count })),
    deadLinks: facets!.dead.map((d) => ({ id: String(d._id), title: d.title, url: d.url, httpStatus: d.httpStatus ?? null, lastCheckedAt: d.lastCheckedAt ?? null })),
  });
});

const checkLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => env.isTest });

/** "Check again" for one saved link. */
insightsRouter.post('/links/:id/check', checkLimiter, validate({ params: idParams }), async (req: Request, res: Response) => {
  const item = await loadItem(req.params.id as string, req.user!.id, 'editor');
  if (item.type !== 'link' || !item.url) throw ApiError.badRequest('Only saved links can be checked');
  const verdict = await checkLink(item);
  res.json({ verdict, linkHealth: item.linkHealth?.status ?? 'unknown', httpStatus: item.linkHealth?.httpStatus ?? null });
});

/** This week's digest, as it would be emailed. */
insightsRouter.get('/digest', async (req: Request, res: Response) => {
  res.json({ digest: await buildDigest(req.user!.id) });
});

const testLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 3, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => env.isTest });

/** Sends this week's digest to yourself now (to try it out). */
insightsRouter.post('/digest/send', testLimiter, async (req: Request, res: Response) => {
  const user = await UserModel.findById(req.user!.id, { name: 1, email: 1 }).lean();
  if (!user) throw ApiError.notFound('User not found');
  const { sent } = await sendEmail({ to: user.email, ...digestEmail(user.name, await buildDigest(req.user!.id)) });
  res.json({ sent });
});
