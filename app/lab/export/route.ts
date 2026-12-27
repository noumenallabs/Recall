import { localOnly, localSession } from "../../../lib/lab/access";
import { lookup } from "../../../lib/lab/store.mjs";
import { safeExport } from "../../../lib/lab/engine.mjs";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  await localOnly();
  const id = await localSession(),
    state = id ? lookup(id) : null;
  if (!state) return new Response("No local rehearsal.", { status: 404 });
  return Response.json(safeExport(state), {
    headers: {
      "Content-Disposition":
        'attachment; filename="recall-synthetic-rehearsal.json"',
      "Cache-Control": "private, no-store",
    },
  });
}
