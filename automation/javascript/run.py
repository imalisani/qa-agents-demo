"""Run an operator-approved, fixed lab capability from the checkout root."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time
from urllib.request import build_opener, ProxyHandler
from uuid import uuid4

from processes import BoundedProcess, CleanupUnknown

ROOT = Path(__file__).resolve().parents[2]
RUNNERS = {
    "cypress": ("cypress", "cypress", "cypress/bin/cypress"),
    "newman": ("postman", "newman", "newman/bin/newman.js"),
    "webdriverio": ("webdriverio", "@wdio/cli", "@wdio/cli/bin/wdio.js"),
}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def inherited():
    return {key: value for key, value in os.environ.items() if key.upper() in {
        "PATH", "SYSTEMROOT", "WINDIR", "PATHEXT", "HOME", "USERPROFILE", "APPDATA",
        "LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "TEMP", "TMP", "TMPDIR", "LANG", "CI"
    }}


def start_application(node, env):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    base_url = f"http://127.0.0.1:{port}"
    aut = BoundedProcess([node, "app/server.mjs"], ROOT, dict(
        env, PORT=str(port), PERSISTENCE_MODE="memory"
    ))
    try:
        deadline = time.monotonic() + 10
        greeting = f"Refund demo (memory) listening on {base_url}\n".encode()
        while time.monotonic() < deadline:
            if aut.process.poll() is not None:
                raise RuntimeError("instance exited before readiness")
            if greeting in aut.output:
                with build_opener(ProxyHandler({})).open(base_url + "/health", timeout=2) as response:
                    if json.load(response) == {"status":"ok", "persistence":"memory","provider":"not-configured"}:
                        return aut, base_url
                raise RuntimeError("instance health disagrees with dedicated configuration")
            time.sleep(.05)
        raise TimeoutError("application readiness")
    except BaseException:
        aut.stop()
        raise


def command(runner, mode, node, module, bin_path, out, env, base_url):
    binary = module / "node_modules" / bin_path
    args = [node, str(binary)]
    if runner == "cypress":
        cache = module / "node_modules/.cache/Cypress"
        env.update(CYPRESS_CACHE_FOLDER=str(cache), CYPRESS_CRASH_REPORTS="0",
                   CYPRESS_COMMERCIAL_RECOMMENDATIONS="0", NO_COLOR="1")
        return args + ["run", "--headless"]
    if runner == "webdriverio":
        return [node, "--import", (module / "dom-preload.mjs").as_uri(), str(binary), "run", "wdio.conf.mjs"]
    args[1:1] = ["--import", (module / "no-dynamic-variables.mjs").as_uri()]
    collection = module / "refunds.postman_collection.json"
    if mode == "negative":
        negative = read(collection)
        negative["item"][1]["event"][0]["script"]["exec"] = [
            "pm.test('JS-N01-intentional', () => pm.expect(pm.response.code).to.equal(418));"
        ]
        collection = out / "negative.collection.json"
        write(collection, negative)
    return args + [
        "run", str(collection), "-e", str(module / "local.postman_environment.json"),
        "--env-var", "base_url=" + base_url, "--env-var", "lab_invocation=" + out.name, "--ignore-redirects", "--timeout", "30000",
        "--timeout-request", "5000", "--timeout-script", "5000", "--reporters", "json,junit",
        "--reporter-json-export", str(out / "native.json"),
        "--reporter-junit-export", str(out / "native.junit.xml")
    ]


def invoke(runner, mode):
    if Path.cwd().resolve() != ROOT or (mode == "negative" and runner == "cypress"):
        raise ValueError("unauthorized invocation")
    module_name, package, binary = RUNNERS[runner]
    module = ROOT / "automation" / module_name
    if module.resolve() != module:
        raise ValueError("module path")
    version = read(module / "package-lock.json")["packages"]["node_modules/" + package]["version"]
    out_parent = ROOT / "test-results" / "javascript-automation"
    if out_parent.resolve() != out_parent:
        raise ValueError("evidence directory")
    invocation = uuid4().hex
    out = out_parent / invocation
    out.mkdir(parents=True)
    (out / "screenshots").mkdir()
    scope = dict(runId=os.getenv("GITHUB_RUN_ID", invocation), attempt=int(os.getenv("GITHUB_RUN_ATTEMPT", "1")),
                 commitSha=git("rev-parse", "HEAD"), workingTreeDirty=bool(git("status", "--porcelain")),
                 environmentRef="javascript-" + sys.platform, invocationId=invocation)
    env = inherited()
    env.update(LAB_INVOCATION=invocation, LAB_REPORT=str(out / "native.json"),
               LAB_JUNIT=str(out / "native.junit.xml"), LAB_JUNIT_DIR=str(out),
               LAB_SCREENSHOTS=str(out / "screenshots"))
    if mode == "negative":
        env["LAB_NEGATIVE"] = "1"
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node unavailable")
    aut = process = None
    started, start_clock = utc(), time.monotonic()
    exit_code = None
    state, problem = "FAILED", "INFRASTRUCTURE_FAILURE"
    try:
        aut, base_url = start_application(node, env)
        env["LAB_BASE_URL"] = base_url
        process = BoundedProcess(command(runner, mode, node, module, binary, out, env, base_url), module, env)
        exit_code = process.wait(240)
        state, problem = "COMPLETED", None
    except TimeoutError:
        state, problem = "TIMED_OUT", "TIMEOUT"
    except CleanupUnknown:
        state, problem = "EFFECT_UNKNOWN", "CLEANUP_UNCONFIRMED"
    except (ValueError, OSError, RuntimeError) as error:
        print(type(error).__name__, str(error), file=sys.stderr)
    finally:
        for child in (process, aut):
            if child:
                try:
                    child.stop()
                except (OSError, RuntimeError, subprocess.TimeoutExpired):
                    state, problem = "EFFECT_UNKNOWN", "CLEANUP_UNCONFIRMED"
    if process:
        (out / "local.log").write_bytes(process.output)
    end = utc()
    duration = int((time.monotonic() - start_clock) * 1000)
    write(out / "observation.json", dict(scope=scope, runner=runner, version=version, mode=mode,
          started=started, ended=end, observedDurationMs=duration, executionStatus=state,
          problem=problem, exitCode=exit_code))
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("runner", choices=list(RUNNERS))
    parser.add_argument("mode", choices=["functional", "negative"])
    parser.add_argument("--approve-local", action="store_true", required=True)
    args = parser.parse_args()
    output = invoke(args.runner, args.mode)
    print(output)
    from evidence import normalize
    result = normalize(output, read(output / "observation.json"))
    sys.exit(int(result["executionStatus"] != "COMPLETED" or result["resultSummary"]["failed"] != 0))
