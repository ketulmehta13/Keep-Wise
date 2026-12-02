import multer from 'multer';
import { env } from '../config/env';

/**
 * Parses a single multipart file field named "file" into memory.
 * Type checking happens afterwards by magic bytes (utils/fileType).
 */
export const singleFileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 10, fieldSize: 64 * 1024 },
}).single('file');
