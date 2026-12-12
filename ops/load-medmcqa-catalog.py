#!/usr/bin/env python3
"""Load a complete, previously compared MedMCQA snapshot with PostgreSQL COPY."""

import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from uuid import UUID

ROOT = Path(__file__).resolve().parent.parent
HASH = re.compile(r"[0-9a-f]{64}")
SINGLE_PROMPT = re.compile(r"\b(?:single best answer|choose (?:one|a single) (?:answer|option)|select (?:one|a single) (?:answer|option))\b", re.I)
COMBINATION = re.compile(r"\s*\(?[A-D1-4IV]+\)?(?:\s*(?:,|\band\b|\+|&)\s*\(?[A-D1-4IV]+\)?)+(?:\s+only)?\s*\Z", re.I)
STATEMENTS = re.compile(r"(?:^|\n|\s)(?:\(?1[.)]|\(?I[.)])\s+\S", re.I)


def read_json(path):
    return json.loads(path.read_bytes())


def jsonl(path):
    with path.open("rb") as handle:
        for number, line in enumerate(handle, 1):
            if line.strip():
                yield number, line, json.loads(line)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def source_answer(raw, base):
    cop = raw.get("cop")
    if base is None or type(cop) is not int or not 0 <= cop - base < 4:
        return None
    options = [raw.get("op" + c) for c in "abcd"]
    if not all(isinstance(t, str) and t.strip() for t in options):
        return None
    if len({" ".join(t.split()).casefold() for t in options}) != 4:
        return None
    kind = raw.get("choice_type")
    stem = raw.get("question") or ""
    if kind in ("single", "single-choice"):
        return cop - base
    if kind in ("multi", "multiple", "multi-choice") and (
        SINGLE_PROMPT.search(stem)
        or (STATEMENTS.search(stem) and all(COMBINATION.fullmatch(t) for t in options))
    ):
        return cop - base
    return None


