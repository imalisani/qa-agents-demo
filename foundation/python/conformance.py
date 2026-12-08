"""Read the same schema registry and hand-authored expectations as the other runtimes."""

import hashlib
import json
import sys
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path

from jsonschema import Draft7Validator

BASE = Path(__file__).resolve().parents[1] / "contracts"
MAX_INT = 9007199254740991


class WireError(ValueError):
    pass


def pairs(items):
    result = {}
    for key, value in items:
        if key in result:
            raise WireError("DUPLICATE_KEY")
        result[key] = value
    return result


def integer(token):
    if len(token) > 17 or abs(int(token)) > MAX_INT:
        raise WireError("NUMBER")
    return int(token)


def noninteger(_):
    raise WireError("NUMBER")

def invalid_constant(_):
    raise WireError("JSON")


def normalize_unicode(value):
    # Python may retain surrogate code units when input comes from surrogate escapes.
    try:
        return value.encode("utf-16", "surrogatepass").decode("utf-16")
    except UnicodeDecodeError as exc:
        raise WireError("UNICODE") from exc


def check_wire(value, depth=0):
    if isinstance(value, str):
        return normalize_unicode(value)
    if isinstance(value, (list, dict)):
        if depth >= 32:
            raise WireError("DEPTH")
        if isinstance(value, list):
            return [check_wire(item, depth + 1) for item in value]
        return pairs((normalize_unicode(k), check_wire(v, depth + 1)) for k, v in value.items())
    return value


def parse(raw):
    try:
        size = len(raw.encode("utf-8"))
    except UnicodeEncodeError as exc:
        raise WireError("UNICODE") from exc
    if size > 262144:
        raise WireError("SIZE")
    try:
        value = json.loads(raw, object_pairs_hook=pairs, parse_int=integer,
                           parse_float=noninteger, parse_constant=invalid_constant)
    except json.JSONDecodeError as exc:
        raise WireError("JSON") from exc
    except RecursionError as exc:
        raise WireError("DEPTH") from exc
    return check_wire(value)


def canonical(value):
    if isinstance(value, list):
        return "[" + ",".join(map(canonical, value)) + "]"
    if isinstance(value, dict):
        keys = sorted(value, key=lambda key: key.encode("utf-16-be"))
        return "{" + ",".join(f"{canonical(key)}:{canonical(value[key])}" for key in keys) + "}"
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def digest(value):
    return hashlib.sha256(canonical(value).encode("utf-8")).hexdigest()


def valid_time(value):
    if not isinstance(value, str) or len(value) != 24 or not value.endswith("Z"):
        return False
    try:
        return datetime.fromisoformat(value[:-1]).isoformat(timespec="milliseconds") + "Z" == value
    except ValueError:
        return False


def semantic(name, d, c):
    if d["runId"] != c.get("runId") or any(d[k] != c.get(k) for k in ("taskId", "correlationId") if k in d):
        return "SCOPE"

    def valid_refs(refs):
        for ref in refs:
            target = c.get("references", {}).get(ref["id"])
            if (not target or target["type"] != ref["type"] or target["runId"] != c["runId"]
                    or any(target[k] != c.get(k) for k in ("taskId", "correlationId") if k in target)):
                return False
        return True

    evidence = d.get("evidenceRefs", [])
    if not valid_refs(evidence):
        return "REFERENCE"
    if name == "workflow-state":
        budget = d["budget"]["wallMs"]
        if budget["reserved"] + budget["used"] > budget["limit"]:
            return "BUDGET"
        refs = d["decisions"] + d["approvals"] + d["checkpointRefs"]
        for row in d["confirmedRequirements"]:
            refs.extend([row["sourceRef"], row["decisionRef"]])
        refs.extend(row["sourceRef"] for row in d["ambiguities"])
        refs.extend(row["basisRef"] for row in d["risks"])
        if not valid_refs(refs):
            return "REFERENCE"
    if name == "agent-message":
        if not valid_time(d["timestamp"]):
            return "TIME"
        if d["producer"] != c.get("principal") or d["validationStatus"] != c.get("validationStatus"):
            return "AUTHORITY"
        if (c.get("rootMessage") is True) != ("causationId" not in d):
            return "REFERENCE"
        if "causationId" in d and not valid_refs([{"id": d["causationId"], "type": "event"}]):
            return "REFERENCE"
        if c.get("seenMessageDigest") and c["seenMessageDigest"] != digest(d):
            return "MESSAGE_CONFLICT"
    if name == "tool-invocation":
        ref = d["authorizationRef"]
        if not valid_refs([ref]):
            return "REFERENCE"
        authority = c["references"][ref["id"]]
        if authority.get("taskId") != d["taskId"] or authority.get("correlationId") != d["correlationId"]:
            return "REFERENCE"
        logical = {key: d[key] for key in ("toolId", "toolVersion", "capability", "scope", "input")}
        if authority.get("fingerprint") != digest({"algorithm": "jcs-integer-v1", **logical}):
            return "AUTHORITY"
    if name == "execution-receipt":
        return receipt(d, c)
    if name == "human-approval":
        return approval(d, c)
    if name == "evaluation-result":
        if not valid_refs([d["targetRef"]]):
            return "REFERENCE"
        if d["verdict"] in ("PASS", "FAIL") and not evidence:
            return "EVIDENCE"
        lo, hi = (Decimal(d["metric"]["scale"][key]) for key in ("min", "max"))
        if lo >= hi or ("score" in d and not (lo <= Decimal(d["score"]) <= hi and d["verdict"] in ("PASS", "FAIL"))):
            return "METRIC"
    return "OK"


