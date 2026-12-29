import json
from pathlib import Path
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET

from evidence import bounded, newman_status, xml_rows
from processes import BoundedProcess
from run import inherited


XML = b'<testsuites tests="1"><testsuite tests="1" failures="0"><testcase name="example" time="0.2"/></testsuite></testsuites>'


class EvidenceControls(unittest.TestCase):
    def test_valid_xml(self):
        self.assertEqual(xml_rows(XML, "newman"), {"example": ("PASSED", 200)})

    def test_invalid_xml(self):
        for data in (b"", b"<", b'<!DOCTYPE testsuites><testsuites tests="0"/>',
                     b'<testsuites tests="0"/>', XML.replace(b'tests="1"',b'tests="0"')):
            with self.subTest(data=data), self.assertRaises((ValueError, ET.ParseError)):
                xml_rows(data, "newman")

    def test_inconsistent_outcome(self):
        raw = XML.replace(b'failures="0"', b'failures="1"').replace(
            b'time="0.2"/>', b'time="0.2"><failure/><skipped/></testcase>')
        with self.assertRaises(ValueError): xml_rows(raw, "newman")

    def test_duplicates(self):
        raw = XML.replace(b'tests="1"',b'tests="2"').replace(
            b'</testsuite>',b'<testcase name="example" time="0.2"/></testsuite>')
        with self.assertRaises(ValueError): xml_rows(raw, "newman")

    def test_missing_or_oversized(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp).resolve() / "report.xml"
            with self.assertRaises(ValueError): bounded(path)
            path.write_bytes(b"x" * (2**21 + 1))
            with self.assertRaises(ValueError): bounded(path)

    def test_newman_count_and_failure_consistency(self):
        data = dict(run=dict(executions=[dict(assertions=[dict(assertion="example")],response={"code":200})],
                             stats={"assertions":{"total":1,"failed":0,"pending":0}},failures=[]))
        self.assertEqual(newman_status(json.dumps(data)), {"example":"PASSED"})
        data["run"]["failures"].append({})
        with self.assertRaises(ValueError): newman_status(json.dumps(data))

    def test_foreign_newman_invocation(self):
        data = dict(environment={"values":[{"key":"lab_invocation","value":"older-run"}]},
                    run=dict(executions=[dict(assertions=[dict(assertion="example")],response={"code":200})],
                             stats={"assertions":{"total":1,"failed":0,"pending":0}},failures=[]))
        self.assertEqual(newman_status(json.dumps(data), "older-run"), {"example":"PASSED"})
        with self.assertRaisesRegex(ValueError, "foreign Newman run"):
            newman_status(json.dumps(data), "current-run")

    def test_timeout(self):
        child = BoundedProcess([sys.executable, "-c", "import time; time.sleep(30)"], Path.cwd(), inherited())
        try:
            with self.assertRaises(TimeoutError): child.wait(.1)
        finally:
            child.stop()
        self.assertIsNotNone(child.process.poll())

    def test_output_limit(self):
        child = BoundedProcess([sys.executable, "-c", "import time; print('x' * 3000, flush=True); time.sleep(30)"], Path.cwd(), inherited(), limit=64)
        try:
            with self.assertRaisesRegex(RuntimeError, "output limit"): child.wait(5)
        finally:
            child.stop()


if __name__ == "__main__":
    unittest.main()
