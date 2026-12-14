#!/usr/bin/env python3
"""Turn a Recall/MedMCQA comparison into a private writing queue of original questions to author.

MedMCQA is a source of signal, never of content: its rows say which concepts and topics get
examined. This step counts, per Recall concept, the external questions that have no equivalent
in Recall, and turns the thinnest, most-examined concepts into writing briefs. A brief carries
counts, topic labels and private row references only: no stems, options, keys or explanations.
Writers author new questions from current sources, and every question goes through Recall's
normal review gate.
"""

import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
import math
from pathlib import Path
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = "recall-writing-queue/2"
COMPARISON_SCHEMA = "recall-bank-comparison/2"
# A concept needs this many reviewed questions for practice plus a later retest.
DEFAULT_TARGET = 5
REFS_PER_BRIEF = 5
TOPICS_PER_BRIEF = 5
# An unmapped topic needs this many external questions before it is suggested as a new concept.
MIN_NEW_TOPIC_ROWS = 3

RULES = """Writing rules for this queue
- Write every question from current, citable sources: textbooks, national guidelines, NMC competencies.
- A topic signal is not a license to read the source rows during writing. Never copy or paraphrase
  their stem or options, and never take their answer key or explanation as the truth. Many source keys are
  wrong or out of date.
- Each new question needs one defensible answer, a rationale for every option, and its concept ID.
- New questions enter the draft bank and pass Recall's review gate like any other item.
- Only give authors the clean-authoring-queue file. Private operator files are not for students
  or authors. A draft must be rechecked for duplicates and go through the usual review gate.
"""


class InputError(Exception):
    pass


def private_path(path, label):
    resolved = path.resolve()
    if resolved.is_relative_to(ROOT):
        raise InputError(f"{label} must be outside the Recall checkout")
    return resolved


def read_json(path, label):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise InputError(f"{label} must be a readable JSON file") from error


def read_ledger(path, expected_hash):
    rows = []
    digest = sha256()
    try:
        with path.open("rb") as handle:
            for number, line in enumerate(handle, 1):
                digest.update(line)
                if line.strip():
                    row = json.loads(line)
                    if not isinstance(row, dict) or row.get("bank") not in ("recall", "medmcqa"):
                        raise InputError(f"Ledger line {number} is not a comparison row")
                    rows.append(row)
    except (OSError, ValueError) as error:
        raise InputError("The comparison ledger must be a readable JSONL file") from error
    if digest.hexdigest() != expected_hash:
        raise InputError("Comparison ledger hash does not match the snapshot")
    return rows


def concept_titles(recall_dir):
    concepts = read_json(recall_dir / "concepts.json", "Recall taxonomy")
    if not isinstance(concepts, list):
        raise InputError("Recall taxonomy must be a list of concepts")
    return {c["conceptId"]: c.get("title") for c in concepts if isinstance(c, dict) and c.get("conceptId")}


def classify(row, by_ref):
    signals = set(row.get("signals") or [])
    if row.get("blockers") or "exact_key_conflict" in signals:
        return "held"
    if "exact_cross_bank" in signals:
        representative = by_ref.get(row.get("equivalentTo"))
        if (representative and representative["bank"] == "recall" and not representative.get("blockers")
                and row.get("family") and row["family"] == representative.get("family")
                and "exact_key_conflict" not in (representative.get("signals") or [])):
            return "exact_recall_match"
        return "unresolved_overlap"
    if row.get("legacyRecallId"):
        return "unresolved_legacy_identity"
    if signals:
        # Fuzzy scores never establish duplicates or confirmed gaps, even within the source.
        return "unresolved_overlap"
    if row.get("searchLimited"):
        return "unresolved_search_limit"
    return "candidate" if row.get("conceptId") or (row.get("subject") and row.get("topic")) else "unmapped"


