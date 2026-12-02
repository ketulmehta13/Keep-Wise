import { Router, type Request, type Response } from 'express';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { searchQuerySchema, type SearchQuery } from './search.schema';
import { searchItems } from './search.service';

export const searchRouter = Router();

searchRouter.get('/', requireAuth, validate({ query: searchQuerySchema }), async (req: Request, res: Response) => {
  res.json(await searchItems(req.user!.id, req.query as unknown as SearchQuery));
});
