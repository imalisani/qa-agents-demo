"""Operator entry point for one fixed Maven capability on a disposable checkout."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import re
import signal
import subprocess
import sys

import time
from urllib.request import urlopen
from uuid import uuid4
import xml.etree.ElementTree as ET

from evidence import SCENARIOS, artifact, parse, reconcile, require

MODULE = Path(__file__).resolve().parent
ROOT = MODULE.parents[1]


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def dump(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


class CleanupUnconfirmed(RuntimeError):
    pass


def stop_tree(proc):
    if proc.poll() is None:
        if os.name == "nt":
            result = subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True, timeout=15)
            if result.returncode and proc.poll() is None:
                proc.kill()
                proc.wait(timeout=5)
                raise RuntimeError("descendant termination unconfirmed")
        else:
            os.killpg(proc.pid, signal.SIGKILL)
        proc.wait(timeout=15)


def launch(args, cwd, env, log):
    return subprocess.Popen(args, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT,
                            stdin=subprocess.DEVNULL, start_new_session=os.name != "nt")


def wait_for_build(proc, seconds=480):
    try:
        return proc.wait(timeout=seconds)
    except subprocess.TimeoutExpired:
        try:
            stop_tree(proc)
        except (OSError, RuntimeError, subprocess.TimeoutExpired) as error:
            raise CleanupUnconfirmed("descendant termination unconfirmed") from error
        raise


def suite(profile):
    commit = git("rev-parse", "HEAD")
    dirty = bool(git("status", "--porcelain"))
    invocation = uuid4().hex
    scope = {"run": os.getenv("GITHUB_RUN_ID", invocation), "invocation": invocation,
             "commit": commit, "attempt": int(os.getenv("GITHUB_RUN_ATTEMPT", "1"))}
    require(re.fullmatch(r"[A-Za-z0-9-]{1,64}", scope["run"]) and 1 <= scope["attempt"] <= 10000, "run scope")
    root = ROOT / "test-results" / "java-automation"
    require(root.resolve() == root, "evidence boundary")
    root.mkdir(parents=True, exist_ok=True)
    out = root / invocation
    out.mkdir()
    reports = out / "raw"
    reports.mkdir()
    groups = {"all": list(SCENARIOS), "api": ["RefundApiTest", "RefundReplayTest"], "ui": ["RefundUiTest"]}[profile]
    # Resolve the operator-installed pinned distribution. No caller-provided Maven options.
    maven = shutil.which("mvn.cmd" if os.name == "nt" else "mvn")
    require(maven is not None, "Maven missing")
    maven_root = Path(maven).resolve().parents[1]
    launcher, = (maven_root / "boot").glob("plexus-classworlds-*.jar")
    require(maven_root.name == "apache-maven-3.9.13", "unexpected Maven distribution")
    java = shutil.which("java")
    require(java is not None, "Java missing")
    args = [java, "-classpath", str(launcher), "-Dclassworlds.conf=" + str(maven_root / "bin/m2.conf"),
            "-Dmaven.home=" + str(maven_root), "-Dmaven.multiModuleProjectDirectory=" + str(MODULE),
            "org.codehaus.plexus.classworlds.launcher.Launcher", "-B", "-ntp",
            "-Dlab.reports=" + str(reports), *["-Dlab." + k + "=" + str(v) for k, v in scope.items()]]
    if profile != "all":
        args.append("-P" + profile)
    args.append("test")
    env = {k: v for k, v in os.environ.items() if k.upper() in {
        "PATH", "HOME", "USERPROFILE", "JAVA_HOME", "SYSTEMROOT", "WINDIR", "LOCALAPPDATA", "APPDATA",
        "PROGRAMFILES", "PROGRAMFILES(X86)", "TEMP", "TMP", "TMPDIR", "CI", "LANG", "PATHEXT"}}
    start = utc()
    state, code, counts, links = "FAILED", None, dict(executedCases=0, passed=0, failed=0, validationCode="INFRASTRUCTURE"), []
    aut = mvn = None
    try:
        with (out / "server.log").open("wb") as server_log, (out / "maven.log").open("wb") as build_log:
            aut = launch([shutil.which("node"), "app/server.mjs"], ROOT,
                         dict(env, PORT="4287", PERSISTENCE_MODE="memory"), server_log)
            for _ in range(100):
                require(aut.poll() is None, "dedicated server exited")
                if b"listening on http://127.0.0.1:4287" in (out / "server.log").read_bytes():
                    with urlopen("http://127.0.0.1:4287/health", timeout=2) as response:
                        require(json.load(response)["persistence"] == "memory", "unexpected storage")
                    break
                time.sleep(.1)
            else:
                raise RuntimeError("server readiness timeout")
            mvn = launch(args, MODULE, env, build_log)
            code = wait_for_build(mvn)
        counts["validationCode"] = "INVALID_EVIDENCE"
        require({p.name for p in reports.glob("TEST-*.xml")} == {"TEST-lab.refund." + n + ".xml" for n in groups},
                "unexpected suite inventory")
        cases = []
        for name in groups:
            path = reports / ("TEST-lab.refund." + name + ".xml")
            artifact(path, out)
            raw = path.read_bytes()
            cases.extend(parse(raw, name, scope))
            # Publish only scope properties and test outcomes; Surefire's raw JVM properties stay local.
            tree = ET.fromstring(raw)
            props = tree.find("properties")
            for child in list(props):
                if child.get("name") not in {"lab." + key for key in scope}:
                    props.remove(child)
            for case in tree.findall("testcase"):
                for stream in list(case):
                    if stream.tag in {"system-out", "system-err"}:
                        case.remove(stream)
            public = out / path.name
            ET.ElementTree(tree).write(public, encoding="utf-8", xml_declaration=True)
            links.append(artifact(public, out))
        counts = reconcile(cases, code)
        dump(out / "cases.json", {"scope": scope, "suite": profile, "framework": "JUnit 5", "language": "Java", "cases": cases})
        state = "COMPLETED"
    except CleanupUnconfirmed:
        state, counts["validationCode"] = "EFFECT_UNKNOWN", "CLEANUP_UNCONFIRMED"
    except subprocess.TimeoutExpired:
        state, counts["validationCode"] = "TIMED_OUT", "TIMEOUT"
    except Exception as error:
        print(type(error).__name__, str(error), file=sys.stderr)
    finally:
        for process in (mvn, aut):
            try:
                if process: stop_tree(process)
            except (OSError, RuntimeError, subprocess.TimeoutExpired):
                state = "EFFECT_UNKNOWN"
                counts = dict(executedCases=0, passed=0, failed=0, validationCode="CLEANUP_UNCONFIRMED")
    end = utc()
    duration = datetime.fromisoformat(end.replace("Z", "+00:00")) - datetime.fromisoformat(start.replace("Z", "+00:00"))
    receipt = dict(schemaVersion=1, receiptId=uuid4().hex, runId=scope["run"], invocationId=invocation,
                   producer=dict(id="lab-java-suite", version="1"), commitSha=commit, workingTreeDirty=dirty,
                   environmentRef="java-" + sys.platform, attempt=scope["attempt"], recordedAt=end,
                   startedAt=start, endedAt=end, durationMs=round(duration.total_seconds()*1000),
                   executionStatus=state, resultSummary=counts, artifacts=links, mode="REAL_EXECUTION",
                   dataClass="SYNTHETIC", limitations=["Trusted local operator; disposable runner for process cleanup."])
    if code is not None: receipt["exitCode"] = code
    dump(out / "receipt.json", receipt)
    print(out, state, counts)
    return int(state != "COMPLETED" or counts["failed"] != 0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("capability", choices=["run-refund-java"])
    parser.add_argument("profile", choices=["all", "api", "ui"])
    parser.add_argument("--approve-local", action="store_true", required=True)
    args = parser.parse_args()
    if Path.cwd().resolve() != ROOT:
        parser.error("run from the authorized checkout root")
    sys.exit(suite(args.profile))
