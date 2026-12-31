"""Run fixed performance capabilities on isolated processes and loopback."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.request import Request, ProxyHandler, build_opener
from uuid import uuid4

from metrics import samples, summary

ROOT = Path(__file__).resolve().parents[2]
MODULE = Path(__file__).resolve().parent
OUTPUT = ROOT / "test-results/performance-experiment"
sys.path.insert(0, str(ROOT / "automation/javascript"))
from processes import BoundedProcess, CleanupUnknown
from run import git, inherited, start_application, utc, write

LIMIT = 2_097_152
ORDER = ["k6", "jmeter", "jmeter", "k6", "k6", "jmeter"]
WORKLOAD = dict(vus=2, iterationsPerVu=13, warmupPerVu=3, pauseMs=250, p95BudgetMs=1000,
                requests=["order","refunds"], seedCents=4000)
LIGHTHOUSE_KEYS = ["largest-contentful-paint", "first-contentful-paint", "speed-index",
                   "cumulative-layout-shift", "total-blocking-time"]


def bytes_of(path):
    if path.resolve() != path or not path.is_file():
        raise ValueError("unsafe or absent artifact")
    with path.open("rb") as file:
        data = file.read(LIMIT+1)
    if not 0 < len(data) <= LIMIT:
        raise ValueError("artifact size limit")
    return data


def artifact(path, media):
    data = bytes_of(path)
    return dict(id=path.name, bytes=len(data), sha256=sha256(data).hexdigest(), mediaType=media)


def request(origin, path, body=None):
    client = build_opener(ProxyHandler({}))
    kwargs = dict(timeout=3)
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"Content-Type":"application/json","Idempotency-Key":"controlled-fixture"}
    with client.open(Request(origin+path, data=data,headers=headers), **kwargs) as response:
        return response.status, json.load(response)


def seed(origin):
    status, _ = request(origin, "/api/reset", {})
    if status != 200:
        raise RuntimeError("reset failed")
    status, _ = request(origin, "/api/refunds", {"amount":4000})
    if status != 201:
        raise RuntimeError("seed failed")
    return request(origin,"/api/order"), request(origin,"/api/refunds")


def platform_usage(pid):
    path = Path("/proc") / str(pid)
    stats = (path / "stat").read_text().rsplit(") ", 1)[1].split()
    status = (path / "status").read_text()
    return sum(map(int, stats[11:13])), int(re.search(r"^VmHWM:\s+(\d+)", status, re.M)[1])


def command(tool, node, origin, out, env):
    if tool == "lighthouse":
        return [node, str(MODULE/"lighthouse.mjs")]
    if tool == "k6":
        env.update(GOMAXPROCS="2", GOMEMLIMIT="128MiB", K6_NO_USAGE_REPORT="true")
        return [shutil.which("k6"), "run", "--quiet", "--out", "json=k6.ndjson", str(MODULE/"refund.k6.js")]
    env.update(HEAP="-Xms64m -Xmx256m -XX:MaxMetaspaceSize=128m", JVM_ARGS="-XX:ActiveProcessorCount=2")
    jmeter = Path(os.environ["LAB_JMETER_HOME"]).resolve() / "bin/jmeter"
    return [str(jmeter), "-n", "-t", str(MODULE/"refund.jmx"), "-l", "jmeter.jtl", "-j", "jmeter.log",
            "-Jlab_port="+origin.rsplit(":",1)[1], "-Jlab_run="+out.name,
            "-Jjmeterengine.nongui.port=0", "-Jsample_variables=lab_run", "-Jjmeter.save.saveservice.print_field_names=true"]


def scan_experiment(tool, negative, node, versions):
    ident = uuid4().hex
    if OUTPUT.resolve() != OUTPUT:
        raise ValueError("unsafe evidence directory")
    out = OUTPUT / ident
    out.mkdir(parents=True)
    scope = dict(runId=os.getenv("GITHUB_RUN_ID", ident), attempt=int(os.getenv("GITHUB_RUN_ATTEMPT", "1")),
                 commitSha=git("rev-parse","HEAD"), workingTreeDirty=bool(git("status","--porcelain")),
                 environmentRef="performance-linux", invocationId=ident)
    env = inherited()
    if "JAVA_HOME" in os.environ:
        env["JAVA_HOME"] = os.environ["JAVA_HOME"]
    env.update(LC_ALL="C", LAB_INVOCATION=ident)
    if negative:
        env["LAB_NEGATIVE"] = "1"
    state, verdict, code = "FAILED", "INFRASTRUCTURE", None
    artifacts = []
    report = dict(scope=scope, tool=tool, negative=negative, versions=versions)
    product = runner = None
    start = utc()
    try:
        product, origin = start_application(node, env)
        prepared = seed(origin)
        env["LAB_ORIGIN"] = origin
        pre_cpu, _ = platform_usage(product.process.pid)
        args = command(tool, node, origin, out, env)
        runner = BoundedProcess(["/usr/bin/time","-f","%U,%S,%M","-o","resources.csv",*args], out, env)
        code = runner.wait(60 if tool=="lighthouse" else 45)
        post_cpu, peak = platform_usage(product.process.pid)
        report["endpoint"] = origin
        user_sec, system_sec, rss = bytes_of(out/"resources.csv").decode("ascii").strip().splitlines()[-1].split(",")
        report["resources"] = dict(generatorUserMs=round(float(user_sec)*1000),
            generatorSystemMs=round(float(system_sec)*1000), generatorPeakRssKiB=int(rss),
            productCpuTicks=post_cpu-pre_cpu, ticksPerSecond=os.sysconf("SC_CLK_TCK"), productPeakRssKiB=peak)
        if max(int(rss), peak) > 2_097_152:
            raise ValueError("resource envelope exceeded")
        artifacts.append(artifact(out/"resources.csv", "text/plain"))
        if (request(origin,"/api/order"), request(origin,"/api/refunds")) != prepared:
            raise ValueError("read workload modified the seeded state")
        if tool == "lighthouse":
            path = out/"lighthouse.json"
            original = json.loads(bytes_of(path))
            report["metrics"] = {key:round(original["audits"][key]["numericValue"]*1000) for key in LIGHTHOUSE_KEYS}
            report["browser"] = original["environment"]["hostUserAgent"]
            report["workload"] = {"mode":"DESKTOP_SIMULATE","cpuMultiplier":1}
            verdict = "PASS" if code==0 else "FAIL"
            media = "application/json"
        else:
            path = out/("k6.ndjson" if tool=="k6" else "jmeter.jtl")
            rows = list(samples(tool, bytes_of(path).decode("utf-8")))
            report["metrics"] = summary(rows)
            report["workload"] = WORKLOAD
            verdict = report["metrics"]["status"]
            media = "text/plain"
        artifacts.append(artifact(path, media))
        state = "COMPLETED"
    except TimeoutError:
        state, verdict = "TIMED_OUT", "INFRASTRUCTURE"
    except (CleanupUnknown, ValueError, OSError, RuntimeError, KeyError, TypeError) as error:
        if isinstance(error, CleanupUnknown):
            state = "EFFECT_UNKNOWN"
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
    finally:
        for process in (runner, product):
            if process is not None:
                try:
                    process.stop()
                except (OSError, RuntimeError, subprocess.TimeoutExpired):
                    state, verdict = "EFFECT_UNKNOWN", "INFRASTRUCTURE"
    if runner and runner.output:
        log = out/"runner.log"
        log.write_bytes(runner.output)
        artifacts.append(artifact(log, "text/plain"))
    end = utc()
    from datetime import datetime
    wall = datetime.fromisoformat(end.replace("Z","+00:00"))-datetime.fromisoformat(start.replace("Z","+00:00"))
    report.update(verdict=verdict, executionStatus=state, exitCode=code)
    write(out/"report.json", report)
    receipt = dict(scope, schemaVersion=1, receiptId=uuid4().hex,
                   producer={"id":"lab-"+tool,"version":"1"}, mode="REAL_EXECUTION", dataClass="SYNTHETIC",
                   startedAt=start, endedAt=end, recordedAt=end, durationMs=round(wall.total_seconds()*1000),
                   executionStatus=state, artifacts=artifacts+[artifact(out/"report.json","application/json")],
                   resultSummary={"executedCases":int(state=="COMPLETED"), "passed":int(state=="COMPLETED" and verdict=="PASS"),
                                  "failed":int(state=="COMPLETED" and verdict!="PASS"), "validationCode":verdict},
                   limitations=["Bounded loopback workload on a disposable Linux runner."])
    if code is not None:
        receipt["exitCode"] = code
    write(out/"receipt.json", receipt)
    write(out/"context.json", dict(scope, profile=tool, mode="REAL_EXECUTION",dataClass="SYNTHETIC"))
    subprocess.run([node,str(ROOT/"automation/python-mobile/verify_receipt.mjs"),str(out/"receipt.json"),
                    str(out/"context.json")],check=True,cwd=ROOT)
    print(tool, ident, state, verdict, flush=True)
    return out


def gate():
    if sys.platform != "linux" or ROOT != Path.cwd().resolve():
        raise RuntimeError("operate from the checkout root on Linux")
    if "GITHUB_SHA" in os.environ and (git("rev-parse","HEAD") != os.environ["GITHUB_SHA"] or git("status","--porcelain")):
        raise RuntimeError("CI checkout does not match the immutable run")
    node = shutil.which("node")
    versions = dict(node=subprocess.check_output([node,"--version"], text=True).strip(),
        k6=subprocess.check_output(["k6","version"],text=True).strip(),
        java=subprocess.check_output(["java","-version"],stderr=subprocess.STDOUT,text=True).splitlines()[0],
        jmeter="5.6.3",
        jmeterPatchSha256=sha256((MODULE/"jmeter-dependencies.json").read_bytes()).hexdigest())
    schedule = [(tool,False) for tool in ORDER] + [("lighthouse",False)]*3 + [("k6",True)]
    index = [scan_experiment(tool, negative, node, versions).name for tool,negative in schedule]
    write(OUTPUT/"index.json", index)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--approve-local", action="store_true", required=True)
    parser.parse_args()
    gate()
