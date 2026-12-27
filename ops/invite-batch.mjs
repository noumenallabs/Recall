#!/usr/bin/env node
// Invites many people from a CSV file, one owner-run invite per row.
//
// Every row goes through manage() in ops/staging-owner.mjs with operation
// 'invite', so the same SQL, constraints and admin log apply as the single-row
// tool. Invites send no mail and do not verify credentials. Reviewers and leads
// still need `staging-owner verify` with a human credential-review receipt.
//
// CSV header (exact, any column order): email,name,role
// Roles: reviewer, lead_reviewer, student. Email must already be lowercase.
//
// Usage:
//   node ops/invite-batch.mjs --file <people.csv> --dry-run
//   node ops/invite-batch.mjs --file <people.csv> --confirm-private-staging [--db <owner-url>]
//
// Notes:
// - Validation runs over the whole file first. Any invalid row stops the run
//   before a connection is opened, so nothing is written.
// - Output shows row numbers, roles and internal user IDs only. Addresses and
//   names are never printed, and database errors show a code, not a message.
// - Without --db the owner URL is read from STAGING_OWNER_DATABASE_URL, which
//   keeps the credential out of argv and shell history.

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { manage, ownerUrl } from "./staging-owner.mjs";

const HEADER = ["email", "name", "role"];
const ROLES = ["reviewer", "lead_reviewer", "student"];
const MAX_ROWS = 500;
const MAX_BYTES = 256 * 1024;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

function fail(message) {
  const err = new Error(message);
  err.userError = true;
  return err;
}

