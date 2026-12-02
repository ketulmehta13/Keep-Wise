import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { cloudinaryDriver } from './cloudinary';
import { localDriver } from './local';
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

export type { StoredFile } from './types';
