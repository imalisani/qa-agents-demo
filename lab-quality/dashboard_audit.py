"""Independently reconcile a sanitized dashboard against same-attempt CI originals."""
from collections import Counter
from copy import deepcopy
import csv
from hashlib import sha256
import json
from math import ceil
import os
from pathlib import Path
import re
import sys

from java_profile import audit as audit_java

PUBLIC_LIMITATIONS = {
    "Performance values describe the current runner and are not a production SLO.",
    "The external refund provider is simulated and deterministic.",
    "Authentication and authorization are outside the current demo scope.",
    "Trusted local operator; disposable runner for process cleanup.",
    "Trusted operator and disposable runner. Unsigned receipts.",
    "Trusted checkout and disposable CI host.",
    "Operator checkout and disposable CI runner are trusted.",
    "Bounded loopback workload on a disposable Linux runner.",
}


def public_limits(record):
    original = record.get("limitations", [])
    return list(dict.fromkeys(text if text in PUBLIC_LIMITATIONS else "Limitación adicional en la fuente"
                              for text in original))


KEYS = {"schemaVersion", "scope", "sources", "product", "receipts", "executions", "performance", "workflows", "memory", "lab"}
SUITES = ("unit", "functional", "integration", "security", "data", "performance")
RAW_SUITES = ("functional", "integration", "security", "data")
PRODUCT_COUNTS = ("total", "passed", "failed", "skipped", "flaky", "blocked", "notRun",
                  "api", "ui", "accessibility", "integration", "security", "data", "unit")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_bytes())


def suffix_file(root, name):
    matches = list(root.rglob(name))
    require(len(matches) == 1, "ambiguous source file")
    return matches[0]


def no_sensitive(data):
    text = json.dumps(data, ensure_ascii=False)
    require(not re.search(r"(?i)(\b[A-Z]:[\\/]|/(?:home|Users|runner)/|[\w.+%-]+@[\w.-]+\.[a-z]{2,}|"
                          r"postgres(?:ql)?://|https?://|gh[pousr]_[A-Za-z0-9]{15,}|"
                          r"-----BEGIN [A-Z ]*PRIVATE KEY-----|\bbearer\s+[A-Za-z0-9_-]{12,}|"
                          r"[\"'](?:password|token|authorization|cookie)[\"']\s*:|<\/?\w+)", text),
            "sensitive or active content")


def provenance(result, expected, root, inventory):
    require(set(result) == KEYS and result["schemaVersion"] == 1, "unexpected metrics or fields")
    require(result["scope"] == expected, "mixed run provenance")
    seen = set()
    for source in result["sources"]:
        key = source["key"]
        require(re.fullmatch(r"[a-z0-9.-]+", key) and key not in seen, "duplicate source identity")
        seen.add(key)
        name = f"{key}-{expected['runId']}-{expected['attempt']}"
        original = inventory.get(name)
        require(original and source["artifactId"] == str(original["id"])
                and source["expiresAt"] == original["expires_at"], "wrong evidence link")
        require(source["state"] == "PASSED" and not original["expired"], "required source invalid")
        hashes = set()
        for ref in source["files"]:
            path = (root / name / ref["name"]).resolve()
            require(path.is_relative_to(root / name) and ref["name"] not in hashes
                    and sha256(path.read_bytes()).hexdigest() == ref["sha256"], "hash or source path mismatch")
            hashes.add(ref["name"])
        require(hashes, "metric without source")
    for field in ("receipts", "executions", "performance", "workflows", "memory", "lab"):
        require(all(row["source"] in seen for row in result[field]), "unlinked metric")
    require(len({item["id"] for item in result["executions"]}) == len(result["executions"]), "double-counted executions")
    require(len({item["id"] for item in result["receipts"]}) == len(result["receipts"]), "double-counted receipts")


def specs(suites):
    for suite in suites:
        yield from suite.get("specs", [])
        yield from specs(suite.get("suites", []))


