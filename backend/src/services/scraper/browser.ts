import type { Browser } from 'puppeteer';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { assertPublicHost, assertSafeUrl } from './netguard';
import { USER_AGENT } from './safeFetch';

let browserPromise: Promise<Browser> | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = import('puppeteer').then(({ default: puppeteer }) =>
      puppeteer.launch({
        headless: true,
        // Containers without user namespaces need --no-sandbox; keep the sandbox elsewhere.
        args: env.PUPPETEER_NO_SANDBOX ? ['--no-sandbox', '--disable-setuid-sandbox'] : [],
      }),
    );
    browserPromise.catch(() => {
      browserPromise = null;
    });
  }
  return browserPromise;
}

const SKIPPED_RESOURCES = new Set(['image', 'media', 'font', 'stylesheet']);

/**
 * Renders JavaScript-heavy pages in headless Chrome. Every request the page makes
 * (including redirects and sub-resources) is checked against the SSRF guard.
 */
export async function renderPage(url: string): Promise<{ html: string; finalUrl: string }> {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setUserAgent(USER_AGENT);
    await page.setJavaScriptEnabled(true);
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      void (async () => {
        if (req.isInterceptResolutionHandled()) return;
        if (SKIPPED_RESOURCES.has(req.resourceType())) return req.abort();
        try {
          const target = assertSafeUrl(req.url());
          await assertPublicHost(target.hostname);
          await req.continue();
        } catch {
          await req.abort('blockedbyclient');
        }
      })().catch(() => undefined);
    });

    await page.goto(url, { waitUntil: 'networkidle2', timeout: env.SCRAPER_TIMEOUT_MS });
    return { html: await page.content(), finalUrl: page.url() };
  } finally {
    await page.close().catch(() => undefined);
  }
}

export async function closeBrowser(): Promise<void> {
  if (!browserPromise) return;
  try {
    const browser = await browserPromise;
    await browser.close();
  } catch (err) {
    logger.debug({ err }, 'Browser close failed');
  } finally {
    browserPromise = null;
  }
}
