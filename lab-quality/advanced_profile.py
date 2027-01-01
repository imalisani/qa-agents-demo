"""Independent inventory and acceptance checks for the advanced quality evidence."""
import argparse
from copy import deepcopy
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "test-results/advanced-quality"
LIMIT = 2 * 1024 * 1024
EXPECTED = {
    "contract": ("AQ-C01", ("refund-order.pact.json",)),
    "integration": ("AQ-I01", ()),
    "accessibility": ("AQ-A01", ("axe-rejected.json", "axe-control.json")),
    "resilience": ("AQ-R01", ()),
}
POSTGRES = "sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325"
ORDER_STATE = "a refundable order with no earlier refunds"
BALANCE_ERROR = "Refund total cannot exceed the amount actually paid."


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique_object(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "duplicate JSON key")
    return obj


def decode(data):
    return json.loads(data, object_pairs_hook=unique_object)


def file_bytes(path):
    require(path.resolve() == path and path.is_file(), "unsafe or absent artifact")
    with path.open("rb") as stream:
        value = stream.read(LIMIT + 1)
    require(0 < len(value) <= LIMIT, "invalid artifact size")
    return value


def unpack(folder):
    receipt = decode(file_bytes(folder / "receipt.json"))
    context = decode(file_bytes(folder / "context.json"))
    subprocess.run(["node", str(ROOT / "automation/python-mobile/verify_receipt.mjs"),
                    str(folder / "receipt.json"), str(folder / "context.json")],
                   check=True, timeout=15)
    names = {path.name for path in folder.iterdir()} - {"receipt.json", "context.json"}
    require(len(names) <= 4, "artifact count bound")
    return receipt, {name: file_bytes(folder / name) for name in names}, context


def snapshot(data, key=None, status=None):
    if key is None:
        require(data == {"remaining": 12000, "history": [], "rows": []}, "unexpected initial effects")
        return
    row = {"amount": 4000, "key": key, "status": status}
    require(data == {"remaining": 8000, "history": [dict(row, id="refund-1")], "rows": [row]},
            "refund history and persisted effect disagree")


def contract(events, files):
    mock, real_state, verified, bad_state, altered, rejected = events
    require(mock == {"status": 200, "body": {"id": "order-refund-demo", "refundableRemaining": 12000}},
            "consumer did not exercise the expected contract")
    for state, runner in [(real_state, "actual"), (bad_state, "incompatible")]:
        require(state == {"verifier": runner, "state": ORDER_STATE, "status": 200, "reset": {"reset": True}},
                "provider state missing or unverified")
    require(verified == {"outcome": "VERIFIED", "path": "/api/order"}, "actual provider not verified")
    require(altered == {"status": 200, "original": 12000, "sent": "12000"} and rejected == {"outcome": "REJECTED"},
            "controlled provider type mismatch not rejected")
    pact = decode(files["refund-order.pact.json"])
    require(pact["consumer"] == {"name": "Refund form"} and pact["provider"] == {"name": "Refund API"},
            "unexpected Pact participants")
    require(len(pact["interactions"]) == 1, "unexpected contract inventory")
    interaction = pact["interactions"][0]
    require(interaction["request"] == {"method": "GET", "path": "/api/order"}
            and interaction["providerStates"] == [{"name": ORDER_STATE}], "wrong contract path or provider state")
    expected = interaction["response"]
    require(expected["status"] == 200 and expected["body"] == mock["body"]
            and expected["matchingRules"]["body"]["$.refundableRemaining"]["matchers"] == [{"match": "integer"}],
            "contract response or integer matcher changed")
    log = re.sub(r"\x1b\[[0-9;]*m", "", files["runner.log"].decode())
    results = log.split("Pact verification against incompatible local control")
    require(len(results) == 2 and "Pact verification against actual Refund API" in results[0]
            and "has a matching body (OK)" in results[0] and "FAILED" not in results[0],
            "native provider success missing or contradictory")
    require("has a matching body (FAILED)" in results[1] and "There were 1 pact failures" in results[1]
            and "$.refundableRemaining -> Expected '12000' (String) to be an integer" in results[1],
            "native verifier did not report the intended mismatch")


