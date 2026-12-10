import { Router } from 'express';
import * as ctrl from './users.controller';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { authLimiter } from '../../middleware/rateLimit';
import { changePasswordSchema, deleteAccountSchema, onboardingSchema, updateMeSchema } from './users.schema';

export const usersRouter = Router();

usersRouter.use(requireAuth);
usersRouter.patch('/me', validate({ body: updateMeSchema }), ctrl.updateMe);
usersRouter.post('/me/password', authLimiter, validate({ body: changePasswordSchema }), ctrl.changePassword);
usersRouter.delete('/me', authLimiter, validate({ body: deleteAccountSchema }), ctrl.deleteMe);
usersRouter.post('/me/ai-data/delete', ctrl.removeAiData);
usersRouter.get('/me/access-log', ctrl.myAccessLog);
usersRouter.get('/me/onboarding', ctrl.onboardingStatus);
usersRouter.patch('/me/onboarding', validate({ body: onboardingSchema }), ctrl.updateOnboarding);
usersRouter.post('/me/samples', ctrl.addSampleItems);
usersRouter.delete('/me/samples', ctrl.removeSampleItems);
