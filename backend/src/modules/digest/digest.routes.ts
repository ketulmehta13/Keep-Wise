import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../../middleware/auth';
import { env } from '../../config/env';
import { ApiError } from '../../utils/ApiError';
import { UserModel } from '../users/user.model';
import { sendEmail } from '../../services/email';
import { buildDigest, digestEmail } from './digest.service';

export const digestRouter = Router();
digestRouter.use(requireAuth);

/** This week's digest, as it would be emailed. */
digestRouter.get('/', async (req: Request, res: Response) => {
  res.json({ digest: await buildDigest(req.user!.id) });
});

const testLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 3, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => env.isTest });

/** Sends this week's digest to yourself now (to try it out). */
digestRouter.post('/send', testLimiter, async (req: Request, res: Response) => {
  const user = await UserModel.findById(req.user!.id, { name: 1, email: 1 }).lean();
  if (!user) throw ApiError.notFound('User not found');
  const { sent } = await sendEmail({ to: user.email, ...digestEmail(user.name, await buildDigest(req.user!.id)) });
  res.json({ sent });
});
