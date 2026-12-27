import { Pool } from "pg";
import { importRegistry } from "../scripts/registry.mjs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const roles = new Set(["reviewer", "lead_reviewer", "student"]);
const clean = (s, max) =>
  typeof s === "string" &&
  s === s.trim() &&
  s.length > 0 &&
  s.length <= max &&
  !/[\u0000-\u001f\u007f]/.test(s);
const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function ownerUrl(raw) {
  if (!raw) throw Error("Stage owner connection is not configured.");
  const uri = new URL(raw);
  if (!["postgres:", "postgresql:"].includes(uri.protocol) || !uri.username)
    throw Error("Require a PostgreSQL owner connection.");
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname) &&
    uri.searchParams.get("sslmode") !== "verify-full"
  )
    throw Error("Require verified TLS outside loopback.");
  return uri.href;
}
async function tx(pool, op) {
  const c = await pool.connect();
  let broken = false;
  try {
    await c.query("begin");
    const res = await op(c);
    await c.query("commit");
    return res;
  } catch (err) {
    try {
      await c.query("rollback");
    } catch {
      broken = true;
    }
    throw err;
  } finally {
    c.release(broken);
  }
}
export async function manage(pool, request) {
  const { operation, id, email, name, role, receipt } = request;
  if (operation === "inspect") {
    const r = await pool.query(`select
   (select count(*)::int from gate.sources) source_metadata,
   (select count(*)::int from gate.source_permissions where status='unverified') unverified_rights,
   (select count(*)::int from gate.members where role='reviewer' and credential_verified_at is not null) verified_reviewers,
   (select count(*)::int from gate.members where role='lead_reviewer' and credential_verified_at is not null) verified_leads,
   (select count(*)::int from gate.items) items,
   (select count(*)::int from gate.active_release) active_release,
   (select count(*)::int from gate.member_admin_log) owner_actions`);
    return r.rows[0];
  }
  if (operation === "import-registry") {
    await importRegistry({ transaction: (fn) => tx(pool, fn) });
    return manage(pool, { operation: "inspect" });
  }
  if (operation === "invite") {
    if (
      !clean(email, 254) ||
      email !== email.toLowerCase() ||
      !emailValid.test(email) ||
      !clean(name, 120) ||
      !roles.has(role)
    )
      throw Error(
        "Invite requires a lowercase address, name and reviewer/lead_reviewer/student role.",
      );
    return tx(pool, async (c) => {
      const r = await c.query(
        'insert into recall_auth."user"(name,email) values($1,$2) returning id',
        [name, email],
      );
      const userId = r.rows[0].id;
      await c.query("insert into gate.members(user_id,role) values($1,$2)", [
        userId,
        role,
      ]);
      await c.query(
        "insert into gate.member_admin_log(user_id,action) values($1,'invited')",
        [userId],
      );
      return { id: userId, role, credentialVerified: false, mailSent: false };
    });
  }
  if (!uuid.test(id ?? "")) throw Error("Supply an internal user UUID.");
  if (operation === "verify") {
    if (!clean(receipt, 160) || !/^[A-Za-z0-9][A-Za-z0-9_./:-]+$/.test(receipt))
      throw Error(
        "Supply an opaque human credential-review receipt ID, not a certificate or personal details.",
      );
    return tx(pool, async (c) => {
      const r = await c.query(
        `update gate.members set credential_verified_at=clock_timestamp() where user_id=$1 and role in ('reviewer','lead_reviewer') and credential_verified_at is null and exists(select 1 from recall_auth."user" u where u.id=gate.members.user_id and u."disabledAt" is null) returning role`,
        [id],
      );
      if (r.rowCount !== 1) throw Error("Not an unverified reviewer or lead.");
      await c.query(
        "insert into gate.member_admin_log(user_id,action,receipt_ref) values($1,'credential_verified',$2)",
        [id, receipt],
      );
      return { id, role: r.rows[0].role, credentialVerified: true };
    });
  }
  if (operation === "revoke")
    return tx(pool, async (c) => {
      // Retain the author identity and immutable review history. Disable new OTP issuance.
      const r = await c.query(
        "update gate.members set credential_verified_at=null where user_id=$1 returning role",
        [id],
      );
      if (r.rowCount !== 1) throw Error("No matching membership.");
      await c.query(
        'update recall_auth."user" set "disabledAt"=clock_timestamp() where id=$1',
        [id],
      );
      await c.query('delete from recall_auth.session where "userId"=$1', [id]);
      await c.query(
        "delete from recall_auth.verification where identifier='sign-in-otp-'||(select email from recall_auth.\"user\" where id=$1)",
        [id],
      );
      await c.query(
        "insert into gate.member_admin_log(user_id,action) values($1,'revoked')",
        [id],
      );
      return { id, revoked: true };
    });
  throw Error("Unknown operation.");
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const [operation, flag] = process.argv.slice(2);
    if (
      !["inspect", "import-registry", "invite", "verify", "revoke"].includes(
        operation,
      ) ||
      process.argv.length > (operation === "inspect" ? 3 : 4)
    )
      throw Error(
        "Usage: node ops/staging-owner.mjs inspect|import-registry|invite|verify|revoke [--confirm-private-staging]",
      );
    const live = operation !== "inspect";
    if (live && flag !== "--confirm-private-staging")
      throw Error(
        "Writes require --confirm-private-staging and owner authorization.",
      );
    const request = { operation };
    if (["invite", "verify", "revoke"].includes(operation)) {
      // Request details via stdin, never put addresses, receipts or database secrets in argv or shell history.
      let body = "";
      for await (const chunk of process.stdin) {
        body += chunk;
        if (body.length > 4096) throw Error("Input is too long.");
      }
      Object.assign(request, JSON.parse(body), { operation });
    }
    const pool = new Pool({
      connectionString: ownerUrl(process.env.STAGING_OWNER_DATABASE_URL),
      max: 1,
    });
    try {
      console.log(JSON.stringify(await manage(pool, request), null, 2));
    } finally {
      await pool.end();
    }
  } catch (e) {
    console.error(
      "Owner command stopped: " +
        (/^[0-9A-Z]{5}$/.test(e?.code ?? "")
          ? "database rejected operation (" + e.code + ")."
          : e instanceof SyntaxError
            ? "invalid input."
            : e.message),
    );
    process.exitCode = 1;
  }
}
