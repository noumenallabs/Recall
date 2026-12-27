import { asVerifiedPipelined } from "../../../lib/session";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  try {
    const q = typeof body?.q === "string" ? body.q.trim() : "";
    if (q.length < 2 || q.length > 80 || /[\p{Cc}\p{Cf}]/u.test(q)) {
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
    return Response.json(
      { concepts: [] },
      { status: denied ? 403 : 503, headers },
    );
  }
}
