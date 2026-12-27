import { myRole } from "../../../../lib/traps";
import { asVerifiedOnce } from "../../../../lib/session";

export const dynamic = "force-dynamic";
export async function GET() {
  if ((await myRole().catch(() => undefined)) !== "student")
    return new Response("Not found", {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  const r = await asVerifiedOnce<{ r: unknown }>(
    "select traps.export_my_data() || jsonb_build_object('questionIssues',traps.export_my_question_issues()) as r",
  );
  const data = r?.rows[0]?.r ?? null;
  if (!data)
    return new Response("Not found", {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  return new Response(JSON.stringify(data, null, 1), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="recall-my-data.json"',
      "cache-control": "no-store",
    },
  });
}
