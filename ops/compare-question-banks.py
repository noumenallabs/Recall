#!/usr/bin/env python3
"""Produce a private, read-only Recall/MedMCQA comparison and review ledger."""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
import multiprocessing
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from uuid import UUID

from source_policy import check_medmcqa_policy

from question_bank_matching import (
    HOLD_FLAGS, LEXICAL_NEIGHBORS_PER_BANK, MAX_TERM_FREQUENCY_PERCENT, PREFIX_THRESHOLD,
    TERM_FREQUENCY_FLOOR, Question, canonical_text,
    exact_groups, fallback_pairs, fingerprint, jaccard, prefix_pairs,
)

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = "recall-bank-comparison/2"
SHA256 = re.compile(r"[0-9a-f]{64}")
SLUG = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}")
MEDIA = re.compile(r"\b(?:shown|image|figure|diagram|radiograph|illustration|picture)\s+(?:above|below|shown|provided|attached)\b|\[image\]", re.I)
SUBJECT_ALIASES = {
    "anesthesia": "Anaesthesia",
    "skin": "Dermatology",
    "social & preventive medicine": "Community Medicine",
    "forensic medicine (fm)": "Forensic Medicine",
    "fm": "Forensic Medicine",
    "gynaecology & obstetrics": "Obstetrics & Gynaecology",
    "o&g": "Obstetrics & Gynaecology",
    "obstetrics and gynecology (o&g)": "Obstetrics & Gynaecology",
    "obstetrics and gynecology": "Obstetrics & Gynaecology",
    "obstetrics & gynecology": "Obstetrics & Gynaecology",
    "orthopedics": "Orthopaedics",
    "preventive & social medicine (psm)": "Community Medicine",
    "preventive and social medicine": "Community Medicine",
    "psm": "Community Medicine",
}


class InputError(Exception):
    pass


def valid_text(value):
    if not isinstance(value, str):
        return ""
    # An escaped unpaired surrogate cannot be exported as UTF-8.
    try:
        value.encode("utf-8")
    except UnicodeError:
        return ""
    return canonical_text(value)


def object_file(path, name):
    try:
        raw = path.read_bytes()
        obj = json.loads(raw)
    except (OSError, ValueError) as error:
        raise InputError(f"{name} must be a readable JSON file") from error
    return obj, hashlib.sha256(raw).hexdigest()


def private_path(path, label):
    resolved = path.resolve()
    if resolved.is_relative_to(ROOT):
        raise InputError(f"{label} must be outside the Recall checkout")
    return resolved


class Taxonomy:
    def __init__(self, concepts):
        if not isinstance(concepts, list):
            raise InputError("Recall taxonomy must be a list of concepts")
        self.by_id = {}
        self.subjects = {}
        self.aliases = defaultdict(set)
        for entry in concepts:
            if not isinstance(entry, dict):
                raise InputError("Recall taxonomy contains a malformed concept")
            cid = valid_text(entry.get("conceptId"))
            subject = valid_text(entry.get("subject"))
            title = valid_text(entry.get("title"))
            aliases = entry.get("aliases", [])
            if not cid or not subject or not title or cid in self.by_id or not isinstance(aliases, list):
                raise InputError("Recall taxonomy contains an incomplete or duplicate concept")
            self.by_id[cid] = subject
            self.subjects[subject.casefold()] = subject
            for value in (title, *aliases):
                name = valid_text(value).casefold()
                if name:
                    self.aliases[subject, name].add(cid)

    def suggest(self, subject, topic):
        label = valid_text(subject).casefold()
        canonical = self.subjects.get(label) or self.subjects.get(SUBJECT_ALIASES.get(label, "").casefold())
        matching = self.aliases.get((canonical, valid_text(topic).casefold()), set())
        return canonical, next(iter(matching)) if len(matching) == 1 else None


def valid_indices(indices, size, mode):
    if (not isinstance(indices, list) or not indices
            or any(type(i) is not int or not 0 <= i < size for i in indices)
            or len(set(indices)) != len(indices)):
        return None
    if mode == "single" and len(indices) == 1 or mode == "multiple" and 2 <= len(indices) < size:
        return tuple(sorted(indices))
    return None


