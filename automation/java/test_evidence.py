import subprocess
import sys
import tempfile
from run_suite import wait_for_build
import unittest
from pathlib import Path
import xml.etree.ElementTree as ET

from evidence import artifact, parse, reconcile


class EvidenceTests(unittest.TestCase):
    scope = {"run": "123", "attempt": 1}
    suite = "RefundReplayTest"

    def setUp(self):
        self.root = ET.fromstring('<testsuite name="lab.refund.RefundReplayTest" tests="1" errors="0" failures="0" skipped="0"><properties><property name="lab.run" value="123"/><property name="lab.attempt" value="1"/></properties><testcase classname="lab.refund.RefundReplayTest" name="repeatPartialRefund" time=".25"/></testsuite>')

    def read(self):
        return parse(ET.tostring(self.root), self.suite, self.scope)

    def test_valid(self):
        self.assertEqual(reconcile(self.read(), 0)["passed"], 1)

    def test_bad_input(self):
        for raw in (b"", b"<", b"<!DOCTYPE a><a/>", b"x" * (1024**2+1)):
            with self.subTest(size=len(raw)), self.assertRaises(Exception):
                parse(raw, self.suite, self.scope)

    def test_empty_suite(self):
        self.root.remove(self.root.find("testcase"))
        self.root.set("tests", "0")
        with self.assertRaises(ValueError): self.read()

    def test_skipped(self):
        ET.SubElement(self.root.find("testcase"), "skipped")
        self.root.set("skipped", "1")
        with self.assertRaises(ValueError): reconcile(self.read(), 0)

    def test_inconsistent(self):
        self.root.set("tests", "9")
        with self.assertRaises(ValueError): self.read()

    def test_duplicate(self):
        self.root.append(self.root.find("testcase"))
        with self.assertRaises(ValueError): self.read()

    def test_error(self):
        ET.SubElement(self.root.find("testcase"), "error")
        self.root.set("errors", "1")
        self.assertEqual(reconcile(self.read(), 1)["failed"], 1)
        with self.assertRaises(ValueError): reconcile(self.read(), 0)

    def test_foreign(self):
        with self.assertRaises(ValueError): parse(ET.tostring(self.root), self.suite, {"run": "other"})

    def test_process_failure(self):
        with self.assertRaises(ValueError): reconcile(self.read(), 1)

    def test_timeout(self):
        with tempfile.TemporaryFile() as stream:
            from run_suite import launch
            import os
            proc = launch([sys.executable, "-c", "import time; time.sleep(30)"], Path.cwd(), os.environ, stream)
            with self.assertRaises(subprocess.TimeoutExpired):
                wait_for_build(proc, .1)
            self.assertIsNotNone(proc.poll())

    def test_cleanup_denied(self):
        from unittest.mock import Mock, patch
        from run_suite import CleanupUnconfirmed
        process = Mock()
        process.wait.side_effect = subprocess.TimeoutExpired("fixed", .1)
        with patch("run_suite.stop_tree", side_effect=OSError("denied")), self.assertRaises(CleanupUnconfirmed):
            wait_for_build(process, .1)

    def test_timeout_with_descendant(self):
        import os
        import socket
        import time
        from run_suite import launch
        child = "import socket,time;s=socket.socket();s.bind(('127.0.0.1',0));s.listen();print(s.getsockname()[1],flush=True);time.sleep(45)"
        parent = "import subprocess,sys;subprocess.run([sys.executable,'-c',sys.argv[1]],check=True)"
        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp) / "port"
            with log.open("wb") as handle:
                proc = launch([sys.executable, "-c", parent, child], Path.cwd(), os.environ, handle)
                try:
                    for _ in range(100):
                        if log.read_bytes().strip(): break
                        time.sleep(.05)
                    port = int(log.read_text().strip())
                    with socket.create_connection(("127.0.0.1", port), timeout=1): pass
                    with self.assertRaises(subprocess.TimeoutExpired): wait_for_build(proc, .1)
                    with self.assertRaises(OSError): socket.create_connection(("127.0.0.1", port), timeout=1)
                finally:
                    from run_suite import stop_tree
                    stop_tree(proc)

    def test_missing_file(self):
        with tempfile.TemporaryDirectory() as root, self.assertRaises(ValueError):
            artifact(Path(root).resolve() / "absent.xml", Path(root).resolve())


if __name__ == "__main__":
    unittest.main()