def postgres(ready, cleanup):
    require(re.fullmatch("[a-f0-9]{64}", ready["id"]) and re.fullmatch("[a-f0-9]{64}", ready["volume"])
            and ready["host"] == "127.0.0.1" and 0 < int(ready["binding"]) <= 65535
            and ready["database"] == "refunds" and ready["version"].startswith("PostgreSQL 17.")
            and ready["image"].endswith("@" + POSTGRES)
            and any(ref.endswith("@" + POSTGRES) for ref in ready["repoDigests"])
            and re.fullmatch("sha256:[a-f0-9]{64}", ready["imageId"]), "real pinned PostgreSQL not demonstrated")
    require(cleanup == {"id": ready["id"], "volume": ready["volume"],
                        "containerAbsent": True, "volumeAbsent": True}, "cleanup not verified")


def integration(events):
    ready, write, restarted, isolation, cleanup = events
    postgres(ready, cleanup)
    require(write["health"] == {"status": "ok", "persistence": "postgres", "provider": "not-configured"},
            "app was not connected to PostgreSQL")
    snapshot(write["initial"])
    snapshot(write["persisted"], "advanced-persistence", "PENDING")
    snapshot(restarted, "advanced-persistence", "PENDING")
    require(write["response"]["status"] == 201 and write["response"]["body"]["amount"] == 4000, "write not proven")
    snapshot(isolation["isolated"])
    require(isolation["isolatedDatabase"] == "refunds_isolated"
            and isolation["original"] == [{"amount": 4000, "key": "advanced-persistence", "status": "PENDING"}],
            "database isolation not proven")


def resilience(events):
    ready, simulated, stopped, refusal, recovered, cleanup = events
    postgres(ready, cleanup)
    require(simulated["health"] == {"status": "ok", "persistence": "postgres", "provider": "simulated"}
            and simulated["timeout"]["status"] == 504 and "before acceptance" in simulated["timeout"]["body"]["error"]
            and simulated["transient"]["status"] == 503 and "transient" in simulated["transient"]["body"]["error"],
            "simulated failures omitted or misclassified")
    snapshot(simulated["beforeRetry"])
    require(simulated["retryLimit"] == 1 and simulated["retry"]["status"] == 201
            and simulated["duplicate"]["status"] == 200
            and simulated["retry"]["body"] == simulated["duplicate"]["body"], "retry or replay check failed")
    snapshot(simulated["afterRetry"], "advanced-transient", "APPROVED")
    require(stopped == {"id": ready["id"], "running": False, "kind": "REAL_DEPENDENCY_INTERRUPTION"}
            and refusal == {"exitCode": 1, "ready": False, "code": "ECONNREFUSED"}, "real outage not demonstrated")
    require(recovered["id"] == ready["id"] and recovered["volume"] == ready["volume"]
            and recovered["startedAt"] > ready["startedAt"] and recovered["replay"]["status"] == 200
            and recovered["replay"]["body"] == simulated["retry"]["body"], "recovery without verified effect")
    snapshot(recovered["recovered"], "advanced-transient", "APPROVED")


def accessibility(events, files, invocation):
    keyboard, fixture = events
    require(keyboard == {"http": 409, "error": BALANCE_ERROR, "live": "polite", "firstFocus": "amount",
                         "focus": "Request partial refund", "balance": "$120.00", "main": 1, "help": "amount-help",
                         "observedRemaining": 12000, "observedHistory": []},
            "keyboard, focus or functional error evidence missing")
    require(fixture == {"kind": "ISOLATED_FIXTURE", "rule": "button-name"}, "invalid accessibility control provenance")
    product, bad = map(lambda name: decode(files[name]), ("axe-rejected.json", "axe-control.json"))
    require(re.fullmatch(r"http://127\.0\.0\.1:[1-9][0-9]{0,4}/\?lab_invocation=" + invocation, product["url"])
            and product["testEngine"]["name"] == "axe-core" and product["violations"] == [], "product axe results invalid")
    passed = {rule["id"] for rule in product["passes"] if rule["nodes"]}
    require({"color-contrast", "label", "button-name"} <= passed and "incomplete" in product
            and "inapplicable" in product, "accessibility report incomplete")
    violations = bad["violations"]
    require(bad["url"] == "about:blank#" + invocation and bad["testEngine"]["name"] == "axe-core" and len(violations) == 1
            and violations[0]["id"] == "button-name" and len(violations[0]["nodes"]) == 1
            and violations[0]["nodes"][0]["target"] == ["button"], "axe did not detect the intended target")


