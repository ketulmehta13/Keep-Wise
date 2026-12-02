import type { AllowedMime } from '../../utils/fileType';

export type StorageProvider = 'local' | 'cloudinary';

export interface SaveOptions {
  userId: string;
  mimeType: AllowedMime;
  ext: string;
}

export interface StoredFile {
  /** Absolute URL, or a server-relative `/api/uploads/...` path for the local driver. */
  url: string;
  /** Provider-specific identifier used for deletion. */
  key: string;
  provider: StorageProvider;
}

export interface StorageDriver {
  save(data: Buffer, opts: SaveOptions): Promise<StoredFile>;
  remove(key: string): Promise<void>;
}