def recall_fields(row, taxonomy, released):
    provenance = row.get("provenance")
    objective = valid_text(provenance.get("learningObjective")) if isinstance(provenance, dict) else ""
    cid = valid_text(row.get("conceptId"))
    subject = taxonomy.by_id.get(cid)
    raw_options = row.get("options")
    options = tuple(valid_text(option.get("text")) if isinstance(option, dict) else ""
                    for option in raw_options) if isinstance(raw_options, list) else ()
    flags = row.get("flags", [])
    blockers = set(flag for flag in flags if isinstance(flag, str) and flag in HOLD_FLAGS) if isinstance(flags, list) else {"invalid_flags"}
    has_versioned_format = any(k in row for k in ("formatVersion", "selectionKind", "answerIndices"))
    if not has_versioned_format:
        mode = "single"
        key = valid_indices([row.get("answerIndex")], len(options), mode)
    else:
        mode = row.get("selectionKind")
        key = (valid_indices(row.get("answerIndices"), len(options), mode)
               if type(row.get("formatVersion")) is int and row["formatVersion"] == 1
               and "answerIndex" not in row else None)
    if not subject:
        blockers.add("unknown_concept")
    if not isinstance(raw_options, list) or any(
        not isinstance(o, dict) or not valid_text(o.get("rationale")) for o in raw_options
    ):
        blockers.add("missing_option_rationales")
    return {
        "subject": subject, "concept": cid if subject else None,
        "mapping": "recall_concept_id" if subject else None,
        "objective": objective or None,
        "stem": valid_text(row.get("stem")), "options": options, "mode": mode,
        "key": key, "blockers": blockers,
        "released": valid_text(row.get("id")) in released,
    }


def medmcqa_fields(row, taxonomy, key_base):
    subject, concept = taxonomy.suggest(row.get("subject_name"), row.get("topic_name"))
    options = tuple(valid_text(row.get(column)) for column in ("opa", "opb", "opc", "opd"))
    choice = valid_text(row.get("choice_type")).casefold()
    mode = {"single": "single", "single-choice": "single", "multi": "multiple",
            "multiple": "multiple", "multi-choice": "multiple"}.get(choice)
    raw_key = row.get("cop")
    # The supported artifact shape provides one scalar key. It cannot establish an answer set.
    key = valid_indices([raw_key - key_base], len(options), mode) if (
        mode == "single" and key_base is not None and type(raw_key) is int
    ) else None
    blockers = set()
    if mode == "multiple":
        blockers.add("multiple_choice_needs_complete_key")
    if mode is None:
        blockers.add("unknown_choice_type")
    if key_base is None:
        blockers.add("split_has_no_verified_keys")
    return {
        "subject": subject, "concept": concept, "mapping": "subject_and_topic_alias" if concept else None,
        # The topic label says what the source examines; it is kept so gaps can become writing briefs.
        "topic": valid_text(row.get("topic_name"))[:120] or None,
        "stem": valid_text(row.get("question")), "options": options, "mode": mode,
        "key": key, "blockers": blockers,
    }


def rows_file(path, bank, split, taxonomy, released, key_base=None):
    rows, hasher = [], hashlib.sha256()
    with path.open("rb") as handle:
        for number, line in enumerate(handle, 1):
            hasher.update(line)
            if not line.strip():
                continue
            try:
                raw = json.loads(line)
            except (ValueError, RecursionError):
                raw = None
            record = {"bank": bank, "split": split, "line": number,
                      "source_hash": hashlib.sha256(line).hexdigest()}
            if not isinstance(raw, dict):
                rows.append(Question(**record, source_id=None, blockers={"invalid_json_row"}))
                continue
            source_id = raw.get("id")
            record["source_id"] = source_id if isinstance(source_id, str) and ID.fullmatch(source_id) else None
            fields = (recall_fields(raw, taxonomy, released) if bank == "recall"
                      else medmcqa_fields(raw, taxonomy, key_base))
            row = Question(**record, **fields)
            if not row.source_id:
                row.blockers.add("missing_or_invalid_source_id")
            if not row.stem or len(row.options) < 2 or "" in row.options:
                row.blockers.add("incomplete_question")
            if row.repeated_options:
                row.blockers.add("duplicate_options")
            if row.key is None:
                row.blockers.add("missing_or_invalid_key")
            if row.stem and MEDIA.search(row.stem):
                row.blockers.add("media_reference")
            if row.mode not in ("single", "multiple"):
                row.mode = None
            rows.append(row)
    counts = Counter(row.source_id for row in rows if row.source_id is not None)
    for row in rows:
        if counts[row.source_id] > 1:
            row.blockers.add("duplicate_source_id")
    return rows, hasher.hexdigest()


