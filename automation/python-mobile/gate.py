"""Validate each real run with Foundation and the independent profile."""
import argparse
from hashlib import sha256
import os
from pathlib import Path
import subprocess
import sys

from run_lab import MODULE, ROOT, dispatch, git, read_bounded, write

sys.path.insert(0, str(ROOT / "lab-quality"))
from python_mobile_profile import check, mutations


def validate(path):
    subprocess.run(["node", str(MODULE / "verify_receipt.mjs"), str(path / "receipt.json"),
                    str(path / "context.json")], check=True, cwd=ROOT)


def gate(platform):
    current = git("rev-parse", "HEAD")
    dirty = bool(git("status", "--porcelain"))
    if "GITHUB_SHA" in os.environ and (os.environ["GITHUB_SHA"] != current or dirty):
        raise ValueError("CI checkout must match its immutable SHA")
    denied, record = dispatch("python", False)
    validate(denied)
    if record["executionStatus"] != "DENIED" or record["artifacts"]:
        raise ValueError("denial dispatched execution")
    profiles = ["python"] if platform == "python" else ["android", "android-control"]
    apk = ROOT / "test-results/python-mobile-apk/refund-lab.apk"
    expected_apk = sha256(read_bounded(apk)).hexdigest() if platform == "android" else None
    audit = []
    for profile in profiles:
        out, receipt = dispatch(profile, True)
        validate(out)
        expected_scope = dict(
            runId=os.getenv("GITHUB_RUN_ID", out.name), attempt=int(os.getenv("GITHUB_RUN_ATTEMPT", "1")),
            commitSha=current, workingTreeDirty=dirty, environmentRef="python-mobile-" + sys.platform,
            invocationId=out.name
        )
        known_files = {"pytest.xml","results.json","pytest.log","device.log","appium.log","capture.json"}
        if any(entry["id"] not in known_files for entry in receipt["artifacts"]):
            raise ValueError("unexpected artifact name")
        files = {entry["id"]:read_bounded(out / entry["id"]) for entry in receipt["artifacts"]}
        check(profile, receipt, files, expected_scope, expected_apk)
        detected = mutations(profile, receipt, files, expected_scope, expected_apk)
        audit.append(dict(profile=profile, scope=expected_scope, counts=receipt["resultSummary"],
                          detected=detected, mutations=len(detected)))
        print(profile, receipt["resultSummary"], f"{len(detected)}/{len(detected)} mutations detected")
    write(ROOT / "test-results/python-mobile/audit.json", dict(denial=record["receiptId"], profiles=audit))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("platform", choices=["python","android"])
    parser.add_argument("--approve-local", required=True, action="store_true")
    args = parser.parse_args()
    if ROOT != Path.cwd().resolve():
        parser.error("start from the authorized checkout root")
    gate(args.platform)
