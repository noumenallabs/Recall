// Real-phone timing, sent only when the server turned it on (RECALL_PERF_LOGS=1 sets
// <html data-perf="1">). Each report is a route label, a duration and the connection type: no URLs,
// IDs or answers. The server writes it to its log; nothing is stored in the database.

export type PerfKind = "nav" | "answer";

/** Collapses a path to a fixed label, so subject names and IDs never leave the phone. */
export function routeLabel(pathname: string): string {
  const first = pathname.split("/")[1] ?? "";
  if (first === "") return "/";
  if (pathname.startsWith("/bank/practice")) return "/bank/practice";
  if (first === "bank" && pathname !== "/bank") return "/bank/[subject]";
  return `/${first}`.slice(0, 24);
}

let pending: { path: string; at: number } | null = null;

/** Called by instrumentation-client when the router starts a navigation. */
export function markNavStart(url: string) {
  try {
    pending = {
      path: new URL(url, location.href).pathname,
      at: performance.now(),
    };
  } catch {
    pending = null;
  }
}

/** Called once the new path has rendered; reports the time since the tap. */
export function markNavEnd(pathname: string) {
  const start = pending;
  pending = null;
  if (!start || start.path !== pathname) return;
  report("nav", pathname, performance.now() - start.at);
}

export function report(kind: PerfKind, pathname: string, ms: number) {
  if (
    typeof document === "undefined" ||
    document.documentElement.dataset.perf !== "1"
  )
    return;
  const connection = (
    navigator as Navigator & { connection?: { effectiveType?: string } }
  ).connection;
  const body = JSON.stringify({
    kind,
    route: routeLabel(pathname),
    ms: Math.round(ms),
    net: connection?.effectiveType ?? "unknown",
  });
  navigator.sendBeacon?.(
    "/api/perf",
    new Blob([body], { type: "application/json" }),
  );
}
