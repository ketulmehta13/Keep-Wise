import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import createDOMPurify from 'dompurify';

export const MAX_CONTENT_CHARS = 200_000;
const WORDS_PER_MINUTE = 230;

export interface ExtractedPage {
  title?: string;
  description?: string;
  siteName?: string;
  favicon?: string;
  coverImage?: string;
  author?: string;
  publishedAt?: Date;
  lang?: string;
  /** Sanitised article HTML for the reader view. */
  contentHtml?: string;
  /** Plain text used for search and AI. */
  text: string;
  wordCount: number;
  readingTimeMin: number;
}

/** Collapses runs of spaces and blank lines; caps length. */
export function normalizeText(text: string, max = MAX_CONTENT_CHARS): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

export function countWords(text: string): number {
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}

export function readingTime(words: number): number {
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

const clip = (s: string | undefined | null, max: number) => {
  const v = s?.replace(/\s+/g, ' ').trim();
  return v ? v.slice(0, max) : undefined;
};

/**
 * Parses page metadata (Open Graph / Twitter / standard tags) and the main article
 * with Mozilla Readability. JSDOM runs no scripts and loads no sub-resources here.
 */
export function extractArticle(html: string, pageUrl: string): ExtractedPage {
  const dom = new JSDOM(html, { url: pageUrl, virtualConsole: new VirtualConsole() });
  try {
    const doc = dom.window.document;
    const meta = (...selectors: string[]) => {
      for (const sel of selectors) {
        const v = doc.querySelector(sel)?.getAttribute('content')?.trim();
        if (v) return v;
      }
      return undefined;
    };
    const absolute = (href: string | undefined | null) => {
      if (!href) return undefined;
      try {
        const u = new URL(href, pageUrl);
        return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : undefined;
      } catch {
        return undefined;
      }
    };

    const iconHref = doc
      .querySelector('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"], link[rel~="icon"]')
      ?.getAttribute('href');
    const published = meta('meta[property="article:published_time"]', 'meta[name="date"]') ??
      doc.querySelector('time[datetime]')?.getAttribute('datetime') ?? undefined;
    const publishedAt = published ? new Date(published) : undefined;

    // Readability mutates the DOM it is given, so parse a clone.
    const article = new Readability(doc.cloneNode(true) as Document, { charThreshold: 300 }).parse();
    const text = normalizeText(article?.textContent || doc.body?.textContent || '');
    const words = countWords(text);

    return {
      title: clip(meta('meta[property="og:title"]', 'meta[name="twitter:title"]') ?? article?.title ?? doc.title, 500),
      // Only real description tags: Readability's excerpt fallback is often boilerplate
      // ("From Wikipedia, the free encyclopedia").
      description: clip(
        meta('meta[property="og:description"]', 'meta[name="description"]', 'meta[name="twitter:description"]'),
        2000,
      ),
      // Only the site's own name tags; Readability's JSON-LD "siteName" is often the publisher
      // (e.g. "Wikimedia Foundation, Inc."), so the hostname set at save time is the better fallback.
      siteName: clip(meta('meta[property="og:site_name"]', 'meta[name="application-name"]'), 120),
      favicon: absolute(iconHref) ?? absolute('/favicon.ico'),
      coverImage: absolute(meta('meta[property="og:image"]', 'meta[property="og:image:url"]', 'meta[name="twitter:image"]')),
      author: clip(meta('meta[name="author"]', 'meta[property="article:author"]') ?? article?.byline, 200),
      publishedAt: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : undefined,
      lang: clip(doc.documentElement.lang || article?.lang, 20),
      contentHtml: article?.content ? sanitizeHtml(article.content, dom.window) : undefined,
      text,
      wordCount: words,
      readingTimeMin: readingTime(words),
    };
  } finally {
    dom.window.close();
  }
}

/** Strips scripts, event handlers, styles and embeds; links open safely in a new tab. */
export function sanitizeHtml(html: string, window: JSDOM['window']): string {
  const purify = createDOMPurify(window as unknown as Parameters<typeof createDOMPurify>[0]);
  purify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer nofollow');
    }
    if (node.tagName === 'IMG') {
      node.setAttribute('loading', 'lazy');
      node.setAttribute('referrerpolicy', 'no-referrer');
    }
  });
  const clean = purify.sanitize(html, {
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea', 'iframe', 'object', 'embed', 'svg', 'math'],
    FORBID_ATTR: ['style', 'class', 'id'],
    ALLOW_DATA_ATTR: false,
  });
  return String(clean).slice(0, MAX_CONTENT_CHARS * 2);
}
