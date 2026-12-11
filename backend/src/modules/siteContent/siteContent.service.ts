import { ApiError } from '../../utils/ApiError';
import { toObjectId } from '../../utils/objectId';
import { logger } from '../../config/logger';
import { SiteContentModel, SiteContentVersionModel } from './siteContent.model';
import { DEFAULT_SITE_CONTENT, SITE_BLOCKS, SITE_BLOCK_KEYS, type SiteBlockKey, type SiteContent } from './siteContent.schema';

/** Visitors get a cached copy; saving clears it. Short, so several servers agree within a minute. */
const CACHE_MS = 60_000;
let cache: { at: number; content: SiteContent } | null = null;
export const clearSiteContentCache = () => {
  cache = null;
};

/**
 * A stored block that still fits its schema, else the default (the site never breaks).
 * Fields added since it was saved (e.g. footer columns) come from the default.
 */
function usable<K extends SiteBlockKey>(key: K, data: unknown): SiteContent[K] {
  const stored = typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {};
  const parsed = SITE_BLOCKS[key].safeParse({ ...DEFAULT_SITE_CONTENT[key], ...stored });
  if (parsed.success) return parsed.data as SiteContent[K];
  logger.warn({ key }, 'Stored site content no longer valid; using the default');
  return DEFAULT_SITE_CONTENT[key];
}

/** Everything the public site shows, with defaults for blocks nobody has edited. */
export async function getPublicContent(now = Date.now()): Promise<SiteContent> {
  if (cache && now - cache.at < CACHE_MS) return cache.content;
  const rows = await SiteContentModel.find({}, { key: 1, data: 1 }).lean();
  const content = { ...DEFAULT_SITE_CONTENT };
  for (const row of rows) {
    if ((SITE_BLOCK_KEYS as string[]).includes(row.key)) {
      const key = row.key as SiteBlockKey;
      (content as Record<SiteBlockKey, unknown>)[key] = usable(key, row.data);
    }
  }
  cache = { at: now, content };
  return content;
}

export interface BlockDTO<K extends SiteBlockKey = SiteBlockKey> {
  key: K;
  data: SiteContent[K];
  version: number;
  updatedAt: string | null;
  isDefault: boolean;
}

export async function getBlock<K extends SiteBlockKey>(key: K): Promise<BlockDTO<K>> {
  const row = await SiteContentModel.findOne({ key }).lean();
  if (!row) return { key, data: DEFAULT_SITE_CONTENT[key], version: 0, updatedAt: null, isDefault: true };
  return { key, data: usable(key, row.data), version: row.version, updatedAt: row.updatedAt.toISOString(), isDefault: false };
}

/**
 * Saves a block after validating it. `expectedVersion` is the version the admin was editing:
 * if someone else saved meanwhile, nothing is overwritten (409).
 */
export async function updateBlock<K extends SiteBlockKey>(adminId: string, key: K, data: unknown, expectedVersion: number): Promise<BlockDTO<K>> {
  const parsed = SITE_BLOCKS[key].safeParse(data);
  if (!parsed.success) throw ApiError.badRequest(
      'Some fields need fixing',
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  const version = expectedVersion + 1;
  const by = toObjectId(adminId);
  try {
    if (expectedVersion === 0) {
      await SiteContentModel.create({ key, data: parsed.data, version, updatedBy: by });
    } else {
      const res = await SiteContentModel.updateOne({ key, version: expectedVersion }, { $set: { data: parsed.data, version, updatedBy: by } });
      if (!res.matchedCount) throw ApiError.conflict('Someone else saved this a moment ago. Reload to see their changes.');
    }
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw ApiError.conflict('Someone else saved this a moment ago. Reload to see their changes.');
    throw err;
  }
  await SiteContentVersionModel.create({ key, version, data: parsed.data, updatedBy: by });
  clearSiteContentCache();
  return getBlock(key);
}

export async function listHistory(key: SiteBlockKey, limit = 20) {
  const rows = await SiteContentVersionModel.find({ key }).sort({ version: -1 }).limit(limit).lean();
  return rows.map((r) => ({ version: r.version, data: r.data, updatedBy: r.updatedBy ? String(r.updatedBy) : null, createdAt: r.createdAt.toISOString() }));
}

/** Puts an earlier version back, as a new version (so the restore itself can be undone). */
export async function restoreVersion<K extends SiteBlockKey>(adminId: string, key: K, version: number, expectedVersion: number): Promise<BlockDTO<K>> {
  const old = await SiteContentVersionModel.findOne({ key, version }).lean();
  if (!old) throw ApiError.notFound('That version doesn’t exist');
  return updateBlock(adminId, key, old.data, expectedVersion);
}