// RFC 4180 style parser: quoted fields, doubled quotes, CR/LF/CRLF line ends,
// and line breaks inside quoted fields. Returns an array of records (arrays of strings).
export function parseCsv(text) {
  if (typeof text !== "string") throw fail("CSV input must be text");
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records = [];
  let record = [];
  let field = "";
  let inQuotes = false;
  let closedQuote = false; // the current field was quoted and its closing quote has been read
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        closedQuote = true;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"') {
      if (field !== "" || closedQuote)
        throw fail("CSV has a stray quote in an unquoted or malformed field");
      inQuotes = true;
      i++;
      continue;
    }
    if (c === ",") {
      record.push(field);
      field = "";
      closedQuote = false;
      i++;
      continue;
    }
    if (c === "\r" || c === "\n") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
      closedQuote = false;
      i++;
      continue;
    }
    if (closedQuote) throw fail("CSV has text after a closing quote");
    field += c;
    i++;
  }
  if (inQuotes) throw fail("CSV has an unterminated quoted field");
  if (field !== "" || closedQuote || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

// Validates the whole file. Returns {rows, errors}; rows are ready for manage().
// Row numbers count CSV records, with the header as row 1, so a quoted line
// break can make a record span two physical lines.
export function parseInvites(text) {
  const rows = [];
  const errors = [];
  let records;
  try {
    records = parseCsv(text);
  } catch (err) {
    return { rows, errors: [{ row: 0, message: err.message }] };
  }
  const header = (records[0] ?? []).map((h) => h.trim().toLowerCase());
  const exact =
    header.length === HEADER.length && HEADER.every((h) => header.includes(h));
  if (!exact) {
    return {
      rows,
      errors: [{ row: 1, message: "header must be exactly: email,name,role" }],
    };
  }
  const at = Object.fromEntries(HEADER.map((h) => [h, header.indexOf(h)]));
  const body = records.slice(1).map((record, i) => ({ record, row: i + 2 }));
  const dataRows = body.filter(({ record }) =>
    record.some((f) => f.trim() !== ""),
  );
  if (dataRows.length > MAX_ROWS) {
    return {
      rows,
      errors: [
        {
          row: 0,
          message: `file has more than ${MAX_ROWS} rows; split it into smaller files`,
        },
      ],
    };
  }

  const firstRowFor = new Map();
  for (const { record, row } of dataRows) {
    if (record.length !== HEADER.length) {
      errors.push({
        row,
        message: `expected 3 fields, found ${record.length}`,
      });
      continue;
    }
    const email = record[at.email].trim();
    const name = record[at.name].trim();
    const role = record[at.role].trim();
    const problems = [];
    if (
      email.length > 254 ||
      email !== email.toLowerCase() ||
      !EMAIL_RE.test(email)
    ) {
      problems.push("email must be a lowercase address");
    }
    if (name.length < 1 || name.length > 120 || CONTROL_RE.test(name)) {
      problems.push(
        "name must be 1 to 120 characters with no control characters",
      );
    }
    if (!ROLES.includes(role)) {
      problems.push(`role must be one of ${ROLES.join(", ")}`);
    }
    if (!problems.some((p) => p.startsWith("email")) && email) {
      if (firstRowFor.has(email)) {
        problems.push(
          `duplicate email (first seen on row ${firstRowFor.get(email)})`,
        );
      } else {
        firstRowFor.set(email, row);
      }
    }
    if (problems.length) {
      errors.push({ row, message: problems.join("; ") });
    } else {
      rows.push({ row, email, name, role });
    }
  }
  return { rows, errors };
}

// Runs one manage() invite per row, in order. Duplicates are reported and the run
// continues. Any other database error stops the run, and the rest are not attempted.
export async function inviteAll(pool, rows) {
  const results = [];
  let stopped = false;
  for (const row of rows) {
    if (stopped) {
      results.push({ row: row.row, role: row.role, status: "not attempted" });
      continue;
    }
    try {
      const r = await manage(pool, {
        operation: "invite",
        email: row.email,
        name: row.name,
        role: row.role,
      });
      results.push({
        row: row.row,
        role: row.role,
        status: "invited",
        id: r.id,
      });
    } catch (err) {
      if (err?.code === "23505") {
        results.push({
          row: row.row,
          role: row.role,
          status: "already exists",
        });
      } else {
        stopped = true;
        const detail = /^[0-9A-Z]{5}$/.test(err?.code ?? "")
          ? `database rejected operation (${err.code})`
          : err.message;
        results.push({
          row: row.row,
          role: row.role,
          status: "error",
          message: detail,
        });
      }
    }
  }
  return results;
}

function parseArgs(argv) {
  const opts = {
    file: null,
    db: null,
    dryRun: false,
    confirm: false,
    help: false,
  };
  const takeValue = (i, flag) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--"))
      throw fail(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--confirm-private-staging") opts.confirm = true;
    else if (a === "--file") opts.file = takeValue(i++, a);
    else if (a === "--db") opts.db = takeValue(i++, a);
    else throw fail(`unknown argument: ${a}`);
  }
  return opts;
}

const USAGE = `Usage:
  node ops/invite-batch.mjs --file <people.csv> --dry-run
  node ops/invite-batch.mjs --file <people.csv> --confirm-private-staging [--db <owner-url>]

CSV header: email,name,role   (roles: ${ROLES.join(", ")})
Without --db, the owner URL comes from STAGING_OWNER_DATABASE_URL.`;

export async function main(argv = process.argv.slice(2), env = process.env) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  if (!opts.file) throw fail("--file is required");
  if (!opts.dryRun && !opts.confirm) {
    throw fail(
      "Writes require --confirm-private-staging and owner authorization. Use --dry-run to check the file.",
    );
  }
  // Fail before reading the file if the owner connection is missing or unsafe.
  const url = opts.dryRun
    ? null
    : ownerUrl(opts.db ?? env.STAGING_OWNER_DATABASE_URL);

  const buffer = await readFile(resolve(opts.file));
  if (buffer.length > MAX_BYTES) throw fail("file is too large");
  const { rows, errors } = parseInvites(buffer.toString("utf8"));
  if (errors.length) {
    for (const e of errors) console.error(`row ${e.row}: ${e.message}`);
    console.error(`${errors.length} problem(s). No rows were written.`);
    return 1;
  }
  const byRole = ROLES.map(
    (r) => `${r}: ${rows.filter((x) => x.role === r).length}`,
  ).join(", ");
  console.log(`${rows.length} valid row(s) (${byRole}).`);
  if (opts.dryRun) {
    console.log("Dry run: nothing written.");
    return 0;
  }

  const pool = new Pool({ connectionString: url, max: 1 });
  let results;
  try {
    results = await inviteAll(pool, rows);
  } finally {
    await pool.end();
  }
  for (const r of results) {
    const id = r.id ? `  id=${r.id}` : "";
    const msg = r.message ? `  ${r.message}` : "";
    console.log(`row ${r.row}  ${r.status}  role=${r.role}${id}${msg}`);
  }
  const count = (s) => results.filter((r) => r.status === s).length;
  console.log(
    `invited ${count("invited")}, already exists ${count("already exists")}, error ${count("error")}, not attempted ${count("not attempted")}`,
  );
  console.log(
    "Reviewers and leads still need: node ops/staging-owner.mjs verify --confirm-private-staging",
  );
  return results.every(
    (r) => r.status === "invited" || r.status === "already exists",
  )
    ? 0
    : 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(
        err.userError
          ? err.message
          : "Invite batch stopped: " +
              (/^[0-9A-Z]{5}$/.test(err?.code ?? "")
                ? `database rejected operation (${err.code})`
                : "operation could not complete") +
              ".",
      );
      process.exitCode = 1;
    },
  );
}