EVENTS = {
    "contract": ("consumer-mock", "provider-state", "actual-provider-verification", "provider-state",
                 "incompatible-provider-response", "incompatible-provider-verification"),
    "integration": ("postgres-ready", "postgres-write", "app-restart-persistence", "database-isolation", "postgres-cleanup"),
    "accessibility": ("keyboard-error", "inaccessible-fixture"),
    "resilience": ("postgres-ready", "simulated-provider", "postgres-stopped",
                   "startup-refusal", "postgres-recovered", "postgres-cleanup"),
}


def verify(profile, receipt, files, context, common, invocation, approved):
    mode, data = ("REAL_EXECUTION", "SYNTHETIC") if approved else ("NOT_DISPATCHED", "NOT_APPLICABLE")
    expected = dict(common, invocationId=invocation, mode=mode, dataClass=data)
    require(context == dict(expected, profile="advanced-" + profile)
            and all(receipt.get(key) == value for key, value in expected.items()), "receipt or report provenance")
    require(receipt["producer"] == {"id": "lab-advanced-" + profile, "version": "1"}, "producer identity")
    if not approved:
        require(receipt["executionStatus"] == "DENIED" and not files and not receipt["artifacts"]
                and "exitCode" not in receipt and "startedAt" not in receipt, "unauthorized dispatch or artifacts")
        return
    scenario, originals = EXPECTED[profile]
    require(receipt["logicalScenarioId"] == scenario and receipt["runnerTestId"] == "advanced-" + profile,
            "scenario identity")
    require(receipt["executionStatus"] == "COMPLETED" and receipt["exitCode"] == 0
            and receipt["resultSummary"] == dict(executedCases=1, passed=1, failed=0, validationCode="OK"),
            "producer process or case failed")
    refs = receipt["artifacts"]
    names = {"observations.ndjson", "runner.log", *originals}
    require(len(refs) == len(names) and {ref["id"] for ref in refs} == names == set(files), "artifact inventory")
    for ref in refs:
        content = files[ref["id"]]
        require(0 < len(content) <= LIMIT and len(content) == ref["bytes"]
                and sha256(content).hexdigest() == ref["sha256"], "artifact hash or size")
    log_ids = re.findall(rb"(?m)^Advanced quality invocation=([a-f0-9]{32})\r?$", files["runner.log"])
    require(log_ids == [invocation.encode()],
            "runner log from another execution")
    lines = files["observations.ndjson"].splitlines()
    require(len(lines) <= 12, "observation count bound")
    rows = [decode(line) for line in lines]
    require(all(row["invocation"] == invocation for row in rows), "observations from another execution")
    require(tuple(row["type"] for row in rows) == EVENTS[profile], "missing or unexpected observations")
    events = [row["data"] for row in rows]
    if profile == "contract":
        contract(events, files)
    elif profile == "integration":
        integration(events)
    elif profile == "accessibility":
        accessibility(events, files, invocation)
    elif profile == "resilience":
        resilience(events)