def build(ledger, titles, target):
    by_ref = {}
    for row in ledger:
        ref = row.get("ref")
        if not isinstance(ref, str) or not ref or ref in by_ref:
            raise InputError("Ledger references must be nonempty and unique")
        by_ref[ref] = row

    existing = Counter()
    seen_recall = set()
    external_families = defaultdict(list)
    dispositions = {}
    for row in ledger:
        if row["bank"] == "recall":
            if row.get("conceptId") and not row.get("blockers") and "exact_key_conflict" not in (row.get("signals") or []):
                identity = (row["conceptId"], row.get("family") or row["ref"])
                if identity not in seen_recall:
                    seen_recall.add(identity)
                    existing[row["conceptId"]] += 1
        else:
            dispositions[row["ref"]] = classify(row, by_ref)
            external_families[row.get("family") or row["ref"]].append(row)

    demand = defaultdict(list)
    unmapped = defaultdict(list)
    for members in external_families.values():
        if any(dispositions[row["ref"]] != "candidate" for row in members):
            for row in members:
                if dispositions[row["ref"]] == "candidate":
                    dispositions[row["ref"]] = "unresolved_family"
            continue
        mapping = {(row.get("conceptId"), row.get("subject"),
                    None if row.get("conceptId") else row.get("topic")) for row in members}
        if len(mapping) != 1:
            for row in members:
                dispositions[row["ref"]] = "unresolved_family_mapping"
            continue
        rep, *aliases = sorted(members, key=lambda r: (r.get("stableSourceId") or r["ref"], r["ref"]))
        dispositions[rep["ref"]] = "candidate_family"
        for alias in aliases:
            dispositions[alias["ref"]] = "repeated_candidate_family"
        if rep.get("conceptId"):
            demand[rep["conceptId"]].append(rep)
        else:
            unmapped[rep["subject"], rep["topic"]].append(rep)

    briefs = []
    for concept, rows in demand.items():
        have = existing[concept]
        # Thin concepts first: fill to the target; past it, ask for more only where the
        # source examines the concept far more often than Recall covers it.
        to_target = max(0, target - have)
        heavy = max(0, math.ceil(len(rows) / 10) - have) if have >= target else 0
        suggested = to_target or heavy
        if not suggested:
            continue
        topics = Counter(row["topic"] for row in rows if row.get("topic"))
        briefs.append({
            "conceptId": concept,
            "title": titles.get(concept),
            "subject": rows[0].get("subject"),
            "existingQuestionCount": have,
            "uncoveredSourceRows": len(rows),
            "suggestedNewQuestions": suggested,
            "examinedTopics": [name for name, _ in sorted(topics.items(), key=lambda kv: (-kv[1], kv[0]))[:TOPICS_PER_BRIEF]],
            "sourceRefs": sorted(row["ref"] for row in rows)[:REFS_PER_BRIEF],
        })
    briefs.sort(key=lambda b: (b["existingQuestionCount"] >= target, -b["uncoveredSourceRows"],
                               b["existingQuestionCount"], b["conceptId"]))
    for rank, brief in enumerate(briefs, 1):
        brief["rank"] = rank

    candidates = [{
        "subject": subject, "topic": topic, "uncoveredSourceRows": len(rows),
        "sourceRefs": sorted(row["ref"] for row in rows)[:REFS_PER_BRIEF],
    } for (subject, topic), rows in unmapped.items() if len(rows) >= MIN_NEW_TOPIC_ROWS]
    candidates.sort(key=lambda c: (-c["uncoveredSourceRows"], c["subject"], c["topic"]))
    return briefs, candidates, dispositions


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--comparison", type=Path, required=True,
                        help="Output directory of ops/compare-question-banks.py")
    parser.add_argument("--output-dir", type=Path, required=True, help="New private directory for the queue")
    parser.add_argument("--recall-dir", type=Path, default=ROOT / "data" / "content" / "normalized")
    parser.add_argument("--target", type=int, default=DEFAULT_TARGET,
                        help=f"Reviewed questions wanted per concept (default {DEFAULT_TARGET})")
    args = parser.parse_args(argv)
    try:
        if not 1 <= args.target <= 50:
            raise InputError("--target must be between 1 and 50")
        comparison = args.comparison.resolve()
        output = private_path(args.output_dir, "Writing queue output")
        if output.exists():
            raise InputError("Choose a new output directory")
        snapshot = read_json(comparison / "snapshot.json", "Comparison snapshot")
        if not isinstance(snapshot, dict) or snapshot.get("schema") != COMPARISON_SCHEMA:
            raise InputError("The comparison was not made by a supported version of compare-question-banks.py")
        ledger = read_ledger(comparison / "ledger.jsonl", snapshot.get("ledgerSha256"))
        if not any(row["bank"] == "medmcqa" for row in ledger):
            raise InputError("The comparison has no MedMCQA rows; run it with --medmcqa-manifest")
        concepts_path = args.recall_dir.resolve() / "concepts.json"
        if sha256(concepts_path.read_bytes()).hexdigest() != snapshot.get("recall", {}).get("taxonomySha256"):
            raise InputError("Recall taxonomy hash does not match the comparison snapshot")
        briefs, candidates, dispositions = build(ledger, concept_titles(args.recall_dir.resolve()), args.target)
        if not output.parent.is_dir():
            raise InputError("The writing queue output parent must already exist")
        summary = {
            "schema": SCHEMA, "comparisonRunId": snapshot.get("runId"), "target": args.target,
            "briefs": len(briefs),
            "suggestedNewQuestions": sum(b["suggestedNewQuestions"] for b in briefs),
            "newTopicCandidates": len(candidates), "externalRows": len(dispositions),
            "dispositions": dict(Counter(dispositions.values())),
            "existingQuestionCountBasis": "flag_screened_unique_recall_source_families_not_live",
        }
        clean = [{k: brief[k] for k in ("conceptId", "title", "subject", "suggestedNewQuestions")}
                 for brief in briefs]
        files = {
            "writing-queue.jsonl": briefs,
            "new-topic-candidates.jsonl": candidates,
            "clean-authoring-queue.jsonl": clean,
            "external-dispositions.jsonl": [{"ref": ref, "status": status}
                                             for ref, status in sorted(dispositions.items())],
        }
        with tempfile.TemporaryDirectory(dir=output.parent, prefix=".recall-writing-") as temp:
            result = Path(temp) / "result"
            result.mkdir(mode=0o700)
            for name, rows in files.items():
                with (result / name).open("w", encoding="utf-8") as handle:
                    for row in rows:
                        handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
            (result / "RULES.txt").write_text(RULES, encoding="utf-8")
            (result / "summary.json").write_text(json.dumps(summary, indent=2, sort_keys=True) + "\n",
                                                 encoding="utf-8")
            if output.exists():
                raise InputError("Choose a new output directory")
            result.rename(output)
    except (InputError, OSError) as error:
        reason = str(error) if isinstance(error, InputError) else "could not read or write a private input or output"
        print(f"error: {reason}", file=sys.stderr)
        return 2

    print(json.dumps(summary, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
