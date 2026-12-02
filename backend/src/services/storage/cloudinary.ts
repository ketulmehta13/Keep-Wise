import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../config/env';
import type { StorageDriver } from './types';

let configured = false;
function client() {
  if (!configured) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    configured = true;
  }
  return cloudinary;
}

/**
 * Production storage. Images go in as `image` resources (so Cloudinary can
 * transform them); PDFs as `raw`, which avoids Cloudinary's PDF-delivery restrictions.
 * The key stores `<resourceType>:<publicId>` so deletion targets the right type.
 */
export const cloudinaryDriver: StorageDriver = {
  save(data, { userId, mimeType, ext }) {
    const resourceType = mimeType === 'application/pdf' ? 'raw' : 'image';
    const publicId = resourceType === 'raw' ? `${crypto.randomUUID()}.${ext}` : crypto.randomUUID();

    return new Promise((resolve, reject) => {
      client()
        .uploader.upload_stream(
          { folder: `keepwise/${userId}`, public_id: publicId, resource_type: resourceType, overwrite: false },
          (err, result) => {
            if (err || !result) return reject(err ?? new Error('Cloudinary upload failed'));
            resolve({ url: result.secure_url, key: `${resourceType}:${result.public_id}`, provider: 'cloudinary' });
          },
        )
        .end(data);
    });
  },

  async remove(key) {
    const sep = key.indexOf(':');
    if (sep < 0) return;
    await client().uploader.destroy(key.slice(sep + 1), { resource_type: key.slice(0, sep) });
  },
};