def verify_product(data, raw):
    pack = read(raw / "evidence/qa-evidence.json")
    product = data["product"]
    require(product["status"] == pack["status"] and product["gate"] == pack["qualityGate"]["state"]
            and product["complete"] == pack["qualityGate"]["complete"], "altered product verdict")
    require(product["counts"] == {key: pack["tests"][key] for key in PRODUCT_COUNTS}, "incorrect product denominator")
    require(product["source"] == "qa-evidence", "wrong product evidence")
    require(product["limitations"] == public_limits(pack), "limitations discarded")
    require(len(product["gates"]) == 6, "missing gates")
    for suite, row in zip(SUITES, product["gates"]):
        gate = pack["gates"][suite]
        require(row == dict(suite=suite, state=gate["state"], passed=gate.get("passed"),
                           total=gate.get("total")), "product gate altered")
    observed = set()
    expected_runs = {}
    for suite in RAW_SUITES:
        report = read(raw / f"evidence/raw/{suite}.json")
        run = report["config"]["metadata"]["qaEvidence"]["run"]
        require(run == pack["run"], "mixed Playwright runner source")
        for spec in specs(report["suites"]):
            match = re.search(r"\bRF-T\d{2}\b", spec["title"])
            identity = match[0] if match else None
            if identity:
                observed.add(identity)
            for test in spec["tests"]:
                test_id = spec["id"] + ":" + (test["projectName"] or suite)
                key = f"qa-evidence:{suite}:{test_id}"
                state = {"expected": "PASSED", "unexpected": "FAILED"}.get(test["status"], test["status"].upper())
                mode = "SIMULATED_PROVIDER" if identity in {f"RF-T{n}" for n in range(26,31)} else "REAL_EXECUTION"
                require(key not in expected_runs, "duplicated native Playwright identity")
                expected_runs[key] = (test_id, identity, state, mode, False, "qa-evidence", "Entorno desconocido", None)
    actual = {row["id"]: (row["runnerId"], row["logicalId"], row["state"], row["classification"], row["control"],
                          row["source"], row["platform"], row["receipt"])
              for row in data["executions"] if row["runner"] == "Playwright"}
    require(actual == expected_runs, "Playwright identity or result altered")
    require(product["logicalIds"] == sorted(observed), "logical scenarios counted twice")


def original_receipts(directory):
    selected = {}
    for platform in ("ubuntu-24.04", "windows-latest"):
        key = f"lab-foundation-{platform}"
        approved = read(suffix_file(directory(key), "conformance-report.json"))["receiptIds"]
        for path in directory(key).rglob("*.receipt.json"):
            receipt = read(path)
            if receipt["receiptId"] in approved:
                selected[receipt["receiptId"]] = (key, path, receipt)
        require(all(identity in selected for identity in approved), "conformance receipt missing")
    sources = ["lab-performance", "lab-advanced-quality", "lab-android-ubuntu"]
    sources += [f"{kind}-{platform}" for platform in ("ubuntu-24.04", "windows-latest")
                for kind in ("java-automation", "lab-javascript", "lab-python", "lab-context-memory")]
    for source in sources:
        filename = "*.receipt.json" if source.startswith("lab-context-memory-") else "receipt.json"
        for path in directory(source).rglob(filename):
            receipt = read(path)
            require(receipt["receiptId"] not in selected, "duplicated original receipt")
            selected[receipt["receiptId"]] = (source, path, receipt)
    return selected


def verify_receipts(data, originals):
    expected = {}
    for identity, (source, _, receipt) in originals.items():
        expected[identity] = dict(id=identity, invocation=receipt["invocationId"], producerRun=receipt["runId"],
                                  environment=receipt["environmentRef"], version=receipt["schemaVersion"], attempt=receipt["attempt"],
                                  mode=receipt["mode"], dataClass=receipt["dataClass"], execution=receipt["executionStatus"],
                                  diagnostic=receipt["resultSummary"]["validationCode"], source=source,
                                  hashes=[item["sha256"] for item in receipt["artifacts"]], limitations=public_limits(receipt))
    require({row["id"]: row for row in data["receipts"]} == expected, "receipt state or scope altered")


