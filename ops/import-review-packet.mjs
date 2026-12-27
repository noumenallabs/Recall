import { Pool } from "pg";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { records } from "../content/cardiovascular-draft/draft.mjs";
export const packetKey = "cardiovascular-foundations-draft-v1";

export async function importDraftPacket(
  pool,
  actor,
  rows = records,
  key = packetKey,
) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      actor ?? "",
    )
  )
    throw Error("A dedicated draft-agent UUID is required.");
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query("begin");
    await client.query(
      "select set_config('request.jwt.claims',json_build_object('sub',$1::uuid)::text,true)",
      [actor],
    );
    const r = await client.query(
      "select * from study_api.import_draft_packet($1,$2::jsonb)",
      [key, JSON.stringify(rows)],
    );
    await client.query("commit");
    return r.rows[0];
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.release(broken);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    if (
      process.argv.length !== 3 ||
      process.argv[2] !== "--confirm-private-staging"
    )
      throw Error(
        "Explicit owner authorization for private staging is required.",
      );
    if (!process.env.RECALL_AGENT_DATABASE_URL)
      throw Error("Set the dedicated draft-agent database connection.");
    const url = new URL(process.env.RECALL_AGENT_DATABASE_URL);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.username)
      throw Error("Use a PostgreSQL agent connection.");
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      url.searchParams.get("sslmode") !== "verify-full"
    )
      throw Error("Remote database requires verified TLS.");
    const db = new Pool({ connectionString: url.href, max: 1 });
    try {
      console.log(
        JSON.stringify({
          packetKey,
          ...(await importDraftPacket(db, process.env.RECALL_AGENT_UUID)),
        }),
      );
    } finally {
      await db.end();
    }
  } catch (error) {
    let detail = "operation could not complete";
    if (error?.code === "42501")
      detail = "database denied the draft-agent privilege";
    else if (error?.code === "55000")
      detail =
        "packet version or membership does not match the previous intake";
    else if (error?.code === "22023") detail = "packet did not pass validation";
    else if (
      !process.env.RECALL_AGENT_DATABASE_URL ||
      process.argv[2] !== "--confirm-private-staging"
    )
      detail = error.message;
    console.error("Private import stopped: " + detail + ".");
    process.exitCode = 1;
  }
}
