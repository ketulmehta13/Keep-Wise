import { Router } from 'express';
import * as ctrl from './auth.controller';
import { validate } from '../../middleware/validate';
import { requireAuth } from '../../middleware/auth';
import { authLimiter } from '../../middleware/rateLimit';
import { forgotPasswordSchema, googleCallbackQuery, loginSchema, registerSchema, resetPasswordSchema } from './auth.schema';

export const authRouter = Router();

authRouter.get('/providers', ctrl.providers);
authRouter.post('/register', authLimiter, validate({ body: registerSchema }), ctrl.register);
authRouter.post('/login', authLimiter, validate({ body: loginSchema }), ctrl.login);
authRouter.post('/forgot-password', authLimiter, validate({ body: forgotPasswordSchema }), ctrl.forgotPassword);
authRouter.post('/reset-password', authLimiter, validate({ body: resetPasswordSchema }), ctrl.resetPassword);
authRouter.post('/refresh', ctrl.refresh);
authRouter.post('/logout', ctrl.logout);
authRouter.post('/logout-all', requireAuth, ctrl.logoutAll);
authRouter.get('/me', requireAuth, ctrl.me);

authRouter.get('/google', authLimiter, ctrl.googleStart);
authRouter.get('/google/callback', validate({ query: googleCallbackQuery }), ctrl.googleCallback);
