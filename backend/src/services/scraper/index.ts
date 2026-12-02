import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { ScrapeError } from './errors';
import { extractArticle, type ExtractedPage } from './extract';
import { safeFetch } from './safeFetch';
// browser.ts loads Puppeteer lazily, so Chrome only starts when a thin page needs rendering.
import { renderPage } from './browser';

export { ScrapeError } from './errors';

const MAX_DOWNLOAD = 25 * 1024 * 1024; // PDFs can be big; HTML is truncated far earlier
const MAX_HTML = 5 * 1024 * 1024;
/** Below this many words the static HTML is probably a JS app shell. */
const THIN_PAGE_WORDS = 150;

export type ScrapeResult =
  | ({ kind: 'html'; finalUrl: string; httpStatus: number } & ExtractedPage)
  | { kind: 'pdf'; finalUrl: string; httpStatus: number; data: Buffer };

function decodeHtml(body: Buffer, contentType: string): string {
  const fromHeader = contentType.match(/charset=([\w-]+)/i)?.[1];
  const fromMeta = body.subarray(0, 4096).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  const charset = (fromHeader ?? fromMeta ?? 'utf-8').toLowerCase();
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder('utf-8').decode(body);
  }
}

/** Fetches a URL safely and extracts article content, falling back to headless Chrome for thin pages. */
export async function scrapeUrl(url: string): Promise<ScrapeResult> {
  const res = await safeFetch(url, { maxBytes: MAX_DOWNLOAD });

  if (res.status >= 400) {
    const permanent = [400, 401, 403, 404, 410, 451].includes(res.status);
    throw new ScrapeError(res.status === 404 || res.status === 410 ? `Page not found (HTTP ${res.status})` : `The site returned HTTP ${res.status}`, permanent);
  }

  const isPdf = res.contentType.includes('application/pdf') || res.body.subarray(0, 5).toString('latin1') === '%PDF-';
  if (isPdf) return { kind: 'pdf', finalUrl: res.url, httpStatus: res.status, data: res.body };

  if (res.contentType && !/(text\/html|application\/xhtml|text\/plain)/.test(res.contentType)) {
    throw new ScrapeError(`Unsupported content type (${res.contentType.split(';')[0]})`, true);
  }

  const html = decodeHtml(res.body.subarray(0, MAX_HTML), res.contentType);
  let page = extractArticle(html, res.url);

  if (env.SCRAPER_BROWSER === 'auto' && page.wordCount < THIN_PAGE_WORDS) {
    try {
      const rendered = await renderPage(res.url);
      const richer = extractArticle(rendered.html, rendered.finalUrl);
      if (richer.wordCount > page.wordCount) {
        // Keep metadata from the static HTML when the rendered page lacks it.
        page = { ...page, ...Object.fromEntries(Object.entries(richer).filter(([, v]) => v !== undefined)) } as ExtractedPage;
      }
    } catch (err) {
      logger.debug({ err, url: res.url }, 'Headless render failed; using static HTML');
    }
  }

  return { kind: 'html', finalUrl: res.url, httpStatus: res.status, ...page };
}
