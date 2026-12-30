"""Independent inventory and oracle for Entrega 09 evidence."""
import base64
from copy import deepcopy
from hashlib import sha256
import json
import re
from xml.dom.minidom import parseString

API = {
    "test_RF_T02_rounding[one-cent]": "RF-T02",
    "test_RF_T02_rounding[half-cent-tie]": "RF-T02",
    "test_RF_T02_rounding[non-tie]": "RF-T02",
    "test_RF_T13_invalid_without_side_effect[zero]": "RF-T13",
    "test_RF_T13_invalid_without_side_effect[negative]": "RF-T13",
    "test_RF_T13_invalid_without_side_effect[fraction]": "RF-T13",
}
MOBILE = {
    "test_MOB01_initial_and_valid": "MOB01",
    "test_MOB02_invalid_amount": "MOB02",
    "test_MOB03_restart_and_restore": "MOB03",
}
EXPECTED = {"python":API, "android":MOBILE, "android-control":{"test_MOB_C01_deliberate_failure":"MOB-C01"}}
REQUIRED = {"pytest.xml", "results.json", "pytest.log"}
DIAGNOSTIC = {"capture.json", "appium.log", "device.log"}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def check(profile, receipt, files, expected_scope, expected_apk=None):
    expected = EXPECTED[profile]
    negative = profile == "android-control"
    require(all(receipt.get(k) == v for k, v in expected_scope.items()), "receipt provenance")
    require(receipt["producer"] == {"id":"lab-" + profile,"version":"1"} and
            receipt["dataClass"] == "SYNTHETIC" and receipt["mode"] == "REAL_EXECUTION", "identity or classification")
    require(receipt["executionStatus"] == "COMPLETED" and receipt["exitCode"] == int(negative), "exit or execution state")
    refs = receipt["artifacts"]
    ids = {artifact["id"] for artifact in refs}
    mandatory = REQUIRED | (DIAGNOSTIC if negative else set())
    require(mandatory <= ids == set(files) and len(ids) == len(refs), "missing or duplicate artifact")
    for artifact in refs:
        blob = files[artifact["id"]]
        require(0 < len(blob) <= 2**21 and len(blob) == artifact["bytes"] and
                sha256(blob).hexdigest() == artifact["sha256"], "artifact integrity")
    results = json.loads(files["results.json"])
    require(results["invocationId"] == expected_scope["invocationId"] and results["profile"] == profile, "mixed run")
    require(set(results["cases"]) == set(expected), "unexpected case inventory")
    content = files["pytest.xml"].decode("utf-8")
    require(not re.search(r"<!\s*(DOCTYPE|ENTITY)|\x00", content, re.I), "invalid XML construct")
    tree = parseString(content)
    suites = tree.getElementsByTagName("testsuite")
    require(len(suites) == 1 and suites[0].getAttribute("tests") == str(len(expected)) and
            suites[0].getAttribute("failures") == str(int(negative)) and
            suites[0].getAttribute("errors") == suites[0].getAttribute("skipped") == "0", "JUnit counters")
    origin = [n.getAttribute("value") for n in tree.getElementsByTagName("property")
              if n.getAttribute("name") == "lab.invocation"]
    require(origin == [expected_scope["invocationId"]], "JUnit origin")
    rows = list(tree.getElementsByTagName("testcase"))
    require(len(rows) == len(expected) and {row.getAttribute("name") for row in rows} == set(expected), "JUnit inventory")
    for row in rows:
        name = row.getAttribute("name")
        mismatches = row.getElementsByTagName("failure")
        require(not row.getElementsByTagName("error") and not row.getElementsByTagName("skipped")
                and len(mismatches) == int(negative), "JUnit result")
        code = "MOB_C01_EXPECTED_FAILURE" if negative else None
        if negative:
            require(code in mismatches[0].getAttribute("message"), "wrong control failure")
        require(results["cases"][name] == {
            "logicalScenarioId":expected[name], "result":"FAILED" if negative else "PASSED", "diagnostic":code
        }, "logical identity or test result")
    if profile != "python":
        device = results["environment"]
        require(device["sdk"] == "35" and device["abi"] == "x86_64" and
                expected_apk and device["apkSha256"] == expected_apk, "unverified emulator or APK")
    if negative:
        img = json.loads(files["capture.json"])
        require(img["mediaType"] == "image/png" and
                base64.b64decode(img["base64"], validate=True).startswith(b"\x89PNG\r\n\x1a\n"), "invalid capture")
    require(receipt["resultSummary"] == dict(executedCases=len(expected), passed=len(expected)-int(negative),
            failed=int(negative), validationCode="TEST_FAILURE" if negative else "OK"), "receipt counters")


def rewrite(receipt, files, key, edit):
    data = json.loads(files[key])
    edit(data)
    raw = json.dumps(data).encode("utf-8")
    files[key] = raw
    next(ref for ref in receipt["artifacts"] if ref["id"] == key).update(bytes=len(raw), sha256=sha256(raw).hexdigest())


def mutations(profile, receipt, files, scope, expected_apk=None):
    def bad_xml_counters(r, f):
        raw = f["pytest.xml"].replace(b'errors="0"', b'errors="1"', 1)
        require(raw != f["pytest.xml"], "fixture missing errors counter")
        f["pytest.xml"] = raw
        next(ref for ref in r["artifacts"] if ref["id"] == "pytest.xml").update(
            bytes=len(raw), sha256=sha256(raw).hexdigest())
    cases = lambda results: next(iter(results["cases"].values()))
    scenarios = {
        "missing": lambda r, f: f.pop("pytest.xml"),
        "junit_counters": bad_xml_counters,
        "wrong_hash": lambda r, f: r["artifacts"][0].update(sha256="0"*64),
        "wrong_identity": lambda r, f: rewrite(r,f,"results.json",lambda d: cases(d).update(logicalScenarioId="MOB99")),
        "mixed_run": lambda r, f: rewrite(r,f,"results.json",lambda d: d.update(invocationId="older-run")),
        "wrong_exit": lambda r, f: r.update(exitCode=1-r["exitCode"]),
        "uncertain_as_success": lambda r, f: r.update(executionStatus="EFFECT_UNKNOWN"),
    }
    if expected_apk:
        scenarios["wrong_apk"] = lambda r, f: rewrite(r, f, "results.json", lambda d: d["environment"].update(apkSha256="0"*64))
    if profile == "android-control":
        scenarios["failed_assertion_as_passed"] = lambda r, f: rewrite(
            r, f, "results.json", lambda d: cases(d).update(result="PASSED"))
    detected = []
    for name, mutate in scenarios.items():
        shadow, artifacts = deepcopy(receipt), files.copy()
        mutate(shadow, artifacts)
        try:
            check(profile, shadow, artifacts, scope, expected_apk)
        except ValueError:
            detected.append(name)
    require(len(detected) == len(scenarios), "mutation escaped")
    return detected
