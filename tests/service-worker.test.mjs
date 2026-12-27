import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const source = readFileSync(
  new URL("../public/sw.js", import.meta.url),
  "utf8",
);
const ORIGIN = "https://recall.test";
const SHELL =
  '<link href="/_next/static/css/a.css?dpl=1&amp;v=2"><script src="/_next/static/chunks/main.js"></script><script>self.__next_f.push(["/_next/static/chunks/lazy.js\\"])</script>';

function boot(network) {
  const stores = new Map();
  const listeners = {};
  const key = (req) =>
    new URL(typeof req === "string" ? req : req.url, ORIGIN).href.slice(
      ORIGIN.length,
    );
  const respond = async (req) => {
    const hit = network(key(req));
    if (!hit) throw new TypeError("Failed to fetch");
    const res = new Response(hit.body, { status: hit.status ?? 200 });
    Object.defineProperty(res, "type", { value: "basic" });
    const clone = res.clone.bind(res);
    res.clone = () =>
      Object.defineProperty(clone(), "type", { value: "basic" });
    return res;
  };
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      match: async (req) => store.get(key(req))?.clone(),
      put: async (req, res) => void store.set(key(req), res),
      add: async (req) => {
        const res = await respond(req);
        if (!res.ok) throw new TypeError("bad status");
        store.set(key(req), res);
      },
    };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (req) => {
      for (const store of stores.values())
        if (store.has(key(req))) return store.get(key(req)).clone();
      return undefined;
    },
  };
  const self = {
    addEventListener: (type, fn) => {
      listeners[type] = fn;
    },
    location: { origin: ORIGIN },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  vm.runInNewContext(source, {
    self,
    caches,
    fetch: respond,
    Response,
    URL,
    Date,
    console,
  });
  const fire = async (type, extra = {}) => {
    const waits = [];
    let answer;
    listeners[type]({
      waitUntil: (p) => waits.push(p),
      respondWith: (p) => {
        answer = p;
      },
      ...extra,
    });
    const res = await answer;
    await Promise.all(waits);
    return res;
  };
  const navigate = (path) =>
    fire("fetch", {
      request: { method: "GET", mode: "navigate", url: ORIGIN + path },
    });
  return {
    fire,
    navigate,
    cached: () => [...stores.values()].flatMap((s) => [...s.keys()]).sort(),
  };
}

test("installing caches the offline page with every file it needs, so /practice opens offline", async () => {
  let online = true;
  const sw = boot((path) =>
    online ? { body: path === "/offline-practice" ? SHELL : path } : null,
  );
  await sw.fire("install");
  assert.deepEqual(
    sw.cached().filter((p) => p.startsWith("/_next/")),
    [
      "/_next/static/chunks/lazy.js",
      "/_next/static/chunks/main.js",
      "/_next/static/css/a.css?dpl=1&v=2",
    ],
  );
  online = false;
  const page = await sw.navigate("/practice");
  assert.equal(page.status, 200);
  assert.equal(await page.text(), SHELL);
});

test("an offline page with a missing file is never kept; the plain offline notice shows instead", async () => {
  let online = true;
  const sw = boot((path) =>
    !online
      ? null
      : path.endsWith("lazy.js")
        ? { body: "", status: 404 }
        : { body: path === "/offline-practice" ? SHELL : path },
  );
  await sw.fire("install");
  assert.ok(!sw.cached().includes("/offline-practice"));
  online = false;
  const page = await sw.navigate("/practice");
  assert.equal(page.status, 503);
  assert.match(await page.text(), /You’re offline/);
});

test("opening Today’s paper online repairs a missing offline page", async () => {
  let ready = false;
  const sw = boot((path) =>
    path === "/offline-practice"
      ? ready
        ? { body: SHELL }
        : null
      : { body: path },
  );
  await sw.fire("install");
  assert.ok(!sw.cached().includes("/offline-practice"));
  ready = true;
  await sw.navigate("/practice");
  assert.ok(sw.cached().includes("/offline-practice"));
});
