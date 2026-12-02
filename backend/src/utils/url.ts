// Query params that only track the visitor; stripped so the same page normalises to one URL.
const TRACKING_PARAM = /^(utm_.+|fbclid|gclid|dclid|yclid|msclkid|mc_cid|mc_eid|igshid|_hsenc|_hsmi|ref_src|si)$/i;

const BARE_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?(\/\S*)?$/i;

/** Parses user input as an http(s) URL, accepting bare domains like "example.com/x". */
export function parseHttpUrl(input: string): URL | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  const candidate = /^https?:\/\//i.test(text) ? text : BARE_DOMAIN.test(text) ? `https://${text}` : null;
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** Canonical form used for duplicate detection: no hash, no tracking params, sorted query, no "www.". */
export function normalizeUrl(input: string | URL): string | null {
  const url = typeof input === 'string' ? parseHttpUrl(input) : new URL(input.toString());
  if (!url) return null;
  url.hash = '';
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
  const kept = [...url.searchParams.entries()]
    .filter(([key]) => !TRACKING_PARAM.test(key))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = new URLSearchParams(kept).toString();
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString();
}

const YT_ID = /^[\w-]{11}$/;
const YT_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com']);

export function youtubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1] ?? null;
  } else if (YT_HOSTS.has(host)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const match = url.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/);
      id = match?.[2] ?? null;
    }
  }
  return id && YT_ID.test(id) ? id : null;
}

export type ClassifiedInput =
  | { type: 'note'; text: string }
  | { type: 'link'; url: string }
  | { type: 'youtube'; url: string; videoId: string };

/** Decides what a quick-add string is: a single URL → link/YouTube, anything else → note. */
export function classifyInput(input: string): ClassifiedInput {
  const text = input.trim();
  const url = parseHttpUrl(text);
  if (!url) return { type: 'note', text };
  const videoId = youtubeVideoId(url);
  if (videoId) return { type: 'youtube', url: url.toString(), videoId };
  return { type: 'link', url: url.toString() };
}

export function hostnameOf(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}
