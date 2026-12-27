import { markNavStart } from "./lib/perf-client";

// Marks when a navigation starts, for the real-phone timing in lib/perf-client (off by default).
export function onRouterTransitionStart(url: string) {
  markNavStart(url);
}
