import csv
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

try:
    import pyarrow as pa
    import pyarrow.parquet as pq
except ImportError:
    pa = pq = None

ROOT = Path(__file__).resolve().parents[1]


def load_script(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def jsonl(path):
    return [json.loads(line) for line in path.read_text().splitlines()]


@unittest.skipIf(pq is None, "install ops/requirements-medmcqa.txt for Parquet integration tests")
class IntakeTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.repo = self.root / "recall-checkout"
        self.recall = self.repo / "data/content/normalized"
        (self.recall / "questions").mkdir(parents=True)
        (self.recall / "concepts.json").write_text(json.dumps([
            {"conceptId": "MED-test", "subject": "Medicine", "title": "Packing puzzle", "aliases": []},
        ]))
        (self.repo / "ops").mkdir()
        for file in ("medmcqa-intake.py", "compare-question-banks.py", "question_bank_matching.py",
                     "build-writing-queue.py", "source_policy.py"):
            shutil.copyfile(ROOT / "ops" / file, self.repo / "ops" / file)
        self.code = self.repo / "ops/medmcqa-intake.py"
        self.source = self.root / "source"
        self.source.mkdir()
        self.manifest = self.source / "manifest.json"
        self.approval = self.source / "approval.json"
        self.outputs = self.root / "outputs"
        self.outputs.mkdir()
        self.record_permission("private_processing")
        self.stem = "Choose the largest weight among the four pictured boxes."
        self.recall_id = "MED-original"
        options = [{"text": n, "rationale": "RECALL_ONLY_RATIONALE"} for n in ["blue", "gold", "red", "teal"]]
        (self.recall / "questions/MED.jsonl").write_text(json.dumps({
            "id": self.recall_id, "stem": self.stem, "conceptId": "MED-test", "options": options,
            "answerIndex": 2,
        }) + "\n")

    def record_permission(self, status):
        with (self.repo / "data/sources.csv").open("w", newline="") as handle:
            csv.writer(handle).writerows([
                ("source_id", "intended_use", "rights_status"), ("S222", "eval-only", status),
            ])

    def row(self, identity, stem=None, key=2, mode="single"):
        return {"id": str(uuid5(NAMESPACE_URL, f"recall-synthetic/{identity}")), "question": stem or self.stem,
                "opa": "blue", "opb": "gold", "opc": "red", "opd": "teal", "cop": key, "choice_type": mode,
                "subject_name": "Medicine", "topic_name": "Packing puzzle", "exp": "SOURCE_ONLY_EXPLANATION"}

    def fixture(self, extra=None, *, test_key=-1):
        files = []
        for name, rows in (
            ("train", [self.row("exact"), self.row("multi", stem="PRIVATE_STEM", mode="multi"), *(extra or [])]),
            ("validation", [dict(self.row("same", stem="A triangle has how many sides?"),
                                 opa="alpha", opb="beta", opc="gamma", opd="delta")]),
            ("test", [self.row("withheld", key=test_key)]),
        ):
            file = self.source / f"{name}.parquet"
            pq.write_table(pa.Table.from_pylist(rows), file, row_group_size=1)
            files.append({"name": name, "file": file.name, "rows": len(rows),
                          "sha256": hashlib.sha256(file.read_bytes()).hexdigest()})
        self.manifest.write_text(json.dumps({"schema": "recall-medmcqa-parquet/1", "scope": "complete",
                                             "sourceId": "S222", "revision": "synthetic", "splits": files}))
        self.approval.write_text(json.dumps({"schema": "recall-source-approval/1", "sourceId": "S222",
                                             "revision": "synthetic", "permissionRef": "authored test fixtures",
                                             "approvedByRole": "founder", "use": "private_processing",
                                             "manifestSha256": hashlib.sha256(self.manifest.read_bytes()).hexdigest()}))

    def invoke(self, name="r1"):
        return subprocess.run([sys.executable, "-B", str(self.code), "--manifest", str(self.manifest),
                               "--approval", str(self.approval), "--recall-dir", str(self.recall),
                               "--output-dir", str(self.outputs / name)], capture_output=True, text=True)

    def failed_cleanly(self, reason):
        run = self.invoke()
        self.assertNotEqual(run.returncode, 0)
        self.assertIn(reason, run.stderr)
        self.assertEqual(list(self.outputs.iterdir()), [])

    def test_replay_deterministic_and_no_content_leak(self):
        self.fixture()
        for name in ("r1", "r2"):
            run = self.invoke(name)
            self.assertEqual(run.returncode, 0, run.stderr)
        one, two = self.outputs / "r1", self.outputs / "r2"
        for file in one.rglob("*"):
            if file.is_file():
                raw = file.read_bytes()
                self.assertEqual(raw, (two / file.relative_to(one)).read_bytes())
                for marker in (b"PRIVATE_STEM", b"SOURCE_ONLY_EXPLANATION", b"RECALL_ONLY_RATIONALE"):
                    self.assertNotIn(marker, raw)
        result = json.loads((one / "intake.json").read_text())
        self.assertEqual(result["externalRows"], 4)
        self.assertEqual(result["learnerItemsImported"], 0)
        ledger = {r["sourceId"]: r for r in jsonl(one / "comparison/ledger.jsonl")}
        row = ledger[self.row("exact")["id"]]
        self.assertEqual(row["stableSourceId"], "medmcqa:" + row["sourceId"])
        self.assertEqual(row["equivalentTo"], ledger[self.recall_id]["ref"])
        withheld = ledger[self.row("withheld")["id"]]
        self.assertEqual(withheld["decision"], "hold")
        self.assertIsNone(withheld["equivalentTo"])
        self.assertIn("multiple_choice_needs_complete_key", ledger[self.row("multi")["id"]]["blockers"])
        summary = json.loads((one / "writing/summary.json").read_text())
        self.assertEqual(summary["externalRows"], 4)
        self.assertEqual(summary["dispositions"]["unresolved_search_limit"], 1)

    def test_unverified_catalog_blocks_before_parquet(self):
        self.fixture()
        self.record_permission("unverified")
        (self.source / "test.parquet").unlink()
        self.failed_cleanly("no recorded private-processing permission")

    def test_manifest_edit_invalidates_authorization(self):
        self.fixture()
        with self.manifest.open("a") as out:
            out.write("\n")
        self.failed_cleanly("private-processing approval is required")

    def test_artifact_drift_cleans_staging(self):
        self.fixture()
        with (self.source / "validation.parquet").open("ab") as out:
            out.write(b"changed")
        self.failed_cleanly("checksum mismatch")

    def test_duplicate_identity_across_splits_aborts(self):
        self.fixture(extra=[self.row("same")])
        self.failed_cleanly("repeated source UUID")

    def test_withheld_but_keyed_test_row_aborts(self):
        self.fixture(test_key=0)
        self.failed_cleanly("expected withheld key")


class QueueTests(unittest.TestCase):
    def test_family_count_and_legacy_ids_do_not_add_demand(self):
        module = load_script("queue", ROOT / "ops/build-writing-queue.py")
        def source(ref, **fields):
            return {"bank": "medmcqa", "ref": ref, "conceptId": "MED-test", "subject": "Medicine", **fields}
        rows = [source("ref-1", family="x"), source("ref-2", family="x"),
                source("legacy", legacyRecallId="MEDMCQA-something"),
                source("uncertain", signals=["near_within_bank"]),
                source("held", blockers=["missing_or_invalid_key"], family="held-family"),
                source("held-relative", family="held-family"),
                source("mapped", family="disputed"),
                dict(source("mapped-other", family="disputed"), conceptId="MED-other")]
        briefs, _, decisions = module.build(rows, {"MED-test": "Test"}, 5)
        self.assertEqual(briefs[0]["uncoveredSourceRows"], 1)
        self.assertEqual(decisions["ref-1"], "candidate_family")
        self.assertEqual(decisions["ref-2"], "repeated_candidate_family")
        self.assertEqual(decisions["legacy"], "unresolved_legacy_identity")
        self.assertEqual(decisions["uncertain"], "unresolved_overlap")
        self.assertEqual(decisions["held-relative"], "unresolved_family")
        self.assertEqual(decisions["mapped"], "unresolved_family_mapping")

    def test_decision_does_not_count_unbacked_exact_as_recall_coverage(self):
        module = load_script("queue", ROOT / "ops/build-writing-queue.py")
        decision = module.classify({"signals": ["exact_cross_bank"], "equivalentTo": "missing"}, {})
        self.assertEqual(decision, "unresolved_overlap")


if __name__ == "__main__":
    unittest.main()
