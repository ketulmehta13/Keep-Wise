import { Agent, fetch as undiciFetch } from 'undici';
import { env } from '../../config/env';
import { ScrapeError } from './errors';
import { assertSafeUrl, safeLookup } from './netguard';

export const USER_AGENT =
  'Mozilla/5.0 (compatible; KeepWiseBot/1.0; +https://github.com/ketulmehta13/Keep-Wise) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

// Every connection resolves through safeLookup, so private IPs are refused at dial time.
const agent = new Agent({
  connect: { lookup: safeLookup as never, timeout: 10_000 },
  headersTimeout: 15_000,
  bodyTimeout: 20_000,
});

export interface FetchedResource {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
  truncated: boolean;
}

interface SafeFetchOptions {
  maxBytes: number;
  /** Keep the first maxBytes instead of failing (fine for HTML, not for binaries). */
  truncate?: boolean;
  accept?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRedirects?: number;
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);

/**
 * fetch() for untrusted URLs: http(s) only, public hosts only (checked on every
 * redirect hop and at connect time), bounded time and size.
 */
export async function safeFetch(input: string, opts: SafeFetchOptions): Promise<FetchedResource> {
  let current = assertSafeUrl(input);
  const maxRedirects = opts.maxRedirects ?? 5;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    let res;
    try {
      res = await undiciFetch(current, {
        dispatcher: agent,
        redirect: 'manual',
        headers: {
          'user-agent': USER_AGENT,
          accept: opts.accept ?? 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5',
          'accept-language': 'en;q=0.9,*;q=0.5',
          ...opts.headers,
        },
        signal: AbortSignal.timeout(opts.timeoutMs ?? env.SCRAPER_TIMEOUT_MS),
      });
    } catch (err) {
      const cause = (err as { cause?: { code?: string } }).cause;
      if (cause?.code === 'EBLOCKED') throw new ScrapeError('That address is not reachable from KeepWise', true);
      if (cause?.code === 'ENOTFOUND') throw new ScrapeError(`Could not resolve ${current.hostname}`, true);
      if ((err as Error).name === 'TimeoutError') throw new ScrapeError('The page took too long to respond');
      throw new ScrapeError(`Could not reach ${current.hostname}`);
    }

    if (REDIRECT.has(res.status)) {
      const location = res.headers.get('location');
      await res.body?.cancel();
      if (!location) throw new ScrapeError('Redirect without a location');
      current = assertSafeUrl(new URL(location, current).toString());
      continue;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    let truncated = false;
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > opts.maxBytes) {
          await reader.cancel();
          if (!opts.truncate) throw new ScrapeError(`Content is larger than ${Math.round(opts.maxBytes / 1048576)} MB`, true);
          chunks.push(Buffer.from(value.subarray(0, value.byteLength - (size - opts.maxBytes))));
          truncated = true;
          break;
        }
        chunks.push(Buffer.from(value));
      }
    }

    return {
      url: current.toString(),
      status: res.status,
      contentType: (res.headers.get('content-type') ?? '').toLowerCase(),
      body: Buffer.concat(chunks),
      truncated,
    };
  }
  throw new ScrapeError('Too many redirects', true);
}
