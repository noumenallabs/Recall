#!/usr/bin/env python3
"""
Recall Structural Pre-Check Worker (03_MEDICAL_REVIEW.md §6, 04_ARCHITECTURE.md §2).

Audits:
1. Core pilot packets in data/content/private-draft-packets.json
2. All expansion packs in data/content/expansion/*.json (excluding seed-manifest.json)

Checks every item for:
- missing evidence anchors (NEEDS_ANCHOR)
- option count != 4
- invalid risk tier (must be 'A', 'B', or 'C')
- answer / answerIndex mismatch
- option length imbalance (>2.8x longest/shortest ratio giveaway)
- absolute cue words ("all of the above", "none of the above")
- duplicate item IDs across the entire bank
- pack-level single-letter answer skew (>=45% in packs with >=20 questions)
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

ABSOLUTE_CUES = ("all of the above", "none of the above")
VALID_TIERS = {"A", "B", "C"}


def _audit_question(
    item_id: str,
    options: list,
    anchors: list,
    flags: list,
    tier: str | None = None,
    answer: str | None = None,
    answer_index: int | None = None,
) -> None:
    if not anchors:
        flags.append({"item_id": item_id, "flag": "NEEDS_ANCHOR"})
    if len(options) != 4:
        flags.append({"item_id": item_id, "flag": f"OPTION_COUNT_{len(options)}"})
    if tier is not None and tier not in VALID_TIERS:
        flags.append({"item_id": item_id, "flag": f"INVALID_TIER_{tier}"})
    if answer is not None and answer_index is not None:
        if not (isinstance(answer_index, int) and 0 <= answer_index < 4 and answer == "ABCD"[answer_index]):
            flags.append({"item_id": item_id, "flag": "ANSWER_INDEX_MISMATCH"})
    if len(options) >= 2:
        lengths = [len(str(o.get("text", "")).strip()) for o in options]
        min_len = max(1, min(lengths))
        if max(lengths) / min_len > 2.8:
            flags.append({"item_id": item_id, "flag": "OPTION_LENGTH_IMBALANCE"})
        for o in options:
            txt = str(o.get("text", "")).lower()
            if any(cue in txt for cue in ABSOLUTE_CUES):
                flags.append({"item_id": item_id, "flag": "ABSOLUTE_CUE_WORD"})


def run_precheck(packets_path: Path) -> dict:
    raw = json.loads(packets_path.read_text(encoding="utf-8"))
    flags = []
    kind_slot_counts = Counter()
    seen_ids = set()
    core_count = 0

    for packet in raw.get("packets", []):
        for rec in packet.get("records", []):
            core_count += 1
            kind = rec.get("kind", "unknown")
            body = rec.get("body", {})
            item_id = body.get("itemId", "unknown")
            if item_id in seen_ids:
                flags.append({"item_id": item_id, "flag": "DUPLICATE_ITEM_ID"})
            seen_ids.add(item_id)

            slot = body.get("slot", kind)
            kind_slot_counts[f"core:{kind}:{slot}"] += 1

            anchors = body.get("anchors") or []
            if kind == "question":
                _audit_question(
                    item_id,
                    body.get("options") or [],
                    anchors,
                    flags,
                    tier=body.get("riskTier"),
                    answer=body.get("answer"),
                    answer_index=body.get("answerIndex"),
                )
            elif not anchors:
                flags.append({"item_id": item_id, "flag": "NEEDS_ANCHOR"})

    expansion_dir = packets_path.parent / "expansion"
    expansion_counts = {}
    expansion_total = 0

    if expansion_dir.exists():
        for exp_file in sorted(expansion_dir.glob("*.json")):
            if exp_file.name == "seed-manifest.json":
                continue
            data = json.loads(exp_file.read_text(encoding="utf-8"))
            mod = data.get("module", exp_file.stem)
            concepts = data.get("concepts") or []
            questions = data.get("questions") or []
            expansion_counts[mod] = {"concepts": len(concepts), "questions": len(questions)}

            for c in concepts:
                expansion_total += 1
                item_id = c.get("id", "unknown")
                if item_id in seen_ids:
                    flags.append({"item_id": item_id, "flag": "DUPLICATE_ITEM_ID"})
                seen_ids.add(item_id)
                kind_slot_counts["expansion:note"] += 1
                if not (c.get("anchors") or []):
                    flags.append({"item_id": item_id, "flag": "NEEDS_ANCHOR"})

            pack_answers = Counter()
            for q in questions:
                expansion_total += 1
                item_id = q.get("id", "unknown")
                if item_id in seen_ids:
                    flags.append({"item_id": item_id, "flag": "DUPLICATE_ITEM_ID"})
                seen_ids.add(item_id)
                kind_slot_counts["expansion:question"] += 1
                ans = q.get("answer")
                if ans:
                    pack_answers[ans] += 1
                _audit_question(
                    item_id,
                    q.get("options") or [],
                    q.get("anchors") or [],
                    flags,
                    tier=q.get("tier"),
                    answer=ans,
                    answer_index=q.get("answerIndex"),
                )
            if len(questions) >= 20 and pack_answers:
                max_share = max(pack_answers.values()) / len(questions)
                if max_share >= 0.45:
                    flags.append({"item_id": exp_file.name, "flag": "ANSWER_KEY_SKEW"})

    flag_breakdown = Counter(f["flag"] for f in flags)
    return {
        "total_items_checked": core_count + expansion_total,
        "core_items_checked": core_count,
        "expansion_items_checked": expansion_total,
        "kind_slot_counts": dict(kind_slot_counts),
        "expansion_modules": expansion_counts,
        "flag_count": len(flags),
        "flag_breakdown": dict(flag_breakdown),
        "sample_flags": flags[:20],
    }


if __name__ == "__main__":
    default_path = Path(__file__).resolve().parents[1] / "data" / "content" / "private-draft-packets.json"
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else default_path
    print(json.dumps(run_precheck(target), indent=2))
