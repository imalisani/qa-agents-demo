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

KEYS = {"schemaVersion", "scope", "sources", "product", "receipts", "executions", "performance", "workflows", "lab"}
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
    for field in ("receipts", "executions", "performance", "workflows", "lab"):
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
    require(len(product["gates"]) == 6, "missing gates")
    for suite, row in zip(SUITES, product["gates"]):
        gate = pack["gates"][suite]
        require(row == dict(suite=suite, state=gate["state"], passed=gate.get("passed"),
                           total=gate.get("total")), "product gate altered")
    observed = set()
    expected_runs = Counter()
    for suite in RAW_SUITES:
        report = read(raw / f"evidence/raw/{suite}.json")
        run = report["config"]["metadata"]["qaEvidence"]["run"]
        require(run == pack["run"], "mixed Playwright runner source")
        for spec in specs(report["suites"]):
            identity = re.search(r"\bRF-T\d{2}\b", spec["title"])
            if identity:
                observed.add(identity[0])
            expected_runs[identity[0] if identity else None] += len(spec["tests"])
    actual = [row for row in data["executions"] if row["runner"] == "Playwright"]
    require(Counter(row["logicalId"] for row in actual) == expected_runs, "runner tests altered")
    require(product["logicalIds"] == sorted(observed), "logical scenarios counted twice")


def runners(data, directory):
    expected_lookup = {}
    for branch in ("ubuntu-24.04", "windows-latest"):
        source = f"lab-javascript-{branch}"
        for native in directory(source).rglob("results.json"):
            report = read(native)
            receipt = read(native.with_name("receipt.json"))
            require(receipt["invocationId"] == report["scope"]["invocationId"], "mixed native runner evidence")
            for case in report["cases"]:
                key = (source, receipt["receiptId"], case["runnerTestId"])
                expected_lookup[key] = (("NEGATIVE_CONTROL" if report["suite"] == "negative" else case["classification"]),
                                        case["result"], report["suite"] == "negative")
    actual_lookup = {(row["source"], row["receipt"], row["runnerId"]):
                     (row["classification"], row["state"], row["control"])
                     for row in data["executions"] if row["source"].startswith("lab-javascript-")}
    require(actual_lookup == expected_lookup, "runner provenance or simulation altered")


def verify_perf(data, raw):
    original = read(raw / "audit.json")["trials"]
    rows = data["performance"]
    require(len(original) == len(rows) and len({item["invocation"] for item in rows}) == len(rows),
            "wrong performance population")
    for native, row in zip(original, rows):
        scope, values = native["scope"], native["metrics"]
        require(row["invocation"] == scope["invocationId"] and row["tool"] == native["tool"]
                and row["negative"] is native["negative"] and row["result"] == native["verdict"], "performance verdict or identity altered")
        if row["tool"] == "lighthouse":
            lighthouse = read(raw / row["invocation"] / "lighthouse.json")
            lcp = lighthouse["audits"]["largest-contentful-paint"]["numericValue"]
            require(abs(row["lcp"] - lcp) <= 0.000501 and row["p95"] is None and row["requests"] is None,
                    "frontend metric without source")
        else:
            compared = {"p50": "p50Ms", "p95": "p95Ms", "p99": "p99Ms",
                        "requests": "measuredRequests", "windowMs": "durationMs"}
            require(all(row[key] == values[source] for key, source in compared.items())
                    and row["failures"] == sum(values["errors"].values()), "altered performance metric")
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
        corpus = read(corpus_root / "reports" / profile["runtime"] / "corpus-report.json")
        for item in corpus["cases"]:
            state = item["calls"][item["finalIndex"]]["snapshot"]["state"]
            status = state["status"] if state["schemaVersion"] == 1 else "INVALID_EVIDENCE"
            expected[(profile["runtime"], item["runId"])] = status
    actual = {(row["runtime"], row["id"]): row["status"] for row in data["workflows"]}
    require(actual == expected and len(actual) == len(data["workflows"])
            and all(row["provider"] == "SIMULATED" for row in data["workflows"]), "altered workflow or provider mode")


def verify(data, root, inventory, expected):
    no_sensitive(data)
    provenance(data, expected, root, inventory)
    def original(key):
        return root / f"{key}-{expected['runId']}-{expected['attempt']}"

    verify_product(data, original("qa-evidence"))
    runners(data, original)
    verify_perf(data, original("lab-performance"))
    verify_workflows(data, original("harness-poc-ubuntu-24.04"), original("lab-harness-audit-ubuntu-24.04"))
    lab = read(suffix_file(original("lab-qa"), "audit-report.json"))
    projected = [row for row in data["lab"] if row["source"] == "lab-qa"]
    require(len(projected) == 1 and projected[0]["verdict"] == lab["verdict"]
            and projected[0]["passed"] == lab["metrics"]["evidence"]["valid"]
            and projected[0]["total"] == lab["metrics"]["evidence"]["expected"], "independent verdict altered")
    advanced = read(original("lab-advanced-quality") / "audit.json")
    projected_mutations = [row for row in data["lab"] if row["title"] == "Lab QA · Advanced Quality"]
    require(len(projected_mutations) == 1 and projected_mutations[0]["verdict"] == advanced["verdict"]
            and projected_mutations[0]["passed"] == len(advanced["mutationsDetected"])
            and projected_mutations[0]["total"] == advanced["mutationsAttempted"], "advanced control changed")


def mutate(data, verify_snapshot):
    def simulation(row):
        next(item for item in row["executions"] if item["classification"] == "STUBBED_THEN_REAL").update(classification="REAL_UI")

    cases = [
        ("double_count", lambda d: d["executions"].append(d["executions"][0]), "double-counted executions"),
        ("mixed_attempt", lambda d: d["scope"].update(attempt=d["scope"]["attempt"]+1), "mixed run provenance"),
        ("duplicate_logical", lambda d: d["product"]["logicalIds"].append(d["product"]["logicalIds"][0]), "logical scenarios counted twice"),
        ("false_green", lambda d: d["product"]["gates"][0].update(state="FAILED"), "product gate altered"),
        ("incorrect_denominator", lambda d: d["product"]["counts"].update(total=0), "incorrect product denominator"),
        ("absent_as_zero", lambda d: d.update(aiAccuracy=0), "unexpected metrics or fields"),
        ("stub_as_real", simulation, "runner provenance or simulation altered"),
        ("verdict_altered", lambda d: next(i for i in d["lab"] if i["source"]=="lab-qa").update(verdict="FAILED"), "independent verdict altered"),
        ("metric_without_source", lambda d: d["performance"][0].update(p95=123456), "altered performance metric"),
        ("wrong_evidence", lambda d: d["sources"][0].update(artifactId="1"), "wrong evidence link"),
        ("private_data", lambda d: d["sources"][0].update(label="C:/Users/operator/secret.txt"), "sensitive or active content"),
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
    report = dict(verdict="PASS", scope=expected, sources=len(data["sources"]), mutationsDetected=rejected,
                  product=data["product"]["counts"]["total"], logical=len(data["product"]["logicalIds"]),
                  runnerExecutions=len(data["executions"]), receipts=len(data["receipts"]), workflows=len(data["workflows"]))
    (projected.parents[2] / "audit.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