def runners(data, originals):
    expected = {}
    for identity, (source, location, receipt) in originals.items():
        kind = next((candidate for candidate in ("java-automation", "lab-javascript", "lab-python", "lab-android")
                     if source.startswith(candidate)), None)
        if not kind or receipt["executionStatus"] != "COMPLETED":
            continue
        path = location.with_name("cases.json" if kind == "java-automation" else "results.json")
        blob = path.read_bytes()
        if kind != "java-automation":
            signed_by_receipt = [entry for entry in receipt["artifacts"] if entry["id"] == "results.json"]
            require(len(signed_by_receipt) == 1 and signed_by_receipt[0]["bytes"] == len(blob)
                    and signed_by_receipt[0]["sha256"] == sha256(blob).hexdigest(), "runner report hash mismatch")
        report = json.loads(blob)
        platform_name = "Windows" if source.endswith("windows-latest") else "Ubuntu"
        if kind == "java-automation":
            platform = "win32" if source.endswith("windows-latest") else "linux"
            audit_java(location.parent.resolve(), receipt, report, receipt["runId"], receipt["commitSha"],
                       receipt["attempt"], platform=platform)
            control = False
            cases = report["cases"]
        elif kind == "lab-javascript":
            require(report["scope"]["invocationId"] == receipt["invocationId"], "mixed JS report")
            cases = report["cases"]
            require(any(case["classification"] == "NEGATIVE_CONTROL" for case in cases) == (report["suite"] == "negative"),
                    "negative suite inventory differs")
            control = False
            runner = {"cypress": "Cypress", "newman": "Postman / Newman", "webdriverio": "WebdriverIO"}[report["runner"]]
        else:
            require(report["invocationId"] == receipt["invocationId"], "mixed Python report")
            control = report["profile"] == "android-control"
            runner = "Python / Pytest" if report["profile"] == "python" else "Appium / Android"
            cases = [dict(row, runnerTestId=test_id) for test_id, row in report["cases"].items()]
        for case in cases:
            test_id = case["runnerTestId"]
            match = re.search(r"\b(?:RF-T\d{2}|MOB\d{2}|JS-[SWN]\d{2})\b", case.get("logicalScenarioId") or "")
            key = f"{identity}:{test_id}"
            require(key not in expected, "duplicate native runner identity")
            if kind == "java-automation":
                runner = "Selenium / JUnit" if test_id.startswith("RefundUiTest.") else "REST Assured / JUnit"
            classification = case["classification"] if kind == "lab-javascript" else "NEGATIVE_CONTROL" if control else receipt["mode"]
            expected[key] = (source, identity, test_id, match[0] if match else None, runner, platform_name,
                             classification, (case.get("result") or case["status"]).upper(), classification == "NEGATIVE_CONTROL")
    actual = {row["id"]: (row["source"], row["receipt"], row["runnerId"], row["logicalId"], row["runner"], row["platform"],
                          row["classification"], row["state"], row["control"])
              for row in data["executions"] if row["source"] != "qa-evidence"}
    require(actual == expected, "runner provenance or simulation altered")


def verify_perf(data, raw):
    original = read(raw / "audit.json")["trials"]
    rows = data["performance"]
    require(len(original) == len(rows) and len({item["invocation"] for item in rows}) == len(rows),
            "wrong performance population")
    for native, row in zip(original, rows):
        scope, values = native["scope"], native["metrics"]
        require(row["invocation"] == scope["invocationId"] and row["tool"] == native["tool"]
                and row["negative"] is native["negative"] and row["result"] == native["verdict"], "performance verdict or identity altered")
        require(row["source"] == "lab-performance", "wrong performance evidence")
        resources = native["resources"]
        require(row["cpuMs"] == resources["generatorUserMs"] + resources["generatorSystemMs"]
                and row["rssKiB"] == resources["generatorPeakRssKiB"], "altered performance resource metric")
        if row["tool"] == "lighthouse":
            lighthouse = read(raw / row["invocation"] / "lighthouse.json")
            metrics = {"lcp": "largest-contentful-paint", "fcp": "first-contentful-paint",
                       "cls": "cumulative-layout-shift", "tbt": "total-blocking-time"}
            require(row["version"] == lighthouse["lighthouseVersion"]
                    and all(abs(row[key] - lighthouse["audits"][name]["numericValue"]) <= 0.000501 for key, name in metrics.items())
                    and all(row[key] is None for key in ("p50", "p95", "p99", "requests", "failures", "windowMs", "vus", "warmup")),
                    "frontend metric without source")
        else:
            compared = {"p50": "p50Ms", "p95": "p95Ms", "p99": "p99Ms",
                        "requests": "measuredRequests", "windowMs": "durationMs"}
            workload = native["workload"]
            version = re.search(r"\d+\.\d+\.\d+", native["versions"][row["tool"]])[0]
            require(all(row[key] == values[source] for key, source in compared.items())
                    and row["failures"] == sum(values["errors"].values())
                    and row["vus"] == workload["vus"] and row["warmup"] == workload["warmupPerVu"]
                    and row["version"] == version and all(row[key] is None for key in ("lcp", "fcp", "cls", "tbt")),
                    "altered performance metric")
            if row["tool"] == "jmeter" and not row["negative"]:
                workers = Counter()
                measured = []
                with (raw / row["invocation"] / "jmeter.jtl").open(encoding="utf-8", newline="") as file:
                    for sample in csv.DictReader(file):
                        identity = sample["threadName"]
                        workers[identity] += 1
                        if workers[identity] > 6:
                            measured.append(int(sample["elapsed"]))
                require(len(measured) == row["requests"] and sorted(measured)[ceil(.95 * len(measured)) - 1] == row["p95"],
                        "JMeter raw sample differs")


