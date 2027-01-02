"""Independent reconciliation of governed context, expiry and restart evidence."""
from collections import Counter
from copy import deepcopy
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "test-results/context-memory"
DEFINITIONS = ROOT / "harness-poc/context-memory"


def require(value, code):
    if not value:
        raise ValueError(code)


def read(path):
    require(path.is_file() and path.resolve() == path and path.stat().st_size <= 1000000, "FILE_SCOPE")
    return json.loads(path.read_bytes())


def memory_db(run):
    require(bool(re.fullmatch("[a-f0-9]{32}", run)), "RUN_ID")
    path = OUT / "runs" / run / "run.sqlite"
    require(path.is_file() and path.resolve() == path, "DATABASE_PATH")
    return sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)


def data_checks(report, trusted, receipt, artifact, manifest, cases, policy, catalog, history):
    require(report["scope"] == manifest["scope"] == trusted, "RUN_PROVENANCE")
    require(report["schemaVersion"] == report["policyVersion"] == policy["version"] == 1
            and report["provider"] == "SIMULATED", "POLICY_VERSION")
    require("SYNTH_PRIVATE_CONTEXT_13" not in json.dumps(report)
            and not re.search(r"(?i)(/home/|[a-z]:[/\\]|bearer\s+)", json.dumps(report)), "PRIVATE_DATA")
    expected = {case["id"]: case["status"] for case in cases}
    actual = {case["id"]: case["status"] for case in report["outcomes"]}
    require(actual == expected and len(actual) == len(report["outcomes"]), "CORPUS_RESULTS")
    require(all(receipt[key] == value for key, value in trusted.items())
            and receipt["producer"] == {"id": "lab-context-memory", "version": "1"}
            and receipt["mode"] == "REAL_EXECUTION" and receipt["dataClass"] == "SYNTHETIC"
            and receipt["executionStatus"] == "COMPLETED" and receipt["exitCode"] == 0, "RECEIPT_SCOPE")
    summary = receipt["resultSummary"]
    require(summary == dict(executedCases=len(cases), passed=len(cases), failed=0, validationCode="OK"), "RECEIPT_COUNTS")
    require(receipt["artifacts"] == [artifact], "RECEIPT_ARTIFACT")
    one = next(item for item in catalog["entries"] if item["id"] == "refund-confirmed")
    require(report["knowledgeSource"] == {key: one[key] for key in
            ("id","version","kind","author","source","scope","approval","from","until","refs")}, "KNOWLEDGE_SOURCE")
    calls = report["calls"]
    require(len(calls) == 9 and [call["status"] for call in calls] ==
            ["WAITING","COMPLETED","NO_PENDING_APPROVAL","WAITING","DENIED","WAITING","EXPIRED","EXPIRED","INSPECTED"], "GRAPH_SEQUENCE")
    require(all(call["runtime"] == "LangGraph.js" and call["provider"] == "SIMULATED" for call in calls), "GRAPH_RUNTIME")
    main = manifest["workingRun"]
    require([calls[index]["run"] for index in (0,1,2,8)] == [main]*4 and
            calls[3]["run"] == calls[4]["run"] and calls[5]["run"] == calls[6]["run"] == calls[7]["run"] and
            len({main, calls[3]["run"], calls[5]["run"]}) == 3, "GRAPH_SCOPE")
    require(calls[0]["pid"] != calls[1]["pid"] and calls[1]["pid"] != calls[8]["pid"], "RESTART_REQUIRED")
    require(calls[1]["episodes"] == ["HANDOFF","HANDOFF","APPROVED","RESULT"] and
            calls[4]["episodes"] == ["HANDOFF","HANDOFF","REJECTED"] and
            all(not calls[index]["visits"] for index in (2,4,6,7,8)), "APPROVAL_SEQUENCE")
    expected_views = {
        "requirements": {"objective":"Verify a replayed refund", "storyRef":"RF-STORY-13"},
        "risk": {"requirementIds":["RF-T04"]},
        "design": {"requirementIds":["RF-T04"],"riskIds":["DUPLICATE-REFUND"]},
    }
    require(report["roles"] == calls[0]["visits"] + calls[1]["visits"] and
            [row["role"] for row in report["roles"]] == list(expected_views), "ROLE_INVENTORY")
    for row in report["roles"]:
        view = expected_views[row["role"]]
        size = len(json.dumps(view, separators=(",",":")).encode())
        require(row["fields"] == list(view) and row["mock"] == row["role"].upper() + "_FIXTURE", "ROLE_FIELDS")
        require(row["bytes"] == size <= policy["maxProjectionBytes"], "CONTEXT_LIMIT")
    require(report["controls"] == history, "HISTORICAL_REFERENCE")
    last = calls[-1]
    require((last["working"], last["history"], last["evidence"], last["knowledge"]) ==
            ("DELETED", 0, "DELETED", "DELETED"), "DELETION_RESTART")
    require(Counter(report["deletion"]) == {"working":1,"episode":5,"evidence":1}, "DELETION_INVENTORY")


