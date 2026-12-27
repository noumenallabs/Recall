// Recall service worker (A16): precaches static shell assets and the offline practice shell,
// serves cached offline practice on /practice navigation failures, and strictly bypasses
// caching for personalized/API/auth endpoints.
const CACHE_NAME = "recall-static-v3";
const OFFLINE_PRACTICE_URL = "/offline-practice";
const PRECACHE = ["/icon.svg", "/manifest.json"];
const SHELL_REFRESH_MS = 10 * 60 * 1000;
let shellRefreshedAt = 0;
const NETWORK_ONLY_PREFIXES = [
  "/api/",
  "/start",
  "/sign-in",
  "/settings/export",
  "/build-info",
  "/onboarding",
  "/guide",
];

const OFFLINE_HTML = `<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Recall · Offline</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 32px 20px; background: #fff; color: #15171c; max-width: 520px; }
    h1 { font-family: Georgia, serif; font-size: 24px; margin: 0 0 12px; }
    p { line-height: 1.5; color: #4a5060; margin: 0 0 12px; }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
    button, a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 10px 18px; border-radius: 8px; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
    button { border: 0; background: #2340c8; color: #fff; }
    a { border: 1px solid #d0d5e0; background: #f6f7fa; color: #15171c; }
  </style>
</head>
<body>
  <h1>You’re offline.</h1>
  <p>Recall couldn’t reach the server right now, and no cached daily pack was found for this screen.</p>
  <p>Any answers you already submitted or queued are kept on this device for 7 days. Reconnect once to cache Today’s paper for offline practice.</p>
  <div class="actions">
    <button type="button" onclick="location.reload()">Try again</button>
    <a href="/practice">Open Today’s paper</a>
  </div>
</body>
</html>`;

// The offline page only starts if every script and stylesheet it names is cached too. Fetch those
// first and store the page last, so a cached page is always one that can open without a network.
async function cacheOfflineShell(response) {
  const res =
    response || (await fetch(OFFLINE_PRACTICE_URL, { cache: "no-cache" }));
  if (!res.ok || res.type !== "basic")
    throw new Error("offline shell unavailable");
  const html = await res.clone().text();
  const assets = [
    ...new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) || []),
  ].map((path) => path.replaceAll("&amp;", "&"));
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    assets.map(async (path) => {
      if (!(await cache.match(path))) await cache.add(path);
    }),
  );
  await cache.put(OFFLINE_PRACTICE_URL, res);
  shellRefreshedAt = Date.now();
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled([
          ...PRECACHE.map((url) => cache.add(url)),
          cacheOfflineShell(),
        ]),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (NETWORK_ONLY_PREFIXES.some((prefix) => url.pathname.startsWith(prefix)))
    return;

  // Immutable Next.js static bundles and precached shell assets: cache-first.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/manifest.json"
  ) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok && res.type === "basic") {
              const copy = res.clone();
              void caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Offline practice shell: network-first when online so updates propagate, cached fallback offline.
  if (url.pathname === OFFLINE_PRACTICE_URL) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic") {
            event.waitUntil(cacheOfflineShell(res.clone()).catch(() => {}));
          }
          return res;
        })
        .catch(() =>
          caches.match(OFFLINE_PRACTICE_URL).then(
            (hit) =>
              hit ||
              new Response(OFFLINE_HTML, {
                status: 503,
                headers: {
                  "Content-Type": "text/html; charset=utf-8",
                  "Cache-Control": "no-store",
                },
              }),
          ),
        ),
    );
    return;
  }

  // HTML page navigations: network-first so personalized state stays fresh.
  // When /practice fails offline, serve the cached offline practice shell if available.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Opening Today's paper online keeps its offline copy in step with the latest release.
          if (
            url.pathname === "/practice" &&
            res.ok &&
            Date.now() - shellRefreshedAt > SHELL_REFRESH_MS
          ) {
            shellRefreshedAt = Date.now();
            event.waitUntil(
              cacheOfflineShell().catch(() => {
                shellRefreshedAt = 0;
              }),
            );
          }
          return res;
        })
        .catch(async () => {
          if (
            url.pathname === "/practice" ||
            url.pathname.startsWith("/practice/")
          ) {
            const shell = await caches.match(OFFLINE_PRACTICE_URL);
            if (shell) return shell;
          }
          return new Response(OFFLINE_HTML, {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          });
        }),
    );
  }
});

// Study-time push reminders: show a concise notification and open Today's paper on click.
self.addEventListener("push", (event) => {
  let payload = {
    title: "Recall study reminder",
    body: "Your daily reviews are ready.",
    url: "/practice",
  };
  try {
    const data = event.data ? event.data.json() : null;
    if (data && typeof data === "object") {
      if (typeof data.title === "string" && data.title)
        payload.title = data.title;
      if (typeof data.body === "string" && data.body) payload.body = data.body;
      if (typeof data.url === "string" && data.url.startsWith("/"))
        payload.url = data.url;
    }
  } catch {
    // Fall back to default copy.
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: "recall-study-reminder",
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/practice";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (
            client.url.startsWith(self.location.origin) &&
            "focus" in client
          ) {
            client.navigate(targetUrl);
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
