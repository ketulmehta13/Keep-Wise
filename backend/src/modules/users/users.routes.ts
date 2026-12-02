import { Router } from 'express';
import * as ctrl from './users.controller';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { authLimiter } from '../../middleware/rateLimit';
import { changePasswordSchema, updateMeSchema } from './users.schema';

export const usersRouter = Router();

usersRouter.use(requireAuth);
usersRouter.patch('/me', validate({ body: updateMeSchema }), ctrl.updateMe);
usersRouter.post('/me/password', authLimiter, validate({ body: changePasswordSchema }), ctrl.changePassword);