def verify_workflows(data, corpus_root, native):
    audit = read(native / "harness-audit.json")
    expected = {}
    for profile in audit["results"]:
        corpus_path = corpus_root / "reports" / profile["runtime"] / "corpus-report.json"
        require(sha256(corpus_path.read_bytes()).hexdigest() == profile["inputSha256"], "corpus SHA differs")
        corpus = read(corpus_path)
        independently_reviewed = {(row["caseId"], row["runId"]): row["verdict"] for row in profile["cases"]}
        for item in corpus["cases"]:
            state = item["calls"][item["finalIndex"]]["snapshot"]["state"]
            valid = state["schemaVersion"] == 1
            status = state["status"] if valid else "INVALID_EVIDENCE"
            outcome = state["outcome"] if valid else "CHECKPOINT_VERSION"
            verdict = independently_reviewed[item["caseId"], item["runId"]]
            events = [
                dict(id=row["eventId"], parent=row["causationId"], role=row["agentRole"], node=row["node"],
                     transition=row["transition"], attempt=row["attempt"], version=row["contractVersion"],
                     approval=row["approvalRef"], receipt=row["receiptRef"])
                for row in state["trace"]
            ] if valid else []
            key = profile["runtime"], item["runId"]
            require(key not in expected, "duplicate native workflow")
            ledger = item.get("crashLedger")
            expected[key] = dict(id=item["runId"], runtime=profile["runtime"], caseId=item["caseId"],
                                 status=status, outcome=outcome, audit=verdict, provider="SIMULATED",
                                 activeMs=state["activeMs"] if valid else None,
                                 retries=state["retries"] if valid else None,
                                 invocations=state["invocations"] if valid else None,
                                 approvals=[row["decision"] for row in state["decisions"]] if valid else [],
                                 effects=len(ledger["effects"]) if valid and ledger else None,
                                 trace=events, source="harness-poc-ubuntu-24.04", auditSource="lab-harness-audit-ubuntu-24.04")
    actual = {(row["runtime"], row["id"]): row for row in data["workflows"]}
    require(actual == expected and len(actual) == len(data["workflows"]), "altered workflow or provider mode")


def verify_lab(data, directory, originals):
    def summary(verdict, passed, total):
        return verdict, passed, total

    results = {(row["source"], row["title"]): (row["verdict"], row["passed"], row["total"]) for row in data["lab"]}
    expected = {}
    for name, platform in (("ubuntu-24.04", "Ubuntu"), ("windows-latest", "Windows")):
        key = "lab-foundation-" + name
        raw = read(suffix_file(directory(key), "conformance-report.json"))
        for row in raw["results"]:
            title = f"Foundation · {row['language']} · {platform}"
            expected[key, title] = summary(raw["verdict"], row["passed"], row["planned"])
    raw = read(suffix_file(directory("lab-qa"), "audit-report.json"))
    expected["lab-qa", "Auditoría independiente · Foundation"] = summary(
        raw["verdict"], raw["metrics"]["evidence"]["valid"], raw["metrics"]["evidence"]["expected"])
    raw = read(directory("lab-performance") / "audit.json")
    expected["lab-performance", "Auditoría de rendimiento"] = summary(raw["verdict"], len(raw["mutationsDetected"]), None)
    key = "lab-advanced-quality"
    raw = read(directory(key) / "audit.json")
    expected[key, "Lab QA · Advanced Quality"] = summary(raw["verdict"], len(raw["mutationsDetected"]), raw["mutationsAttempted"])
    titles = {"contract": "Pact · contrato", "integration": "Testcontainers · integración",
              "accessibility": "axe · accesibilidad", "resilience": "Resiliencia · recuperación"}
    for source, _, record in originals.values():
        if source == key and record["executionStatus"] != "DENIED":
            title = titles[record["producer"]["id"].removeprefix("lab-advanced-")]
            counts = record["resultSummary"]
            expected[key, title] = summary(counts["validationCode"], counts["passed"], counts["executedCases"])
    key = "root-npm-audit"
    raw = read(directory(key) / "npm-audit-root.json")["metadata"]
    severity = raw["vulnerabilities"]
    expected[key, "Seguridad · npm raíz"] = summary(
        "FAILED" if severity["high"] + severity["critical"] else "PASSED", None, raw["dependencies"]["total"])
    for name, platform in (("ubuntu-24.04", "Ubuntu"), ("windows-latest", "Windows")):
        key = "lab-context-memory-" + name
        original = read(suffix_file(directory(key), "audit.json"))
        count = original["metrics"]["cases"]
        expected[key, "Context Memory · " + platform] = summary(original["verdict"], count, count)
    require(results == expected and len(results) == len(data["lab"]), "laboratory verdict or population altered")
    root = next(row for row in data["lab"] if row["source"] == "root-npm-audit")
    detail = f"{severity['moderate']} moderados · {severity['high']} altos · {severity['critical']} críticos"
    require(root["detail"] == detail, "altered audit severity")


