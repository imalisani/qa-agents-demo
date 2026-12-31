"""Produce comparison summaries from bounded native runner reports."""
import csv
from datetime import datetime
import json
from math import ceil


def milliseconds(iso):
    return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)


def samples(tool, raw):
    if tool == "k6":
        for line in raw.splitlines():
            if not line:
                continue
            point = json.loads(line)
            if point["type"] != "Point" or point["metric"] != "lab_wall_ms":
                continue
            data = point["data"]
            tags = data["tags"]
            duration = data["value"]
            yield dict(
                worker=tags["vu"], iteration=int(tags["iteration"]), path=tags["path"],
                started=milliseconds(data["time"])-duration, latency=duration,
                status=tags["outcome"], invocation=tags["invocation"]
            )
    else:
        counters = {}
        for row in csv.DictReader(raw.splitlines()):
            worker = row["threadName"]
            count = counters.get(worker, 0)
            counters[worker] = count + 1
            code = row["responseCode"]
            yield dict(
                worker=worker, iteration=count//2, path=row["label"], started=int(row["timeStamp"]),
                latency=int(row["elapsed"]), invocation=row["lab_run"],
                status="ok" if row["success"] == "true" else
                "assertion_error" if code == "200" else "http_error" if code.isdecimal() else "transport_error"
            )


def summary(rows):
    measured = [x for x in rows if x["iteration"] >= 3]
    durations = sorted(x["latency"] for x in measured)
    duration = max(x["started"]+x["latency"] for x in measured) - min(x["started"] for x in measured)
    issues = {key:sum(x["status"]==key for x in measured) for key in
              ("transport_error", "http_error", "assertion_error")}
    error_count = sum(issues.values())

    def percentile(level):
        return durations[ceil(len(durations)*level)-1]

    return dict(
        measuredRequests=len(measured), totalRequests=len(rows), measuredIterations=len(measured)//2,
        virtualUsers=len({x["worker"] for x in measured}), durationMs=int(duration),
        throughputMilliRps=round(len(measured)*1_000_000/duration),
        p50Ms=percentile(.5), p95Ms=percentile(.95), p99Ms=percentile(.99), errors=issues,
        errorRatePpm=round(error_count*1_000_000/len(measured)),
        status='FAIL' if error_count or percentile(.95)>1000 else 'PASS'
    )
