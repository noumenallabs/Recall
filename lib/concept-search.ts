// Client-safe concept search over the public concept name index.
// Pure functions only: no React, no Node APIs, no I/O.

export type ConceptEntry = {id: string; t: string; s: string; a: string[]};

type Prepared = {
  fields: string[]; // normalised title, then normalised aliases
  words: string[][]; // words of each field, same order as fields
  all: string; // all fields joined, for a fast substring pre-check
};

export type EmbeddedConceptPhrases = {
  entry: ConceptEntry;
  title: string | null; // space-padded normalised title (length >= 4), or null
  aliases: string[]; // space-padded normalised aliases (length >= 4)
};

// Per-index precomputation, built once and reused for every keystroke.
type Corpus = {
  prepared: Prepared[];
  byLength: Map<number, Candidate[]>; // unique words grouped by length (typo candidates)
  embedded?: EmbeddedConceptPhrases[];
};

const SCORE_EXACT = 100;
const SCORE_STARTS = 80;
const SCORE_WORD_STARTS = 60;
const SCORE_SUBSTRING = 40;
const SCORE_TYPO = 25;

type Candidate = {w: string; mask: number; entries: number[]}; // mask: letter presence bits of w

const corpora = new WeakMap<ConceptEntry[], Corpus>();

// Letter presence bits. Distinct characters may share a bit; that only weakens
// the pre-filter, it never rejects a valid match.
function letterMask(s: string): number {
  let mask = 0;
  for (let i = 0; i < s.length; i++) mask |= 1 << (s.charCodeAt(i) & 31);
  return mask;
}

function bitCount(v: number): number {
  let x = v - ((v >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

function mapScript(ch: string): string {
  if (ch === '⁺') return '+';
  if (ch === '⁻') return '-';
  return String.fromCharCode(ch.charCodeAt(0) - 0x2080 + 0x30); // subscript digit
}

export function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/[⁺⁻₀-₉]/gu, mapScript)
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function prepare(entry: ConceptEntry): Prepared {
  const fields: string[] = [normalise(entry.t)];
  for (const alias of entry.a) {
    const n = normalise(alias);
    if (n) fields.push(n);
  }
  const words = fields.map((f) => (f ? f.split(' ') : []));
  return {fields, words, all: fields.join(' | ')};
}

function corpusFor(index: ConceptEntry[]): Corpus {
  const cached = corpora.get(index);
  if (cached) return cached;

  const prepared = index.map(prepare);
  const wordEntries = new Map<string, number[]>();
  prepared.forEach((p, i) => {
    for (const words of p.words) {
      for (const w of words) {
        if (!w) continue;
        const list = wordEntries.get(w);
        if (!list) wordEntries.set(w, [i]);
        else if (list[list.length - 1] !== i) list.push(i);
      }
    }
  });
  const byLength = new Map<number, Candidate[]>();
  for (const [w, entries] of wordEntries) {
    const cand: Candidate = {w, mask: letterMask(w), entries};
    const list = byLength.get(w.length);
    if (list) list.push(cand);
    else byLength.set(w.length, [cand]);
  }

  const corpus: Corpus = {prepared, byLength};
  corpora.set(index, corpus);
  return corpus;
}

export function getEmbeddedConceptPhrases(index: ConceptEntry[]): readonly EmbeddedConceptPhrases[] {
  if (index.length === 0) return [];
  const corpus = corpusFor(index);
  if (corpus.embedded) return corpus.embedded;

  const embedded: EmbeddedConceptPhrases[] = [];
  for (let i = 0; i < corpus.prepared.length; i++) {
    const fields = corpus.prepared[i].fields;
    const titleNorm = fields[0];
    const title = titleNorm && titleNorm.length >= 4 ? ` ${titleNorm} ` : null;
    const aliases: string[] = [];
    for (let f = 1; f < fields.length; f++) {
      const aliasNorm = fields[f];
      if (aliasNorm.length >= 4) aliases.push(` ${aliasNorm} `);
    }
    if (title !== null || aliases.length > 0) {
      embedded.push({entry: index[i], title, aliases});
    }
  }

  corpus.embedded = embedded;
  return embedded;
}

// Linear-time check that a and b are at most one edit apart (substitution,
// insertion, deletion or adjacent transposition).
function withinOneEdit(a: string, b: string): boolean {
  const n = a.length;
  const m = b.length;
  if (n === m) {
    let i = 0;
    while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
    if (i === n) return true;
    let j = i + 1;
    while (j < n && a.charCodeAt(j) === b.charCodeAt(j)) j++;
    if (j === n) return true; // substitution at i
    return (
      i + 1 < n &&
      a.charCodeAt(i) === b.charCodeAt(i + 1) &&
      a.charCodeAt(i + 1) === b.charCodeAt(i) &&
      a.slice(i + 2) === b.slice(i + 2)
    ); // adjacent transposition at i
  }
  if (n - m !== 1 && m - n !== 1) return false;
  const s = n > m ? a : b;
  const t = n > m ? b : a;
  let i = 0;
  while (i < t.length && s.charCodeAt(i) === t.charCodeAt(i)) i++;
  return s.slice(i + 1) === t.slice(i);
}

// Reusable DP rows for the bounded distance check; words are short, so this
// avoids allocating per comparison.
const MAX_ROW = 64;
const rowA = new Int32Array(MAX_ROW + 1);
const rowB = new Int32Array(MAX_ROW + 1);
const rowC = new Int32Array(MAX_ROW + 1);

// Optimal string alignment distance (Damerau-Levenshtein with adjacent
// transpositions), returning whether it is at most k.
function withinDistance(a: string, b: string, k: number): boolean {
  if (k === 1) return withinOneEdit(a, b);
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > k) return false;
  if (m > MAX_ROW) return false; // not a realistic medical term; treat as no match
  let prev2 = rowA;
  let prev = rowB;
  let cur = rowC;
  for (let j = 0; j <= m; j++) {
    prev[j] = j;
    prev2[j] = 0;
  }
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= m; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > k) return false;
    const recycled = prev2;
    prev2 = prev;
    prev = cur;
    cur = recycled;
  }
  return prev[m] <= k;
}

