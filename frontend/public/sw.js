/* KeepWise service worker — hand-written, no build step.
 *  - Share target: receives POST /share-target (links, text, images, PDFs) and hands it to /app/share.
 *  - Offline: pages are network-first. With no connection, opening the site or the app goes to
 *    /app/offline (articles saved for offline reading, from IndexedDB); other /app/* pages get the
 *    cached app shell; anything else gets offline.html.
 *  - Every build file listed in /asset-manifest.json is downloaded up front, so screens that were
 *    never opened online (the offline list, the reader) still load. Hashed assets are cache-first.
 *  - Never caches the API or live-update traffic (offline copies live in IndexedDB, per account).
 */
const VERSION = 'v3';
const SHELL_CACHE = `kw-shell-${VERSION}`;
const ASSET_CACHE = 'kw-assets';
const SHARE_CACHE = 'kw-share';
const SHELL_FILES = ['/offline.html', '/favicon.svg', '/icons/icon-192.png', '/manifest.webmanifest'];
/** The SPA's index.html (every client route serves the same document). */
const APP_SHELL = '/__app-shell';
/** Where opening the site or the app lands with no connection. */
const OFFLINE_HOME = '/app/offline';
/** Entry points that make no sense offline: send them to the stored articles instead. */
const OFFLINE_ENTRY = new Set(['/', '/app', '/app/', '/login', '/register']);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.allSettled(SHELL_FILES.map((f) => cache.add(f)));
      // Best effort: if this fails, the shell is cached on the next online visit.
      try {
        const shell = await fetch('/app', { cache: 'no-store' });
        if (isHtml(shell)) {
          await cache.put(APP_SHELL, shell);
          await precacheAssets();
        }
      } catch {
        /* offline during install */
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kw-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigate(event, request, url));
    return;
  }
  // Vite's hashed bundles never change, so the cached copy is always right.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(request));
  }
});

const isAppPath = (url) => url.pathname === '/app' || url.pathname.startsWith('/app/');
/** A client route (served index.html), not a file such as /offline.html. */
const isSpaRoute = (url) => !/\.[a-z0-9]+$/i.test(url.pathname);
const isHtml = (response) => response.ok && (response.headers.get('Content-Type') || '').includes('text/html');

/** Network first; keeps the latest app shell (and the files it needs) for offline use. */
async function navigate(event, request, url) {
  try {
    const response = await fetch(request);
    if (isSpaRoute(url) && isHtml(response) && !response.redirected) {
      const cache = await caches.open(SHELL_CACHE);
      const previous = await cache.match(APP_SHELL);
      const fresh = response.clone();
      await cache.put(APP_SHELL, response.clone());
      // A new deploy (different index.html) brings new build files: fetch them in the background.
      const changed = !previous || (await previous.text()) !== (await fresh.text());
      if (changed) event.waitUntil(precacheAssets().catch(() => undefined));
    }
    return response;
  } catch {
    const shell = await caches.match(APP_SHELL);
    if (shell) {
      if (OFFLINE_ENTRY.has(url.pathname)) return Response.redirect(OFFLINE_HOME, 302);
      if (isAppPath(url)) return shell;
    }
    return (await caches.match('/offline.html')) || Response.error();
  }
}

/** Downloads every file of the current build; drops files of older builds once the new set is in. */
async function precacheAssets() {
  const res = await fetch('/asset-manifest.json', { cache: 'no-store' });
  if (!res.ok) return;
  const { files } = await res.json();
  if (!Array.isArray(files) || !files.length) return;
  const cache = await caches.open(ASSET_CACHE);
  const results = await Promise.allSettled(
    files.map(async (file) => {
      if (await cache.match(file)) return;
      await cache.add(file);
    }),
  );
  if (results.some((r) => r.status === 'rejected')) return; // keep the old files until a full set is stored
  const wanted = new Set(files);
  const keys = await cache.keys();
  await Promise.all(
    keys
      .filter((req) => {
        const path = new URL(req.url).pathname;
        return path.startsWith('/assets/') && !wanted.has(path);
      })
      .map((req) => cache.delete(req)),
  );
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(ASSET_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

/** Stores a shared file for the app to pick up, then redirects to the share screen. */
async function receiveShare(request) {
  const params = new URLSearchParams();
  try {
    const form = await request.formData();
    for (const key of ['title', 'text', 'url']) {
      const value = form.get(key);
      if (typeof value === 'string' && value.trim()) params.set(key, value.trim().slice(0, 5000));
    }
    const file = form.get('file');
    const cache = await caches.open(SHARE_CACHE);
    await cache.delete('/shared-file');
    if (file && typeof file !== 'string' && file.size > 0) {
      await cache.put(
        '/shared-file',
        new Response(file, {
          headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name || 'shared-file') },
        }),
      );
      params.set('file', '1');
    }
  } catch {
    params.set('error', '1');
  }
  return Response.redirect(`/app/share?${params.toString()}`, 303);
}