def load_external(manifest_path, approval_path, taxonomy):
    manifest_path = private_path(manifest_path, "MedMCQA manifest")
    manifest, digest = object_file(manifest_path, "MedMCQA manifest")
    if (not isinstance(manifest, dict) or manifest.get("dataset") != "MedMCQA"
            or manifest.get("format") != "medmcqa-jsonl"
            or manifest.get("privateProcessingAuthorized") is not True
            or not valid_text(manifest.get("permissionRef"))
            or not valid_text(manifest.get("revision"))
            or manifest.get("scope") not in ("complete", "subset")):
        raise InputError("MedMCQA manifest must declare a pinned revision, scope, and documented private-processing authorization")
    try:
        permission, _ = check_medmcqa_policy(ROOT, manifest, digest, private_path(approval_path, "Approval"))
    except ValueError as error:
        raise InputError(str(error)) from None
    if permission != manifest["permissionRef"]:
        raise InputError("MedMCQA manifest and scoped approval references differ")
    splits = manifest.get("splits")
    if not isinstance(splits, list) or not splits:
        raise InputError("MedMCQA manifest must name the authorized split files")
    specs = []
    seen_names, seen_files = set(), set()
    for entry in splits:
        if not isinstance(entry, dict):
            raise InputError("MedMCQA split declaration must be an object")
        name, file = entry.get("name"), entry.get("file")
        checksum, count = entry.get("sha256"), entry.get("rows")
        key_base = entry.get("keyBase")
        if (not isinstance(name, str) or not SLUG.fullmatch(name) or name in seen_names
                or not isinstance(file, str) or not file or "\x00" in file or Path(file).is_absolute()
                or not isinstance(checksum, str) or not SHA256.fullmatch(checksum)
                or type(count) is not int or count < 1
                or "keyBase" not in entry or (key_base is not None and (type(key_base) is not int or key_base not in (0, 1)))):
            raise InputError("Each MedMCQA split needs a unique name, relative file, SHA-256, row count and explicit keyBase (0, 1 or null)")
        file_path = private_path(manifest_path.parent / file, "MedMCQA split file")
        if not file_path.is_relative_to(manifest_path.parent) or file_path in seen_files:
            raise InputError("MedMCQA split files must be distinct and contained in the manifest directory")
        seen_files.add(file_path)
        seen_names.add(name)
        specs.append((name, file_path, checksum, count, key_base))
    if manifest["scope"] == "complete" and (len(specs) < 3 or not {"train", "test"} <= seen_names
                                              or not {"dev", "validation"} & seen_names):
        raise InputError("Complete MedMCQA scope must account for train, development/validation and test")
    rows, files = [], []
    for name, file, checksum, count, key_base in sorted(specs):
        if not file.is_file():
            raise InputError(f"Authorized split {name} is unavailable")
        parsed, actual = rows_file(file, "medmcqa", name, taxonomy, set(), key_base)
        if actual != checksum or len(parsed) != count:
            raise InputError(f"Split {name} differs from the declared checksum or row count")
        rows.extend(parsed)
        files.append({"split": name, "sha256": actual, "rows": count, "keyBase": key_base})
    # Reject identity collisions across split boundaries as well as within a file.
    if len({r.source_id for r in rows if r.source_id is not None}) != sum(
        r.source_id is not None for r in rows
    ):
        raise InputError("Duplicate MedMCQA source ID across the supplied splits")
    return rows, {"revision": manifest["revision"], "manifestSha256": digest,
                  "scope": manifest["scope"], "files": files}


def release_baseline(path):
    if path is None:
        return {}, None
    snapshot, _ = object_file(private_path(path, "Release snapshot"), "Release snapshot")
    if not isinstance(snapshot, dict) or not valid_text(snapshot.get("releaseId")) or not isinstance(snapshot.get("items"), list):
        raise InputError("Release snapshot must specify releaseId and items")
    versions, used_versions, used_sources = {}, set(), set()
    for entry in snapshot["items"]:
        if not isinstance(entry, dict):
            raise InputError("Release snapshot contains an invalid item")
        item, version, version_hash = (entry.get(k) for k in ("itemId", "versionId", "sha256"))
        source_id, concept_id = entry.get("sourceId"), entry.get("conceptId")
        if (source_id is not None and (not isinstance(source_id, str) or not ID.fullmatch(source_id)
                                       or source_id in used_sources)
                or concept_id is not None and (not isinstance(concept_id, str) or not ID.fullmatch(concept_id))):
            raise InputError("Release labels must be valid and source IDs must be unique")
        if (not isinstance(item, str) or not ID.fullmatch(item) or item in versions
                or not isinstance(version, str) or not ID.fullmatch(version) or version in used_versions
                or not isinstance(version_hash, str) or not SHA256.fullmatch(version_hash)
                or entry.get("kind") not in ("question", "note")):
            raise InputError("Release snapshot needs unique item and version IDs, exact SHA-256, and question/note kind")
        versions[item] = {k: entry[k] for k in ("itemId", "versionId", "sha256", "kind")}
        versions[item].update(sourceId=source_id, conceptId=concept_id)
        used_versions.add(version)
        if source_id is not None:
            used_sources.add(source_id)
    baseline = {"releaseId": snapshot["releaseId"], "items": [versions[k] for k in sorted(versions)]}
    return {v["sourceId"]: v for v in versions.values() if v["sourceId"] is not None}, baseline


