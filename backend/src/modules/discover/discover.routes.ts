import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParams } from '../../utils/objectId';
import * as discover from './discover.service';

type P<B = unknown> = Request<Record<string, string>, unknown, B>;

export const discoverRouter = Router();
discoverRouter.use(requireAuth);

discoverRouter.get('/related/:id', validate({ params: idParams }), async (req: P, res: Response) => {
  res.json({ items: await discover.relatedItems(req.user!.id, req.params.id!) });
});

discoverRouter.get('/duplicates', validate({ query: z.object({ url: z.string().max(2048), exclude: z.string().regex(/^[a-f\d]{24}$/i).optional() }) }), async (req: P, res: Response) => {
  const q = req.query as unknown as { url: string; exclude?: string };
  res.json({ items: await discover.findDuplicates(req.user!.id, q.url, q.exclude) });
});

discoverRouter.get('/resurface', async (req: P, res: Response) => {
  res.json({ items: await discover.resurfaceToday(req.user!.id) });
});

discoverRouter.post(
  '/resurface/:id',
  validate({ params: idParams, body: z.object({ action: z.enum(['later', 'read', 'dismiss']) }).strict() }),
  async (req: P<{ action: 'later' | 'read' | 'dismiss' }>, res: Response) => {
    await discover.respondToResurface(req.user!.id, req.params.id!, req.body.action);
    res.status(204).end();
  },
);

discoverRouter.post('/suggestion/:id', validate({ params: idParams, body: z.object({ accept: z.boolean() }).strict() }), async (req: P<{ accept: boolean }>, res: Response) => {
  res.json({ item: await discover.answerSuggestion(req.user!.id, req.params.id!, req.body.accept) });
});

discoverRouter.get('/collection-suggestions', async (req: P, res: Response) => {
  res.json({ suggestions: await discover.collectionSuggestions(req.user!.id) });
});
