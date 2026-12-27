import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  parseCsv,
  parseInvites,
  inviteAll,
  main,
} from "../ops/invite-batch.mjs";

test("parseCsv handles quoted commas, doubled quotes, CRLF and line breaks in quotes", () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n'), [
    ["a", "b"],
    ["x, y", 'say "hi"'],
  ]);
  assert.deepEqual(parseCsv('a,"line\none",c\n'), [["a", "line\none", "c"]]);
  assert.deepEqual(parseCsv("a,,\n\n"), [["a", "", ""], [""]]);
  assert.deepEqual(parseCsv("﻿email,name,role\n"), [["email", "name", "role"]]);
});

test("parseCsv rejects unterminated quotes and text after a closing quote", () => {
  assert.throws(() => parseCsv('a,"open\n'), /unterminated quoted field/);
  assert.throws(() => parseCsv('a,"closed"x,b\n'), /after a closing quote/);
  assert.throws(() => parseCsv('a,b"c,d\n'), /stray quote/);
});

test("parseInvites accepts a valid file with quoted names and any column order", () => {
  const { rows, errors } = parseInvites(
    "role,email,name\n" +
      'student,asha@example.test,"Rao, Asha"\n' +
      "reviewer,ben@example.test,Ben\n" +
      "\n" +
      'lead_reviewer,cara@example.test,"Cara ""C"""\n',
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(rows, [
    { row: 2, email: "asha@example.test", name: "Rao, Asha", role: "student" },
    { row: 3, email: "ben@example.test", name: "Ben", role: "reviewer" },
    {
      row: 5,
      email: "cara@example.test",
      name: 'Cara "C"',
      role: "lead_reviewer",
    },
  ]);
});

test("parseInvites rejects a bad email, an unknown role and a duplicate, and names the row", () => {
  const { rows, errors } = parseInvites(
    "email,name,role\n" +
      "not-an-email,Ann,student\n" +
      "bob@example.test,Bob,admin\n" +
      "Dee@example.test,Dee,student\n" +
      "eve@example.test,Eve,student\n" +
      "eve@example.test,Eve Again,reviewer\n",
  );
  assert.deepEqual(
    rows.map((r) => r.row),
    [5],
  );
  assert.deepEqual(
    errors.map((e) => e.row),
    [2, 3, 4, 6],
  );
  assert.match(errors[0].message, /lowercase address/);
  assert.match(errors[1].message, /role must be one of/);
  assert.match(errors[2].message, /lowercase address/);
  assert.match(errors[3].message, /duplicate email \(first seen on row 5\)/);
  // Error messages never echo the address or name.
  assert.ok(!errors.some((e) => /not-an-email|Dee@|Eve Again/.test(e.message)));
});

test("parseInvites rejects a wrong header, a short row, an empty name and an oversize file", () => {
  assert.equal(
    parseInvites("email,name\n").errors[0].message,
    "header must be exactly: email,name,role",
  );
  assert.equal(parseInvites("email,name,role,extra\n").errors[0].row, 1);
  const short = parseInvites("email,name,role\nx@example.test,Only two\n");
  assert.match(short.errors[0].message, /expected 3 fields, found 2/);
  const blankName = parseInvites(
    "email,name,role\nx@example.test,   ,student\n",
  );
  assert.match(blankName.errors[0].message, /name must be/);
  const lines = ["email,name,role"];
  for (let i = 0; i < 501; i++) lines.push(`p${i}@example.test,P${i},student`);
  assert.match(
    parseInvites(lines.join("\n")).errors[0].message,
    /more than 500 rows/,
  );
});

test("main with --dry-run validates and writes nothing, and refuses a live run without confirmation", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "invite-batch-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const good = path.join(dir, "good.csv");
  const bad = path.join(dir, "bad.csv");
  await writeFile(good, "email,name,role\nasha@example.test,Asha,student\n");
  await writeFile(bad, "email,name,role\nnope,Asha,student\n");
  assert.equal(await main(["--file", good, "--dry-run"], {}), 0);
  assert.equal(await main(["--file", bad, "--dry-run"], {}), 1);
  await assert.rejects(
    main(["--file", good], {}),
    /Writes require --confirm-private-staging/,
  );
  await assert.rejects(
    main(["--file", good, "--confirm-private-staging"], {}),
    /Stage owner connection is not configured/,
  );
});

test("inviteAll inserts through the owner path, reports duplicates, and skips rows after a hard error", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  // Minimal pool with the same surface staging-owner's manage() uses (query and connect).
  const pool = {
    query: (...a) => db.query(...a),
    connect: async () => ({ query: (...a) => db.query(...a), release() {} }),
  };
  const first = parseInvites(
    "email,name,role\nasha@example.test,Asha,student\nben@example.test,Ben,reviewer\n",
  ).rows;
  const r1 = await inviteAll(pool, first);
  assert.deepEqual(
    r1.map((r) => r.status),
    ["invited", "invited"],
  );
  assert.match(r1[1].id, /^[0-9a-f-]{36}$/);

  const again = parseInvites(
    "email,name,role\nasha@example.test,Asha,student\ncara@example.test,Cara,student\n",
  ).rows;
  const r2 = await inviteAll(pool, again);
  assert.deepEqual(
    r2.map((r) => r.status),
    ["already exists", "invited"],
  );

  const members = await db.query("select role from gate.members order by role");
  assert.deepEqual(
    members.rows.map((r) => r.role),
    ["reviewer", "student", "student"],
  );
  const logged = await db.query(
    "select count(*)::int as n from gate.member_admin_log where action = 'invited'",
  );
  assert.equal(logged.rows[0].n, 3);

  // A hard failure (role not allowed by the database) stops the run and marks the rest not attempted.
  await db.exec(
    "alter table recall_auth.\"user\" add constraint no_dee check (email <> 'dee@example.test')",
  );
  const hard = parseInvites(
    "email,name,role\ndee@example.test,Dee,student\nfay@example.test,Fay,student\n",
  ).rows;
  const r3 = await inviteAll(pool, hard);
  assert.deepEqual(
    r3.map((r) => r.status),
    ["error", "not attempted"],
  );
  assert.match(r3[0].message, /^database rejected operation \(23514\)$/);
});
