import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { env } from '../config/env';
import { logger } from '../config/logger';

/**
 * Field-level encryption for private notes: AES-256-GCM with a random 96-bit IV per
 * value and the record id as associated data, so a ciphertext can't be copied onto
 * another record. Format: `v1.<iv>.<tag>.<ciphertext>` (base64url).
 */
const VERSION = 'v1';
let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = env.DATA_ENCRYPTION_KEY;
  if (raw) {
    const decoded = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
    if (decoded.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must decode to exactly 32 bytes');
    cachedKey = decoded;
  } else {
    // Development only (production refuses to start without a key).
    if (!env.isTest) logger.warn('DATA_ENCRYPTION_KEY is not set — using a key derived from JWT_REFRESH_SECRET (development only).');
    cachedKey = Buffer.from(hkdfSync('sha256', env.JWT_REFRESH_SECRET, 'keepwise-data-encryption', 'private-notes-v1', 32));
  }
  return cachedKey;
}

export function encryptString(plain: string, recordId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(recordId));
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}

/** Throws if the value was tampered with, belongs to another record, or the key is wrong. */
export function decryptString(payload: string, recordId: string): string {
  const [version, iv, tag, ct] = payload.split('.');
  if (version !== VERSION || !iv || !tag || ct === undefined) throw new Error('Unrecognised encrypted value');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  decipher.setAAD(Buffer.from(recordId));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
}

/** JSON helpers for encrypting several fields together. */
export const encryptJson = (value: unknown, recordId: string) => encryptString(JSON.stringify(value), recordId);
export const decryptJson = <T>(payload: string, recordId: string): T => JSON.parse(decryptString(payload, recordId)) as T;
