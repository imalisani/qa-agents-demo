"""Execute only approved Pytest profiles against fresh local fixtures."""
import argparse
from datetime import datetime
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import time
from urllib.request import ProxyHandler, build_opener
from uuid import uuid4
import xml.etree.ElementTree as XML

ROOT = Path(__file__).resolve().parents[2]
MODULE = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "automation/javascript"))
from processes import BoundedProcess, CleanupUnknown
from run import git, inherited, start_application, utc, write

PROFILES = {"python": "test_api.py", "android": "test_android.py", "android-control": "control_android.py"}
MAX_BYTES = 2_097_152


def read_bounded(file):
    if not file.is_file() or file.resolve() != file:
        raise ValueError("missing or unsafe evidence path")
    with file.open("rb") as handle:
        data = handle.read(MAX_BYTES + 1)
    if not 0 < len(data) <= MAX_BYTES:
        raise ValueError("evidence byte limit")
    return data


def ref(file, media_type):
    data = read_bounded(file)
    return {"id":file.name, "sha256":sha256(data).hexdigest(), "bytes":len(data), "mediaType":media_type}


def parse(filename, invocation):
    raw = read_bounded(filename)
    text = raw.decode("utf-8")
    if re.search(r"<!\s*(DOCTYPE|ENTITY)", text, re.I) or "\x00" in text:
        raise ValueError("unsupported XML declaration")
    root = XML.fromstring(text)
    if root.tag != "testsuites" or len(root) != 1 or root[0].tag != "testsuite" or sum(1 for _ in root.iter()) > 100:
        raise ValueError("invalid JUnit structure")
    suite = root[0]
    properties = suite.findall("./properties/property[@name='lab.invocation']")
    if len(properties) != 1 or properties[0].get("value") != invocation:
        raise ValueError("JUnit belongs to another invocation")
    results = {}
    failures = 0
    for case in suite.findall("./testcase"):
        name = case.attrib["name"]
        if name in results or any(child.tag in {"error", "skipped"} for child in case):
            raise ValueError("repeated or incomplete case")
        match = re.match(r"test_((?:RF_T\d+|MOB_C\d+|MOB\d+))_", name)
        if not match:
            raise ValueError("unrecognized logical case identity")
        errors = case.findall("failure")
        if len(errors) > 1:
            raise ValueError("contradictory results")
        failures += bool(errors)
        code = "MOB_C01_EXPECTED_FAILURE" if errors and "MOB_C01_EXPECTED_FAILURE" in errors[0].get("message", "") else None
        results[name] = {"logicalScenarioId":match[1].replace("_","-"),
                         "result":"FAILED" if errors else "PASSED", "diagnostic":code}
    if (not results or int(suite.attrib["tests"]) != len(results) or int(suite.attrib["failures"]) != failures
            or int(suite.attrib["errors"]) != 0 or int(suite.attrib["skipped"]) != 0):
        raise ValueError("JUnit counts inconsistent")
    return results


def endpoint_ready(url, process):
    client = build_opener(ProxyHandler({}))
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline:
        if process.process.poll() is not None:
            break
        try:
            with client.open(url + "/status", timeout=1) as result:
                if json.load(result)["value"]["ready"]:
                    return
        except OSError:
            time.sleep(.2)
    raise RuntimeError("Appium never became ready")


def device_info(adb, serial, env):
    def prop(key):
        value = subprocess.check_output([adb, "-s", serial, "shell", "getprop", key],
                                        cwd=MODULE, env=env, timeout=5, text=True).strip()
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,40}", value):
            raise RuntimeError("invalid emulator metadata")
        return value

    if prop("ro.kernel.qemu") != "1" or prop("sys.boot_completed") != "1":
        raise RuntimeError("requires a booted test emulator")
    abi = prop("ro.product.cpu.abi")
    sdk = prop("ro.build.version.sdk")
    if abi != "x86_64" or sdk != "35":
        raise RuntimeError("requires the API 35 x86_64 emulator")
    return {"sdk":sdk, "abi":abi, "android":prop("ro.build.version.release")}


