#!/usr/bin/env node
// Lead release tool. Attests rights and releases approved items, acting as the
// verified lead member or a verified admin member (the database allows both).
// The database enforces every rule. This tool adds argument checks and a two-step
// confirmation for release, and never writes gate tables.
//
// Each write runs on an owner connection, inside one transaction:
//   set local role recall_lead;
//   select set_config('request.jwt.claims', json_build_object('sub', <lead>)::text, true);
//
// Reads that need gate tables use the owner connection only. The lead role has no
// table access. They select identifiers and flags, never clinical bodies.
//
// Exception: study_api.release_readiness() is granted to recall_web, not recall_lead
// (202612060005 and 202612060007). status therefore runs it as recall_web with the
// same sub. can_view_readiness() admits a verified lead or admin (202612090100).
//
// Release semantics (study_api.release(uuid[]), 202612060007): the call replaces the
// active release with exactly the versions passed. It refuses unless every listed
// version is eligible (approved, normal purpose, rights attested, not a transfer
// proposal, and no unresolved version-level flags) and there are no duplicates. So the list must be the whole eligible set.
// This tool passes that set: already-released items that are still eligible stay,
// newly eligible items are added, and released items that are no longer eligible
// (quarantined, retired, superseded) drop out.
//
// Usage:
//   node ops/lead-release.mjs status  --db URL --lead UUID   (UUID: verified lead or admin)
//   node ops/lead-release.mjs attest  --db URL --lead UUID --evidence "text" (--concept MED-x ... | --all-approved) [--dry-run]
//   node ops/lead-release.mjs release --db URL --lead UUID [--dry-run] --confirm "RELEASE <n>"
//
// Printed output is counts and identifiers only. Evidence text and content are never printed.

import pg from "pg";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ownerUrl } from "./staging-owner.mjs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONCEPT_RE = /^[A-Z]{3}-[a-z0-9-]{1,72}$/;
const EVIDENCE_MIN = 8;
const EVIDENCE_MAX = 4000; // Same bounds as gate.rights_attestations. The database checks them too.
const LEAD_ROLE = "recall_lead";
const READ_ROLE = "recall_web"; // The only role granted study_api.release_readiness().
const ALLOWED_FLAGS = {
  status: [],
  holds: [],
  resolve: ["--version", "--flag", "--evidence"],
  attest: ["--evidence", "--concept", "--all-approved", "--dry-run"],
  release: ["--dry-run", "--confirm"],
};

const USAGE = `Usage:
  node ops/lead-release.mjs status  --db <owner-url> --lead <uuid>   (verified lead or admin)
  node ops/lead-release.mjs holds   --db <owner-url> --lead <uuid>
  node ops/lead-release.mjs resolve --db <owner-url> --lead <uuid> --version <uuid> --flag <flag> --evidence "<exact-version resolution>"
  node ops/lead-release.mjs attest  --db <owner-url> --lead <uuid> --evidence "<source of rights>" (--concept <conceptId> ... | --all-approved) [--dry-run]
  node ops/lead-release.mjs release --db <owner-url> --lead <uuid> [--dry-run] --confirm "<exact phrase from dry run>"

Run release with --dry-run first to see the count, then repeat with --confirm.`;

function fail(message) {
  const err = new Error(message);
  err.userError = true;
  return err;
}

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!Object.hasOwn(ALLOWED_FLAGS, command)) throw fail(USAGE);
  const opts = {
    command,
    db: null,
    lead: null,
    evidence: null,
    version: null,
    flag: null,
    concepts: [],
    allApproved: false,
    dryRun: false,
    confirm: null,
  };
  const used = new Set();
  const takeValue = (i, flag) => {
    const v = rest[i + 1];
    if (v === undefined || v.startsWith("--"))
      throw fail(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--db") opts.db = takeValue(i++, a);
    else if (a === "--lead") opts.lead = takeValue(i++, a);
    else if (a === "--version") {
      opts.version = takeValue(i++, a);
      used.add(a);
    } else if (a === "--flag") {
      opts.flag = takeValue(i++, a);
      used.add(a);
    } else if (a === "--evidence") {
      opts.evidence = takeValue(i++, a);
      used.add(a);
    } else if (a === "--concept") {
      opts.concepts.push(takeValue(i++, a));
      used.add(a);
    } else if (a === "--all-approved") {
      opts.allApproved = true;
      used.add(a);
    } else if (a === "--dry-run") {
      opts.dryRun = true;
      used.add(a);
    } else if (a === "--confirm") {
      opts.confirm = takeValue(i++, a);
      used.add(a);
    } else throw fail(`unknown argument: ${a}`);
  }
  for (const flag of used) {
    if (!ALLOWED_FLAGS[command].includes(flag))
      throw fail(`${flag} is not valid for ${command}`);
  }
  if (!opts.db) throw fail("--db is required (owner connection URL).");
  if (!UUID_RE.test(opts.lead ?? ""))
    throw fail("--lead must be the verified lead or admin member UUID.");
  return opts;
}

