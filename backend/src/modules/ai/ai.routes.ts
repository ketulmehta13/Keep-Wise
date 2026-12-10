import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { aiStatus } from '../../services/ai';
import { vectorSearchMode } from '../../services/ai/vectorSearch';
import { usageToday } from '../../services/ai/limits';

export const aiRouter = Router();

/** What AI features are switched on (shown in Settings). Never exposes keys. */
aiRouter.get('/status', requireAuth, (_req, res) => {
  res.json({ ...aiStatus(), vectorSearch: vectorSearchMode() });
});

/** "AI used today: X of Y" for Settings. Counts reset at midnight in the user's time zone. */
aiRouter.get('/usage', requireAuth, async (req, res) => {
  res.json({ enabled: aiStatus().llm.enabled, ...(await usageToday(req.user!.id)) });
});
