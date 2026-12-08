// Builds public/concept-index.json: names only (id, title, subject, aliases).
// Cards and questions are deliberately excluded because the file is public.
//
// Usage: npm run concepts:index

import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inputPath = path.join(root, 'data/content/normalized/concepts.json');
const outputPath = path.join(root, 'public/concept-index.json');
const MAX_BYTES = 300 * 1024;

function byTitleThenId(x, y) {
  if (x.t !== y.t) return x.t < y.t ? -1 : 1;
  return x.id < y.id ? -1 : x.id > y.id ? 1 : 0;
}

const concepts = JSON.parse(await readFile(inputPath, 'utf8'));
if (!Array.isArray(concepts)) throw new Error('concepts.json must be an array');

const entries = concepts
  .map((c) => ({id: c.conceptId, t: c.title, s: c.subject, a: c.aliases ?? []}))
  .sort(byTitleThenId);

const json = JSON.stringify({v: 1, concepts: entries});
const bytes = Buffer.byteLength(json, 'utf8');

await writeFile(outputPath, json);
console.log(`concepts: ${entries.length}`);
console.log(`bytes: ${bytes} (budget ${MAX_BYTES})`);
console.log(`wrote ${path.relative(root, outputPath)}`);
if (bytes >= MAX_BYTES) {
  // The specified shape (id, t, s, a) does not fit the budget with the current bank.
  // Aliases are most of the size; decide whether to trim the shape or raise the budget.
  console.warn(`WARNING: concept index exceeds the ${MAX_BYTES} byte budget by ${bytes - MAX_BYTES} bytes`);
}
