"""Run independent capability invocations and audit their sanitized evidence."""
from pathlib import Path
import os
import subprocess
import sys

from evidence import normalize
from run import ROOT, git, invoke, read, write

sys.path.insert(0, str(ROOT / "lab-quality"))
from javascript_profile import CASES, load_evidence, run_mutations, verify


def gate():
    if "CI" in os.environ and git("status", "--porcelain"):
        raise ValueError("CI requires a clean checkout")
    contexts, evidence, executions = {}, {}, []
    for key in CASES:
        runner, mode = key
        path = invoke(*key)
        observation = read(path / "observation.json")
        scope = dict(
            runId=os.getenv("GITHUB_RUN_ID", path.name),
            attempt=int(os.getenv("GITHUB_RUN_ATTEMPT", "1")),
            commitSha=git("rev-parse", "HEAD"), workingTreeDirty=bool(git("status", "--porcelain")),
            environmentRef="javascript-" + sys.platform, invocationId=path.name
        )
        if os.getenv("GITHUB_SHA", scope["commitSha"]) != scope["commitSha"]:
            raise ValueError("checkout SHA differs from runner context")
        contexts[key] = scope
        write(path / "context.json", dict(scope, runner=runner))
        normalize(path, observation)
        subprocess.run(["node", str(ROOT / "automation/javascript/verify-receipt.mjs"),
                        str(path / "receipt.json"), str(path / "context.json")], check=True)
        evidence[key] = load_evidence(path)
        verify(*evidence[key], *key, scope)
        executions.append(dict(scope, runner=runner, mode=mode, receipt=evidence[key][0]["resultSummary"]))
    summary = run_mutations(evidence, executions, contexts)
    write(ROOT / "test-results/javascript-automation/audit.json", summary)
    print("JavaScript automation audit", summary["passed"], "/", summary["total"], "mutations detected")


if __name__ == "__main__":
    gate()
