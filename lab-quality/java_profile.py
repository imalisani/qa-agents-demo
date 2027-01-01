"""Independent oracle for publicly reproducible Java suite evidence."""
import copy
from decimal import Decimal
import hashlib
import json
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

EXPECTED = {
    ("RefundApiTest", "fullRefundAtBoundary"): "RF-T16",
    ("RefundApiTest", "invalidAmount(int)[1]"): "RF-T13",
    ("RefundApiTest", "invalidAmount(int)[2]"): "RF-T13",
    ("RefundReplayTest", "repeatPartialRefund"): "RF-T04",
    ("RefundUiTest", "overRefund"): "RF-T20",
    ("RefundUiTest", "reload"): "RF-T22",
}


def check(value, reason):
    if not value:
        raise ValueError(reason)


def audit(directory, receipt, report, run, commit, attempt, *, platform=None):
    scope = {"commit": commit, "run": run, "attempt": attempt, "invocation": directory.name}
    check(report["scope"] == scope and receipt["commitSha"] == commit and receipt["runId"] == run
          and receipt["attempt"] == attempt and receipt["invocationId"] == directory.name, "provenance")
    check(receipt["mode"] == "REAL_EXECUTION" and receipt["executionStatus"] == "COMPLETED"
          and receipt["exitCode"] == 0 and receipt["dataClass"] == "SYNTHETIC", "dispatch")
    check(receipt["producer"] == {"id":"lab-java-suite","version":"1"} and
          receipt["environmentRef"] == "java-" + (platform or sys.platform), "producer or environment")
    observed = {}
    for link in receipt["artifacts"]:
        filename = link["id"]
        check(filename in {"TEST-lab.refund." + s + ".xml" for s, _ in EXPECTED}, "artifact name")
        path = directory / filename
        check(path.resolve() == path and path.stat().st_size <= 1024**2, "artifact boundary")
        raw = path.read_bytes()
        check(hashlib.sha256(raw).hexdigest() == link["sha256"] and len(raw) == link["bytes"], "artifact hash")
        check(b"<!" not in raw and b"\x00" not in raw, "unexpected XML declaration")
        root = ET.fromstring(raw.decode("utf-8"))
        suite = root.attrib["name"].removeprefix("lab.refund.")
        check(filename == "TEST-lab.refund." + suite + ".xml", "suite identity")
        props = {p.get("name"): p.get("value") for p in root.findall("properties/property")}
        check(props == {"lab." + k: str(v) for k, v in scope.items()}, "XML origin")
        rows = root.findall("testcase")
        check(rows and int(root.get("tests")) == len(rows) and
              all(int(root.get(k)) == 0 for k in ("errors", "failures", "skipped")), "suite counts")
        for row in rows:
            identity = (suite, row.get("name"))
            check(row.get("classname") == root.get("name") and not list(row) and identity not in observed,
                  "contradictory case")
            observed[identity] = float(Decimal(row.attrib["time"]))
    check(set(observed) == set(EXPECTED), "mandatory inventory")
    normalized = {c["runnerTestId"]: c for c in report["cases"]}
    check(len(report["cases"]) == len(normalized) == len(EXPECTED), "duplicate or missing record")
    for (suite, name), duration in observed.items():
        row = normalized[suite + "." + name]
        check(row["status"] == "passed" and row["logicalScenarioId"] == EXPECTED[suite, name]
              and duration == row["seconds"], "case result")
    check(receipt["resultSummary"] == {"passed": len(EXPECTED), "failed": 0, "executedCases": len(EXPECTED),
                                      "validationCode": "OK"}, "receipt counts")


def evaluate(directory, run, commit, attempt):
    receipt = json.loads((directory / "receipt.json").read_bytes())
    report = json.loads((directory / "cases.json").read_bytes())
    audit(directory, receipt, report, run, commit, attempt)
    mutations = {
        "empty": lambda r, c: r.update(artifacts=[]),
        "omitted": lambda r, c: c["cases"].pop(),
        "contradictory": lambda r, c: c["cases"][0].update(status="failed"),
        "hash": lambda r, c: r["artifacts"][0].update(sha256="0"*64),
        "duplicate": lambda r, c: c["cases"].append(c["cases"][0]),
        "foreign": lambda r, c: r.update(runId="foreign-run"),
    }
    for name, mutate in mutations.items():
        r, c = copy.deepcopy(receipt), copy.deepcopy(report)
        mutate(r, c)
        try:
            audit(directory, r, c, run, commit, attempt)
        except ValueError:
            continue
        raise ValueError("mutation escaped: " + name)
    print(json.dumps({"cases": len(EXPECTED), "detected": list(mutations), "commit": commit, "run": run}))


if __name__ == "__main__":
    evaluate(Path(sys.argv[1]).resolve(), sys.argv[2], sys.argv[3], int(sys.argv[4]))
