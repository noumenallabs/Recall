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

// Study-time push reminders: show a concise notification and open Today's paper on click.
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Recall study reminder',
    body: 'Your daily reviews are ready.',
    url: '/practice',
  };
  try {
    const data = event.data ? event.data.json() : null;
    if (data && typeof data === 'object') {
      if (typeof data.title === 'string' && data.title) payload.title = data.title;
      if (typeof data.body === 'string' && data.body) payload.body = data.body;
      if (typeof data.url === 'string' && data.url.startsWith('/')) payload.url = data.url;
    }
  } catch {
    // Fall back to default copy.
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: 'recall-study-reminder',
      data: {url: payload.url},
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/practice';
  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
