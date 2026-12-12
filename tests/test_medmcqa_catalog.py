from pathlib import Path
import runpy
import unittest


LOADER = Path(__file__).resolve().parents[1] / "ops" / "load-medmcqa-catalog.py"
source_answer = runpy.run_path(str(LOADER))["source_answer"]


class SourceAnswerTests(unittest.TestCase):
    def setUp(self):
        self.row = dict(cop=2, choice_type="multi", opa="One", opb="Two", opc="Three", opd="Four")

    def test_benchmark_keys_single_and_multi_by_option_index(self):
        for kind in ("single", "multi"):
            with self.subTest(kind=kind):
                self.assertEqual(source_answer(dict(self.row, choice_type=kind), 1), 1)

    def test_duplicate_distractors_preserve_the_unique_key(self):
        self.assertEqual(source_answer(dict(self.row, opc="  one "), 1), 1)
        self.assertIsNone(source_answer(dict(self.row, opd="  two "), 1))

    def test_withheld_or_invalid_keys_remain_unscored(self):
        self.assertIsNone(source_answer(self.row, None))
        for key in (None, True, 0, 5):
            self.assertIsNone(source_answer(dict(self.row, cop=key), 1))
