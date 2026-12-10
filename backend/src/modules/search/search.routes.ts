import { Router, type Request, type Response } from 'express';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { searchQuerySchema, type SearchQuery } from './search.schema';
import { searchItems } from './search.service';
import { markStep } from '../onboarding/onboarding.service';

export const searchRouter = Router();

searchRouter.get('/', requireAuth, validate({ query: searchQuerySchema }), async (req: Request, res: Response) => {
  const query = req.query as unknown as SearchQuery;
  const result = await searchItems(req.user!.id, query);
  // "Search by meaning" checklist step: any hybrid/semantic search (meaning is used whenever embeddings are on).
  if (query.mode !== 'keyword') markStep(req.user!.id, 'searched');
  res.json(result);
});
