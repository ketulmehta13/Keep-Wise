/* KeepWise service worker — hand-written, no build step.
 *  - Share target: receives POST /share-target (links, text, images, PDFs) and hands it to /app/share.
 *  - Offline: pages are network-first. With no connection, /app/* gets the cached app shell (so
 *    articles saved for offline reading open from IndexedDB); other pages get offline.html.
 *    Hashed build assets are cache-first.
 *  - Never caches the API or live-update traffic (offline copies live in IndexedDB, per account).
 */
const VERSION = 'v2';
const SHELL_CACHE = `kw-shell-${VERSION}`;
const ASSET_CACHE = 'kw-assets';
const SHARE_CACHE = 'kw-share';
const SHELL_FILES = ['/offline.html', '/favicon.svg', '/icons/icon-192.png'];
/** The SPA's index.html (every /app/* route serves the same document). */
const APP_SHELL = '/__app-shell';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then(async (cache) => {
        await cache.addAll(SHELL_FILES);
        // Best effort: if this fails, the shell is cached on the next online visit to /app.
        try {
          const shell = await fetch('/app', { cache: 'no-store' });
          if (shell.ok) await cache.put(APP_SHELL, shell);
        } catch {
          /* offline during install */
        }
      })
      .then(() => self.skipWaiting()),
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
    event.respondWith(navigate(request, url));
    return;
  }
  // Vite's hashed bundles never change, so the cached copy is always right.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(request));
  }
});

const isAppPath = (url) => url.pathname === '/app' || url.pathname.startsWith('/app/');

/** Network first; keeps the latest app shell for offline use. */
async function navigate(request, url) {
  try {
    const response = await fetch(request);
    if (response.ok && isAppPath(url)) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(APP_SHELL, response.clone());
    }
    return response;
  } catch {
    if (isAppPath(url)) {
      const shell = await caches.match(APP_SHELL);
      if (shell) return shell;
    }
    return (await caches.match('/offline.html')) || Response.error();
  }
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
