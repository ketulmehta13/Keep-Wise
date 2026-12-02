import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { aiStatus } from '../../services/ai';
import { vectorSearchMode } from '../../services/ai/vectorSearch';

export const aiRouter = Router();

/** What AI features are switched on (shown in Settings). Never exposes keys. */
aiRouter.get('/status', requireAuth, (_req, res) => {
  res.json({ ...aiStatus(), vectorSearch: vectorSearchMode() });
});
