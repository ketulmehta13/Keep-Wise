import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { objectId } from '../../utils/objectId';
import { deleteForever, listTrash, restoreFromTrash } from './trash.service';
import { TRASH_DAYS } from './trash.model';

const itemIdsSchema = z.object({ itemIds: z.array(objectId).min(1).max(500) }).strict();
type ItemIdsBody = z.infer<typeof itemIdsSchema>;

export const trashRouter = Router();
trashRouter.use(requireAuth);

/** Deleted items you can still restore, newest first. */
trashRouter.get('/', async (req: Request, res: Response) => {
  res.json({ items: await listTrash(req.user!.id), retentionDays: TRASH_DAYS });
});

/** Put items back (also the "Undo" after a delete). */
trashRouter.post('/restore', validate({ body: itemIdsSchema }), async (req: Request<Record<string, string>, unknown, ItemIdsBody>, res: Response) => {
  res.json({ restored: await restoreFromTrash(req.user!.id, req.body.itemIds) });
});

/** Delete some items for good. */
trashRouter.post('/purge', validate({ body: itemIdsSchema }), async (req: Request<Record<string, string>, unknown, ItemIdsBody>, res: Response) => {
  res.json({ deleted: await deleteForever(req.user!.id, req.body.itemIds) });
});

/** Empty the Trash. */
trashRouter.delete('/', async (req: Request, res: Response) => {
  res.json({ deleted: await deleteForever(req.user!.id) });
});
