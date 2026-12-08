#!/usr/bin/env python3
"""
Recall Item Statistics & Auto-Quarantine Worker (04_ARCHITECTURE.md §4).

Computes per-item difficulty (p_correct), point-biserial correlation against
total student ability, and flags items where top-quartile students prefer a
distractor over the keyed answer.
"""

from __future__ import annotations

import json
import math
import sys
from collections import Counter, defaultdict
from typing import Dict, List


def compute_item_stats(attempts: List[dict]) -> List[dict]:
    by_user_scores: Dict[str, List[int]] = defaultdict(list)
    for a in attempts:
        by_user_scores[a["user_id"]].append(1 if a["correct"] else 0)

    user_mean = {u: sum(v) / len(v) for u, v in by_user_scores.items() if v}
    sorted_scores = sorted(user_mean.values())
    top_q_cutoff = sorted_scores[int(0.75 * (len(sorted_scores) - 1))] if sorted_scores else 1.0

    by_item: Dict[str, List[dict]] = defaultdict(list)
    for a in attempts:
        by_item[a["item_version_id"]].append(a)

    results = []
    for item_id, rows in sorted(by_item.items()):
        n = len(rows)
        correct_scores = [user_mean[r["user_id"]] for r in rows if r["correct"]]
        wrong_scores = [user_mean[r["user_id"]] for r in rows if not r["correct"]]
        all_scores = [user_mean[r["user_id"]] for r in rows]

        p_correct = len(correct_scores) / n if n else 0.0
        mean_all = sum(all_scores) / n if n else 0.0
        sd_all = math.sqrt(sum((x - mean_all) ** 2 for x in all_scores) / n) if n else 0.0

        if correct_scores and wrong_scores and sd_all > 0:
            m1 = sum(correct_scores) / len(correct_scores)
            m0 = sum(wrong_scores) / len(wrong_scores)
            r_pb = ((m1 - m0) / sd_all) * math.sqrt(p_correct * (1.0 - p_correct))
        else:
            r_pb = 0.0

        top_q_wrong = Counter(
            r["chosen"]
            for r in rows
            if (not r["correct"]) and user_mean[r["user_id"]] >= top_q_cutoff
        )
        top_distractor = top_q_wrong.most_common(1)[0][0] if top_q_wrong else None

        auto_quarantine = (n >= 20 and (r_pb < 0.05 or p_correct < 0.15))

        results.append(
            {
                "item_version_id": item_id,
                "n": n,
                "p_correct": round(p_correct, 4),
                "point_biserial": round(r_pb, 4),
                "top_quartile_distractor": top_distractor,
                "auto_quarantine_flag": auto_quarantine,
            }
        )
    return results


if __name__ == "__main__":
    sample = [
        {"user_id": f"u{i}", "item_version_id": "CV01-Q1", "chosen": "B" if i % 3 else "A", "correct": bool(i % 3)}
        for i in range(1, 25)
    ]
    print(json.dumps(compute_item_stats(sample), indent=2))
