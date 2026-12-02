import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { env } from '../../config/env';
import { objectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';
import { exportLibrary, importLibrary, type ExportFormat } from './transfer.service';

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 5 },
}).single('file');

const importFields = z.object({ collectionId: z.union([objectId, z.literal('')]).optional() });

const importLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => env.isTest });

export const importRouter = Router();
importRouter.post('/', requireAuth, importLimiter, importUpload, async (req: Request, res: Response) => {
  if (!req.file) throw ApiError.badRequest('Choose a file to import');
  const fields = importFields.safeParse(req.body ?? {});
  if (!fields.success) throw ApiError.badRequest('Invalid collection');
  const report = await importLibrary(req.user!.id, req.file.originalname, req.file.buffer.toString('utf8'), {
    collectionId: fields.data.collectionId || null,
  });
  res.status(201).json({ report });
});

export const exportRouter = Router();
exportRouter.get(
  '/',
  requireAuth,
  validate({ query: z.object({ format: z.enum(['json', 'csv', 'html', 'markdown']).default('json') }) }),
  async (req: Request, res: Response) => {
    const { format } = req.query as unknown as { format: ExportFormat };
    const file = await exportLibrary(req.user!.id, format);
    const name = format === 'markdown' ? 'keepwise-highlights' : 'keepwise';
    res
      .set('Content-Type', file.contentType)
      .set('Content-Disposition', `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.${file.ext}"`)
      .set('Cache-Control', 'no-store')
      .send(file.body);
  },
);