def mutations(verified):
    def rehash(receipt, files, name, content):
        files[name] = content
        ref = next(item for item in receipt["artifacts"] if item["id"] == name)
        ref.update(bytes=len(content), sha256=sha256(content).hexdigest())

    def change_rows(receipt, files, edit):
        rows = [decode(row) for row in files["observations.ndjson"].splitlines()]
        edit(rows)
        rehash(receipt, files, "observations.ndjson", b"".join(json.dumps(row).encode() + b"\n" for row in rows))

    def damaged_axe(receipt, files):
        doc = decode(files["axe-rejected.json"])
        doc["passes"] = []
        rehash(receipt, files, "axe-rejected.json", json.dumps(doc).encode())

    def mixed_axe(receipt, files):
        doc = decode(files["axe-rejected.json"])
        doc["url"] = doc["url"].rsplit("=", 1)[0] + "=" + "b" * 32
        rehash(receipt, files, "axe-rejected.json", json.dumps(doc).encode())

    cases = [
        ("generated_without_verification", "contract", lambda r, f: change_rows(r, f, lambda rows: rows.pop(2)),
         "missing or unexpected observations"),
        ("failed_verification_reported_green", "contract",
         lambda r, f: rehash(r, f, "runner.log", f["runner.log"].replace(b"has a matching body (", b"FAILED body (", 1)),
         "native provider success"),
        ("simulated_database_as_real", "integration",
         lambda r, f: change_rows(r, f, lambda rows: rows[0]["data"].update(version="mock PostgreSQL")),
         "real pinned PostgreSQL"),
        ("incomplete_accessibility", "accessibility", damaged_axe, "accessibility report incomplete"),
        ("hidden_functional_failure", "integration",
         lambda r, f: change_rows(r, f, lambda rows: rows[1]["data"]["response"].update(status=500)),
         "write not proven"),
        ("unverified_recovery", "resilience",
         lambda r, f: change_rows(r, f, lambda rows: rows[4]["data"].update(recovered={"remaining": 12000})),
         "persisted effect disagree"),
        ("mutated_artifact", "contract", lambda r, f: f.update({"runner.log": f["runner.log"] + b"altered"}),
         "artifact hash or size"),
        ("mixed_execution", "resilience",
         lambda r, f: change_rows(r, f, lambda rows: rows[1].update(invocation="a" * 32)),
         "observations from another execution"),
        ("incorrect_scenario_identity", "accessibility", lambda r, f: r.update(logicalScenarioId="AQ-X00"),
         "scenario identity"),
        ("mixed_native_report", "accessibility", mixed_axe, "product axe results invalid"),
        ("incorrect_hash", "integration", lambda r, f: r["artifacts"][0].update(sha256="0" * 64),
         "artifact hash or size"),
    ]
    detected = []
    for name, profile, edit, error in cases:
        receipt, files, *context = deepcopy(verified[profile])
        edit(receipt, files)
        try:
            verify(profile, receipt, files, *context)
        except ValueError as failure:
            require(error in str(failure), f"{name}: wrong failure: {failure}")
            detected.append(name)
        else:
            raise ValueError(f"{name}: altered evidence was accepted")
    return detected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    run = os.environ["GITHUB_RUN_ID"]
    attempt = int(os.environ["GITHUB_RUN_ATTEMPT"])
    common = dict(runId=run, attempt=attempt, commitSha=head, workingTreeDirty=False,
                  environmentRef="advanced-quality-linux")
    require(OUTPUT.resolve() == OUTPUT, "unsafe evidence root")
    verified, denied = {}, 0
    folders = [folder for folder in OUTPUT.iterdir() if folder.is_dir()]
    require(len(folders) == 2, "expected an authorized run and a denial")
    for folder in folders:
        require(bool(re.fullmatch("[a-f0-9]{32}", folder.name)), "invalid execution directory")
        index = decode(file_bytes(folder / "index.json"))
        require(all(index.get(key) == value for key, value in common.items()), "run catalog provenance")
        approved = index["approved"]
        require(type(approved) is bool, "authorization identity")
        entries = index["invocations"]
        require(set(entries) == (set(EXPECTED) if approved else {"contract"}), "profile inventory")
        require(len(set(entries.values())) == len(entries)
                and all(re.fullmatch("[a-f0-9]{32}", value) for value in entries.values()), "invocation inventory")
        require({item.name for item in folder.iterdir()} == {"index.json", *entries.values()}, "unreferenced invocation artifacts")
        for profile, invocation in entries.items():
            evidence = (*unpack(folder / invocation), common, invocation, approved)
            verify(profile, *evidence)
            if approved:
                require(profile not in verified, "duplicate profile")
                verified[profile] = evidence
            else:
                denied += 1
    require(set(verified) == set(EXPECTED) and denied == 1, "required runs missing")
    detected = mutations(verified)
    report = {"verdict": "PASS", "scope": common, "verifiedReceipts": len(verified), "denied": denied,
              "mutationsDetected": detected, "mutationsAttempted": 11}
    (OUTPUT / "audit.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
