"""Normalize the bounded Surefire dialect emitted by this module."""
from collections import Counter
from hashlib import sha256
from math import isfinite
from xml.parsers import expat

SCENARIOS = {
    "RefundApiTest": {"invalidAmount(int)[1]": "RF-T13", "invalidAmount(int)[2]": "RF-T13",
                      "fullRefundAtBoundary": "RF-T16"},
    "RefundReplayTest": {"repeatPartialRefund": "RF-T04"},
    "RefundUiTest": {"reload": "RF-T22", "overRefund": "RF-T20"},
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def parse(raw, suite, scope):
    require(0 < len(raw) <= 1024 * 1024, "report size")
    parser = expat.ParserCreate()
    stack, cases, props, declared = [], {}, {}, {}
    active = None
    nodes = 0

    def forbid(*_):
        raise ValueError("unsupported XML declaration")

    def start(name, attrs):
        nonlocal active, nodes
        nodes += 1
        require(nodes <= 2048 and len(stack) < 8 and len(attrs) <= 24, "XML complexity")
        parent = stack[-1] if stack else None
        children = {None: {"testsuite"}, "testsuite": {"properties", "testcase"},
                    "properties": {"property"}, "testcase": {"system-out", "system-err", "failure", "error", "skipped"}}
        require(name in children.get(parent, set()), "unexpected XML element")
        if name == "testsuite":
            require(attrs.get("name") == "lab.refund." + suite, "suite identity")
            declared.update({k: int(attrs[k]) for k in ("tests", "failures", "errors", "skipped")})
        elif name == "property":
            key = attrs["name"]
            require(key not in props, "duplicate property")
            props[key] = attrs["value"]
        elif name == "testcase":
            active = attrs["name"]
            require(attrs["classname"] == "lab.refund." + suite and active in SCENARIOS[suite]
                    and active not in cases, "test identity")
            duration = float(attrs["time"])
            require(isfinite(duration) and duration >= 0, "test duration")
            cases[active] = {"logicalScenarioId": SCENARIOS[suite][active],
                             "runnerTestId": suite + "." + active, "status": "passed", "seconds": duration}
        elif name in ("error", "failure", "skipped"):
            require(cases[active]["status"] == "passed", "contradictory outcome")
            cases[active]["status"] = name
        stack.append(name)

    parser.StartElementHandler = start
    parser.EndElementHandler = lambda _: stack.pop()
    parser.StartDoctypeDeclHandler = parser.EntityDeclHandler = parser.ExternalEntityRefHandler = forbid
    parser.Parse(raw, True)
    require(set(cases) == set(SCENARIOS[suite]), "incomplete suite")
    require(all(props.get("lab." + key) == str(value) for key, value in scope.items()), "wrong run")
    counts = Counter(case["status"] for case in cases.values())
    require(declared == dict(tests=len(cases), failures=counts["failure"], errors=counts["error"],
                             skipped=counts["skipped"]), "inconsistent counts")
    return list(cases.values())


def artifact(path, root):
    require(path.resolve() == path and path.is_relative_to(root) and path.is_file(), "unsafe artifact")
    require(path.stat().st_size <= 1024 * 1024, "artifact size")
    data = path.read_bytes()
    return {"id": path.name, "sha256": sha256(data).hexdigest(), "bytes": len(data), "mediaType": "text/plain"}


def reconcile(cases, exit_code):
    require(bool(cases) and all(c["status"] != "skipped" for c in cases), "required case skipped")
    failed = sum(c["status"] != "passed" for c in cases)
    require((exit_code == 0) == (failed == 0), "incompatible process exit")
    return {"executedCases": len(cases), "passed": len(cases) - failed, "failed": failed,
            "validationCode": "TEST_FAILURE" if failed else "OK"}
