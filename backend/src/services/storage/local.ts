import crypto from 'node:crypto';
import path from 'node:path';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { env } from '../../config/env';
import type { StorageDriver } from './types';

/**
 * Development storage on local disk. Files get random UUID names under the
 * owner's id and are served read-only from LOCAL_UPLOAD_ROUTE.
 */
export const LOCAL_UPLOAD_ROUTE = '/api/uploads';

export function localUploadDir(): string {
  return path.resolve(env.UPLOAD_DIR ?? 'uploads');
}

const SAFE_KEY = /^[a-f\d]{24}\/[a-f\d-]{36}\.[a-z]{3,4}$/i;

/** Absolute path for a stored key; rejects anything that isn't a key we generated. */
export function localFilePath(key: string): string {
  if (!SAFE_KEY.test(key)) throw new Error('Invalid storage key');
  return path.join(localUploadDir(), key);
}

export const localDriver: StorageDriver = {
  async save(data, { userId, ext }) {
    const key = `${userId}/${crypto.randomUUID()}.${ext}`;
    const target = path.join(localUploadDir(), key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data, { flag: 'wx' });
    return { url: `${LOCAL_UPLOAD_ROUTE}/${key}`, key, provider: 'local' };
  },

  async remove(key) {
    if (!SAFE_KEY.test(key)) return; // never let a stored key escape the upload dir
    await rm(path.join(localUploadDir(), key), { force: true });
  },
};