// Score of one query word against one field (title or alias).
function scoreField(token: string, field: string, words: string[]): number {
  if (field === token) return SCORE_EXACT;
  if (field.startsWith(token)) return SCORE_STARTS;
  for (const w of words) {
    if (w.startsWith(token)) return SCORE_WORD_STARTS;
  }
  if (field.includes(token)) return SCORE_SUBSTRING;
  return 0;
}

// Fills out[i] with the best score of this query word against entry i.
// When active is provided (subsequent tokens in multi-word queries), only entries
// in active (where activeScores[i] > 0) are scored.
function scoreToken(
  token: string,
  corpus: Corpus,
  out: Uint8Array,
  active: number[] | null,
  activeScores: Uint8Array | null,
): void {
  const {prepared, byLength} = corpus;
  let unmatched = 0;

  if (active === null) {
    for (let i = 0; i < prepared.length; i++) {
      const p = prepared[i];
      // Most entries do not contain the token at all; skip the per-field work for them.
      if (!p.all.includes(token)) continue;
      let best = 0;
      for (let f = 0; f < p.fields.length; f++) {
        const s = scoreField(token, p.fields[f], p.words[f]);
        if (s > best) best = s;
        if (best === SCORE_EXACT) break;
      }
      out[i] = best;
    }
  } else {
    for (let idx = 0; idx < active.length; idx++) {
      const i = active[idx];
      const p = prepared[i];
      if (!p.all.includes(token)) {
        out[i] = 0;
        unmatched++;
        continue;
      }
      let best = 0;
      for (let f = 0; f < p.fields.length; f++) {
        const s = scoreField(token, p.fields[f], p.words[f]);
        if (s > best) best = s;
        if (best === SCORE_EXACT) break;
      }
      out[i] = best;
      if (best === 0) unmatched++;
    }
    if (unmatched === 0) return;
  }

  // Typo tolerance: scored only for entries that matched nothing else, since its score is lowest.
  if (token.length < 4) return;
  const k = token.length >= 7 ? 2 : 1;
  const tokenMask = letterMask(token);
  const minLen = Math.max(1, token.length - k);
  const maxLen = token.length + k;
  for (let len = minLen; len <= maxLen; len++) {
    const cands = byLength.get(len);
    if (!cands) continue;
    for (const c of cands) {
      // Each edit changes at most one letter type in either direction, so more than
      // k letter types missing from either the candidate or the token rules out a match.
      if (bitCount(tokenMask & ~c.mask) > k || bitCount(c.mask & ~tokenMask) > k) continue;
      if (activeScores !== null) {
        let hasActiveUnmatched = false;
        for (let j = 0; j < c.entries.length; j++) {
          const i = c.entries[j];
          if (activeScores[i] > 0 && out[i] === 0) {
            hasActiveUnmatched = true;
            break;
          }
        }
        if (!hasActiveUnmatched) continue;
      }
      if (!withinDistance(token, c.w, k)) continue;
      if (activeScores === null) {
        for (const i of c.entries) {
          if (out[i] === 0) out[i] = SCORE_TYPO;
        }
      } else {
        for (const i of c.entries) {
          if (activeScores[i] > 0 && out[i] === 0) {
            out[i] = SCORE_TYPO;
            unmatched--;
          }
        }
        if (unmatched === 0) return;
      }
    }
  }
}

