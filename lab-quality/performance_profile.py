"""Independently verify fixed performance trials against raw measurements."""
from collections import Counter, defaultdict
from copy import deepcopy
import csv
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
from math import ceil, isfinite
import os
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "test-results/performance-experiment"
SCHEDULE = ["k6","jmeter","jmeter","k6","k6","jmeter","lighthouse","lighthouse","lighthouse","k6"]
EXPECTED = dict(vus=2,iterationsPerVu=13,warmupPerVu=3,pauseMs=250,p95BudgetMs=1000,
                requests=["order","refunds"],seedCents=4000)
AUDITS = ["largest-contentful-paint","first-contentful-paint","speed-index",
          "cumulative-layout-shift","total-blocking-time"]


def require(expression, reason):
    if not expression:
        raise ValueError(reason)


def file_bytes(path):
    require(path.is_file() and path.resolve() == path, "unsafe evidence path")
    with path.open("rb") as file:
        data = file.read(2**21 + 1)
    require(0 < len(data) <= 2**21, "file bound")
    return data


def point_time(value):
    # k6 writes nanosecond precision, while datetime represents microseconds.
    micros = re.sub(r"(\.\d{6})\d+", r"\1", value)
    return datetime.fromisoformat(micros.replace("Z", "+00:00"))


def k6_rows(raw, invocation, origin):
    for line in raw.splitlines():
        row = json.loads(line)
        if (row["type"],row["metric"]) != ("Point","lab_wall_ms"):
            continue
        point = row["data"]
        labels = point["tags"]
        require(labels["invocation"]==invocation and labels["origin"]==origin, "foreign k6 sample")
        end = int(point_time(point["time"]).timestamp()*1000)
        latency = point["value"]
        yield (labels["vu"],int(labels["iteration"]),labels["path"],end-latency,latency,labels["outcome"])


