import { Router } from 'express';
import { getPublicContent } from './siteContent.service';

/** Public: what every page shows (footer, announcement). No sign-in needed. */
export const siteContentRouter = Router();

siteContentRouter.get('/', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ content: await getPublicContent() });
});
