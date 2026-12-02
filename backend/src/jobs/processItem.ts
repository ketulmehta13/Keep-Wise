import crypto from 'node:crypto';
import { ItemModel, type ItemDoc } from '../modules/items/item.model';
import { logger } from '../config/logger';
import { hostnameOf } from '../utils/url';
import { ScrapeError } from '../services/scraper/errors';
import { countWords, readingTime } from '../services/scraper/extract';
import { scrapeUrl } from '../services/scraper';
import { extractPdfText } from '../services/pdf';
import { recognizeImage } from '../services/ocr';
import { fetchYouTube } from '../services/youtube';
import { readStoredFile } from '../services/storage';
import { getEmbedder, getLlm } from '../services/ai';
import { aiAllowedForItem } from '../services/ai/policy';
import { applyRules } from '../modules/rules/rules.engine';
import { UnrecoverableError, getQueue, type JobContext, type ProcessItemData } from './queue';
import { emitItemChanged } from '../realtime';

const announce = (item: ItemDoc) =>
  emitItemChanged({ itemId: String(item._id), userId: String(item.userId), collectionIds: [item.collectionId ? String(item.collectionId) : null], action: 'updated' });

/** Below this OCR confidence the "text" is usually noise from photos/illustrations. */
const MIN_OCR_CONFIDENCE = 45;

/** True while the title is still the placeholder we set at save time. */
function hasPlaceholderTitle(item: ItemDoc): boolean {
  const t = item.title?.trim();
  return !t || t === item.url || t === hostnameOf(item.url) || t === 'YouTube video';
}

function setMeta(item: ItemDoc, values: Record<string, unknown>) {
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== '') item.set(`meta.${key}`, value);
  }
}

async function processLink(item: ItemDoc) {
  const page = await scrapeUrl(item.url!);

  if (page.kind === 'pdf') {
    const pdf = await extractPdfText(page.data);
    if (hasPlaceholderTitle(item) && pdf.title) item.title = pdf.title;
    item.content = pdf.text;
    const words = countWords(pdf.text);
    setMeta(item, { pageCount: pdf.pages, wordCount: words, readingTimeMin: readingTime(words) });
  } else {
    if (hasPlaceholderTitle(item) && page.title) item.title = page.title;
    item.description = page.description;
    item.content = page.text;
    item.contentHtml = page.contentHtml;
    setMeta(item, {
      siteName: page.siteName,
      favicon: page.favicon,
      coverImage: page.coverImage,
      author: page.author,
      publishedAt: page.publishedAt,
      lang: page.lang,
      wordCount: page.wordCount,
      readingTimeMin: page.wordCount > 30 ? page.readingTimeMin : undefined,
    });
  }
  item.set('linkHealth', { status: 'ok', httpStatus: page.httpStatus, lastCheckedAt: new Date(), failCount: 0 });
}

async function processYouTube(item: ItemDoc) {
  const videoId = item.meta?.youtube?.videoId;
  if (!videoId) throw new ScrapeError('Missing YouTube video id', true);
  const info = await fetchYouTube(videoId);

  if (hasPlaceholderTitle(item) && info.title) item.title = info.title.slice(0, 500);
  item.description = info.description?.slice(0, 2000);
  // Transcript (or the description if there are no captions) powers search and AI later.
  item.content = info.transcript ?? info.description ?? '';
  setMeta(item, {
    siteName: 'YouTube',
    author: info.channel,
    lang: info.transcriptLang,
    coverImage: item.meta?.coverImage ?? info.thumbnail,
    'youtube.channel': info.channel,
    'youtube.durationSec': info.durationSec,
    wordCount: info.transcript ? countWords(info.transcript) : undefined,
  });
}

async function processImage(item: ItemDoc) {
  if (!item.file) throw new ScrapeError('Image file is missing', true);
  const data = await readStoredFile(item.file);
  try {
    const { text, confidence } = await recognizeImage(data);
    item.content = confidence >= MIN_OCR_CONFIDENCE && text.length > 3 ? text : '';
    setMeta(item, { wordCount: countWords(item.content) });
  } catch (err) {
    // OCR is a bonus: an image without readable text is still a perfectly good save.
    logger.warn({ err, itemId: String(item._id) }, 'OCR failed; keeping image without text');
    item.content = '';
  }
}

async function processPdf(item: ItemDoc) {
  if (!item.file) throw new ScrapeError('PDF file is missing', true);
  const pdf = await extractPdfText(await readStoredFile(item.file));
  item.content = pdf.text;
  const words = countWords(pdf.text);
  setMeta(item, { pageCount: pdf.pages, wordCount: words, readingTimeMin: words > 30 ? readingTime(words) : undefined });
}

function hashContent(text: string): string | undefined {
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  return normalized ? crypto.createHash('sha256').update(normalized).digest('hex') : undefined;
}

/**
 * Turns a raw save into a ready item: fetches/extracts content by type, then marks it
 * ready. Transient failures are retried by the queue; permanent ones (404, blocked
 * host, unreadable file) fail fast with a message the user can see.
 */
export async function processItem({ itemId }: ProcessItemData, { attempt, isFinalAttempt }: JobContext): Promise<void> {
  const item = await ItemModel.findById(itemId).select('+contentHtml');
  if (!item) return; // deleted while queued

  item.status = 'processing';
  item.processingError = undefined;
  await item.save();

  try {
    switch (item.type) {
      case 'link':
        await processLink(item);
        break;
      case 'youtube':
        await processYouTube(item);
        break;
      case 'image':
        await processImage(item);
        break;
      case 'pdf':
        await processPdf(item);
        break;
      case 'note':
        break; // nothing to fetch
    }

    item.contentHash = hashContent(item.content ?? '');
    item.status = 'ready';
    // Respects the owner's AI setting; private notes never go to AI.
    const enrich = Boolean(getLlm() || getEmbedder()) && (await aiAllowedForItem(item));
    item.aiStatus = enrich ? 'pending' : 'skipped';
    if (!enrich) await applyRules(item); // otherwise rules run after AI enrichment
    await item.save();
    logger.info({ itemId, type: item.type, attempt }, 'Item processed');
    announce(item);
    // AI enrichment runs as its own job so AI outages never block a save.
    if (enrich) await getQueue().enqueue({ itemId, kind: 'enrich' });
  } catch (err) {
    const permanent = err instanceof ScrapeError && err.permanent;
    const message = err instanceof ScrapeError ? err.message : 'Processing failed. Please try again.';
    const fresh = await ItemModel.findById(itemId);
    if (!fresh) return;

    if (permanent || isFinalAttempt) {
      fresh.status = 'failed';
      fresh.processingError = message.slice(0, 500);
      if (item.type === 'link' && permanent) {
        fresh.set('linkHealth', { status: 'dead', lastCheckedAt: new Date(), failCount: (fresh.linkHealth?.failCount ?? 0) + 1 });
      }
    } else {
      fresh.status = 'pending'; // will be retried
    }
    await fresh.save();
    announce(fresh);

    if (!(err instanceof ScrapeError)) logger.error({ err, itemId, attempt }, 'Unexpected processing error');
    throw permanent ? new UnrecoverableError(message) : err;
  }
}