def jmeter_rows(raw, invocation, origin):
    seen = Counter()
    for row in csv.DictReader(raw.decode("utf-8").splitlines()):
        require(row["lab_run"]==invocation, "foreign JMeter row")
        worker, label = row["threadName"], row["label"]
        require(row["URL"] == origin + "/api/" + label, "foreign JMeter endpoint")
        index = seen[worker]
        require(label == ("order" if index%2==0 else "refunds"), "out-of-order JMeter labels")
        seen[worker] += 1
        response = row["responseCode"]
        status = ("ok" if row["success"]=="true" else "assertion_error" if response=="200"
                  else "http_error" if response.isdigit() else "transport_error")
        yield (worker,index//2,label,int(row["timeStamp"]),int(row["elapsed"]),status)


def recompute(iter_rows, negative):
    cases = defaultdict(list)
    for worker, iteration, path, start, latency, status in iter_rows:
        require(isfinite(latency) and 0 <= latency <= 3500 and status in
                {"ok","transport_error","assertion_error","http_error"}, "invalid measured sample")
        cases[worker].append((iteration,path,start,latency,status))
    expected = Counter((i,p) for i in range(13) for p in ("order","refunds"))
    require(len(cases)==2 and all(Counter((i,p) for i,p,*_ in rows)==expected for rows in cases.values()),
            "incomplete or non-equivalent workload")
    for worker in cases.values():
        grid = {(i,p):(start,duration) for i,p,start,duration,_ in worker}
        for i in range(13):
            order, refunds = grid[i,"order"], grid[i,"refunds"]
            require(refunds[0] >= order[0], "within-iteration request order")
            if i < 12:
                pause_ms = grid[i+1,"order"][0] - refunds[0] - refunds[1]
                require(235 <= pause_ms <= 350, "worker pacing outside 235–350 ms")
    require(negative or all(s == "ok" for rows in cases.values() for i,p,t,d,s in rows if i<3), "warm-up failed")
    measured_workers = [[(t,d,s) for i,p,t,d,s in rows if i>=3] for rows in cases.values()]
    windows = [(min(t for t,_,_ in rows), max(t+d for t,d,_ in rows)) for rows in measured_workers]
    overlap = min(end for _,end in windows) - max(start for start,_ in windows)
    shortest = min(end-start for start,end in windows)
    require(shortest > 0 and 10 * overlap >= 7 * shortest, "worker measurement windows do not overlap sufficiently")
    observations = measured_workers[0] + measured_workers[1]
    times = sorted(d for _,d,_ in observations)
    span = max(t+d for t,d,_ in observations)-min(t for t,d,_ in observations)
    require(span > 1500, "effective duration disagrees with workload")
    errors = {k:sum(s==k for _,_,s in observations) for k in ("transport_error","http_error","assertion_error")}
    ranked = {f"p{level}Ms":times[ceil(level*40/100)-1] for level in (50,95,99)}
    verdict = "FAIL" if any(errors.values()) or ranked["p95Ms"]>1000 else "PASS"
    return dict(ranked, measuredRequests=40,totalRequests=52,measuredIterations=20,virtualUsers=2,
                durationMs=int(span),throughputMilliRps=round(40_000_000/span),errors=errors,
                errorRatePpm=sum(errors.values())*25_000,status=verdict)


def verify(record, contents, instance, tool, negative, expected_scope):
    refs = record["artifacts"]
    names = {a["id"] for a in refs}
    kind = {"k6":"k6.ndjson","jmeter":"jmeter.jtl","lighthouse":"lighthouse.json"}[tool]
    require({"report.json","resources.csv",kind} <= names == set(contents) and len(names)==len(refs), "evidence absent")
    for item in refs:
        blob = contents[item["id"]]
        require(len(blob)==item["bytes"] and sha256(blob).hexdigest()==item["sha256"],"hash or size mismatch")
    report = json.loads(contents["report.json"])
    require(all(record.get(k)==v for k,v in expected_scope.items()) and report["scope"]==expected_scope
            and report["scope"]["invocationId"]==instance, "mixed invocation scope")
    require(report["tool"]==tool and report["negative"] is negative and
            record["producer"]=={"id":"lab-"+tool,"version":"1"} and record["mode"]=="REAL_EXECUTION"
            and record["dataClass"]=="SYNTHETIC", "producer or classification mismatch")
    require(record["executionStatus"]==report["executionStatus"]=="COMPLETED", "incomplete execution")
    require(record["exitCode"]==report["exitCode"]==(99 if negative else 0),"process verdict mismatch")
    user, system, rss = contents["resources.csv"].decode("ascii").strip().splitlines()[-1].split(",")
    readings = report["resources"]
    require(readings["generatorUserMs"] == round(float(user)*1000)
            and readings["generatorSystemMs"] == round(float(system)*1000)
            and readings["generatorPeakRssKiB"] == int(rss)
            and 0 < int(rss) <= 2**21 and 0 < readings["productPeakRssKiB"] <= 2**21,
            "resource evidence mismatch")
    origin = report["endpoint"]
    require(re.fullmatch(r"http://127\.0\.0\.1:[1-9][0-9]{0,4}",origin),"non-loopback URL")
    if tool == "lighthouse":
        lighthouse = json.loads(contents[kind])
        require(lighthouse["finalDisplayedUrl"]==origin+"/?lab_run="+instance and not lighthouse.get("runtimeError"),
                "Lighthouse report provenance")
        settings = lighthouse["configSettings"]
        expected_throttling = {"cpuSlowdownMultiplier":1, "rttMs":40, "throughputKbps":10240}
        require(settings["throttlingMethod"]=="simulate" and settings["formFactor"]=="desktop" and
                all(settings["throttling"].get(k)==v for k,v in expected_throttling.items()),
                "unexpected Lighthouse conditions")
        require(report["metrics"]=={k:round(lighthouse["audits"][k]["numericValue"]*1000) for k in AUDITS},
                "Lighthouse metrics mismatch")
        verdict = "PASS"
    else:
        require(report["workload"]==EXPECTED, "workloads are not equivalent")
        observed = recompute(k6_rows(contents[kind],instance,origin) if tool=="k6"
                             else jmeter_rows(contents[kind],instance,origin), negative)
        require(report["metrics"]==observed, "summary disagrees with raw results")
        verdict = "FAIL" if negative else "PASS"
        require(observed["status"]==verdict,"unexpected threshold or assertions outcome")
        if negative:
            require(observed["errors"]=={"transport_error":0,"http_error":0,"assertion_error":20},
                    "negative control failed for a different reason")
    require(report["verdict"]==verdict and record["resultSummary"]==
            {"executedCases":1,"passed":int(verdict=="PASS"),"failed":int(verdict=="FAIL"),"validationCode":verdict},
            "receipt verdict mismatch")
    return report


def verify_inventory(ids):
    require(len(ids)==len(SCHEDULE) and len(set(ids))==len(SCHEDULE), "not enough independent runs")


def run():
    ids = json.loads(file_bytes(OUT/"index.json"))
    verify_inventory(ids)
    commit = subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
    dirty = bool(subprocess.check_output(["git","status","--porcelain"],cwd=ROOT,text=True).strip())
    evidence, reports = [], []
    for i, (key,tool) in enumerate(zip(ids,SCHEDULE)):
        require(re.fullmatch(r"[a-f0-9]{32}",key), "unsafe invocation identity")
        directory = OUT/key
        receipt = json.loads(file_bytes(directory/"receipt.json"))
        known = {"report.json","runner.log","resources.csv","k6.ndjson","jmeter.jtl","lighthouse.json"}
        require(all(a["id"] in known for a in receipt["artifacts"]),"unexpected artifact")
        files = {a["id"]:file_bytes(directory/a["id"]) for a in receipt["artifacts"]}
        scope = dict(runId=os.getenv("GITHUB_RUN_ID",key),attempt=int(os.getenv("GITHUB_RUN_ATTEMPT","1")),
                     commitSha=commit,workingTreeDirty=dirty,environmentRef="performance-linux",invocationId=key)
        negative = i==len(ids)-1
        reports.append(verify(receipt,files,key,tool,negative,scope))
        evidence.append((receipt,files,key,tool,negative,scope))
    detected = mutate(evidence)
    comparison = {tool:[{"scope":r["scope"],"metrics":r["metrics"],"resources":r["resources"]} for r in reports
                        if r["tool"]==tool and not r["negative"]] for tool in SCHEDULE[:2]}
    result = dict(verdict="PASS", trials=reports, comparison=comparison, mutationsDetected=detected)
    (OUT/"audit.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf-8")
    print(f"{len(reports)} receipts verified; {len(detected)} audit mutations detected")


def mutate(evidence):
    def alter_json(receipt, files, edit):
        report = json.loads(files["report.json"])
        edit(report)
        changed = json.dumps(report).encode("utf-8")
        files["report.json"] = changed
        next(a for a in receipt["artifacts"] if a["id"]=="report.json").update(
            bytes=len(changed),sha256=sha256(changed).hexdigest())

    def replace_k6_points(receipt, files, edit):
        points = [json.loads(line) for line in files["k6.ndjson"].splitlines()]
        for point in points:
            if (point["type"], point["metric"]) == ("Point","lab_wall_ms"):
                edit(point["data"])
        blob = "\n".join(json.dumps(point) for point in points).encode("utf-8")
        files["k6.ndjson"] = blob
        next(a for a in receipt["artifacts"] if a["id"]=="k6.ndjson").update(
            bytes=len(blob), sha256=sha256(blob).hexdigest())
        return blob

    def serialize_workers(receipt, files):
        def shift_second_worker(data):
            if data["tags"]["vu"] == "2":
                timestamp = point_time(data["time"])
                data["time"] = (timestamp + timedelta(seconds=10)).isoformat()

        replace_k6_points(receipt, files, shift_second_worker)

    def slow_workers(receipt, files):
        def extend_pause(data):
            timestamp = point_time(data["time"])
            extra_ms = 750 * int(data["tags"]["iteration"])
            data["time"] = (timestamp + timedelta(milliseconds=extra_ms)).isoformat()

        replace_k6_points(receipt, files, extend_pause)

    def above_threshold(r, f):
        report = json.loads(f["report.json"])
        instance, origin = report["scope"]["invocationId"], report["endpoint"]
        def exceed_budget(data):
            labels = data["tags"]
            started = 1_780_000_000 + int(labels["iteration"])*2.5
            started += 1.1 if labels["path"] == "refunds" else 0
            data.update(value=1100, time=datetime.fromtimestamp(started+1.1, timezone.utc).isoformat())

        blob = replace_k6_points(r, f, exceed_budget)
        measured = recompute(k6_rows(blob, instance, origin), False)
        require(measured["p95Ms"] > 1000 and measured["status"]=="FAIL", "invalid threshold control")
        alter_json(r, f, lambda s:s.update(metrics=measured))

    trials = {
        "changed_metric": (0,lambda r,f:alter_json(r,f,lambda s:s["metrics"].update(p95Ms=999999))),
        "absent": (0,lambda r,f:f.pop("k6.ndjson")),
        "incorrect_hash": (0,lambda r,f:r["artifacts"][0].update(sha256="0"*64)),
        "mixed_run": (0,lambda r,f:alter_json(r,f,lambda s:s["scope"].update(invocationId="f"*32))),
        "different_workload": (1,lambda r,f:alter_json(r,f,lambda s:s["workload"].update(vus=3))),
        "omitted_errors": (-1,lambda r,f:alter_json(r,f,lambda s:s["metrics"].update(errorRatePpm=0))),
        "incomplete_green": (0,lambda r,f:r.update(executionStatus="EFFECT_UNKNOWN")),
        "threshold_green": (0, above_threshold),
        "serial_workers": (0, serialize_workers),
        "slow_workers": (0, slow_workers),
    }
    expected_rejections = {
        "threshold_green": "unexpected threshold or assertions outcome",
        "serial_workers": "worker measurement windows do not overlap sufficiently",
        "slow_workers": "worker pacing outside 235–350 ms",
    }
    confirmed = []
    for label,(index,operation) in trials.items():
        receipt,files,*args = deepcopy(evidence[index])
        operation(receipt,files)
        try:
            verify(receipt,files,*args)
        except ValueError as error:
            if label in expected_rejections:
                require(str(error) == expected_rejections[label], f"{label} rejected for unrelated reason")
            confirmed.append(label)
    try:
        verify_inventory([item[2] for item in evidence[:-1]])
    except ValueError:
        confirmed.append("missing_repetition")
    require(len(confirmed)==len(trials)+1,"audit mutation escaped")
    return confirmed


if __name__ == "__main__":
    run()