def mobile_environment(env, node):
    if sys.platform != "linux":
        raise RuntimeError("Android profile is verified on Ubuntu only")
    apk = ROOT / "test-results/python-mobile-apk/refund-lab.apk"
    if not apk.is_file() or apk.resolve() != apk or apk.stat().st_size > MAX_BYTES:
        raise RuntimeError("expected the locally built refund lab APK")
    sdk = Path(os.environ["ANDROID_HOME"]).resolve()
    env.update(ANDROID_HOME=str(sdk), ANDROID_SDK_ROOT=str(sdk), JAVA_HOME=os.environ["JAVA_HOME"])
    adb = str(sdk / "platform-tools/adb")
    serial = "emulator-5554"
    info = device_info(adb, serial, env)
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    appium = MODULE / "appium"
    lock = json.loads((appium / "package-lock.json").read_bytes())["packages"]
    from importlib.metadata import version
    info.update(apkSha256=sha256(read_bounded(apk)).hexdigest(),
                appium=lock["node_modules/appium"]["version"],
                uiautomator2=lock["node_modules/appium-uiautomator2-driver"]["version"],
                appiumClient=version("Appium-Python-Client"), selenium=version("selenium"))
    env.update(LAB_APPIUM_URL=url, LAB_ANDROID_SERIAL=serial, LAB_APK=str(apk))
    server = BoundedProcess([node, str(appium / "node_modules/appium/index.js"), "--address", "127.0.0.1",
                             "--port", str(port), "--log-level", "info", "--log-no-colors"], appium, env)
    return server, url, info, adb


def elapsed(start, finish):
    a, b = (datetime.fromisoformat(v.replace("Z", "+00:00")) for v in (start, finish))
    return round((b - a).total_seconds() * 1000)


def dispatch(profile, approve):
    invocation = uuid4().hex
    scratch = ROOT / "test-results/python-mobile"
    if scratch.resolve() != scratch:
        raise ValueError("unsafe scratch path")
    out = scratch / invocation
    out.mkdir(parents=True)
    scope = {"runId":os.getenv("GITHUB_RUN_ID", invocation), "attempt":int(os.getenv("GITHUB_RUN_ATTEMPT", "1")),
             "commitSha":git("rev-parse", "HEAD"), "workingTreeDirty":bool(git("status", "--porcelain")),
             "environmentRef":"python-mobile-" + sys.platform, "invocationId":invocation}
    mode, data = ("REAL_EXECUTION", "SYNTHETIC") if approve else ("NOT_DISPATCHED", "NOT_APPLICABLE")
    receipt = dict(scope, schemaVersion=1, receiptId=uuid4().hex, producer={"id":"lab-" + profile,"version":"1"},
                   executionStatus="DENIED", resultSummary={"executedCases":0,"passed":0,"failed":0,"validationCode":"DENIED"},
                   artifacts=[], mode=mode, dataClass=data, limitations=["Trusted checkout and disposable CI host."])
    if approve:
        execute(profile, invocation, out, receipt)
    receipt["recordedAt"] = utc()
    write(out / "receipt.json", receipt)
    write(out / "context.json", dict(scope, profile=profile, mode=mode, dataClass=data))
    return out, receipt


