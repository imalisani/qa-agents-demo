"""Normalize three native reporter dialects into sanitized invocation evidence."""
import base64
from collections import Counter
from datetime import datetime
from decimal import Decimal
from hashlib import sha256
import json
import re
import xml.etree.ElementTree as ET

LIMIT = 2 * 1024**2
CLASSES = {
    "setup": (None, "SETUP"),
    "teardown": (None, "SETUP"),
    "RF-T18-order": ("RF-T18", "REAL_API"),
    "RF-T02-create": ("RF-T02", "REAL_API"),
    "RF-T04-replay": ("RF-T04", "REAL_API"),
    "RF-T04-balance": ("RF-T04", "REAL_API"),
    "RF-T04-history": ("RF-T04", "REAL_API"),
    "RF-T13-invalid": ("RF-T13", "REAL_API"),
    "RF-T22-real-partial": ("RF-T22", "REAL_UI"),
    "RF-T20-real-over-limit": ("RF-T20", "REAL_UI"),
    "JS-S01-stub-and-recovery": ("JS-S01", "STUBBED_THEN_REAL"),
    "JS-N01-intentional": ("JS-N01", "NEGATIVE_CONTROL"),
    "JS-W01-diagnostic": ("JS-W01", "NEGATIVE_CONTROL"),
}
MATRIX = {
    "cypress": {"RF-T22-real-partial", "RF-T20-real-over-limit", "JS-S01-stub-and-recovery"},
    "newman": {"setup", "teardown", "RF-T18-order", "RF-T02-create", "RF-T04-replay",
               "RF-T04-balance", "RF-T04-history", "RF-T13-invalid"},
    "webdriverio": {"RF-T20-real-over-limit"},
}
NEGATIVE = {"newman": "JS-N01-intentional", "webdriverio": "JS-W01-diagnostic"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def bounded(path):
    require(path.is_file() and path.resolve() == path, "unsafe or missing report")
    with path.open("rb") as handle:
        raw = handle.read(LIMIT + 1)
    require(0 < len(raw) <= LIMIT, "report size")
    return raw


def inventory(runner, mode):
    ids = MATRIX[runner].copy()
    if mode == "negative":
        ids.remove({"newman": "RF-T18-order", "webdriverio": "RF-T20-real-over-limit"}[runner])
        ids.add(NEGATIVE[runner])
    return ids


def write(path, data):
    path.write_bytes((json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8"))


def xml_rows(raw, runner):
    text = raw.decode("utf-8")
    require(not re.search(r"<!\s*(DOCTYPE|ENTITY)", text, re.I) and "\x00" not in text, "unsafe XML")
    root = ET.fromstring(text)
    require(root.tag == "testsuites" and all(s.tag == "testsuite" for s in root), "XML structure")
    require(sum(1 for _ in root.iter()) <= 512, "XML element count")
    rows = {}
    nodes = [root, *list(root)]
    for node in nodes:
        cases = list(node.iterfind(".//testcase"))
        require(int(node.get("tests", "-1")) == len(cases), "XML case count")
        for tag, attr in (("failure", "failures"), ("error", "errors"), ("skipped", "skipped")):
            total = sum(case.find(tag) is not None for case in cases)
            if attr in node.attrib or node is not root:
                require(int(node.get(attr, "0")) == total, "XML status count")
    for case in root.findall("testsuite/testcase"):
        name = case.attrib["name"]
        case_id = case.attrib["classname"] if runner == "cypress" else name
        if runner == "webdriverio":
            case_id = name.replace(" ", "-")
        outcomes = [child.tag for child in case if child.tag in {"failure", "error", "skipped"}]
        require(len(outcomes) <= 1 and case_id not in rows, "duplicate or contradictory XML result")
        elapsed = Decimal(case.attrib["time"])
        require(elapsed.is_finite() and 0 <= elapsed <= 240, "case duration")
        state = {"failure":"FAILED", "error":"FAILED", "skipped":"SKIPPED"}.get(next(iter(outcomes), ""), "PASSED")
        rows[case_id] = (state, int(elapsed * 1000))
    require(bool(rows), "empty report")
    return rows


def newman_status(raw, invocation=None):
    data = json.loads(raw)
    if invocation is not None:
        values = [v["value"] for v in data["environment"]["values"] if v["key"] == "lab_invocation"]
        require(values == [invocation], "foreign Newman run")
    run = data["run"]
    assertions = {}
    for execution in run["executions"]:
        require(len(execution["assertions"]) == 1, "assertion inventory")
        check = execution["assertions"][0]
        case_id = check["assertion"]
        require(case_id not in assertions and execution.get("response", {}).get("code") is not None,
                "duplicate assertion or absent response")
        status = "FAILED" if "error" in check else "SKIPPED" if check.get("skipped") else "PASSED"
        assertions[case_id] = status
    expected = Counter(assertions.values())
    stats = run["stats"]
    require(stats["assertions"] == {"total":len(assertions), "failed":expected["FAILED"], "pending":expected["SKIPPED"]},
            "JSON assertion counts")
    require(len(run["failures"]) == expected["FAILED"] and all(
        failure["error"]["name"] == "AssertionError" for failure in run["failures"]
    ), "unreconciled Newman failure")
    return assertions


def receipt_ref(path, media_type):
    raw = bounded(path)
    return {"id": path.name, "sha256": sha256(raw).hexdigest(), "bytes": len(raw), "mediaType": media_type}


def normalize(directory, observation):
    from run import utc

    scope = observation["scope"]
    runner, mode = observation["runner"], observation["mode"]
    require(directory.name == scope["invocationId"], "foreign observation")
    state = observation["executionStatus"]
    validation = observation["problem"]
    cases, links = [], []
    browser = None
    if state == "COMPLETED":
        name = "webdriverio.junit.xml" if runner == "webdriverio" else "native.junit.xml"
        try:
            raw_xml = bounded(directory / name)
            observed = xml_rows(raw_xml, runner)
            require(set(observed) == inventory(runner, mode), "missing or unexpected runner identity")
            outcomes = {name: state for name, (state, _) in observed.items()}
            if mode == "negative" and runner in NEGATIVE:
                negative = [item for item in ET.fromstring(raw_xml).findall(".//testcase/failure")]
                expected = {"newman": "expected 200 to equal 418", "webdriverio": "Intentional diagnostic control"}
                require(len(negative) == 1 and negative[0].get("message") == expected[runner],
                        "intentional failure absent")
            if runner == "newman":
                require(outcomes == newman_status(bounded(directory / "native.json"), directory.name), "JSON/XML divergence")
            elif runner == "cypress":
                data = json.loads(bounded(directory / "native.json"))
                rows = data["tests"]
                browser = data["browser"]
                require(re.fullmatch(r"[0-9.]{3,40}", browser) is not None, "browser version")
                require(data["invocation"] == directory.name and len(rows) == len(outcomes) and
                        outcomes == {test["id"]:test["status"].upper() for test in rows}, "JSON/XML divergence or foreign run")
            else:
                tree = ET.fromstring(raw_xml)
                require(all(suite.get("name") == directory.name for suite in tree), "foreign WebdriverIO run")
                browser = tree.find(".//property[@name='capabilities']").attrib["value"]
                require(re.fullmatch(r"chrome\.[0-9_]+\.[a-z]+", browser) is not None, "browser version")
            failed = {name for name, status in outcomes.items() if status == "FAILED"}
            require("SKIPPED" not in outcomes.values(), "mandatory scenario skipped")
            require(observation["exitCode"] == (1 if failed else 0) or
                    (runner == "cypress" and failed and observation["exitCode"] == len(failed)),
                    "exit contradicts report")
            validation = "TEST_FAILURE" if failed else "OK"
            for name, (status, millis) in observed.items():
                logical_id, execution_type = CLASSES[name]
                cases.append(dict(runnerTestId=name, logicalScenarioId=logical_id, classification=execution_type,
                                  durationMs=millis, result=status))
        except (ValueError, ArithmeticError, KeyError, TypeError, AttributeError, ET.ParseError, RecursionError):
            state, validation = "FAILED", "INVALID_EVIDENCE"
            cases = []

    report = directory / "results.json"
    write(report, dict(scope=scope, runner=runner, version=observation["version"], suite=mode,
                       language="TypeScript" if runner == "cypress" else "JavaScript", browser=browser,
                       dataClass="SYNTHETIC", diagnostic=validation, executionStatus=state,
                       exitCode=observation["exitCode"], durationMs=observation["observedDurationMs"], cases=cases))
    links.append(receipt_ref(report, "application/json"))
    if cases:
        sanitized = ET.Element("testsuite", {
            "name":runner, "tests":str(len(cases)), "invocation":scope["invocationId"],
            "commit":scope["commitSha"], "run":scope["runId"], "attempt":str(scope["attempt"]),
            "environment":scope["environmentRef"], "failures":str(sum(row["result"]=="FAILED" for row in cases))
        })
        for row in cases:
            case = ET.SubElement(sanitized, "testcase", {
                "name":row["runnerTestId"], "time":str(Decimal(row["durationMs"]) / 1000),
            })
            if row["result"] == "FAILED":
                ET.SubElement(case, "failure")
        junit = directory / "results.junit.xml"
        ET.ElementTree(sanitized).write(junit, encoding="utf-8", xml_declaration=True)
        links.append(receipt_ref(junit, "text/plain"))
    screenshots = []
    for png in sorted((directory / "screenshots").rglob("*.png"))[:3]:
        try:
            raw = bounded(png)
            if raw.startswith(b"\x89PNG\r\n\x1a\n") and len(raw) <= 400_000:
                screenshots.append({"file": png.name, "data": base64.b64encode(raw).decode("ascii")})
        except (ValueError, OSError):
            continue
    if screenshots:
        attachment = directory / "screenshots.json"
        write(attachment, dict(encoding="base64", mediaType="image/png", images=screenshots))
        links.append(receipt_ref(attachment, "application/json"))

    from uuid import uuid4
    start, end = observation["started"], observation["ended"]
    duration = datetime.fromisoformat(end.replace("Z", "+00:00")) - datetime.fromisoformat(start.replace("Z", "+00:00"))
    receipt = dict(scope, schemaVersion=1, receiptId=uuid4().hex, producer={"id":"lab-" + runner,"version":"1"},
        recordedAt=utc(), startedAt=start, endedAt=end, durationMs=round(duration.total_seconds()*1000),
        mode="REAL_EXECUTION", dataClass="SYNTHETIC", executionStatus=state, artifacts=links,
        resultSummary=dict(executedCases=len(cases), passed=sum(row["result"]=="PASSED" for row in cases),
                           failed=sum(row["result"]=="FAILED" for row in cases), validationCode=validation),
        limitations=["Operator checkout and disposable CI runner are trusted."])
    if observation["exitCode"] is not None:
        receipt["exitCode"] = observation["exitCode"]
    write(directory / "receipt.json", receipt)
    return receipt
