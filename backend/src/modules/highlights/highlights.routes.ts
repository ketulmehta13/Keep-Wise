import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParams, objectId, toObjectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';
import { DAY_MS } from '../../utils/spacedRepetition';
import { ItemModel } from '../items/item.model';
import { loadItem } from '../items/items.service';
import { HIGHLIGHT_COLORS, HighlightModel, toHighlightDTO } from './highlight.model';

const createSchema = z
  .object({
    note: z.string().max(5000).optional(),
    color: z.enum(HIGHLIGHT_COLORS).optional(),
    selector: z.object({
      exact: z.string().trim().min(1).max(5000),
      prefix: z.string().max(64).optional(),
      suffix: z.string().max(64).optional(),
      start: z.number().int().min(0).optional(),
      end: z.number().int().min(0).optional(),
    }),
  })
  .strict();

const updateSchema = z.object({ note: z.string().max(5000).optional(), color: z.enum(HIGHLIGHT_COLORS).optional() }).strict();

/** Highlights are personal: you see and edit only your own, on any item you can read. */
export const itemHighlightsRouter = Router({ mergeParams: true });
itemHighlightsRouter.use(requireAuth);

itemHighlightsRouter.get('/', validate({ params: idParams }), async (req: Request<{ id: string }>, res: Response) => {
  await loadItem(req.params.id, req.user!.id, 'viewer');
  const rows = await HighlightModel.find({ itemId: req.params.id, userId: req.user!.id }).sort({ 'selector.start': 1, createdAt: 1 }).lean();
  res.json({ highlights: rows.map(toHighlightDTO) });
});

itemHighlightsRouter.post('/', validate({ params: idParams, body: createSchema }), async (req: Request<{ id: string }, unknown, z.infer<typeof createSchema>>, res: Response) => {
  const item = await loadItem(req.params.id, req.user!.id, 'viewer');
  // Highlights store the selected text in plain form, which would defeat encryption.
  if (item.isPrivate) throw ApiError.badRequest('Highlights aren’t available on private notes');
  const h = await HighlightModel.create({
    userId: toObjectId(req.user!.id),
    itemId: item._id,
    text: req.body.selector.exact,
    note: req.body.note ?? '',
    color: req.body.color ?? 'yellow',
    selector: req.body.selector,
    review: { dueAt: new Date(Date.now() + DAY_MS) },
  });
  await ItemModel.updateOne({ _id: item._id }, { $inc: { highlightCount: 1 } });
  res.status(201).json({ highlight: toHighlightDTO(h.toObject()) });
});

export const highlightsRouter = Router();
highlightsRouter.use(requireAuth);

const hidParams = z.object({ hid: objectId });

async function ownHighlight(req: Request<{ hid: string }>) {
  const h = await HighlightModel.findOne({ _id: req.params.hid, userId: req.user!.id });
  if (!h) throw ApiError.notFound('Highlight not found');
  return h;
}

highlightsRouter.patch('/:hid', validate({ params: hidParams, body: updateSchema }), async (req: Request<{ hid: string }, unknown, z.infer<typeof updateSchema>>, res: Response) => {
  const h = await ownHighlight(req);
  if (req.body.note !== undefined) h.note = req.body.note;
  if (req.body.color !== undefined) h.color = req.body.color;
  await h.save();
  res.json({ highlight: toHighlightDTO(h.toObject()) });
});

highlightsRouter.delete('/:hid', validate({ params: hidParams }), async (req: Request<{ hid: string }>, res: Response) => {
  const h = await ownHighlight(req);
  await h.deleteOne();
  await ItemModel.updateOne({ _id: h.itemId, highlightCount: { $gt: 0 } }, { $inc: { highlightCount: -1 } });
  res.status(204).end();
});