def mutation_results(verify, report, receipt):
    def alter_case(value, name, status):
        next(row for row in value["outcomes"] if row["id"] == name)["status"] = status

    variations = [
        ("false_green_expiry", lambda d,r: alter_case(d, "workflow_late", "COMPLETED"), "CORPUS_RESULTS"),
        ("mixed_run", lambda d,r: d["scope"].update(attempt=9999), "RUN_PROVENANCE"),
        ("wrong_role_fields", lambda d,r: d["roles"][0]["fields"].append("restrictedNote"), "ROLE_INVENTORY"),
        ("oversize_projection", lambda d,r: (d["roles"][0].update(bytes=9999),d["calls"][0]["visits"][0].update(bytes=9999)), "CONTEXT_LIMIT"),
        ("promoted_inference", lambda d,r: alter_case(d, "knowledge_promote", "FACT"), "CORPUS_RESULTS"),
        ("fabricated_provenance", lambda d,r: d["knowledgeSource"].update(source="OTHER"), "KNOWLEDGE_SOURCE"),
        ("private_marker", lambda d,r: d.update(note="SYNTH_PRIVATE_CONTEXT_13"), "PRIVATE_DATA"),
        ("fake_restart", lambda d,r: d["calls"][1].update(pid=d["calls"][0]["pid"]), "RESTART_REQUIRED"),
        ("resurrected_record", lambda d,r: d["calls"][-1].update(working="PROJECTED"), "DELETION_RESTART"),
        ("approval_from_history", lambda d,r: d["calls"][4].update(episodes=["HANDOFF","HANDOFF","APPROVED"]), "APPROVAL_SEQUENCE"),
        ("receipt_hash_forged", lambda d,r: r["artifacts"][0].update(sha256="0"*64), "RECEIPT_ARTIFACT"),
        ("rolled_back_clock", lambda d,r: d["calls"][7].update(status="COMPLETED"), "GRAPH_SEQUENCE"),
        ("resurrected_writes", lambda d,r: alter_case(d,"deleted_append","INSERTED"), "CORPUS_RESULTS"),
        ("foreign_commit_read", lambda d,r: alter_case(d,"evidence_wrong_commit","VERIFIED"), "CORPUS_RESULTS"),
        ("replay_visits_design", lambda d,r: d["calls"][2].update(visits=d["calls"][1]["visits"]), "APPROVAL_SEQUENCE"),
        ("forged_historical_reference", lambda d,r: d["controls"].update(historicalHash="1"*64), "HISTORICAL_REFERENCE"),
        ("deadline_write_false_green", lambda d,r: alter_case(d,"write_at_deadline","INSERTED"), "CORPUS_RESULTS"),
        ("expired_read_false_green", lambda d,r: alter_case(d,"evidence_crosses_expiry","VERIFIED"), "CORPUS_RESULTS"),
        ("real_provider_claim", lambda d,r: d.update(provider="REAL"), "POLICY_VERSION"),
    ]
    rejected = []
    for name, mutate, reason in variations:
        candidate, proof = deepcopy(report), deepcopy(receipt)
        mutate(candidate, proof)
        try:
            verify(candidate, proof)
        except ValueError as error:
            require(str(error) == reason, "MUTATION_REASON:" + name)
            rejected.append(name)
        else:
            raise ValueError("MUTATION_ESCAPED:" + name)
    return rejected