def write_json(path, value):
    with path.open("w", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False, sort_keys=True, indent=2)
        handle.write("\n")


def json_line(handle, value):
    handle.write(json.dumps(value, ensure_ascii=False, sort_keys=True) + "\n")


def write_pairs(handle, candidates, rows, family_ids, seen):
    count = 0
    for i, j, stem, options, lane in candidates:
        if (i, j) in seen or (i in family_ids and family_ids[i] == family_ids.get(j)):
            continue
        seen.add((i, j))
        left, right = rows[i], rows[j]
        relation = "near_cross_bank" if left.bank != right.bank else "near_within_bank"
        left.related.add(relation)
        right.related.add(relation)
        # Same wording with a changed answer or mode should stay conspicuous even when not in an exact family.
        conflict = (left.stem == right.stem and left.option_set == right.option_set
                    and left.key is not None and right.key is not None
                    and (left.mode != right.mode or left.choice_text != right.choice_text))
        if conflict:
            left.related.add("exact_key_conflict")
            right.related.add("exact_key_conflict")
        options = jaccard(left.option_words, right.option_words) if options is None else options
        json_line(handle, {"left": left.ref, "right": right.ref, "lane": lane,
                           "stemJaccard": round(stem, 6), "optionJaccard": round(options, 6),
                           "sameKeyedText": None if left.key is None or right.key is None else left.choice_text == right.choice_text,
                           "sameMode": left.mode == right.mode,
                           "identicalPromptKeyConflict": conflict})
        count += 1
    return count


def disposition(row, alias):
    if row.bank == "recall":
        return "hold_existing_conflict" if "exact_key_conflict" in row.related else "preserve_recall"
    if row.blockers or "exact_key_conflict" in row.related:
        return "hold"
    if alias:
        return "equivalent_copy"
    if row.related:
        return "review_overlap"
    if row.search_limited:
        return "review_search_limit"
    if not row.concept:
        return "review_mapping"
    return "review_coverage"


def emit_review_queue(out, rows, winners, baseline):
    # Only use the live breadth when every released question has a concept label.
    live_questions = [v for v in (baseline or {}).get("items", []) if v["kind"] == "question"]
    if baseline is not None and all(v["conceptId"] for v in live_questions):
        breadth = Counter(v["conceptId"] for v in live_questions)
        basis = "release_snapshot_question_counts"
    else:
        breadth = Counter(row.concept for row in rows if row.bank == "recall" and row.concept and not row.blockers)
        basis = "flag_screened_recall_source_rows"

    ranks = {"review_coverage": 1, "review_overlap": 2, "review_mapping": 3, "review_search_limit": 4}
    queue = []
    for i, row in enumerate(rows):
        decision = disposition(row, i in winners and winners[i] != i)
        if "exact_key_conflict" in row.related and row.key is not None:
            priority = 0
        elif row.bank == "medmcqa" and decision in ranks:
            priority = ranks[decision]
        else:
            continue
        depth = breadth[row.concept] if row.concept else None
        queue.append((priority, depth if depth is not None else float("inf"), row.ref, {
            "ref": row.ref, "decision": decision, "subject": row.subject, "conceptId": row.concept,
            "existingQuestionCount": depth, "coverageBasis": basis,
        }))
    with (out / "review-queue.jsonl").open("w", encoding="utf-8") as handle:
        for _, _, _, entry in sorted(queue):
            json_line(handle, entry)
    return basis, len(queue)


def stable_source_id(row):
    if row.source_id is None:
        return None
    candidate = row.source_id
    if row.bank == "recall":
        if not candidate.startswith("MEDMCQA-"):
            return f"recall:{candidate}"
        candidate = candidate[len("MEDMCQA-"):]
    try:
        return f"medmcqa:{UUID(candidate)}"
    except ValueError:
        return f"{row.bank}:{row.source_id}"


