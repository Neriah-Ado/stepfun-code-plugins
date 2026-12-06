import importlib.util
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "plugins" / "context-compaction" / "skills" / "context-compaction" / "scripts" / "compress_session.py"
SPEC = importlib.util.spec_from_file_location("compress_session", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ContextCompactionTest(unittest.TestCase):
    def test_one_line_keeps_exact_limit_and_ellipsis(self):
        self.assertEqual(MODULE.one_line("a" * 159 + " b", 160), "a" * 159 + " …")
        self.assertEqual(MODULE.one_line("a" * 160, 160), "a" * 160)
        self.assertEqual(MODULE.one_line(" " * 300 + "a", 160), "a")

    def test_jsonl_and_plaintext_are_streamed(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            jsonl = root / "session.jsonl"
            jsonl.write_text('{"role":"user","content":"hello"}\n{"role":"assistant","content":"world"}\n', encoding="utf-8")
            self.assertEqual(list(MODULE.parse_jsonl(jsonl)), [("user", "hello"), ("assistant", "world")])
            text = root / "session.txt"
            text.write_text("user: hello\n\nassistant: world\n", encoding="utf-8")
            self.assertEqual(list(MODULE.parse_plaintext(text)), [("user", "hello"), ("assistant", "world")])


if __name__ == "__main__":
    unittest.main()
