// Receives real-phone timings (lib/perf-client) and writes one log line each. Off unless
// RECALL_PERF_LOGS=1. Only fixed labels and numbers are logged; anything else is refused.
const KINDS = new Set(["nav", "answer"]);
const NETS = new Set(["slow-2g", "2g", "3g", "4g", "unknown"]);
const ROUTE = /^\/[a-z0-9\-/[\]]{0,23}$/;

export async function POST(request: Request) {
  if (process.env.RECALL_PERF_LOGS !== "1")
    return new Response(null, { status: 204 });
  const text = await request.text();
  if (text.length > 300) return new Response(null, { status: 413 });
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const { kind, route, ms, net } = (data ?? {}) as Record<string, unknown>;
  if (
    typeof kind !== "string" ||
    !KINDS.has(kind) ||
    typeof route !== "string" ||
    !ROUTE.test(route) ||
    typeof ms !== "number" ||
    !Number.isInteger(ms) ||
    ms < 0 ||
    ms > 60000 ||
    typeof net !== "string" ||
    !NETS.has(net)
  ) {
    return new Response(null, { status: 400 });
  }
  console.info(
    JSON.stringify({ event: "recall_client_timing", kind, route, ms, net }),
  );
  return new Response(null, { status: 204 });
}
