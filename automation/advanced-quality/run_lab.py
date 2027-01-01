"""Operator entry point for four fixed, bounded QA lab profiles."""
import argparse
from datetime import datetime, timedelta
from hashlib import sha256
import os
from pathlib import Path
import re
import shutil
import sys
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / "automation/advanced-quality"
OUTPUT = ROOT / "test-results/advanced-quality"
sys.path.insert(0, str(ROOT / "automation/javascript"))
from processes import BoundedProcess, CleanupUnknown
from run import git, inherited, utc, write

PROFILES = {
    "contract": ("AQ-C01", "contract.mjs", 45, ("refund-order.pact.json",)),
    "integration": ("AQ-I01", "postgres.mjs", 155, ()),
    "accessibility": ("AQ-A01", "accessibility.mjs", 60, ("axe-rejected.json", "axe-control.json")),
    "resilience": ("AQ-R01", "postgres.mjs", 165, ()),
}
LIMIT = 2 * 1024 * 1024


def collect(folder, names):
    artifacts = []
    for name in names:
        path = folder / name
        if path.resolve() != path or not path.is_file():
            continue
        with path.open("rb") as stream:
            content = stream.read(LIMIT + 1)
        if len(content) > LIMIT or not content:
            raise ValueError(f"artifact size outside limit: {name}")
        artifacts.append(dict(id=name, bytes=len(content), sha256=sha256(content).hexdigest(),
                              mediaType="application/json" if name.endswith(".json") else "text/plain"))
    return artifacts


def invoke(parent, common, profile, approved):
    scenario, executable, deadline, originals = PROFILES[profile]
    invocation = uuid4().hex
    folder = parent / invocation
    folder.mkdir()
    context = dict(common, invocationId=invocation, profile="advanced-" + profile,
                   mode="REAL_EXECUTION" if approved else "NOT_DISPATCHED",
                   dataClass="SYNTHETIC" if approved else "NOT_APPLICABLE")
    write(folder / "context.json", context)
    receipt = dict({key: value for key, value in context.items() if key != "profile"},
                   schemaVersion=1, receiptId=uuid4().hex,
                   producer=dict(id="lab-advanced-" + profile, version="1"),
                   limitations=["Trusted operator and disposable runner. Unsigned receipts."], artifacts=[])
    if not approved:
        receipt.update(executionStatus="DENIED", recordedAt=utc(),
                       resultSummary=dict(executedCases=0, passed=0, failed=0, validationCode="DENIED"))
        write(folder / "receipt.json", receipt)
        return invocation, False

    status, code, detail, runner = "FAILED", "RUNNER_FAILED", "", None
    receipt.update(startedAt=utc(), logicalScenarioId=scenario, runnerTestId="advanced-" + profile)
    wanted = ("observations.ndjson", "runner.log", *originals)
    try:
        node = shutil.which("node")
        if node is None:
            raise RuntimeError("Node unavailable")
        env = dict(inherited(), LAB_INVOCATION=invocation, PACT_DO_NOT_TRACK="true", NO_COLOR="1")
        runner = BoundedProcess([node, str(HERE / executable), profile], folder, env, limit=LIMIT - 2048)
        receipt["exitCode"] = runner.wait(deadline)
        status, code = ("COMPLETED", "OK") if receipt["exitCode"] == 0 else ("COMPLETED", "TEST_FAILURE")
        postgres_cleanup_unknown = (
            profile in {"integration", "resilience"} and b"PostgreSQL cleanup confirmed" not in runner.output
        )
        if postgres_cleanup_unknown or b"cleanup unconfirmed" in runner.output:
            status, code = "EFFECT_UNKNOWN", "CLEANUP_UNCONFIRMED"
    except TimeoutError as error:
        status, code, detail = "TIMED_OUT", "TIMEOUT", str(error)
        if profile in {"integration", "resilience"}:
            status, code = "EFFECT_UNKNOWN", "CLEANUP_UNCONFIRMED"
    except CleanupUnknown as error:
        status, code, detail = "EFFECT_UNKNOWN", "CLEANUP_UNCONFIRMED", str(error)
    except (OSError, RuntimeError, ValueError) as error:
        detail = str(error)
    finally:
        if runner is not None:
            try:
                runner.stop()
            except (CleanupUnknown, OSError, TimeoutError) as error:
                status, code, detail = "EFFECT_UNKNOWN", "CLEANUP_UNCONFIRMED", str(error)
            if runner.process.poll() is not None:
                receipt.setdefault("exitCode", runner.process.returncode)
        footer = f"\nProcess state: {status}. Validation: {code}. {detail[:500]}\n".encode()
        (folder / "runner.log").write_bytes(bytes(runner.output if runner else b"") + footer)
        try:
            receipt["artifacts"] = collect(folder, wanted)
            if code == "OK" and {file["id"] for file in receipt["artifacts"]} != set(wanted):
                code = "MISSING_EVIDENCE"
        except ValueError as error:
            print(f"{profile}: {error}", file=sys.stderr)
            code = "INVALID_EVIDENCE"
        executed = int(status == "COMPLETED")
        passed = int(code == "OK" and executed == 1)
        ended = utc()
        start_time = datetime.fromisoformat(receipt["startedAt"].replace("Z", "+00:00"))
        end_time = datetime.fromisoformat(ended.replace("Z", "+00:00"))
        duration = (end_time - start_time) // timedelta(milliseconds=1)
        receipt.update(recordedAt=ended, endedAt=ended, durationMs=duration, executionStatus=status, resultSummary={
            "executedCases": executed, "passed": passed, "failed": executed - passed, "validationCode": code
        })
        write(folder / "receipt.json", receipt)
    print(f"{profile}: {status} {code}")
    return invocation, bool(passed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--approve-local", action="store_true")
    parser.add_argument("--profile", choices=PROFILES)
    args = parser.parse_args()
    if Path.cwd().resolve() != ROOT or OUTPUT.resolve() != OUTPUT or HERE.resolve() != HERE:
        parser.error("run from the isolated checkout root with real module and evidence paths")
    ident = uuid4().hex
    common = dict(runId=os.getenv("GITHUB_RUN_ID", ident), attempt=int(os.getenv("GITHUB_RUN_ATTEMPT", "1")),
                  commitSha=git("rev-parse", "HEAD"), workingTreeDirty=bool(git("status", "--porcelain")),
                  environmentRef="advanced-quality-" + sys.platform)
    if not re.fullmatch(r"[a-f0-9]{40}", common["commitSha"]) or common["attempt"] < 1:
        parser.error("invalid execution context")
    folder = OUTPUT / ident
    folder.mkdir(parents=True)
    selections = (args.profile,) if args.profile else tuple(PROFILES)
    outcomes = {profile: invoke(folder, common, profile, args.approve_local) for profile in selections}
    write(folder / "index.json", dict(common, approved=args.approve_local,
                                       invocations={key: item[0] for key, item in outcomes.items()}))
    print("Evidence:", folder.relative_to(ROOT))
    return int(not all(item[1] for item in outcomes.values()))


if __name__ == "__main__":
    sys.exit(main())
