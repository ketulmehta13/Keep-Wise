import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { authLimiter } from '../../middleware/rateLimit';
import { idParams, objectId } from '../../utils/objectId';
import { REPORT_REASONS } from './report.model';
import * as sharing from './sharing.service';

const role = z.enum(['editor', 'viewer']);
type P<T = object> = Request<Record<string, string>, unknown, T>;

/** Mounted under /api/collections/:id — members, invites, link, public. */
export const collectionSharingRouter = Router({ mergeParams: true });
collectionSharingRouter.use(requireAuth);

collectionSharingRouter.get('/sharing', validate({ params: idParams }), async (req: P, res: Response) => {
  res.json(await sharing.getSharing(req.user!.id, req.params.id!));
});

collectionSharingRouter.post(
  '/invites',
  authLimiter,
  validate({ params: idParams, body: z.object({ email: z.string().trim().toLowerCase().email(), role }).strict() }),
  async (req: P<{ email: string; role: 'editor' | 'viewer' }>, res: Response) => {
    res.status(201).json(await sharing.inviteByEmail(req.user!.id, req.params.id!, req.body.email, req.body.role));
  },
);

collectionSharingRouter.delete('/invites/:inviteId', validate({ params: idParams.extend({ inviteId: objectId }) }), async (req: P, res: Response) => {
  await sharing.revokeInvite(req.user!.id, req.params.id!, req.params.inviteId!);
  res.status(204).end();
});

collectionSharingRouter.put(
  '/invite-link',
  validate({ params: idParams, body: z.object({ enabled: z.boolean(), role: role.default('viewer') }).strict() }),
  async (req: P<{ enabled: boolean; role: 'editor' | 'viewer' }>, res: Response) => {
    res.json(await sharing.setInviteLink(req.user!.id, req.params.id!, req.body.enabled, req.body.role));
  },
);

collectionSharingRouter.patch(
  '/members/:userId',
  validate({ params: idParams.extend({ userId: objectId }), body: z.object({ role }).strict() }),
  async (req: P<{ role: 'editor' | 'viewer' }>, res: Response) => {
    await sharing.updateMemberRole(req.user!.id, req.params.id!, req.params.userId!, req.body.role);
    res.status(204).end();
  },
);

collectionSharingRouter.delete('/members/:userId', validate({ params: idParams.extend({ userId: objectId }) }), async (req: P, res: Response) => {
  await sharing.removeMember(req.user!.id, req.params.id!, req.params.userId!);
  res.status(204).end();
});

collectionSharingRouter.put(
  '/public',
  validate({ params: idParams, body: z.object({ isPublic: z.boolean() }).strict() }),
  async (req: P<{ isPublic: boolean }>, res: Response) => {
    res.json(await sharing.setPublic(req.user!.id, req.params.id!, req.body.isPublic));
  },
);

/** /api/invites/:token — preview is public; accepting requires sign-in. */
const tokenParams = z.object({ token: z.string().regex(/^[\w-]{20,64}$/, 'Invalid invite link') });
export const invitesRouter = Router();
invitesRouter.get('/:token', validate({ params: tokenParams }), async (req: P, res: Response) => {
  res.json(await sharing.previewInvite(req.params.token!));
});
invitesRouter.post('/:token/accept', requireAuth, validate({ params: tokenParams }), async (req: P, res: Response) => {
  res.json({ collection: await sharing.acceptInvite(req.user!.id, req.params.token!) });
});

/** /api/public — read-only public collection pages and reporting. */
const slugParams = z.object({ slug: z.string().regex(/^[a-z0-9-]{3,60}$/) });
export const publicRouter = Router();
publicRouter.get('/collections/:slug', validate({ params: slugParams }), async (req: P, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(await sharing.getPublicCollection(req.params.slug!));
});
publicRouter.post(
  '/collections/:slug/report',
  requireAuth,
  authLimiter,
  validate({ params: slugParams, body: z.object({ reason: z.enum(REPORT_REASONS), details: z.string().max(1000).default('') }).strict() }),
  async (req: P<{ reason: (typeof REPORT_REASONS)[number]; details: string }>, res: Response) => {
    await sharing.reportPublicCollection(req.user!.id, req.params.slug!, req.body.reason, req.body.details);
    res.status(201).json({ ok: true });
  },
);
