"""Local lexical comparison. Scores suggest pairs for review; exact rules decide aliases."""

import hashlib
import heapq
import json
import re
import unicodedata
from collections import Counter, defaultdict, deque
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
import math
import multiprocessing

PREFIX_THRESHOLD = (3, 5)
LEXICAL_NEIGHBORS_PER_BANK = 20
MAX_TERM_FREQUENCY_PERCENT = 2
TERM_FREQUENCY_FLOOR = 100
WORD = re.compile(r"[^\W_]+", re.UNICODE)
POSITIONAL = re.compile(
    r"\b(?:above|below|former|latter|first|second|third|fourth|last|preceding|respectively)\b|"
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
    topic: str | None = None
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
        order_changed = len({rows[i].options for i in members}) > 1
        kind = ("exact_key_conflict" if has_conflict else "option_order_changed" if order_changed
                else "equivalent" if unblocked else "unresolved_exact")
        winner = min(unblocked, key=lambda i: preference(rows[i])) if kind == "equivalent" else None
        banks = Counter(rows[i].bank for i in members)
        keyed_banks = {rows[i].bank for i in unblocked}
        for i in members:
            family_ids[i] = digest
            if has_conflict:
                rows[i].related.add("exact_key_conflict")
            elif order_changed:
                rows[i].related.add("option_order_changed")
            elif rows[i].key is None or rows[i].blockers or winner is None:
                rows[i].related.add("unresolved_exact")
            else:
                winners[i] = winner
                if len(keyed_banks) > 1:
                    rows[i].related.add("exact_cross_bank")
                elif rows[i].bank == "medmcqa" and "recall" in banks:
                    rows[i].related.add("unresolved_recall_overlap")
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


def build_term_index(rows):
    postings = defaultdict(set)
    for i, row in enumerate(rows):
        for token in set(words(row.stem)) | row.option_words:
            if len(token) > 2:
                postings[token].add(i)
    maximum = max(TERM_FREQUENCY_FLOOR, len(rows) * MAX_TERM_FREQUENCY_PERCENT // 100)
    weights = {
        token: math.log1p((len(rows) - len(documents) + .5) / (len(documents) + .5))
        for token, documents in postings.items() if 1 < len(documents) <= maximum
    }
    return postings, weights


def search_row(postings, weights, rows, i):
    row = rows[i]
    if not row.stem:
        return i, False, []
    stem_words = set(words(row.stem))

    def choose(tokens, limit):
        return heapq.nsmallest(limit, (w for w in tokens if w in weights),
                               key=lambda w: (-weights[w], w))

    # Rare stem words plus option cues keep short stems searchable.
    terms = choose(stem_words, 6) + choose(row.option_words - stem_words, 3)
    if len(terms) < 2:
        return i, True, []

    # Requiring two terms curbs generic one-word matches without repeating a query for each term pair.
    matched, seen = set(), set()
    for token in terms:
        documents = postings[token]
        matched.update(seen.intersection(documents))
        seen.update(documents)
    matched.discard(i)
    scores = dict.fromkeys(matched, 0.0)
    for token in terms:
        for j in matched.intersection(postings[token]):
            scores[j] += weights[token]

    by_bank = defaultdict(list)
    for j in scores:
        by_bank[rows[j].bank].append(j)
    limited, pairs = False, []
    for _, candidates in sorted(by_bank.items()):
        limited |= len(candidates) > LEXICAL_NEIGHBORS_PER_BANK
        closest = heapq.nsmallest(LEXICAL_NEIGHBORS_PER_BANK, candidates, key=lambda j: (-scores[j], j))
        for j in closest:
            other = rows[j]
            stem_score = jaccard(row.stem_grams, other.stem_grams)
            option_score = jaccard(row.option_words, other.option_words)
            if (stem_score >= .30 or (stem_score >= .10 and option_score >= .50)
                    or (row.options and row.option_set == other.option_set)):
                pairs.append((min(i, j), max(i, j), stem_score, option_score))
    return i, limited, pairs


_worker_state = None


def init_worker(postings, weights, rows):
    global _worker_state
    _worker_state = postings, weights, rows


def worker_row(i):
    return search_row(*_worker_state, i)


def collect_pairs(rows, results):
    for i, limited, pairs in results:
        rows[i].search_limited = limited
        yield from pairs


def fallback_pairs(rows, jobs=1):
    """Search a shared term index and consume parallel results in original row order."""
    postings, weights = build_term_index(rows)
    if jobs == 1:
        results = (search_row(postings, weights, rows, i) for i in range(len(rows)))
        yield from collect_pairs(rows, results)
    else:
        # Fork shares the parsed questions and index instead of serializing the bank per worker.
        with ProcessPoolExecutor(
            max_workers=jobs, mp_context=multiprocessing.get_context("fork"),
            initializer=init_worker, initargs=(postings, weights, rows),
        ) as pool:
            results = pool.map(worker_row, range(len(rows)), chunksize=128)
            yield from collect_pairs(rows, results)
