import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { objectId } from '../../utils/objectId';
import { answerReview, reviewToday, type ReviewAction } from './review.service';

/** Daily highlight review: GET today's cards, POST an answer for one of your highlights. */
export const reviewRouter = Router();
reviewRouter.use(requireAuth);

reviewRouter.get('/today', async (req: Request, res: Response) => {
  res.json(await reviewToday(req.user!.id));
});

reviewRouter.post(
  '/:hid',
  validate({ params: z.object({ hid: objectId }), body: z.object({ action: z.enum(['remember', 'again', 'retire']) }).strict() }),
  async (req: Request<{ hid: string }, unknown, { action: ReviewAction }>, res: Response) => {
    res.json(await answerReview(req.user!.id, req.params.hid, req.body.action));
  },
);
