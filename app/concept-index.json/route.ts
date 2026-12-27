import catalog from "../../lib/concept-catalog-current.json";

// Previously shipped JS may still request this URL. Only the content-addressed
// target can be cached for a year; this redirect must be resolved by each deploy.
export function GET() {
  return new Response(null, {
    status: 307,
    headers: { Location: catalog.href, "Cache-Control": "private, no-store" },
  });
}