def emit_ledger(out, rows, families, family_ids, winners, release_versions, baseline):
    by_bank = defaultdict(Counter)
    by_subject = defaultdict(lambda: defaultdict(Counter))
    by_concept = defaultdict(lambda: defaultdict(Counter))
    by_split = defaultdict(lambda: defaultdict(Counter))
    with (out / "exact-families.jsonl").open("w", encoding="utf-8") as handle:
        for family in families:
            json_line(handle, family)
    legacy_ids = {stable_source_id(row): row.source_id for row in rows
                  if row.bank == "recall" and row.source_id and row.source_id.startswith("MEDMCQA-")}
    with (out / "ledger.jsonl").open("w", encoding="utf-8") as handle:
        for i, row in enumerate(rows):
            winner = winners.get(i)
            alias = rows[winner].ref if winner is not None and winner != i else None
            decision = disposition(row, alias)
            subject = row.subject or "(unmapped)"
            metrics = [decision, *row.related, *row.blockers]
            if row.search_limited:
                metrics.append("search_limited")
            if row.objective is not None:
                metrics.append("recorded_objective")
            for counter in (by_bank[row.bank], by_subject[subject][row.bank], by_split[row.bank][row.split]):
                counter.update(["rows", *metrics])
            if row.concept:
                by_concept[row.concept][row.bank].update(["rows", *metrics])
            # Release IDs are attached as baseline context. Repo content is not assumed
            # to be byte-equivalent to the deployed version.
            live_version = release_versions.get(row.source_id) if row.released else None
            json_line(handle, {
                "ref": row.ref, "bank": row.bank, "split": row.split, "line": row.line,
                "sourceId": row.source_id, "stableSourceId": stable_source_id(row),
                "legacyRecallId": legacy_ids.get(stable_source_id(row)) if row.bank == "medmcqa" else None,
                "sourceHash": row.source_hash, "subject": row.subject, "topic": row.topic,
                "conceptId": row.concept, "conceptMapping": row.mapping,
                "hasRecordedObjective": row.objective is not None,
                "mode": row.mode, "family": family_ids.get(i), "equivalentTo": alias,
                "signals": sorted(row.related), "blockers": sorted(row.blockers),
                "searchLimited": row.search_limited, "decision": decision, "releaseBaseline": live_version,
            })
    matched = {row.source_id for row in rows if row.released}
    missing = sum(v["kind"] == "question" and v["sourceId"] not in matched
                  for v in baseline["items"]) if baseline is not None else None
    basis, queue_count = emit_review_queue(out, rows, winners, baseline)
    if baseline is not None:
        write_json(out / "release-baseline.json", baseline)
    return {"byBank": by_bank, "bySubject": by_subject, "byConcept": by_concept, "bySplit": by_split,
            "releaseQuestionsWithoutRecallSourceRow": missing, "coverageBasis": basis, "reviewQueueRows": queue_count}


