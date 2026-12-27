import { asVerifiedPipelined } from "../../../lib/session";

const headers = { "Cache-Control": "private, no-store" };
const MAX_BATCH_QUERIES = 60;

function normalizeQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const q = raw.trim();
  if (q.length < 2 || q.length > 80 || /[\p{Cc}\p{Cf}]/u.test(q)) return null;
  return q;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const isBatch =
    body !== null && typeof body === "object" && "queries" in body;
  try {
    if (isBatch) {
      const rawQueries = (body as { queries?: unknown }).queries;
      if (
        !Array.isArray(rawQueries) ||
        rawQueries.length < 1 ||
        rawQueries.length > MAX_BATCH_QUERIES
      ) {
        return Response.json({ results: [] }, { status: 400, headers });
      }
      const queries: string[] = [];
      for (const raw of rawQueries) {
        const q = normalizeQuery(raw);
        if (q === null)
          return Response.json({ results: [] }, { status: 400, headers });
        queries.push(q);
      }
      const r = await asVerifiedPipelined<{ r?: unknown[][] }>(
        "select traps.released_concept_labels_batch($1::text[]) as r",
        [queries],
      );
      if (r === null)
        return Response.json({ results: [] }, { status: 401, headers });
      return Response.json({ results: r.rows[0]?.r ?? [] }, { headers });
    }
    const q = normalizeQuery(body?.q);
    if (q === null) {
      return Response.json({ concepts: [] }, { status: 400, headers });
    }
    const r = await asVerifiedPipelined<{ r?: unknown[] }>(
      "select traps.released_concept_labels($1) as r",
      [q],
    );
    if (r === null)
      return Response.json({ concepts: [] }, { status: 401, headers });
    return Response.json({ concepts: r.rows[0]?.r ?? [] }, { headers });
  } catch (e) {
    const denied =
      typeof e === "object" && e !== null && "code" in e && e.code === "42501";
    return Response.json(isBatch ? { results: [] } : { concepts: [] }, {
      status: denied ? 403 : 503,
      headers,
    });
  }
}
