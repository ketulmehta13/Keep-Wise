import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import mongoose from 'mongoose';
import { env } from './config/env';
import { logger } from './config/logger';
import { apiLimiter } from './middleware/rateLimit';
import { sanitizeInput } from './middleware/sanitize';
import { requireCsrfHeader } from './middleware/csrf';
import { errorHandler, notFound } from './middleware/error';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { itemsRouter } from './modules/items/items.routes';
import { collectionsRouter } from './modules/collections/collections.routes';
import { tagsRouter } from './modules/tags/tags.routes';
import { searchRouter } from './modules/search/search.routes';
import { aiRouter } from './modules/ai/ai.routes';
import { highlightsRouter } from './modules/highlights/highlights.routes';
import { collectionSharingRouter, invitesRouter, publicRouter } from './modules/collections/sharing.routes';
import { LOCAL_UPLOAD_ROUTE, localUploadDir } from './services/storage/local';
import { rulesRouter } from './modules/rules/rules.routes';
import { discoverRouter } from './modules/discover/discover.routes';
import { chatRouter } from './modules/chat/chat.routes';
import { exportRouter, importRouter } from './modules/transfer/transfer.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { insightsRouter } from './modules/insights/insights.routes';
import { reviewRouter } from './modules/review/review.routes';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY > 0) app.set('trust proxy', env.TRUST_PROXY);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        // Same-origin / server-to-server requests have no Origin header.
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
        cb(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
      maxAge: 600,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  app.use(sanitizeInput);
  if (!env.isTest) {
    app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      db: mongoose.connection.readyState === 1 ? 'up' : 'down',
      uptime: Math.round(process.uptime()),
    });
  });

  if (env.STORAGE_DRIVER === 'local') {
    // Dev-only file hosting. Names are random UUIDs; no directory listing.
    app.use(
      LOCAL_UPLOAD_ROUTE,
      (_req, res, next) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        next();
      },
      express.static(localUploadDir(), { index: false, dotfiles: 'deny', fallthrough: false, maxAge: '7d', immutable: true }),
    );
  }

  app.use('/api', apiLimiter, requireCsrfHeader());
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/items', itemsRouter);
  app.use('/api/collections', collectionsRouter);
  app.use('/api/tags', tagsRouter);
  app.use('/api/search', searchRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/collections/:id', collectionSharingRouter);
  app.use('/api/highlights', highlightsRouter);
  app.use('/api/invites', invitesRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/rules', rulesRouter);
  app.use('/api/discover', discoverRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/import', importRouter);
  app.use('/api/export', exportRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/insights', insightsRouter);
  app.use('/api/review', reviewRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