def main():
    public = (OUT / "publish").resolve()
    if len(sys.argv) == 2:
        require(re.fullmatch("[a-f0-9]{32}", sys.argv[1]), "INVOCATION_ID")
        folders = [public / sys.argv[1]]
    else:
        folders = [path for path in public.iterdir() if path.is_dir()]
    require(len(folders) == 1 and folders[0].resolve() == folders[0], "PUBLIC_SCOPE")
    folder = folders[0]
    manifest = read(folder / "manifest.json")
    for field in ("receiptId","artifactId"):
        require(re.fullmatch("[a-f0-9-]{36}", manifest[field]), "PUBLIC_ID")
    path = folder / (manifest["artifactId"] + ".data")
    report = read(path)
    receipt = read(folder / (manifest["receiptId"] + ".receipt.json"))
    blob = path.read_bytes()
    artifact = dict(id=manifest["artifactId"], bytes=len(blob), sha256=sha256(blob).hexdigest(), mediaType="application/json")
    trusted = dict(manifest["scope"])
    git = subprocess.check_output(["git","rev-parse","HEAD"], cwd=ROOT, text=True).strip()
    require(trusted["commitSha"] == git and trusted["environmentRef"] in {"context-memory-linux","context-memory-win32"}, "CHECKOUT")
    if os.getenv("GITHUB_ACTIONS") == "true":
        require(git == os.environ["GITHUB_SHA"] and trusted["runId"] == os.environ["GITHUB_RUN_ID"]
                and trusted["attempt"] == int(os.environ["GITHUB_RUN_ATTEMPT"]) and not trusted["workingTreeDirty"], "CI_SCOPE")
    corpus = read(DEFINITIONS / "corpus.v1.json")["cases"]
    policy = read(DEFINITIONS / "policy.v1.json")
    catalog = read(DEFINITIONS / "knowledge.v1.json")
    connection = memory_db(manifest["workingRun"])
    try:
        for table in ("working","episodes","evidence"):
            require(connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone() == (0,), "LOGICAL_DELETE_" + table)
        meta = connection.execute("SELECT run,commit_sha,policy,high_water FROM identity WHERE id=1").fetchone()
        require(meta == (manifest["workingRun"], git, 1, 310000), "PERSISTENT_IDENTITY")
        removed = dict(connection.execute("SELECT layer,COUNT(*) FROM tombstones GROUP BY layer"))
        require(removed == {"working":1,"episode":5,"evidence":1,"knowledge":1}, "TOMBSTONES")
        identity = connection.execute("SELECT id FROM tombstones WHERE layer='evidence'").fetchone()[0]
        require(re.fullmatch("[a-f0-9-]{36}", identity), "HISTORICAL_ID")
        original = OUT / "runs" / manifest["workingRun"] / (identity + ".data")
        require(original.resolve() == original and original.is_file() and original.stat().st_size <= 1024, "HISTORICAL_FILE")
        history = dict(currentHistory=0, evidenceId=identity, historicalHash=sha256(original.read_bytes()).hexdigest())
    finally:
        connection.close()
    def verify(candidate, proof):
        data_checks(candidate, trusted, proof, artifact, manifest, corpus, policy, catalog, history)
    verify(report, receipt)
    rejected = mutation_results(verify, report, receipt)
    outcomes = {item["id"]:item["status"] for item in report["outcomes"]}
    metrics = dict(projected=len(report["roles"]), rejectedProjections=sum(name.startswith("working_") for name in outcomes),
                   currentSources=sum(outcomes[name] in {"FACT","INFERENCE"} for name in ("knowledge_fact","knowledge_inference")),
                   expiredSources=sum(outcomes[name] == "EXPIRED" for name in ("knowledge_expired","evidence_expired")),
                   contaminated=sum(outcomes[name] in {"FACT_DENIED","UNTRUSTED_DIRECTIVE","SENSITIVE_DENIED"}
                                    for name in ("knowledge_promote","knowledge_directive","knowledge_marker","working_marker")),
                   deletions=sum(removed.values()), cases=len(corpus), mutations=len(rejected))
    verdict = dict(schemaVersion=1, verdict="PASS", scope=trusted, receiptId=manifest["receiptId"], metrics=metrics,
                   mutationsDetected=rejected, provider="SIMULATED", executed=len(corpus), notRun=[])
    (folder / "audit.json").write_text(json.dumps(verdict, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(verdict))


if __name__ == "__main__":
    main()
