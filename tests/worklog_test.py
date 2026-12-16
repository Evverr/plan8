"""Run with python3 tests/worklog_test.py. Never touch the working journal."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class WorklogTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "scripts").mkdir()
        script = Path(__file__).resolve().parents[1] / "scripts/worklog.py"
        shutil.copy(script, self.root / "scripts")

    def launch(self, chat, *args):
        return subprocess.Popen(
            [sys.executable, "scripts/worklog.py", *args], cwd=self.root,
            env={**os.environ, "CODEX_THREAD_ID": chat},
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

    def run_ok(self, chat, *args):
        proc = self.launch(chat, *args)
        output = proc.communicate(timeout=10)[0]
        self.assertEqual(proc.returncode, 0, output)
        return output

    def race(self, first, second):
        workers = [self.launch(chat, "start", chat, path)
                   for chat, path in (("one", first), ("two", second))]
        for proc in workers:
            proc.communicate(timeout=10)
        return [proc.returncode for proc in workers]

    def test_parallel_entries_survive(self):
        self.assertEqual(self.race("a.ts", "b.ts"), [0, 0])
        status = self.run_ok("one")
        self.assertIn("one — one — a.ts", status)
        self.assertIn("two — two — b.ts", status)
        self.assertEqual(status.count("| В работе |"), 2)

    def test_one_winner_then_release(self):
        codes = self.race("src/Area.ts", "./src/area.ts")
        self.assertEqual(sorted(codes), [0, 1])
        winner, other = ("one", "two") if codes[0] == 0 else ("two", "one")
        self.run_ok(winner, "note", "A | B\nрешение")
        proc = self.launch(other, "start", "busy", "src/area.ts")
        self.assertIn("Пересечение", proc.communicate(timeout=10)[0])
        self.assertEqual(proc.returncode, 1)
        self.run_ok(winner, "done", "Проверено")
        self.run_ok(other, "start", "next", "src/area.ts")
        self.assertIn("A &#124; B решение", self.run_ok(other))

    def test_extension_and_exclusive_runs(self):
        self.run_ok("one", "start", "task", "a.ts")
        self.run_ok("one", "start", "extended", "@e2e")
        self.assertIn("a.ts, @e2e", self.run_ok("two"))
        for path in ("a.ts", "@e2e", "@all"):
            proc = self.launch("two", "start", "busy", "b.ts", path)
            self.assertIn("Пересечение", proc.communicate(timeout=10)[0])
            self.assertEqual(proc.returncode, 1)
        self.assertNotIn("b.ts", self.run_ok("one"))
        self.run_ok("one", "pause", "Продолжу позже")
        self.run_ok("two", "start", "publish", "@all")
        proc = self.launch("one", "start", "other", "b.ts")
        self.assertIn("Пересечение", proc.communicate(timeout=10)[0])


if __name__ == "__main__":
    unittest.main()