def execute(profile, invocation, out, receipt):
    started = utc()
    receipt["executionStatus"] = "FAILED"
    receipt["resultSummary"]["validationCode"] = "INFRASTRUCTURE"
    xml = out / "pytest.xml"
    env = inherited()
    env.update(LAB_INVOCATION=invocation, LAB_OUTPUT=str(out), PYTEST_DISABLE_PLUGIN_AUTOLOAD="1", PYTHONDONTWRITEBYTECODE="1")
    node = shutil.which("node")
    from importlib.metadata import version
    import platform
    metadata = {"python":platform.python_version(), "system":sys.platform}
    service = runner = None
    cases = {}
    try:
        if not node:
            raise RuntimeError("Node unavailable")
        metadata["pytest"] = version("pytest")
        if profile == "python":
            service, env["LAB_BASE_URL"] = start_application(node, env)
        else:
            service, url, device, adb = mobile_environment(env, node)
            endpoint_ready(url, service)
            metadata.update(device)
        metadata["startupMs"] = elapsed(started, utc())
        runner = BoundedProcess([sys.executable, "-B", "-m", "pytest", "-q", "-p", "no:cacheprovider",
                                 "--junitxml=" + str(xml), "tests/" + PROFILES[profile]], MODULE, env)
        completed = runner.wait(300)
        receipt["exitCode"] = completed
        cases = parse(xml, invocation)
        failures = sum(case["result"] == "FAILED" for case in cases.values())
        if completed != int(bool(failures)):
            raise ValueError("runner exit disagrees with JUnit")
        receipt["executionStatus"] = "COMPLETED"
        receipt["resultSummary"] = dict(executedCases=len(cases), passed=len(cases)-failures, failed=failures,
                                       validationCode="TEST_FAILURE" if failures else "OK")
        receipt["artifacts"].append(ref(xml, "text/plain"))
        if failures and profile.startswith("android"):
            log = BoundedProcess([adb, "-s", env["LAB_ANDROID_SERIAL"], "logcat", "-d", "-t", "120",
                                  "AndroidRuntime:E", "ActivityTaskManager:I", "*:S"], MODULE, env)
            try:
                if log.wait(8) == 0 and log.output:
                    path = out / "device.log"
                    path.write_bytes(log.output)
                    receipt["artifacts"].append(ref(path, "text/plain"))
            finally:
                log.stop()
    except TimeoutError:
        cases = {}
        receipt["executionStatus"] = "TIMED_OUT"
        receipt["resultSummary"] = dict(executedCases=0, passed=0, failed=0, validationCode="TIMEOUT")
    except (CleanupUnknown, ValueError, OSError, RuntimeError, KeyError, XML.ParseError, subprocess.SubprocessError) as error:
        cases = {}
        receipt["executionStatus"] = "EFFECT_UNKNOWN" if isinstance(error, CleanupUnknown) else "FAILED"
        receipt["resultSummary"] = dict(executedCases=0, passed=0, failed=0, validationCode="INCOMPLETE")
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
    finally:
        for process in (runner, service):
            if process is None:
                continue
            try:
                process.stop()
            except (OSError, RuntimeError, subprocess.TimeoutExpired):
                cases = {}
                receipt["executionStatus"] = "EFFECT_UNKNOWN"
                receipt["resultSummary"] = dict(executedCases=0, passed=0, failed=0, validationCode="CLEANUP_UNCONFIRMED")
    if runner and runner.output:
        log = out / "pytest.log"
        log.write_bytes(runner.output)
        receipt["artifacts"].append(ref(log, "text/plain"))
    if service and service.output and profile.startswith("android"):
        log = out / "appium.log"
        log.write_bytes(service.output)
        receipt["artifacts"].append(ref(log, "text/plain"))
    if (out / "mobile-failure.png").exists():
        from base64 import b64encode
        png = read_bounded(out / "mobile-failure.png")
        path = out / "capture.json"
        write(path, {"mediaType":"image/png","base64":b64encode(png).decode("ascii")})
        receipt["artifacts"].append(ref(path, "application/json"))
    write(out / "results.json", {"invocationId":invocation,"profile":profile,"environment":metadata,"cases":cases})
    receipt["artifacts"].append(ref(out / "results.json", "application/json"))
    ended = utc()
    receipt.update(startedAt=started, endedAt=ended, durationMs=elapsed(started, ended))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("profile", choices=list(PROFILES))
    parser.add_argument("--approve-local", action="store_true")
    args = parser.parse_args()
    if Path.cwd().resolve() != ROOT:
        parser.error("start from the authorized checkout root")
    directory, result = dispatch(args.profile, args.approve_local)
    print(directory, result["executionStatus"])
    sys.exit(0 if result["executionStatus"] == "COMPLETED" and result["exitCode"] == 0 else 1)
