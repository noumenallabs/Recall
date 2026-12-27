// Runs before any screen: a fixed clock, a seeded browser store and local copies of the
// two files Recall fetches, so every frame renders the same on every machine.
import { staticFile } from "remotion";

// 10 December 2026, 9:30 in India. Matches TODAY in data/sample.ts.
const NOW = Date.parse("2026-12-10T04:00:00.000Z");
const RealDate = Date;
class VideoDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(NOW);
    else super(...(args as [string]));
  }
  static now() {
    return NOW;
  }
}
(globalThis as { Date: DateConstructor }).Date =
  VideoDate as unknown as DateConstructor;

// The home tour has been seen; the onboarding draft starts empty.
try {
  window.localStorage.setItem(
    "recall:tour:home:v1",
    "2026-11-20T04:00:00.000Z",
  );
  window.localStorage.setItem("recall.profile", "video");
} catch {
  // storage is optional
}

// Every state starts from the same browser store, as a fresh page would: flows such as
// Log a miss keep drafts there, and a draft from an earlier state would change the screen.
const seeded: [string, string][] = [];
try {
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i)!;
    seeded.push([k, window.localStorage.getItem(k)!]);
  }
} catch {
  // storage is optional
}
export function resetBrowserStore() {
  try {
    window.localStorage.clear();
    for (const [k, v] of seeded) window.localStorage.setItem(k, v);
  } catch {
    // storage is optional
  }
}

const realFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.pathname
        : input.url;
  if (url.startsWith("/concept-catalog/"))
    return realFetch(staticFile(url.slice(1)), init);
  if (url.startsWith("/api/released-concept-labels")) {
    return Promise.resolve(
      new Response(JSON.stringify({ concepts: [] }), {
        headers: { "Content-Type": "application/json" },
      }),
    );
  }
  return realFetch(input, init);
};

// A form in the video never leaves the page.
document.addEventListener("submit", (event) => event.preventDefault(), true);
