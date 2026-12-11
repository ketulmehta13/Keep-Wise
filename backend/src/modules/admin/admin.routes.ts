import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParams, toObjectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';
import { logger } from '../../config/logger';
import { UserModel } from '../users/user.model';
import { ItemModel, ITEM_TYPES } from '../items/item.model';
import { CollectionModel } from '../collections/collection.model';
import { AiUsageModel } from '../ai/aiUsage.model';
import { revokeAllSessions } from '../auth/auth.service';
import { AuditModel } from './audit.model';
import { blockKeyParams, restoreBody, updateBlockBody, type SiteBlockKey } from '../siteContent/siteContent.schema';
import { getBlock, listHistory, restoreVersion, updateBlock } from '../siteContent/siteContent.service';

/**
 * Admin API. By design admins get aggregate numbers only — no endpoint here returns
 * anyone's items, notes, collections, emails or names. Every request is written to the
 * audit log (who, what, when, from where, result), including failed attempts.
 */
export const adminRouter = Router();

interface AuditInfo {
  action?: string;
  targetUserId?: string;
  meta?: Record<string, unknown>;
}

const auditEveryRequest: RequestHandler = (req, res, next) => {
  res.on('finish', () => {
    const info = (res.locals.audit ?? {}) as AuditInfo;
    AuditModel.create({
      actorId: req.user?.id ?? null,
      actorRole: req.user?.role ?? 'user',
      action: info.action ?? `admin:${req.method} ${req.baseUrl}${req.route?.path ?? req.path}`,
      targetUserId: info.targetUserId ?? null,
      method: req.method,
      path: req.originalUrl.slice(0, 300),
      status: res.statusCode,
      ip: req.ip,
      userAgent: req.get('user-agent')?.slice(0, 300),
      meta: info.meta,
    }).catch((err) => logger.error({ err }, 'Failed to write audit log'));
  });
  next();
};

// Audit first, so even rejected (non-admin) attempts are recorded.
adminRouter.use(requireAuth, auditEveryRequest, requireRole('admin'));

const DAY = 86_400_000;

adminRouter.get('/stats', async (_req: Request, res: Response) => {
  res.locals.audit = { action: 'admin.stats.view' } satisfies AuditInfo;
  const now = Date.now();
  const since = (days: number) => new Date(now - days * DAY);

  const [users, newUsers7, newUsers30, active7, disabled, items, items7, byType, privateNotes, failed, storage, collections, shared, publicCount, ai] =
    await Promise.all([
      UserModel.countDocuments(),
      UserModel.countDocuments({ createdAt: { $gte: since(7) } }),
      UserModel.countDocuments({ createdAt: { $gte: since(30) } }),
      UserModel.countDocuments({ lastLoginAt: { $gte: since(7) } }),
      UserModel.countDocuments({ isDisabled: true }),
      ItemModel.estimatedDocumentCount(),
      ItemModel.countDocuments({ createdAt: { $gte: since(7) } }),
      ItemModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$type', count: { $sum: 1 } } }]),
      ItemModel.countDocuments({ isPrivate: true }),
      ItemModel.countDocuments({ status: 'failed' }),
      ItemModel.aggregate<{ bytes: number; files: number }>([
        { $match: { 'file.size': { $gt: 0 } } },
        { $group: { _id: null, bytes: { $sum: '$file.size' }, files: { $sum: 1 } } },
      ]),
      CollectionModel.estimatedDocumentCount(),
      CollectionModel.countDocuments({ 'members.1': { $exists: true } }),
      CollectionModel.countDocuments({ isPublic: true }),
      AiUsageModel.aggregate<{ _id: string; calls: number; costUsd: number; failures: number }>([
        { $match: { createdAt: { $gte: since(30) } } },
        { $group: { _id: '$feature', calls: { $sum: 1 }, costUsd: { $sum: '$costUsd' }, failures: { $sum: { $cond: ['$success', 0, 1] } } } },
      ]),
    ]);

  res.json({
    generatedAt: new Date(now).toISOString(),
    users: { total: users, new7d: newUsers7, new30d: newUsers30, active7d: active7, disabled },
    items: {
      total: items,
      new7d: items7,
      privateNotes,
      failedProcessing: failed,
      byType: Object.fromEntries(ITEM_TYPES.map((t) => [t, byType.find((b) => b._id === t)?.count ?? 0])),
    },
    storage: { files: storage[0]?.files ?? 0, bytes: storage[0]?.bytes ?? 0 },
    collections: { total: collections, shared, public: publicCount },
    ai30d: {
      calls: ai.reduce((s, a) => s + a.calls, 0),
      failures: ai.reduce((s, a) => s + a.failures, 0),
      costUsd: Math.round(ai.reduce((s, a) => s + a.costUsd, 0) * 100) / 100,
      byFeature: Object.fromEntries(ai.map((a) => [a._id, { calls: a.calls, costUsd: Math.round(a.costUsd * 100) / 100 }])),
    },
  });
});