def compare(args):
    recall_dir = args.recall_dir.resolve()
    output = private_path(args.output_dir, "Comparison output")
    if output.exists():
        raise InputError("Choose a new output directory")
    if not output.parent.is_dir():
        raise InputError("Comparison output parent directory must already exist")
    concepts, concept_hash = object_file(recall_dir / "concepts.json", "Recall taxonomy")
    taxonomy = Taxonomy(concepts)
    release_versions, baseline = release_baseline(args.release_snapshot)
    released_questions = {k for k, v in release_versions.items() if v["kind"] == "question"}

    # Inspect the external manifest and permissions before any external split is opened.
    external, snapshot = load_external(args.medmcqa_manifest, args.medmcqa_approval, taxonomy) if args.medmcqa_manifest else ([], None)
    rows, recall_inputs = [], []
    seen_recall_ids = set()
    for file in sorted((recall_dir / "questions").glob("*.jsonl")):
        if not SLUG.fullmatch(file.stem):
            raise InputError("Recall subject file has an invalid name")
        parsed, digest = rows_file(file, "recall", file.stem, taxonomy, released_questions)
        for row in parsed:
            if row.source_id is not None and row.source_id in seen_recall_ids:
                raise InputError("Duplicate Recall question ID across the supplied bank")
            if row.source_id is not None:
                seen_recall_ids.add(row.source_id)
        rows.extend(parsed)
        recall_inputs.append({"file": file.name, "sha256": digest, "rows": len(parsed)})
    if not rows:
        raise InputError("Recall bank has no question rows")
    rows.extend(external)
    settings = {
        "schema": SCHEMA,
        "recall": {"taxonomySha256": concept_hash, "files": recall_inputs},
        "medmcqa": snapshot,
        "liveReleaseSha256": fingerprint(baseline) if baseline is not None else None,
        "prefixJaccard": list(PREFIX_THRESHOLD),
        "lexicalNeighborsPerBank": LEXICAL_NEIGHBORS_PER_BANK,
        "maxTermFrequencyPercent": MAX_TERM_FREQUENCY_PERCENT,
        "termFrequencyFloor": TERM_FREQUENCY_FLOOR,
        "toolSha256": {
            p.name: hashlib.sha256(p.read_bytes()).hexdigest()
            for p in (Path(__file__), Path(__file__).with_name("question_bank_matching.py"),
                      Path(__file__).with_name("source_policy.py"))
        },
        "llmCalls": 0,
        "scope": ("recall_only" if snapshot is None else
                  "full_declared_comparison" if snapshot["scope"] == "complete" else "declared_subset_comparison"),
    }
    run_id = fingerprint(settings)
    start = time.monotonic()
    families, family_ids, winners = exact_groups(rows)
    print(f"Read {len(rows)} rows. Comparing local fingerprints and text indexes.", file=sys.stderr, flush=True)
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".bank-comparison-") as temp:
        out = Path(temp) / "result"
        out.mkdir(mode=0o700)
        candidate_path = out / "candidate-pairs.jsonl"
        with candidate_path.open("w", encoding="utf-8") as handle:
            seen = set()
            lexical = write_pairs(handle, ((i, j, score, None, "prefix") for i, j, score in prefix_pairs(rows, family_ids)),
                                  rows, family_ids, seen)
            print(f"Prefix pass found {lexical} review pairs. Searching for less literal matches.", file=sys.stderr, flush=True)
            results = fallback_pairs(rows, args.jobs)
            fallback = write_pairs(handle, ((i, j, stem, options, "lexical") for i, j, stem, options in results),
                                   rows, family_ids, seen)
        report = emit_ledger(out, rows, families, family_ids, winners, release_versions, baseline)
        report.update({"runId": run_id, "scope": settings["scope"], "rows": len(rows),
                       "exactFamilies": len(families), "pairCounts": {"prefix": lexical, "lexical": fallback},
                       "medmcqaReleasePolicy": "eval_only", "hasReleaseSnapshot": baseline is not None})
        write_json(out / "report.json", report)
        with (out / "ledger.jsonl").open("rb") as handle:
            ledger_hasher = hashlib.sha256()
            while chunk := handle.read(1024 * 1024):
                ledger_hasher.update(chunk)
        write_json(out / "snapshot.json", {**settings, "runId": run_id, "ledgerSha256": ledger_hasher.hexdigest()})
        if output.exists():
            raise InputError("Comparison output already exists")
        out.rename(output)
    print(f"Compared {len(rows)} rows in {time.monotonic() - start:.1f}s. Run {run_id[:12]}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--recall-only", action="store_true", help="Run an internal Recall baseline")
    source.add_argument("--medmcqa-manifest", type=Path, help="Private, rights-cleared MedMCQA snapshot declaration")
    parser.add_argument("--medmcqa-approval", type=Path, help="Private recorded source-scope receipt")
    parser.add_argument("--recall-dir", type=Path, default=ROOT / "data/content/normalized")
    parser.add_argument("--release-snapshot", type=Path, help="Optional private read-only release manifest")
    parser.add_argument("--output-dir", required=True, type=Path, help="New private directory outside the checkout")
    parser.add_argument("--jobs", type=int, default=1, help="Parallel text-search workers on systems with fork")
    args = parser.parse_args()
    if bool(args.medmcqa_manifest) != bool(args.medmcqa_approval):
        parser.error("--medmcqa-manifest and --medmcqa-approval must be supplied together")
    if args.jobs < 1 or args.jobs > (os.cpu_count() or 1):
        parser.error("--jobs must be between 1 and the number of visible CPUs")
    if args.jobs > 1 and "fork" not in multiprocessing.get_all_start_methods():
        parser.error("This host supports only --jobs 1")
    os.umask(0o077)
    try:
        compare(args)
    except (InputError, OSError) as error:
        parser.exit(1, f"Comparison failed: {error if isinstance(error, InputError) else type(error).__name__}\n")


if __name__ == "__main__":
    main()