// Whole-phrase boost for multi-word queries: an exact or prefix match on a field.
function phraseScore(phrase: string, p: Prepared): number {
  let best = 0;
  for (const field of p.fields) {
    if (field === phrase) return SCORE_EXACT;
    if (field.startsWith(phrase)) best = Math.max(best, SCORE_STARTS);
  }
  return best;
}

export type ScoredConceptMatch = {entry: ConceptEntry; score: number};

export function searchConceptsWithScores(index: ConceptEntry[], query: string, limit = 8): ScoredConceptMatch[] {
  const phrase = normalise(query);
  if (phrase.length < 2 || limit <= 0) return [];
  const tokens = phrase.split(' ');
  const corpus = corpusFor(index);
  const n = corpus.prepared.length;

  // Every query word must match: the entry's score is the minimum over words.
  const score = new Uint8Array(n);
  scoreToken(tokens[0], corpus, score, null, null);

  let active: number[] = [];
  for (let i = 0; i < n; i++) {
    if (score[i] > 0) active.push(i);
  }
  if (active.length === 0) return [];

  if (tokens.length > 1) {
    const tokenScores = new Uint8Array(n);
    for (let t = 1; t < tokens.length; t++) {
      scoreToken(tokens[t], corpus, tokenScores, active, score);
      const nextActive: number[] = [];
      for (let idx = 0; idx < active.length; idx++) {
        const i = active[idx];
        const ts = tokenScores[i];
        if (ts === 0) {
          score[i] = 0;
        } else {
          if (ts < score[i]) score[i] = ts;
          nextActive.push(i);
        }
      }
      active = nextActive;
      if (active.length === 0) return [];
    }
  }

  const matches: ScoredConceptMatch[] = [];
  for (let idx = 0; idx < active.length; idx++) {
    const i = active[idx];
    let s = score[i];
    if (tokens.length > 1) {
      const boost = phraseScore(phrase, corpus.prepared[i]);
      if (boost > s) s = boost;
    }
    matches.push({entry: index[i], score: s});
  }

  matches.sort((x, y) => {
    if (x.score !== y.score) return y.score - x.score;
    if (x.entry.t.length !== y.entry.t.length) return x.entry.t.length - y.entry.t.length;
    if (x.entry.t !== y.entry.t) return x.entry.t < y.entry.t ? -1 : 1;
    return x.entry.id < y.entry.id ? -1 : x.entry.id > y.entry.id ? 1 : 0;
  });
  return matches.slice(0, limit);
}

export function searchConcepts(index: ConceptEntry[], query: string, limit = 8): ConceptEntry[] {
  return searchConceptsWithScores(index, query, limit).map((m) => m.entry);
}
