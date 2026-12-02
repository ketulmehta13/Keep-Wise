/* KeepWise service worker — hand-written, no build step.
 *  - Share target: receives POST /share-target (links, text, images, PDFs) and hands it to /app/share.
 *  - Offline: pages are network-first with an offline fallback; hashed build assets are cache-first.
 *  - Never caches the API or live-update traffic.
 */
const VERSION = 'v1';
const SHELL_CACHE = `kw-shell-${VERSION}`;
const ASSET_CACHE = 'kw-assets';
const SHARE_CACHE = 'kw-share';
const SHELL_FILES = ['/offline.html', '/favicon.svg', '/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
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
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
    return;
  }
  // Vite's hashed bundles never change, so the cached copy is always right.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(request));
  }
});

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
