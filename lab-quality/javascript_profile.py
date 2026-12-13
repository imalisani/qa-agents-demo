"""Independent oracle for JavaScript automation receipts and sanitized reports."""
import base64
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import re
import xml.etree.ElementTree as XML

# Runner-specific identity, scenario ID, execution class.
CYPRESS = {
    "RF-T22-real-partial": ("RF-T22", "REAL_UI"),
    "RF-T20-real-over-limit": ("RF-T20", "REAL_UI"),
    "JS-S01-stub-and-recovery": ("JS-S01", "STUBBED_THEN_REAL"),
}
NEWMAN = {
    "setup": (None, "SETUP"),
    "RF-T18-order": ("RF-T18", "REAL_API"),
    "RF-T02-create": ("RF-T02", "REAL_API"),
    "RF-T04-replay": ("RF-T04", "REAL_API"),
    "RF-T13-invalid": ("RF-T13", "REAL_API"),
    "RF-T04-balance": ("RF-T04", "REAL_API"),
    "RF-T04-history": ("RF-T04", "REAL_API"),
    "teardown": (None, "SETUP"),
}
WEBDRIVER = {"RF-T20-real-over-limit": ("RF-T20", "REAL_UI")}
CASES = {
    ("cypress", "functional"): (CYPRESS, set()),
    ("newman", "functional"): (NEWMAN, set()),
    ("newman", "negative"): (
        {**{k:v for k,v in NEWMAN.items() if k != "RF-T18-order"},
         "JS-N01-intentional": ("JS-N01", "NEGATIVE_CONTROL")}, {"JS-N01-intentional"}
    ),
    ("webdriverio", "functional"): (WEBDRIVER, set()),
    ("webdriverio", "negative"): ({"JS-W01-diagnostic": ("JS-W01", "NEGATIVE_CONTROL")}, {"JS-W01-diagnostic"}),
}


def check(ok, context):
    if not ok:
        raise ValueError(context)


def verify(receipt, files, runner, mode, scope):
    expected, failures = CASES[runner, mode]
    check(receipt["artifacts"] and len(files) == len(receipt["artifacts"]), "artifact inventory")
    check({a["id"] for a in receipt["artifacts"]} == set(files), "artifact identity")
    for link in receipt["artifacts"]:
        raw = files[link["id"]]
        check(0 < len(raw) <= 2**21 and len(raw) == link["bytes"] and sha256(raw).hexdigest() == link["sha256"],
              "artifact integrity")
    report = json.loads(files["results.json"])
    check(all(receipt[key] == value for key, value in scope.items()) and report["scope"] == scope, "scope")
    check(report["runner"] == runner and report["suite"] == mode and report["dataClass"] == "SYNTHETIC"
          and receipt["dataClass"] == "SYNTHETIC" and receipt["mode"] == "REAL_EXECUTION"
          and receipt["producer"] == {"id":"lab-" + runner,"version":"1"}, "identity")
    required_exit = 1 if failures else 0
    check(receipt["executionStatus"] == report["executionStatus"] == "COMPLETED"
          and receipt["exitCode"] == report["exitCode"] == required_exit, "process outcome")
    observed = {}
    for case in report["cases"]:
        test_id = case["runnerTestId"]
        check(test_id not in observed, "duplicate identity")
        observed[test_id] = case
    check(set(observed) == set(expected), "mandatory scenarios")
    xml = files["results.junit.xml"].decode("utf-8")
    check(not re.search(r"<!|\x00", xml), "unexpected XML declaration")
    junit = XML.fromstring(xml)
    check(junit.tag == "testsuite" and junit.attrib == dict(
        name=runner, tests=str(len(expected)), failures=str(len(failures)), commit=scope["commitSha"],
        run=scope["runId"], attempt=str(scope["attempt"]), environment=scope["environmentRef"],
        invocation=scope["invocationId"]), "JUnit provenance and counters")
    xml_cases = {row.get("name"):row for row in junit}
    check(len(junit) == len(xml_cases) and set(xml_cases) == set(expected), "JUnit identity")
    for test_id, (logical_id, classification) in expected.items():
        result = "FAILED" if test_id in failures else "PASSED"
        row = xml_cases[test_id]
        case = observed[test_id]
        check([child.tag for child in row] == (["failure"] if result=="FAILED" else [])
              and row.tag == "testcase" and round(float(row.attrib["time"])*1000) == case["durationMs"]
              and case["result"] == result and case["logicalScenarioId"] == logical_id
              and case["classification"] == classification, "JUnit/results contradiction")
    check(receipt["resultSummary"] == dict(executedCases=len(expected), failed=len(failures),
          passed=len(expected)-len(failures), validationCode="TEST_FAILURE" if failures else "OK"), "receipt counts")
    if (runner, mode) == ("webdriverio", "negative"):
        check("screenshots.json" in files, "diagnostic screenshot missing")
        data = json.loads(files["screenshots.json"])
        check(len(data["images"]) == 1 and data["images"][0]["file"] == "webdriverio-failure.png",
              "unexpected diagnostic screenshot")
        png = base64.b64decode(data["images"][0]["data"], validate=True)
        check(len(png) > 32 and png.startswith(b"\x89PNG\r\n\x1a\n"), "invalid PNG diagnostic")


def run_mutations(evidence, cases, scopes):
    def edit(items, key, change, target="results.json"):
        receipt, files = items[key]
        data = json.loads(files[target])
        change(data)
        raw = json.dumps(data).encode("utf-8")
        files[target] = raw
        ref = next(item for item in receipt["artifacts"] if item["id"] == target)
        ref.update(bytes=len(raw), sha256=sha256(raw).hexdigest())

    c, nn = ("cypress", "functional"), ("newman", "negative")
    mutations = [
        ("empty_false_green", c, lambda items: edit(items,c,lambda r:r.update(cases=[]))),
        ("omission", c, lambda items: edit(items,c,lambda r:r["cases"].pop())),
        ("assertion_false_green", nn, lambda items: edit(items,nn,lambda r:next(
            row for row in r["cases"] if row["result"]=="FAILED").update(result="PASSED"))),
        ("hash", c, lambda items: items[c][0]["artifacts"][0].update(sha256="0"*64)),
        ("duplicate", c, lambda items: edit(items,c,lambda r:r["cases"].append(r["cases"][0]))),
        ("foreign_run", c, lambda items: edit(items,c,lambda r:r["scope"].update(runId="foreign"))),
        ("stub_as_real", c, lambda items: edit(items,c,lambda r:next(
            row for row in r["cases"] if row["classification"]=="STUBBED_THEN_REAL").update(classification="REAL_UI"))),
    ]
    detected = []
    for name, key, mutate in mutations:
        copies = deepcopy(evidence)
        mutate(copies)
        try:
            verify(*copies[key], *key, scopes[key])
        except ValueError:
            detected.append(name)
    check(len(detected) == len(mutations), "audit mutation escaped")
    return {"detected":detected, "executions":cases, "passed":len(detected), "total":len(mutations)}


def load_evidence(directory):
    receipt = json.loads((directory / "receipt.json").read_bytes())
    files = {}
    for ref in receipt["artifacts"]:
        name = ref["id"]
        check(name in {"results.json", "results.junit.xml", "screenshots.json"}, "unlisted artifact")
        path = directory / name
        check(path.resolve() == path and path.is_file(), "unsafe or absent file")
        with path.open("rb") as handle:
            files[name] = handle.read(2**21 + 1)
    return receipt, files
