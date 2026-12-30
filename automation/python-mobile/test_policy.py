"""Test process classification without replacing the functional suites."""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

from run_lab import BoundedProcess, ROOT, dispatch, execute, inherited


class ExecutionPolicy(unittest.TestCase):
    def test_real_child_times_out_and_can_be_stopped(self):
        process = BoundedProcess([sys.executable, "-c", "import time; time.sleep(30)"], ROOT, inherited())
        try:
            with self.assertRaises(TimeoutError):
                process.wait(.1)
        finally:
            process.stop()
        self.assertIsNotNone(process.process.poll())

    def test_infrastructure_timeout_is_not_passed(self):
        service, runner = Mock(), Mock(output=b"")
        runner.wait.side_effect = TimeoutError("controlled timeout")
        self._check_outcome(service, runner, "TIMED_OUT", "TIMEOUT")

    def test_cleanup_failure_is_uncertain(self):
        service, runner = Mock(), Mock(output=b"")
        runner.wait.side_effect = TimeoutError("controlled timeout")
        service.stop.side_effect = OSError("controlled cleanup failure")
        self._check_outcome(service, runner, "EFFECT_UNKNOWN", "CLEANUP_UNCONFIRMED")

    def _check_outcome(self, service, runner, status, code):
        with tempfile.TemporaryDirectory() as tmp, \
                patch("run_lab.start_application", return_value=(service, "http://127.0.0.1:1")), \
                patch("run_lab.BoundedProcess", return_value=runner):
            receipt = dict(executionStatus="FAILED", resultSummary={}, artifacts=[])
            execute("python", "test-invocation", Path(tmp).resolve(), receipt)
        self.assertEqual(receipt["executionStatus"], status)
        self.assertEqual(receipt["resultSummary"], dict(executedCases=0,passed=0,failed=0,validationCode=code))
        self.assertNotIn("exitCode", receipt)
        service.stop.assert_called_once()
        runner.stop.assert_called_once()

    def test_missing_node_records_infrastructure_failure(self):
        with patch("run_lab.shutil.which", return_value=None):
            directory, receipt = dispatch("python", True)
        self.assertTrue((directory / "receipt.json").is_file())
        self.assertEqual(receipt["executionStatus"], "FAILED")
        self.assertEqual(receipt["resultSummary"]["validationCode"], "INCOMPLETE")
        self.assertEqual(receipt["resultSummary"]["executedCases"], 0)

    def test_denied_execution_never_starts_a_child(self):
        with patch("run_lab.execute") as execute_mock:
            _, receipt = dispatch("python", False)
        execute_mock.assert_not_called()
        self.assertEqual(receipt["executionStatus"], "DENIED")
        self.assertEqual(receipt["artifacts"], [])


if __name__ == "__main__":
    os.chdir(ROOT)
    unittest.main()