def verify(data, root, inventory, expected):
    no_sensitive(data)
    provenance(data, expected, root, inventory)
    def original(key):
        return root / f"{key}-{expected['runId']}-{expected['attempt']}"

    verify_product(data, original("qa-evidence"))
    receipts = original_receipts(original)
    verify_receipts(data, receipts)
    runners(data, receipts)
    verify_perf(data, original("lab-performance"))
    verify_workflows(data, original("harness-poc-ubuntu-24.04"), original("lab-harness-audit-ubuntu-24.04"))
    verify_lab(data, original, receipts)
    expected_memory = []
    for name, platform in (("ubuntu-24.04", "Ubuntu"), ("windows-latest", "Windows")):
        key = "lab-context-memory-" + name
        audit = read(suffix_file(original(key), "audit.json"))
        identity = audit["receiptId"]
        require(audit["scope"]["commitSha"] == expected["commitSha"] and audit["scope"]["runId"] == expected["runId"]
                and audit["scope"]["attempt"] == expected["attempt"] and audit["provider"] == "SIMULATED"
                and audit["verdict"] == "PASS" and identity in receipts and receipts[identity][0] == key,
                "context memory provenance")
        expected_memory.append(dict(platform=platform, source=key, receipt=identity, metrics=audit["metrics"]))
    require(data["memory"] == expected_memory, "context memory aggregates altered")