def receipt(d, c):
    inv = c.get("invocation")
    pairs_to_check = (("invocationId", "id"), ("attempt", "attempt"), ("environmentRef", "environmentRef"),
                      ("commitSha", "commit"), ("workingTreeDirty", "workingTreeDirty"))
    if not inv or any(d[a] != inv[b] for a, b in pairs_to_check):
        return "SCOPE"
    if d["producer"] != inv["producer"]:
        return "PRODUCER"
    if d["mode"] != inv["mode"] or d["dataClass"] != inv["dataClass"]:
        return "MODE"
    if not all(valid_time(d[k]) for k in ("recordedAt", "startedAt", "endedAt") if k in d):
        return "TIME"
    start, end, recorded = d.get("startedAt"), d.get("endedAt"), d["recordedAt"]
    if (start and recorded < start) or (end and (end < start or recorded < end
            or (datetime.fromisoformat(end[:-1]) - datetime.fromisoformat(start[:-1]))
            // timedelta(milliseconds=1) != d["durationMs"])):
        return "TIME"
    s = d["resultSummary"]
    arts = d["artifacts"]
    if s["passed"] + s["failed"] != s["executedCases"]:
        return "COUNTS"
    if len({a["id"] for a in arts}) != len(arts):
        return "DUPLICATE_ARTIFACT"
    not_run = d["executionStatus"] in ("DENIED", "NOT_RUN")
    if not_run != (d["mode"] == "NOT_DISPATCHED"):
        return "MODE"
    if not_run and (d["dataClass"] != "NOT_APPLICABLE" or arts or s["executedCases"] != 0
            or any(k in d for k in ("startedAt", "endedAt", "durationMs", "exitCode", "logicalScenarioId", "runnerTestId"))
            or s.get("caseStatus", "NOT_RUN") != "NOT_RUN"):
        return "DENIAL"
    if not not_run and d["dataClass"] == "NOT_APPLICABLE":
        return "MODE"
    if d["executionStatus"] != "COMPLETED" and (s["executedCases"] != 0
            or s.get("caseStatus", "NOT_RUN") not in ("NOT_RUN", "INVALID_EVIDENCE")):
        return "COUNTS"
    if (s.get("caseStatus") == "PASSED" and (s["passed"], s["failed"]) != (1, 0)
            or s.get("caseStatus") == "FAILED" and (s["passed"], s["failed"]) != (0, 1)):
        return "COUNTS"
    if d["executionStatus"] == "COMPLETED" and d["mode"] == "REAL_EXECUTION" and not arts:
        return "EVIDENCE"
    return "OK"


def approval(d, c):
    a = c.get("approvals")
    if not a or any(d[k] != a.get(v) for k, v in (("authorizedIdentity", "principal"),
            ("approvedBy", "approver"), ("actionFingerprint", "fingerprint"), ("authorizedScope", "scope"))):
        return "AUTHORITY"
    issued, expires, now = d["issuedAt"], d["expiresAt"], c.get("now")
    log = d["consumptionLog"]
    revocation = d.get("revocation")
    times = [issued, expires, now] + [e["at"] for e in log] + ([revocation["at"]] if revocation else [])
    if (not all(map(valid_time, times)) or issued >= expires or now < issued
            or (revocation and not issued <= revocation["at"] <= now)
            or any(not issued <= e["at"] < expires or now < e["at"] for e in log)):
        return "TIME"
    if d["status"] == "APPROVED" and now >= expires:
        return "EXPIRED"
    if ((d["status"] == "CONSUMED" and len(log) != 1)
            or (log and d["status"] not in ("CONSUMED", "REVOKED"))
            or (revocation and any(revocation["at"] < e["at"] for e in log))
            or (d["status"] == "EXPIRED" and now < expires)):
        return "APPROVAL_STATE"
    return "OK"


def registry():
    manifest = json.loads((BASE / "registry.json").read_text(encoding="utf-8"))
    result = {}
    for name, file in manifest["contracts"].items():
        schema = json.loads((BASE / file).read_text(encoding="utf-8"))
        if schema["$schema"] != manifest["dialect"]:
            raise ValueError("Unsupported schema dialect")
        Draft7Validator.check_schema(schema)
        result[name] = Draft7Validator(schema)
    return result


def evaluate(case, validators, default_context):
    try:
        value = parse(case["input"])
    except WireError as exc:
        return {"stage": "wire", "code": str(exc)}
    name = case["contract"]
    if name == "canonical":
        return {"stage": "accepted", "code": "OK", "digest": digest(value)}
    if name not in validators:
        return {"stage": "structural", "code": "CONTRACT"}
    if isinstance(value, dict) and type(value.get("schemaVersion")) is int and value["schemaVersion"] != 1:
        return {"stage": "structural", "code": "VERSION"}
    if not validators[name].is_valid(value):
        return {"stage": "structural", "code": "SCHEMA"}
    code = semantic(name, value, case.get("context", default_context))
    return {"stage": "accepted" if code == "OK" else "semantic", "code": code}


def main():
    fixtures = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    validators = registry()
    rows = [{"id": case["id"], **evaluate(case, validators, fixtures["defaultContext"])}
            for case in fixtures["cases"]]
    print(json.dumps({"language": "python", "version": sys.version.split()[0], "rows": rows}))


if __name__ == "__main__":
    main()
