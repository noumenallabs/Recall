#!/usr/bin/env python3
"""
Recall M3 Pilot Analysis (02_MILESTONES.md, 04_ARCHITECTURE.md §5).

Computes per-student SYSTEM vs CONTROL Day-30 holdout accuracy, pooled lift,
and a 95% bootstrap confidence interval (10,000 resamples of students), then
evaluates the pre-registered M3 GO / ITERATE / STOP decision rule.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from dataclasses import dataclass
from typing import Iterable, List, Sequence


@dataclass(frozen=True)
class StudentPilotRecord:
    student_id: str
    system_correct: int
    system_total: int
    control_correct: int
    control_total: int
    active_days_week3: int
    active_days_week4: int

    @property
    def system_rate(self) -> float:
        return self.system_correct / self.system_total if self.system_total > 0 else 0.0

    @property
    def control_rate(self) -> float:
        return self.control_correct / self.control_total if self.control_total > 0 else 0.0

    @property
    def active_4plus_weeks34(self) -> bool:
        return self.active_days_week3 >= 4 and self.active_days_week4 >= 4


def pooled_lift(records: Sequence[StudentPilotRecord]) -> tuple[float, float, float]:
    sys_c = sum(r.system_correct for r in records)
    sys_n = sum(r.system_total for r in records)
    ctl_c = sum(r.control_correct for r in records)
    ctl_n = sum(r.control_total for r in records)
    sys_rate = sys_c / sys_n if sys_n else 0.0
    ctl_rate = ctl_c / ctl_n if ctl_n else 0.0
    return sys_rate, ctl_rate, sys_rate - ctl_rate


def bootstrap_ci(
    records: Sequence[StudentPilotRecord],
    n_resamples: int = 10_000,
    seed: int = 20261207,
) -> dict:
    if not records:
        raise ValueError("At least one completer record is required.")

    rng = random.Random(seed)
    n = len(records)
    sys_rate, ctl_rate, observed_diff = pooled_lift(records)

    diffs: List[float] = []
    for _ in range(n_resamples):
        sample = [records[rng.randrange(n)] for _ in range(n)]
        _, _, diff = pooled_lift(sample)
        diffs.append(diff)

    diffs.sort()
    ci_low = diffs[int(0.025 * n_resamples)]
    ci_high = diffs[int(0.975 * n_resamples)]

    engaged_pct = sum(1 for r in records if r.active_4plus_weeks34) / n

    return {
        "completers": n,
        "system_accuracy": round(sys_rate, 4),
        "control_accuracy": round(ctl_rate, 4),
        "lift_pp": round(observed_diff * 100, 2),
        "ci95_low_pp": round(ci_low * 100, 2),
        "ci95_high_pp": round(ci_high * 100, 2),
        "engaged_4plus_days_w34_pct": round(engaged_pct * 100, 2),
        "resamples": n_resamples,
    }


def evaluate_m3_gate(
    summary: dict,
    critical_published_errors: int = 0,
) -> str:
    lift_pp = summary["lift_pp"]
    ci_low_pp = summary["ci95_low_pp"]
    engaged_pct = summary["engaged_4plus_days_w34_pct"]

    if critical_published_errors > 0 or lift_pp <= 0 or (ci_low_pp <= 0 and lift_pp < 2.0):
        return "STOP"
    if lift_pp >= 10.0 and ci_low_pp > 0.0 and engaged_pct >= 60.0 and critical_published_errors == 0:
        return "GO"
    return "ITERATE"


def run_self_test() -> None:
    sample = [
        StudentPilotRecord(f"S{i:02d}", 8, 10, 6, 10, 5, 5) for i in range(1, 16)
    ]
    summary = bootstrap_ci(sample, n_resamples=2_000, seed=42)
    verdict = evaluate_m3_gate(summary, critical_published_errors=0)
    assert summary["lift_pp"] == 20.0, summary
    assert summary["ci95_low_pp"] > 0.0, summary
    assert verdict == "GO", verdict

    stop_verdict = evaluate_m3_gate(summary, critical_published_errors=1)
    assert stop_verdict == "STOP", stop_verdict
    print(json.dumps({"self_test": "passed", "summary": summary, "verdict": verdict}, indent=2))


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Recall M3 pilot bootstrap analyzer")
    parser.add_argument("--input", help="Path to JSON array of StudentPilotRecord objects")
    parser.add_argument("--resamples", type=int, default=10_000)
    parser.add_argument("--critical-errors", type=int, default=0)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.self_test:
        run_self_test()
        return 0

    if not args.input:
        parser.error("Provide --input <path.json> or --self-test")

    with open(args.input, "r", encoding="utf-8") as fh:
        raw = json.load(fh)
    records = [StudentPilotRecord(**row) for row in raw]
    summary = bootstrap_ci(records, n_resamples=args.resamples)
    summary["decision"] = evaluate_m3_gate(summary, critical_published_errors=args.critical_errors)
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
