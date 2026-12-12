"""Local lexical comparison. Scores suggest pairs for review; exact rules decide aliases."""

import hashlib
import json
import re
import sqlite3
import unicodedata
from collections import Counter, defaultdict, deque
from concurrent.futures import ProcessPoolExecutor
from contextlib import closing
from dataclasses import dataclass, field
from itertools import combinations
import multiprocessing

PREFIX_THRESHOLD = (3, 5)
FTS_NEIGHBORS_PER_BANK = 20
WORD = re.compile(r"[^\W_]+", re.UNICODE)
POSITIONAL = re.compile(
    r"\b(?:above|below|former|latter|first|last|preceding)\b|"
    r"\b(?:options?|choices?|answers?|statements?)\s*[:(]?\s*[a-h1-9]\b|"
    r"\b[a-h1-9]\s*(?:and|or|[,/&+])\s*[a-h1-9]\b|"
    r"\([a-h1-9]\)",
    re.IGNORECASE,
)
# An unfamiliar reference to option position is a reason to inspect, not a reason to reorder.
HOLD_FLAGS = {
    "held_clinical", "held_editorial", "duplicate", "key_doubtful",
    "multi_key", "image_ref", "chatgpt_clinical_gate",
}


def canonical_text(text):
    # Preserve row boundaries in tables and numbered statements.
    return "\n".join(" ".join(line.split()) for line in unicodedata.normalize("NFC", text).strip().splitlines())


def fingerprint(value):
    data = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(data).hexdigest()


def words(text):
    return tuple(WORD.findall(unicodedata.normalize("NFC", text).casefold()))


def shingles(tokens):
    if len(tokens) < 3:
        return frozenset({tokens}) if tokens else frozenset()
    return frozenset(zip(tokens, tokens[1:], tokens[2:]))


def jaccard(left, right):
    common = len(left & right)
    return common / (len(left) + len(right) - common) if common else 0.0


@dataclass
class Question:
    bank: str
    split: str
    line: int
    source_id: str | None
    source_hash: str
    subject: str | None = None
    concept: str | None = None
    mapping: str | None = None
    objective: str | None = None
    stem: str = ""
    options: tuple = ()
    mode: str | None = None
    key: tuple | None = None
    blockers: set = field(default_factory=set)
    released: bool = False
    search_limited: bool = False
    related: set = field(default_factory=set)
    stem_grams: frozenset = field(init=False)
    option_words: frozenset = field(init=False)
    option_set: tuple = field(init=False)
    positional: bool = field(init=False)

    def __post_init__(self):
        self.stem_grams = shingles(words(self.stem))
        self.option_words = frozenset(words(" ".join(self.options)))
        self.option_set = tuple(sorted(self.options))
        self.positional = any(POSITIONAL.search(text) for text in (self.stem, *self.options))

    @property
    def ref(self):
        return f"{self.bank}:{self.split}:{self.line}"

    @property
    def choice_text(self):
        if self.key is None:
            return None
        return tuple(sorted(self.options[i] for i in self.key))

    @property
    def repeated_options(self):
        return len({canonical_text(text).casefold() for text in self.options}) != len(self.options)


def preference(row):
    return (
        not row.released,
        bool(row.blockers),
        row.bank != "recall",
        row.split,
        row.source_id or "",
        row.line,
    )


def exact_groups(rows):
    """A family shares content; a winner additionally needs an unambiguous agreeing key."""
    groups = defaultdict(list)
    family_ids = {}
    winners = {}
    families = []
    for i, row in enumerate(rows):
        if (not row.stem or len(row.options) < 2 or row.mode is None
                or "" in row.options or row.repeated_options):
            continue
        ordered = row.positional
        content = (row.stem, row.mode, ordered, row.options if ordered else row.option_set)
        digest = fingerprint(content)
        # The canonical tuple, not just its hash, determines membership.
        groups[(digest, content)].append(i)

    for (digest, _), members in groups.items():
        if len(members) < 2:
            continue
        keyed = [i for i in members if rows[i].choice_text is not None]
        keys = {rows[i].choice_text for i in keyed}
        unblocked = [i for i in keyed if not rows[i].blockers]
        has_conflict = len(keys) > 1
        kind = "exact_key_conflict" if has_conflict else "equivalent" if unblocked else "unresolved_exact"
        winner = min(unblocked, key=lambda i: preference(rows[i])) if kind == "equivalent" else None
        banks = Counter(rows[i].bank for i in members)
        keyed_banks = {rows[i].bank for i in keyed}
        for i in members:
            family_ids[i] = digest
            if has_conflict:
                rows[i].related.add("exact_key_conflict")
            elif rows[i].key is None or winner is None:
                rows[i].related.add("unresolved_exact")
            else:
                winners[i] = winner
                if len(keyed_banks) > 1:
                    rows[i].related.add("exact_cross_bank")
        families.append({
            "family": digest,
            "kind": kind,
            "representative": rows[winner].ref if winner is not None else None,
            "members": [rows[i].ref for i in members],
            "banks": dict(banks),
        })
    return families, family_ids, winners