async function inTransaction(client, fn) {
  await client.query("begin");
  try {
    const out = await fn();
    await client.query("commit");
    return out;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  }
}

// Runs fn inside one transaction as the lead member. The role is a constant in this file, never input.
async function asLead(client, lead, role, fn) {
  return inTransaction(client, async () => {
    await client.query(`set local role ${role}`);
    await client.query(
      "select set_config('request.jwt.claims', json_build_object('sub', $1::text)::text, true)",
      [lead],
    );
    return fn();
  });
}

// Owner read. The lead role cannot read gate tables. Selects identifiers and flags only.
async function listApproved(client) {
  const { rows } = await client.query(`
    select i.id::text as item_id, i.current_version_id::text as version_id,
      v.body->>'conceptId' as concept_id,
      a.version_id is not null as attested,
      v.body->>'slot' is distinct from 'transfer-proposal' and cardinality(h.blockers)=0 as releasable,
      h.blockers
    from gate.items i
    join gate.status s on s.id = i.id
    join gate.versions v on v.id = i.current_version_id
    left join gate.rights_attestations a on a.version_id = i.current_version_id
    cross join lateral (select gate.release_blockers(v.id,v.body) as blockers) h
    where s.status = 'approved' and i.purpose = 'normal'
    order by i.id`);
  return rows;
}

// Owner read: current versions that are on the active release right now.
async function listPublished(client) {
  const { rows } = await client.query(`
    select ri.version_id::text as version_id,gate.release_blockers(v.id,v.body) as blockers
    from gate.active_release ar
    join gate.release_items ri on ri.release_id = ar.release_id
    join gate.items i on i.id = ri.item_id and i.current_version_id = ri.version_id
    join gate.versions v on v.id = ri.version_id`);
  return new Map(rows.map((r) => [r.version_id, r.blockers]));
}

// The exact list release() will receive: every eligible current version.
// Eligibility mirrors study_api.release(): approved, normal, attested, no transfer or unresolved flags.
export async function planRelease(client) {
  const versions = (await listApproved(client))
    .filter((r) => r.attested && r.releasable)
    .map((r) => r.version_id);
  const published = await listPublished(client);
  const eligible = new Set(versions);
  return {
    versions,
    kept: versions.filter((v) => published.has(v)).length,
    added: versions.filter((v) => !published.has(v)).length,
    dropped: [...published.keys()].filter((v) => !eligible.has(v)).length,
    droppedHeld: [...published].filter(
      ([v, flags]) => !eligible.has(v) && flags.length > 0,
    ).length,
  };
}

export async function status({ client, lead }) {
  const listed = await listApproved(client);
  const listedMissingRights = listed.filter((r) => !r.attested).length;
  const listedEligible = listed.filter(
    (r) => r.attested && r.releasable,
  ).length;
  const r = await asLead(
    client,
    lead,
    READ_ROLE,
    async () =>
      (await client.query("select * from study_api.release_readiness()"))
        .rows[0],
  );
  return {
    notes: r.notes,
    questions: r.questions,
    inReview: r.in_review,
    rejected: r.rejected,
    approved: r.approved,
    missingRights: r.missing_rights,
    eligible: r.eligible,
    released: r.released,
    verifiedReviewers: r.verified_reviewers,
    listedMissingRights,
    listedEligible,
    blockedApproved: listed.filter((r) => r.blockers.length > 0).length,
    blockedActive: [...(await listPublished(client))].filter(
      ([, flags]) => flags.length > 0,
    ).length,
    agree:
      r.missing_rights === listedMissingRights && r.eligible === listedEligible,
  };
}

export async function attest({
  client,
  lead,
  evidence,
  concepts = [],
  allApproved = false,
  dryRun = false,
}) {
  const text = typeof evidence === "string" ? evidence.trim() : "";
  if (text.length < EVIDENCE_MIN || text.length > EVIDENCE_MAX) {
    throw fail(
      `Supply --evidence "<source of rights>", ${EVIDENCE_MIN} to ${EVIDENCE_MAX} characters. There is no default text.`,
    );
  }
  if (allApproved === concepts.length > 0)
    throw fail(
      "Choose one of: --concept <conceptId> (repeatable), or --all-approved.",
    );
  if (concepts.some((c) => !CONCEPT_RE.test(c)))
    throw fail("A --concept value does not look like a conceptId.");

  const listed = await listApproved(client);
  const pending = listed.filter(
    (r) => !r.attested && (allApproved || concepts.includes(r.concept_id)),
  );
  const matched = new Set(pending.map((r) => r.concept_id));
  const unmatchedConcepts = allApproved
    ? 0
    : concepts.filter((c) => !matched.has(c)).length;
  if (dryRun || pending.length === 0)
    return { candidates: pending.length, unmatchedConcepts, attested: 0 };

  const attested = await asLead(client, lead, LEAD_ROLE, async () => {
    // One statement per batch: a remote database makes one call per item take minutes.
    // Each version still goes through study_api.attest_rights and its checks.
    for (let i = 0; i < pending.length; i += 1000) {
      const ids = pending.slice(i, i + 1000).map((r) => r.version_id);
      await client.query(
        "select count(*) from (select study_api.attest_rights(v, $2) from unnest($1::uuid[]) as v) x",
        [ids, evidence],
      );
    }
    return pending.length;
  });
  return { candidates: pending.length, unmatchedConcepts, attested };
}

