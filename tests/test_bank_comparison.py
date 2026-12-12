import hashlib
import itertools
import json
from pathlib import Path
import random
import multiprocessing
import subprocess
import sys
import tempfile
import unittest

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "ops"))
from question_bank_matching import Question, exact_groups, fallback_pairs, prefix_pairs  # noqa: E402


def question(stem, options, key, **kwargs):
    return Question(kwargs.pop("bank", "recall"), "fixture", kwargs.pop("line", 1), "S1", "hash",
                    stem=stem, options=tuple(options), mode="single", key=(key,), **kwargs)


def write_lines(path, values):
    path.write_text("".join(json.dumps(value) + "\n" for value in values), encoding="utf-8")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_lines(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


class MatchingTests(unittest.TestCase):
    def test_only_order_independent_equivalents_can_link(self):
        stem = "Select the largest value."
        rows = [
            question(stem, ["one", "two"], 1, released=True),
            question(stem, ["two", "one"], 0, bank="medmcqa"),
            question("Select the smallest value.", ["two", "one"], 1, bank="medmcqa", line=2),
            question("Select the statement above.", ["one", "two"], 1, line=2),
            question("Select the statement above.", ["two", "one"], 0, bank="medmcqa", line=3),
            question("Select 1.5 g.", ["yes", "no"], 0, line=3),
            question("Select 15 g.", ["yes", "no"], 0, bank="medmcqa", line=4),
            question("Select.", ["Yes", "yes"], 0, line=4),
            question("Select.", ["yes", "Yes"], 1, bank="medmcqa", line=5),
        ]
        families, _, winners = exact_groups(rows)
        self.assertEqual(len(families), 1)
        self.assertEqual(winners, {0: 0, 1: 0})

    def test_switching_key_holds_the_entire_family(self):
        rows = [
            question("Which value is odd?", ["one", "two", "four"], 0),
            question("Which value is odd?", ["two", "four", "one"], 0, bank="medmcqa"),
            question("Which value is odd?", ["one", "two", "four"], 0, line=2),
        ]
        families, _, winners = exact_groups(rows)
        self.assertEqual(families[0]["kind"], "exact_key_conflict")
        self.assertEqual(winners, {})
        self.assertTrue(all("exact_key_conflict" in row.related for row in rows))

    def test_bounded_search_flags_saturated_rows(self):
        rows = [question(f"Which shared number fits the puzzle {i}?", ["one", "two"], 1, line=i)
                for i in range(30)]
        self.assertTrue(list(fallback_pairs(rows)))
        self.assertTrue(all(row.search_limited for row in rows))

    def test_prefix_search_matches_brute_force(self):
        rng = random.Random(27)
        vocabulary = "one two three four five six seven eight nine ten".split()
        rows = [question(" ".join(rng.choices(vocabulary, k=rng.randint(0, 12))), ["x", "y"], 1, line=i)
                for i in range(160)]
        rows.extend([question("one two three four", ["x", "y"], 1, line=161),
                     question("one two three four five", ["x", "y"], 1, line=162)])
        expected = set()
        for i, j in itertools.combinations(range(len(rows)), 2):
            a, b = rows[i].stem_grams, rows[j].stem_grams
            if a and b and 5 * len(a & b) >= 3 * len(a | b):
                expected.add((i, j))
        self.assertEqual({(i, j) for i, j, _ in prefix_pairs(rows)}, expected)


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.recall = self.root / "recall"
        (self.recall / "questions").mkdir(parents=True)
        (self.recall / "concepts.json").write_text(json.dumps([
            {"conceptId": "MED-arithmetic", "subject": "Medicine", "title": "Arithmetic", "aliases": ["numbers"]},
            {"conceptId": "ANE-arithmetic", "subject": "Anaesthesia", "title": "Arithmetic", "aliases": []},
            {"conceptId": "COM-arithmetic", "subject": "Community Medicine", "title": "Arithmetic", "aliases": []},
            {"conceptId": "OBG-arithmetic", "subject": "Obstetrics & Gynaecology", "title": "Arithmetic", "aliases": []},
        ]), encoding="utf-8")
        options = [{"text": text, "rationale": "PRIVATE_RATIONALE"} for text in ["one", "two", "three", "four"]]
        write_lines(self.recall / "questions" / "MED.jsonl", [
            {"id": "q-exact", "conceptId": "MED-arithmetic", "stem": "PRIVATE_STEM Which is the largest number?",
             "options": options, "answerIndex": 3},
            {"id": "q-key", "conceptId": "MED-arithmetic", "stem": "Which value is the smallest?",
             "options": options, "answerIndex": 0},
            {"id": "q-near", "conceptId": "MED-arithmetic",
             "stem": "Choose the value greater than two but smaller than four from this list of integers.",
             "options": options, "answerIndex": 2},
        ])
        self.external = self.root / "private-source"
        self.external.mkdir()
        self.manifest = self.external / "manifest.json"

    def med(self, identity, stem, cop, subject="Medicine", choice="single"):
        return {"id": identity, "question": stem, "cop": cop, "choice_type": choice, "subject_name": subject,
                "topic_name": "Arithmetic", "opa": "four", "opb": "two", "opc": "three", "opd": "one",
                "exp": "PRIVATE_EXTERNAL_EXPLANATION"}

    def create_manifest(self, authorized=True, extra=()):
        train = [
            self.med("ext-exact", "PRIVATE_STEM Which is the largest number?", 1, subject="Anesthesia"),
            self.med("ext-key", "Which value is the smallest?", 1, subject="Social & Preventive Medicine"),
            self.med("ext-near", "Choose the value greater than two but smaller than seven from this list of integers.",
                     3, subject="Anesthesia"),
            self.med("ext-multi", "Which values are even?", 1, choice="multi"),
            {"id": "ext-incomplete"},
            *extra,
        ]
        splits = {
            "train": (train, 1),
            "validation": ([self.med("ext-zero", "Which value is the smallest?", 3)], 0),
            "test": ([self.med("ext-withheld", "PRIVATE_STEM Which is the largest number?", 1, subject="Gynaecology & Obstetrics")], None),
        }
        files = []
        for name, (data, base) in splits.items():
            file = self.external / f"{name}.jsonl"
            files.append({"name": name, "file": file.name, "rows": len(data),
                          "sha256": write_lines(file, data), "keyBase": base})
        obj = {"dataset": "MedMCQA", "revision": "synthetic", "scope": "complete",
               "format": "medmcqa-jsonl", "privateProcessingAuthorized": authorized,
               "permissionRef": "synthetic fixture authored for this test", "splits": files}
        self.manifest.write_text(json.dumps(obj), encoding="utf-8")
        return obj

    def run_comparison(self, *extra, out="results"):
        return subprocess.run(
            [sys.executable, "-B", str(REPO / "ops" / "compare-question-banks.py"), "--recall-dir", str(self.recall),
             "--output-dir", str(self.root / out), *[str(arg) for arg in extra]],
            capture_output=True, text=True, check=False,
        )

    def test_full_comparison_is_deterministic_and_keeps_unverified_versions_private(self):
        self.create_manifest()
        release = self.root / "release.json"
        release.write_text(json.dumps({"releaseId": "release-1", "items": [
            {"itemId": "db-item-1", "versionId": "version-1", "sha256": "1" * 64, "kind": "question",
             "sourceId": "q-exact", "conceptId": "MED-arithmetic"},
            {"itemId": "db-item-2", "versionId": "version-2", "sha256": "2" * 64, "kind": "question",
             "sourceId": "live-only", "conceptId": "MED-arithmetic"},
            {"itemId": "db-note-1", "versionId": "note-1", "sha256": "3" * 64, "kind": "note"},
        ]}), encoding="utf-8")
        args = ("--medmcqa-manifest", self.manifest, "--release-snapshot", release)
        result = self.run_comparison(*args)
        self.assertEqual(result.returncode, 0, result.stderr)
        parallel = ("--jobs", "2") if "fork" in multiprocessing.get_all_start_methods() else ()
        result = self.run_comparison(*args, *parallel, out="again")
        self.assertEqual(result.returncode, 0, result.stderr)
        out = self.root / "results"
        for file in out.iterdir():
            self.assertEqual(file.read_bytes(), (self.root / "again" / file.name).read_bytes())
            self.assertNotIn(b"PRIVATE_", file.read_bytes())
        report = json.loads((out / "report.json").read_text())
        self.assertEqual(report["rows"], 10)
        self.assertEqual(report["scope"], "full_declared_comparison")
        self.assertEqual(report["medmcqaReleasePolicy"], "eval_only")
        self.assertEqual(report["releaseQuestionsWithoutRecallSourceRow"], 1)
        self.assertEqual(report["coverageBasis"], "release_snapshot_question_counts")
        ledger = {row["sourceId"]: row for row in read_lines(out / "ledger.jsonl")}
        self.assertEqual(ledger["q-exact"]["releaseBaseline"]["itemId"], "db-item-1")
        self.assertEqual(ledger["ext-exact"]["equivalentTo"], ledger["q-exact"]["ref"])
        self.assertEqual(ledger["ext-key"]["decision"], "hold")
        self.assertEqual(ledger["ext-key"]["conceptId"], "COM-arithmetic")
        self.assertEqual(ledger["ext-withheld"]["conceptId"], "OBG-arithmetic")
        self.assertEqual(ledger["q-key"]["decision"], "hold_existing_conflict")
        self.assertEqual(ledger["ext-withheld"]["decision"], "hold")
        self.assertIn("split_has_no_verified_keys", ledger["ext-withheld"]["blockers"])
        self.assertIn("multiple_choice_needs_complete_key", ledger["ext-multi"]["blockers"])
        self.assertIn("near_cross_bank", ledger["ext-near"]["signals"])
        self.assertIsNone(ledger["ext-near"]["equivalentTo"])
        self.assertIn("incomplete_question", ledger["ext-incomplete"]["blockers"])
        self.assertEqual(ledger["ext-zero"]["family"], ledger["q-key"]["family"])

    def run_queue(self, *extra, comparison="results", out="queue"):
        return subprocess.run(
            [sys.executable, "-B", str(REPO / "ops" / "build-writing-queue.py"),
             "--comparison", str(self.root / comparison), "--recall-dir", str(self.recall),
             "--output-dir", str(self.root / out), *[str(arg) for arg in extra]],
            capture_output=True, text=True, check=False,
        )

    NOVEL = [{"id": "ext-gap", "question": "PRIVATE_STEM Which drug lowers plasma potassium fastest in severe hyperkalaemia?", "cop": 2, "choice_type": "single", "subject_name": "Medicine", "topic_name": "numbers", "opa": "insulin with dextrose", "opb": "calcium gluconate", "opc": "sodium bicarbonate", "opd": "resonium", "exp": "PRIVATE_EXTERNAL_EXPLANATION"},
             {"id": "ext-geo1", "question": "PRIVATE_STEM Pentagon interior angle sum equals what?", "cop": 2, "choice_type": "single", "subject_name": "Medicine", "topic_name": "Geometry", "opa": "540 degrees", "opb": "360 degrees", "opc": "720 degrees", "opd": "180 degrees", "exp": "PRIVATE_EXTERNAL_EXPLANATION"},
             {"id": "ext-geo2", "question": "PRIVATE_STEM Hexagon exterior angles total how much?", "cop": 2, "choice_type": "single", "subject_name": "Medicine", "topic_name": "Geometry", "opa": "full rotation", "opb": "half turn", "opc": "quarter turn", "opd": "double turn", "exp": "PRIVATE_EXTERNAL_EXPLANATION"},
             {"id": "ext-geo3", "question": "PRIVATE_STEM Triangle with sides three four five is which kind?", "cop": 2, "choice_type": "single", "subject_name": "Medicine", "topic_name": "Geometry", "opa": "right angled", "opb": "obtuse", "opc": "equilateral", "opd": "isosceles", "exp": "PRIVATE_EXTERNAL_EXPLANATION"}]

    def test_writing_queue_briefs_gaps_without_source_text(self):
        self.create_manifest(extra=self.NOVEL)
        self.assertEqual(self.run_comparison("--medmcqa-manifest", self.manifest).returncode, 0)
        result = self.run_queue()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.run_queue(out="queue-again").returncode, 0)
        out = self.root / "queue"
        for file in out.iterdir():
            self.assertEqual(file.read_bytes(), (self.root / "queue-again" / file.name).read_bytes())
            self.assertNotIn(b"PRIVATE_", file.read_bytes())
        ledger = {row["sourceId"]: row for row in read_lines(self.root / "results" / "ledger.jsonl")}
        self.assertEqual(ledger["ext-multi"]["topic"], "Arithmetic")
        briefs = {brief["conceptId"]: brief for brief in read_lines(out / "writing-queue.jsonl")}
        # Rows Recall already covers (exact copies, close variants, key conflicts) are not demand.
        refs = {ref for brief in briefs.values() for ref in brief["sourceRefs"]}
        for covered in ("ext-exact", "ext-near", "ext-key", "ext-zero", "ext-multi"):
            self.assertNotIn(ledger[covered]["ref"], refs)
        med = briefs["MED-arithmetic"]
        self.assertEqual(med["sourceRefs"], [ledger["ext-gap"]["ref"]])
        self.assertEqual(med["rank"], 1)
        self.assertEqual(med["existingQuestionCount"], 3)
        self.assertEqual(med["suggestedNewQuestions"], 2)
        self.assertEqual(med["examinedTopics"], ["numbers"])
        # Three uncovered rows on a topic no concept matches suggest a new concept.
        candidates = read_lines(out / "new-topic-candidates.jsonl")
        self.assertEqual([(c["subject"], c["topic"], c["uncoveredSourceRows"]) for c in candidates],
                         [("Medicine", "Geometry", 3)])
        self.assertEqual(med["title"], "Arithmetic")
        self.assertNotIn("question", med)
        self.assertIn("Never copy or paraphrase", (out / "RULES.txt").read_text())
        summary = json.loads((out / "summary.json").read_text())
        self.assertEqual(summary["briefs"], len(briefs))

    def test_writing_queue_refuses_output_inside_checkout_and_reused_dirs(self):
        self.create_manifest()
        self.assertEqual(self.run_comparison("--medmcqa-manifest", self.manifest).returncode, 0)
        inside = subprocess.run(
            [sys.executable, "-B", str(REPO / "ops" / "build-writing-queue.py"), "--comparison",
             str(self.root / "results"), "--recall-dir", str(self.recall), "--output-dir", str(REPO / "queue-out")],
            capture_output=True, text=True, check=False)
        self.assertNotEqual(inside.returncode, 0)
        self.assertIn("outside the Recall checkout", inside.stderr)
        self.assertFalse((REPO / "queue-out").exists())
        self.assertEqual(self.run_queue().returncode, 0)
        again = self.run_queue()
        self.assertNotEqual(again.returncode, 0)
        self.assertIn("new output directory", again.stderr)

    def test_writing_queue_needs_external_rows(self):
        self.assertEqual(self.run_comparison("--recall-only").returncode, 0)
        result = self.run_queue()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("no MedMCQA rows", result.stderr)

    def test_unauthorized_manifest_fails_even_with_unavailable_split_files(self):
        self.create_manifest(authorized=False)
        (self.external / "train.jsonl").unlink()
        result = self.run_comparison("--medmcqa-manifest", self.manifest)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("documented private-processing authorization", result.stderr)
        self.assertFalse((self.root / "results").exists())

    def test_artifact_drift_cannot_write_results(self):
        self.create_manifest()
        with (self.external / "train.jsonl").open("a", encoding="utf-8") as file:
            file.write("\n")
        result = self.run_comparison("--medmcqa-manifest", self.manifest)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checksum or row count", result.stderr)
        self.assertFalse((self.root / "results").exists())


if __name__ == "__main__":
    unittest.main()