def prefix_pairs(rows, family_ids=None):
    """Find every stem-shingle pair at Jaccard >= 3/5 outside resolved exact families."""
    family_ids = family_ids or {}
    numerator, denominator = PREFIX_THRESHOLD
    counts = Counter(gram for row in rows for gram in row.stem_grams)
    postings = defaultdict(deque)
    ordered = sorted(range(len(rows)), key=lambda i: (len(rows[i].stem_grams), i))
    for i in ordered:
        grams = rows[i].stem_grams
        size = len(grams)
        if size == 0:
            continue
        required = (numerator * size + denominator - 1) // denominator
        prefix = sorted(grams, key=lambda gram: (counts[gram], gram))[:size - required + 1]
        candidates = set()
        for gram in prefix:
            prior = postings[gram]
            while prior and len(rows[prior[0]].stem_grams) < required:
                prior.popleft()
            candidates.update(prior)
            prior.append(i)
        family = family_ids.get(i)
        for j in sorted(candidates):
            if family is not None and family == family_ids.get(j):
                continue
            other = rows[j].stem_grams
            overlap = len(grams & other)
            union = size + len(other) - overlap
            if denominator * overlap >= numerator * union:
                yield min(i, j), max(i, j), overlap / union


def text_search_index(conn, rows, bank):
    # Names are internal constants, never user input.
    name = "fts_recall" if bank == "recall" else "fts_medmcqa"
    conn.execute(f"CREATE VIRTUAL TABLE {name} USING fts5(stem, options)")
    conn.executemany(
        f"INSERT INTO {name}(rowid, stem, options) VALUES (?, ?, ?)",
        ((i + 1, row.stem, " ".join(row.options)) for i, row in enumerate(rows)
         if row.bank == bank and row.stem),
    )
    return name


def search_row(conn, indexes, frequencies, rows, i):
    row = rows[i]
    if not row.stem:
        return i, False, []
    stem_words = set(words(row.stem))
    # Rare stem words plus option cues keep short stems searchable.
    def rarity(token):
        return frequencies[token], token

    salient = sorted((w for w in stem_words if frequencies[w] > 1 and len(w) > 2), key=rarity)[:6]
    option_cues = sorted(
        (w for w in row.option_words - stem_words if frequencies[w] > 1 and len(w) > 2),
        key=rarity,
    )[:3]
    # A shared token alone is too common to use a bounded retrieval slot.
    terms = salient + option_cues
    query = " OR ".join(f'("{left}" AND "{right}")' for left, right in combinations(terms, 2))
    if not query:
        return i, False, []
    limited, pairs = False, []
    for index in indexes:
        limit = FTS_NEIGHBORS_PER_BANK + 1
        query_rows = conn.execute(
            f"SELECT rowid FROM {index} WHERE {index} MATCH ? AND rowid <> ? "
            "ORDER BY rank, rowid LIMIT ?",
            (query, i + 1, limit),
        ).fetchall()
        limited |= len(query_rows) == limit
        for (rowid,) in query_rows[:FTS_NEIGHBORS_PER_BANK]:
            j = rowid - 1
            other = rows[j]
            stem_score = jaccard(row.stem_grams, other.stem_grams)
            option_score = jaccard(row.option_words, other.option_words)
            if (stem_score >= .30 or (stem_score >= .10 and option_score >= .50)
                    or (row.options and row.option_set == other.option_set)):
                pairs.append((min(i, j), max(i, j), stem_score, option_score))
    return i, limited, pairs


def read_index(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)


_worker_state = None


def init_worker(path, indexes, frequencies, rows):
    global _worker_state
    _worker_state = read_index(path), indexes, frequencies, rows


def worker_row(i):
    return search_row(*_worker_state, i)


def collect_pairs(rows, results):
    for i, limited, pairs in results:
        rows[i].search_limited = limited
        yield from pairs


def fallback_pairs(path, rows, jobs=1):
    """Search a private SQLite index; consume parallel results in original row order."""
    banks = {row.bank for row in rows}
    with closing(sqlite3.connect(path)) as conn:
        indexes = [text_search_index(conn, rows, bank) for bank in sorted(banks)]
        conn.commit()

    frequencies = Counter()
    for row in rows:
        frequencies.update(set(words(row.stem)) | row.option_words)
    if jobs == 1:
        with closing(read_index(path)) as conn:
            results = (search_row(conn, indexes, frequencies, rows, i) for i in range(len(rows)))
            yield from collect_pairs(rows, results)
    else:
        # Fork shares the already parsed questions instead of serializing the entire bank to each worker.
        # Close the writer before forking. Each worker uses its own read-only SQLite connection.
        with ProcessPoolExecutor(
            max_workers=jobs, mp_context=multiprocessing.get_context("fork"),
            initializer=init_worker, initargs=(path, indexes, frequencies, rows),
        ) as pool:
            results = pool.map(worker_row, range(len(rows)), chunksize=128)
            yield from collect_pairs(rows, results)