export async function holds({ client, lead }) {
  const canView = await asLead(
    client,
    lead,
    READ_ROLE,
    async () =>
      (await client.query("select study_api.can_view_readiness() as allowed"))
        .rows[0].allowed,
  );
  if (!canView) throw fail("A verified lead is required to see release holds.");
  const { rows } = await client.query(`
    select v.id::text as version_id,h.blockers,
      exists(select 1 from gate.active_release ar join gate.release_items ri
        on ri.release_id=ar.release_id where ri.version_id=v.id) as active
    from gate.items i join gate.versions v on v.id=i.current_version_id
    cross join lateral (select gate.release_blockers(v.id,v.body) as blockers) h
    where i.purpose='normal' and i.retired_at is null and i.quarantined_at is null
      and cardinality(h.blockers)>0
    order by active desc,version_id`);
  return rows;
}

const RESOLVABLE_FLAGS = ["key_doubtful", "multi_key", "chatgpt_clinical_gate"];

export async function resolve({ client, lead, version, flag, evidence }) {
  const note = typeof evidence === "string" ? evidence.trim() : "";
  if (
    !UUID_RE.test(version ?? "") ||
    !RESOLVABLE_FLAGS.includes(flag) ||
    note.length < EVIDENCE_MIN ||
    note.length > EVIDENCE_MAX
  ) {
    throw fail(
      "Supply an exact version UUID, a resolvable flag and exact-version clinician evidence. Missing media cannot be overridden.",
    );
  }
  await asLead(client, lead, LEAD_ROLE, () =>
    client.query("select study_api.resolve_release_hold($1::uuid,$2,$3)", [
      version,
      flag,
      note,
    ]),
  );
  return { version, flag, resolved: true };
}

export async function release({
  client,
  lead,
  dryRun = false,
  confirm = null,
}) {
  const plan = await planRelease(client);
  const count = plan.versions.length;
  if (count === 0)
    throw fail("Nothing is eligible to release, so no release is made.");
  const confirmPhrase = `RELEASE ${count}${plan.droppedHeld ? `; DROP ${plan.droppedHeld} HELD` : ""}`;
  if (dryRun) return { ...plan, count, confirmPhrase };
  if (confirm !== confirmPhrase) {
    throw fail(
      "Refusing to release: run with --dry-run, review the changes, and pass the exact returned confirmation phrase.",
    );
  }
  const releaseId = await asLead(
    client,
    lead,
    LEAD_ROLE,
    async () =>
      (
        await client.query("select study_api.release($1::uuid[]) as id", [
          plan.versions,
        ])
      ).rows[0].id,
  );
  return { ...plan, count, releaseId };
}

function printResult(command, result) {
  if (command === "holds") {
    console.log(`Held current versions: ${result.length}`);
    for (const r of result)
      console.log(
        `${r.version_id}: ${r.blockers.join(", ")}${r.active ? " (active in existing release)" : ""}`,
      );
    return;
  }
  const { versions, ...shown } = result;
  for (const [key, value] of Object.entries(shown))
    console.log(`${key}: ${value}`);
  if (command === "release" && result.confirmPhrase)
    console.log(
      `To release, run again with --confirm "${result.confirmPhrase}".`,
    );
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  let url;
  try {
    url = ownerUrl(opts.db);
  } catch (err) {
    throw fail(err.message);
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const actions = {
      status: () => status({ client, lead: opts.lead }),
      holds: () => holds({ client, lead: opts.lead }),
      resolve: () =>
        resolve({
          client,
          lead: opts.lead,
          version: opts.version,
          flag: opts.flag,
          evidence: opts.evidence,
        }),
      attest: () =>
        attest({
          client,
          lead: opts.lead,
          evidence: opts.evidence,
          concepts: opts.concepts,
          allApproved: opts.allApproved,
          dryRun: opts.dryRun,
        }),
      release: () =>
        release({
          client,
          lead: opts.lead,
          dryRun: opts.dryRun,
          confirm: opts.confirm,
        }),
    };
    printResult(opts.command, await actions[opts.command]());
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((err) => {
    const sqlState = /^[0-9A-Z]{5}$/.test(err.code ?? "");
    console.error(
      err.userError || !sqlState
        ? err.userError
          ? err.message
          : `Lead release stopped: ${err.message}`
        : `Lead release stopped: database rejected operation (${err.code}).`,
    );
    process.exitCode = 1;
  });
}