/** The audit trail itself (admins are accountable to each other). Ids only — no names or emails. */
adminRouter.get(
  '/audit',
  validate({ query: z.object({ before: z.coerce.date().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }) }),
  async (req: Request, res: Response) => {
    res.locals.audit = { action: 'admin.audit.view' } satisfies AuditInfo;
    const q = req.query as unknown as { before?: Date; limit: number };
    const rows = await AuditModel.find(q.before ? { createdAt: { $lt: q.before } } : {})
      .sort({ createdAt: -1 })
      .limit(q.limit)
      .lean();
    res.json({
      entries: rows.map((r) => ({
        id: String(r._id),
        actorId: r.actorId ? String(r.actorId) : null,
        actorRole: r.actorRole,
        action: r.action,
        targetUserId: r.targetUserId ? String(r.targetUserId) : null,
        status: r.status ?? null,
        createdAt: r.createdAt,
      })),
    });
  },
);

/** Suspend / restore an account (abuse handling). Returns nothing about the account beyond its status. */
adminRouter.patch(
  '/users/:id/status',
  validate({ params: idParams, body: z.object({ disabled: z.boolean(), reason: z.string().trim().min(3).max(300) }).strict() }),
  async (req: Request<Record<string, string>, unknown, { disabled: boolean; reason: string }>, res: Response) => {
    const targetId = req.params.id!;
    res.locals.audit = {
      action: req.body.disabled ? 'admin.user.disable' : 'admin.user.enable',
      targetUserId: targetId,
      meta: { reason: req.body.reason },
    } satisfies AuditInfo;
    if (targetId === req.user!.id) throw ApiError.badRequest('You can’t change your own account status');
    const user = await UserModel.findByIdAndUpdate(toObjectId(targetId), { $set: { isDisabled: req.body.disabled } }, { new: true, projection: { isDisabled: 1 } });
    if (!user) throw ApiError.notFound('User not found');
    if (req.body.disabled) await revokeAllSessions(targetId);
    res.json({ user: { id: String(user._id), isDisabled: user.isDisabled } });
  },
);

// ---- Site content: footer, announcement bar… edited here instead of in code ----

adminRouter.get('/site-content/:key', validate({ params: blockKeyParams }), async (req: Request, res: Response) => {
  const key = req.params.key as SiteBlockKey;
  res.locals.audit = { action: 'admin.siteContent.view', meta: { key } } satisfies AuditInfo;
  const [block, history] = await Promise.all([getBlock(key), listHistory(key)]);
  res.json({ block, history });
});

adminRouter.put('/site-content/:key', validate({ params: blockKeyParams, body: updateBlockBody }), async (req: Request, res: Response) => {
  const key = req.params.key as SiteBlockKey;
  res.locals.audit = { action: 'admin.siteContent.update', meta: { key, fromVersion: req.body.expectedVersion } } satisfies AuditInfo;
  res.json({ block: await updateBlock(req.user!.id, key, req.body.data, req.body.expectedVersion) });
});

adminRouter.post('/site-content/:key/restore', validate({ params: blockKeyParams, body: restoreBody }), async (req: Request, res: Response) => {
  const key = req.params.key as SiteBlockKey;
  res.locals.audit = { action: 'admin.siteContent.restore', meta: { key, version: req.body.version } } satisfies AuditInfo;
  res.json({ block: await restoreVersion(req.user!.id, key, req.body.version, req.body.expectedVersion) });
});
