import { readFile } from "node:fs/promises";
export async function importRegistry(db) {
  const raw = (
    await readFile(new URL("../data/sources.csv", import.meta.url), "utf8")
  ).trimEnd();
  const rows = [];
  let row = [],
    field = "",
    q = false;
  for (let i = 0; i < raw.length; i++) {
    let c = raw[i];
    if (c === '"') {
      if (q && raw[i + 1] === '"') {
        field += '"';
        i++;
      } else q = !q;
    } else if (c === "," && !q) {
      row.push(field);
      field = "";
    } else if (c === "\n" && !q) {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (q) throw Error("Malformed registry CSV");
  row.push(field);
  rows.push(row);
  const cols = rows.shift();
  if (
    rows.some((r) => r.length !== cols.length) ||
    new Set(rows.map((r) => r[0])).size !== rows.length
  )
    throw Error("Invalid registry rows");
  await db.transaction(async (tx) => {
    for (const raw of rows) {
      const x = Object.fromEntries(cols.map((c, i) => [c, raw[i]]));
      await tx.query(
        "insert into gate.sources values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict(id) do nothing",
        [
          x.source_id,
          x.name,
          x.url,
          x.category,
          x.phase,
          x.intended_use,
          x.known_constraint,
          x,
        ],
      );
      await tx.query(
        "insert into gate.source_permissions(source_id,status) values ($1,$2) on conflict(source_id) do nothing",
        [
          x.source_id,
          x.rights_status.startsWith("n/a") ? "not_applicable" : "unverified",
        ],
      );
    }
  });
}
