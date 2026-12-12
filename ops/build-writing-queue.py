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
import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = "recall-writing-queue/1"
COMPARISON_SCHEMA = "recall-bank-comparison/1"
# A concept needs this many reviewed questions for practice plus a later retest.
DEFAULT_TARGET = 5
# Signals that mean Recall already has this question, or a close variant of it.
COVERED = {"exact_cross_bank", "near_cross_bank", "exact_key_conflict"}
REFS_PER_BRIEF = 5
TOPICS_PER_BRIEF = 5
# An unmapped topic needs this many external questions before it is suggested as a new concept.
MIN_NEW_TOPIC_ROWS = 3

RULES = """Writing rules for this queue
- Write every question from current, citable sources: textbooks, national guidelines, NMC competencies.
- A MedMCQA reference shows that a topic gets examined. Never copy or paraphrase its stem or
  options, and never take its answer key or explanation as the truth. Many source keys are
  wrong or out of date.
- Each new question needs one defensible answer, a rationale for every option, and its concept ID.
- New questions enter the draft bank and pass Recall's review gate like any other item.
- These files are private. They hold row references, not question text, and are not for students.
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


def read_ledger(path):
    rows = []
    try:
        with path.open(encoding="utf-8") as handle:
            for number, line in enumerate(handle, 1):
                if line.strip():
                    row = json.loads(line)
                    if not isinstance(row, dict) or row.get("bank") not in ("recall", "medmcqa"):
                        raise InputError(f"Ledger line {number} is not a comparison row")
                    rows.append(row)
    except (OSError, ValueError) as error:
        raise InputError("The comparison ledger must be a readable JSONL file") from error
    return rows


def concept_titles(recall_dir):
    concepts = read_json(recall_dir / "concepts.json", "Recall taxonomy")
    if not isinstance(concepts, list):
        raise InputError("Recall taxonomy must be a list of concepts")
    return {c["conceptId"]: c.get("title") for c in concepts if isinstance(c, dict) and c.get("conceptId")}


def uncovered(row):
    """An external row that names examined content Recall has no equivalent for."""
    return (row["bank"] == "medmcqa" and row.get("equivalentTo") is None
            and not COVERED.intersection(row.get("signals") or []))


def build(ledger, titles, target):
    existing = Counter(row["conceptId"] for row in ledger
                       if row["bank"] == "recall" and row.get("conceptId") and not row.get("blockers"))
    demand = defaultdict(list)
    unmapped = defaultdict(list)
    for row in ledger:
        if not uncovered(row):
            continue
        if row.get("conceptId"):
            demand[row["conceptId"]].append(row)
        elif row.get("subject") and row.get("topic"):
            unmapped[row["subject"], row["topic"]].append(row)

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
    return briefs, candidates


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
        ledger = read_ledger(comparison / "ledger.jsonl")
        if not any(row["bank"] == "medmcqa" for row in ledger):
            raise InputError("The comparison has no MedMCQA rows; run it with --medmcqa-manifest")
        briefs, candidates = build(ledger, concept_titles(args.recall_dir.resolve()), args.target)
    except InputError as error:
        print(f"error: {error}", file=sys.stderr)
        return 2

    output.mkdir(parents=True)
    with (output / "writing-queue.jsonl").open("w", encoding="utf-8") as handle:
        for brief in briefs:
            handle.write(json.dumps(brief, ensure_ascii=False, sort_keys=True) + "\n")
    with (output / "new-topic-candidates.jsonl").open("w", encoding="utf-8") as handle:
        for candidate in candidates:
            handle.write(json.dumps(candidate, ensure_ascii=False, sort_keys=True) + "\n")
    (output / "RULES.txt").write_text(RULES, encoding="utf-8")
    summary = {
        "schema": SCHEMA, "comparisonRunId": snapshot.get("runId"), "target": args.target,
        "briefs": len(briefs), "suggestedNewQuestions": sum(b["suggestedNewQuestions"] for b in briefs),
        "newTopicCandidates": len(candidates),
    }
    (output / "summary.json").write_text(json.dumps(summary, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(summary, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
