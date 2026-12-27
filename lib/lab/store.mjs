import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { existsSync, statSync, lstatSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { createState, apply } from "./engine.mjs";

const root = resolve(tmpdir(), "recall-synthetic-lab-" + process.getuid?.());
let db;
function open() {
  if (db) return db;
  if (!existsSync(root)) mkdirSync(root, { mode: 0o700 });
  const dir = lstatSync(root);
  if (
    !dir.isDirectory() ||
    dir.uid !== process.getuid?.() ||
    (dir.mode & 0o077) !== 0
  )
    throw Error("Unsafe lab directory");
  const name = resolve(root, "synthetic.sqlite");
  if (existsSync(name) && !lstatSync(name).isFile())
    throw Error("Unsafe lab file");
  db = new DatabaseSync(name);
  db.exec(
    "PRAGMA busy_timeout=4000; CREATE TABLE IF NOT EXISTS rehearsal (id text primary key, state text not null);",
  );
  const f = statSync(name);
  if (f.uid !== process.getuid?.()) throw Error("Unexpected file ownership");
  return db;
}
export function lookup(id) {
  const found = open()
    .prepare("select state from rehearsal where id=?")
    .get(id);
  return found ? JSON.parse(found.state) : null;
}
export function start(id, profile, minutes) {
  const s = createState(id, profile, minutes);
  open()
    .prepare("insert into rehearsal (id,state) values (?,?)")
    .run(id, JSON.stringify(s));
  return s;
}
export function change(id, command) {
  const sql = open();
  sql.exec("begin immediate");
  try {
    const s = lookup(id);
    if (!s) throw new RangeError("Start a new practice session.");
    const updated = apply(s, command);
    sql
      .prepare("update rehearsal set state=? where id=?")
      .run(JSON.stringify(updated), id);
    sql.exec("commit");
    return updated;
  } catch (error) {
    sql.exec("rollback");
    throw error;
  }
}
export function clear(id) {
  open().prepare("delete from rehearsal where id=?").run(id);
}
