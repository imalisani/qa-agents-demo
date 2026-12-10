"""Validate one complete gate execution against its independent run identity."""
import json
import os
from pathlib import Path
import subprocess
import sys

from jsonschema import Draft7Validator

ROOT = Path(__file__).resolve().parents[2]


def main():
    output = ROOT / "test-results/java-automation"
    runs = [p for p in output.iterdir() if p.is_dir()]
    if len(runs) != 1:
        raise ValueError("CI requires a fresh evidence directory with exactly one invocation")
    run = runs[0]
    receipt = json.loads((run / "receipt.json").read_bytes())
    schema = json.loads((ROOT / "foundation/contracts/schemas/execution-receipt.v1.json").read_bytes())
    Draft7Validator(schema).validate(receipt)
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    if receipt["workingTreeDirty"] or commit != os.environ["GITHUB_SHA"]:
        raise ValueError("unexpected checkout provenance")
    subprocess.run(["node", str(ROOT / "automation/java/verify_receipt.mjs"), str(run),
                    os.environ["GITHUB_RUN_ID"], commit, os.environ["GITHUB_RUN_ATTEMPT"], run.name], check=True)
    verified = subprocess.check_output([sys.executable, "-B", str(ROOT / "lab-quality/java_profile.py"),
                                        str(run), os.environ["GITHUB_RUN_ID"], commit, os.environ["GITHUB_RUN_ATTEMPT"]],
                                       text=True)
    (run / "audit.json").write_text(verified, encoding="utf-8")
    print(verified)


if __name__ == "__main__":
    main()