def label(value, fallback=None):
    return " ".join(value.split())[:100] or fallback if isinstance(value, str) else fallback


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def sha256_file(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def prepare(manifest_path, comparison, stream):
    manifest = read_json(manifest_path)
    snapshot = read_json(comparison / "snapshot.json")
    require(manifest.get("dataset") == "MedMCQA" and manifest.get("scope") == "complete"
            and manifest.get("format") == "medmcqa-jsonl", "expected a complete MedMCQA JSONL manifest")
    require(snapshot.get("scope") == "full_declared_comparison" and snapshot.get("medmcqa", {}).get("manifestSha256")
            == hashlib.sha256(manifest_path.read_bytes()).hexdigest(), "comparison does not match the source manifest")
    splits = manifest["splits"]
    require(len(splits) == 3 and {s["name"] for s in splits} == {"train", "dev", "test"}, "expected all three splits")
    require({s["name"]: s["keyBase"] for s in splits} == {"train": 1, "dev": 1, "test": None},
            "unexpected key conventions for the original MedMCQA archive")
    expected = sum(s["rows"] for s in splits)
    require(expected == 193155, "unexpected original MedMCQA row count")

    # Trace the authored Recall IDs, including the already imported MCQA01 rows.
    recall_ids, existing = set(), {}
    for file in sorted((ROOT / "data/content/normalized/questions").glob("*.jsonl")):
        for _, _, row in jsonl(file):
            recall_ids.add(row["id"])
            provenance = row.get("provenance") or {}
            if provenance.get("source") == "MedMCQA":
                source_id = provenance.get("sourceId")
                require(source_id not in existing, "duplicate Recall identity for a source record")
                existing[source_id] = (row["id"], provenance.get("sourceRowSha256"), row["conceptId"])
    require(len(existing) >= 212, "the existing 212 Recall links are required")
    concepts = {row["conceptId"] for row in read_json(ROOT / "data/content/normalized/concepts.json")}

    med, recall = {}, {}
    for _, _, row in jsonl(comparison / "ledger.jsonl"):
        if row["bank"] == "medmcqa":
            require(row["ref"] not in med, "duplicate comparison row")
            med[row["ref"]] = row
        else:
            recall[row["ref"]] = row["sourceId"]
    require(len(med) == expected, "comparison must cover every source record")
    canonical, recall_link = {}, {}
    for _, _, group in jsonl(comparison / "exact-families.jsonl"):
        if group["kind"] != "equivalent":
            continue
        # Neither withheld keys nor ambiguous answer formats participate in exact practice aliases.
        members = sorted(m for m in group["members"] if m in med and not med[m]["blockers"]
                         and med[m]["mode"] == "single")
        if not members:
            continue
        known = group["representative"]
        anchor = known if known in members else members[0]
        target = recall.get(known)
        require(target is None or target in recall_ids, "exact family names a missing Recall record")
        for member in members:
            canonical[member] = anchor
            if target:
                recall_link[member] = target

    # A direct strong match can space similar variants in routine practice. Never form
    # transitive clusters, alias their wording, or infer a key from a neighboring question.
    peers = {}
    for _, _, pair in jsonl(comparison / "candidate-pairs.jsonl"):
        left, right = pair["left"], pair["right"]
        if (left not in med or right not in med or pair["stemJaccard"] < .60
                or pair["optionJaccard"] < .45 or pair["sameKeyedText"] is not True
                or not pair["sameMode"] or pair["identicalPromptKeyConflict"]):
            continue
        if med[left]["subject"] != med[right]["subject"] or med[left]["blockers"] or med[right]["blockers"]:
            continue
        a, b = canonical.get(left, left), canonical.get(right, right)
        if a != b and a not in peers and b not in peers:
            peers[a] = peers[b] = a

    files_used = ("ledger.jsonl", "exact-families.jsonl", "candidate-pairs.jsonl")
    method = {
        "source": snapshot["medmcqa"]["revision"],
        "sourceManifest": snapshot["medmcqa"]["manifestSha256"],
        "comparison": snapshot["runId"],
        "existing": existing,
        "tool": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "evidence": [sha256_file(comparison / name) for name in files_used],
    }
    revision = digest(method)
    writer = csv.writer(stream, lineterminator="\n", quoting=csv.QUOTE_ALL)
    subjects, grades, loaded_ids = Counter(), Counter(), set()
    source_count = 0
    for split in sorted(splits, key=lambda s: ("train", "dev", "test").index(s["name"])):
        name = split["name"]
        file = (manifest_path.parent / split["file"]).resolve()
        require(file.is_relative_to(manifest_path.parent.resolve()), "a split escapes its source directory")
        # File and row digests are checked before the spool is handed to psql.
        with file.open("rb") as data:
            require(hashlib.file_digest(data, "sha256").hexdigest() == split["sha256"], "source split digest changed")
        count = 0
        for number, line, raw in jsonl(file):
            ref = f"medmcqa:{name}:{number}"
            row = med[ref]
            source_id = raw["id"]
            require(str(UUID(source_id)) == source_id and source_id not in loaded_ids, "invalid or repeated source UUID")
            hashed = hashlib.sha256(line).hexdigest()
            require(row["sourceHash"] == hashed and row["sourceId"] == source_id, "comparison source row mismatch")
            loaded_ids.add(source_id)
            anchor = canonical.get(ref, ref)
            group = peers.get(anchor, anchor)
            linked = existing.get(source_id)
            if linked:
                require(linked[1] == hashed, "existing Recall ID points to a different source revision")
            concept = linked[2] if linked else row["conceptId"]
            require(concept is None or concept in concepts, "missing mapped Recall concept")
            subject = label(row["subject"], label(raw.get("subject_name"), "General"))
            if subject.casefold() == "unknown":
                subject = "General"
            topic = label(raw.get("topic_name"))
            if topic and topic.casefold() == "unknown":
                topic = None
            answer = source_answer(raw, split["keyBase"])
            count += 1
            source_count += 1
            subjects[subject] += 1
            grades["source_keyed" if answer is not None else "unscored"] += 1
            if answer is not None and raw.get("choice_type") == "multi":
                grades["source_keyed_multi"] += 1
            writer.writerow((revision, source_id, source_count, name, number, hashed,
                             json.dumps(raw, ensure_ascii=False, separators=(",", ":")), subject,
                             topic or "", concept or "", med[anchor]["sourceId"], med[group]["sourceId"],
                             linked[0] if linked else recall_link.get(ref, ""), "" if answer is None else answer))
        require(count == split["rows"], "split row count changed")
    require(source_count == expected and set(existing) <= loaded_ids, "catalog count or prior identity mismatch")
    return revision, snapshot["medmcqa"]["revision"], subjects, grades, len(canonical), len(peers), len(existing)


def load(psql, revision, source_revision, subjects, stream, expected_active):
    # All values from data travel through CSV COPY. SQL identifiers and code remain static.
    start = r'''
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('recall.source_bank'));
SELECT coalesce((SELECT revision FROM source_bank.active),'') AS old_revision \gset
CREATE TEMP TABLE incoming (
 revision text, id uuid, ordinal int, split text, source_line int, source_hash text, raw jsonb,
 subject text, topic text, concept_id text, canonical uuid, practice_group uuid, recall_id text, answer smallint
) ON COMMIT DROP;
COPY incoming FROM STDIN WITH (FORMAT csv, FORCE_NULL(topic,concept_id,recall_id,answer));
'''
    finish = r'''\.
INSERT INTO source_bank.snapshots(revision,source_revision,row_count,subjects)
 SELECT :'revision', :'source_revision', count(*), :'subjects'::jsonb FROM incoming ON CONFLICT DO NOTHING;
WITH inserted AS (
 INSERT INTO source_bank.entries(revision,id,ordinal,split,source_line,source_hash,raw,subject,topic,concept_id,
                                 canonical,practice_group,recall_id,answer)
 SELECT * FROM incoming ON CONFLICT (revision,id) DO NOTHING RETURNING 1
)
SELECT count(*) AS inserted FROM inserted;
DO $$
BEGIN
 IF EXISTS (
  SELECT 1 FROM incoming i LEFT JOIN source_bank.entries e USING (revision,id)
   WHERE e.id IS NULL OR (e.ordinal,e.split,e.source_line,e.source_hash,e.subject,e.topic,e.concept_id,
                          e.canonical,e.practice_group,e.recall_id,e.answer)
     IS DISTINCT FROM (i.ordinal,i.split,i.source_line,i.source_hash,i.subject,i.topic,i.concept_id,
                       i.canonical,i.practice_group,i.recall_id,i.answer)
 ) THEN RAISE EXCEPTION 'source catalog replay differs from the stored revision'; END IF;
END $$;
SELECT source_bank.activate(:'revision',
 CASE WHEN :'old_revision'=:'revision' THEN :'revision' ELSE nullif(:'expected_active','') END);
COMMIT;
'''
    command = [psql, "-X", "-w", "-q", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=terse",
               "-v", f"expected_active={expected_active or ''}", "-v", f"revision={revision}",
               "-v", f"source_revision={source_revision}", "-v",
               "subjects=" + json.dumps([{"name": k, "count": v} for k, v in sorted(subjects.items())])]
    # Replays stage the same data. They insert zero records and activate the same revision.
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8") as sql:
        sql.write(start)
        stream.seek(0)
        shutil.copyfileobj(stream, sql)
        sql.write(finish)
        sql.seek(0)
        subprocess.run(command, stdin=sql, check=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--manifest", type=Path, required=True)
    p.add_argument("--comparison", type=Path, required=True)
    p.add_argument("--psql", default="psql", help="Uses standard PG* connection environment variables")
    p.add_argument("--expected-active", help="Active SHA-256 that this load may replace")
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args()
    if args.expected_active is not None and not HASH.fullmatch(args.expected_active):
        p.error("--expected-active must be a SHA-256")
    os.umask(0o077)
    try:
        with tempfile.TemporaryFile(mode="w+", encoding="utf-8", newline="") as stream:
            revision, source, subjects, grades, aliases, peers, existing = prepare(args.manifest, args.comparison, stream)
            print(json.dumps({"revision": revision, "rows": sum(subjects.values()), "subjects": len(subjects),
                              **grades, "alias_members": aliases, "spaced_variants": peers,
                              "existing_recall_ids": existing, "llm_calls": 0}), flush=True)
            if not args.dry_run:
                load(args.psql, revision, source, subjects, stream, args.expected_active)
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        p.exit(1, f"Catalog load failed: {type(error).__name__}\n")


if __name__ == "__main__":
    main()