def mutate(data, verify_snapshot):
    def simulation(row):
        next(item for item in row["executions"] if item["classification"] == "STUBBED_THEN_REAL").update(classification="REAL_UI")

    def relabel_negative_suite(row):
        receipt = next(item["receipt"] for item in row["executions"] if item["runner"] == "Postman / Newman" and item["control"])
        real_api = next(item for item in row["executions"] if item["receipt"] == receipt and item["classification"] == "REAL_API")
        real_api.update(classification="NEGATIVE_CONTROL", control=True)

    cases = [
        ("newman_suite_overclassified", relabel_negative_suite, "runner provenance or simulation altered"),
        ("double_count", lambda d: d["executions"].append(d["executions"][0]), "double-counted executions"),
        ("mixed_attempt", lambda d: d["scope"].update(attempt=d["scope"]["attempt"]+1), "mixed run provenance"),
        ("duplicate_logical", lambda d: d["product"]["logicalIds"].append(d["product"]["logicalIds"][0]), "logical scenarios counted twice"),
        ("false_green", lambda d: d["product"]["gates"][0].update(state="FAILED"), "product gate altered"),
        ("incorrect_denominator", lambda d: d["product"]["counts"].update(total=0), "incorrect product denominator"),
        ("absent_as_zero", lambda d: d.update(aiAccuracy=0), "unexpected metrics or fields"),
        ("stub_as_real", simulation, "runner provenance or simulation altered"),
        ("verdict_altered", lambda d: next(i for i in d["lab"] if i["source"]=="lab-qa").update(verdict="FAILED"), "laboratory verdict or population altered"),
        ("appium_control_green", lambda d: next(i for i in d["executions"] if i["runner"] == "Appium / Android" and i["control"]).update(state="PASSED"),
         "runner provenance or simulation altered"),
        ("receipt_denial_altered", lambda d: next(i for i in d["receipts"] if i["execution"] == "DENIED").update(execution="COMPLETED"),
         "receipt state or scope altered"),
        ("agent_verdict_altered", lambda d: d["workflows"][0].update(audit="PASS"), "altered workflow or provider mode"),
        ("foundation_denominator_altered", lambda d: next(i for i in d["lab"] if i["source"].startswith("lab-foundation-")).update(passed=97),
         "laboratory verdict or population altered"),
        ("playwright_status_altered", lambda d: next(i for i in d["executions"] if i["runner"] == "Playwright").update(state="FAILED"),
         "Playwright identity or result altered"),
        ("metric_without_source", lambda d: d["performance"][0].update(p95=123456), "altered performance metric"),
        ("wrong_evidence", lambda d: d["sources"][0].update(artifactId="1"), "wrong evidence link"),
        ("private_data", lambda d: d["sources"][0].update(label="C:/Users/operator/secret.txt"), "sensitive or active content"),
        ("omitted_product_limits", lambda d: d["product"].update(limitations=[]), "limitations discarded"),
        ("java_case_relabel", lambda d: next(i for i in d["executions"] if i["runner"] == "REST Assured / JUnit").update(logicalId="RF-T99"),
         "runner provenance or simulation altered"),
        ("wrong_workflow_audit_link", lambda d: d["workflows"][0].update(auditSource="qa-evidence"), "altered workflow or provider mode"),
        ("wrong_performance_link", lambda d: d["performance"][0].update(source="qa-evidence"), "wrong performance evidence"),
        ("unsupported_effects", lambda d: d["workflows"][0].update(effects=42), "altered workflow or provider mode"),
        ("wrong_runner_platform", lambda d: next(i for i in d["executions"] if i["runner"]=="Appium / Android").update(platform="Windows"),
         "runner provenance or simulation altered"),
        ("altered_causal_reference", lambda d: d["workflows"][0]["trace"][0].update(parent="evt-42"), "altered workflow or provider mode"),
        ("altered_security_detail", lambda d: next(i for i in d["lab"] if i["source"]=="root-npm-audit").update(detail="0 moderados"),
         "altered audit severity"),
        ("wrong_product_link", lambda d: d["product"].update(source="lab-qa"), "wrong product evidence"),
        ("altered_cpu", lambda d: d["performance"][0].update(cpuMs=123456), "altered performance resource metric"),
        ("altered_memory", lambda d: d["memory"][0]["metrics"].update(deletions=999), "context memory aggregates altered"),
        ("agent_as_real", lambda d: d["workflows"][0].update(provider="REAL"), "altered workflow or provider mode"),
    ]
    rejected = []
    for name, change, reason in cases:
        sample = deepcopy(data)
        change(sample)
        try:
            verify_snapshot(sample)
        except ValueError as error:
            require(str(error) == reason, f"{name}: incorrect rejection")
            rejected.append(name)
        else:
            raise ValueError(f"{name}: false green")
    return rejected


def main():
    base, manifest_file, projected = map(Path, sys.argv[1:])
    inventory = {entry["name"]: entry for page in read(manifest_file) for entry in page["artifacts"]}
    expected = dict(commitSha=os.environ["GITHUB_SHA"], runId=os.environ["GITHUB_RUN_ID"],
                    attempt=int(os.environ["GITHUB_RUN_ATTEMPT"]), prHeadSha=os.getenv("DASHBOARD_PR_HEAD") or None)
    data = read(projected)
    def verify_snapshot(candidate):
        verify(candidate, base.resolve(), inventory, expected)

    verify_snapshot(data)
    rejected = mutate(data, verify_snapshot)
    java = base / f"java-automation-ubuntu-24.04-{expected['runId']}-{expected['attempt']}"
    native = suffix_file(java, "cases.json")
    original = read(native.with_name("receipt.json"))
    altered = read(native)
    altered["cases"][0]["logicalScenarioId"] = "RF-T99"
    try:
        audit_java(native.parent.resolve(), original, altered, expected["runId"],
                   expected["commitSha"], expected["attempt"], platform="linux")
    except ValueError as error:
        require(str(error) == "case result", "incorrect Java identity rejection")
        rejected.append("java_normalized_case_without_junit_support")
    else:
        raise ValueError("a relabelled native Java case escaped verification")
    report = dict(verdict="PASS", scope=expected, sources=len(data["sources"]), mutationsDetected=rejected,
                  product=data["product"]["counts"]["total"], logical=len(data["product"]["logicalIds"]),
                  runnerExecutions=len(data["executions"]), receipts=len(data["receipts"]), workflows=len(data["workflows"]))
    (projected.parents[2] / "audit.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
