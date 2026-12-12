// Recall service worker (A16): precaches static shell assets, serves offline fallback for
// navigations, and strictly bypasses caching for personalized/API/auth endpoints.
const CACHE_NAME = 'recall-static-v1';
const PRECACHE = ['/icon.svg', '/manifest.json'];
const NETWORK_ONLY_PREFIXES = ['/api/', '/start', '/sign-in', '/settings/export', '/build-info', '/onboarding', '/guide'];

const OFFLINE_HTML = `<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Recall · Offline</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 32px 20px; background: #fff; color: #15171c; max-width: 520px; }
    h1 { font-family: Georgia, serif; font-size: 24px; margin: 0 0 12px; }
    p { line-height: 1.5; color: #4a5060; }
    button { margin-top: 16px; min-height: 44px; padding: 10px 18px; border: 0; border-radius: 8px; background: #2340c8; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <h1>You’re offline.</h1>
  <p>Recall couldn’t reach the server right now. Answers you’ve already checked are saved. Reconnect to check new ones.</p>
  <button type="button" onclick="location.reload()">Try again</button>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (NETWORK_ONLY_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  // Immutable Next.js static bundles and icons: cache-first.
  if (url.pathname.startsWith('/_next/static/') || PRECACHE.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })),
    );
    return;
  }

  // HTML page navigations: network-first so personalized state stays fresh, with offline fallback.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        new Response(OFFLINE_HTML, {
          status: 503,
          headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'},
        }),
      ),
    );
  }
});
