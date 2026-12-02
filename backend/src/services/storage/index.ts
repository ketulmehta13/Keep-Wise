import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { cloudinaryDriver } from './cloudinary';
import { readFile } from 'node:fs/promises';
import { localDriver, localFilePath } from './local';
import type { SaveOptions, StorageDriver, StorageProvider, StoredFile } from './types';

const drivers: Record<StorageProvider, StorageDriver> = { local: localDriver, cloudinary: cloudinaryDriver };

/** Saves with the driver selected by STORAGE_DRIVER. */
export function saveFile(data: Buffer, opts: SaveOptions): Promise<StoredFile> {
  return drivers[env.STORAGE_DRIVER].save(data, opts);
}

/** Deletes using the driver that originally stored the file. Never throws. */
export async function removeFile(file: { provider: StorageProvider; key: string }): Promise<void> {
  try {
    await drivers[file.provider].remove(file.key);
  } catch (err) {
    logger.warn({ err, key: file.key }, 'Failed to delete stored file');
  }
}

const MAX_READ_BYTES = 50 * 1024 * 1024;

/** Loads a stored file's bytes for processing (OCR, PDF text). */
export async function readStoredFile(file: { provider: StorageProvider; key: string; url: string }): Promise<Buffer> {
  if (file.provider === 'local') return readFile(localFilePath(file.key));

  // Cloudinary URLs are ones we generated ourselves; still bound time and size.
  const res = await fetch(file.url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Could not download stored file (HTTP ${res.status})`);
  const size = Number(res.headers.get('content-length') ?? 0);
  if (size > MAX_READ_BYTES) throw new Error('Stored file is too large to process');
  return Buffer.from(await res.arrayBuffer());
}

export type { StoredFile } from './types';
