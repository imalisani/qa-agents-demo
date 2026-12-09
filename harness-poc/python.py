"""Python LangGraph variant of the refund harness."""
import json
import os
from pathlib import Path
import sqlite3
from shutil import which
import subprocess
import sys
from time import monotonic, process_time
from typing import TypedDict

for flag in ("LANGCHAIN_TRACING", "LANGCHAIN_TRACING_V2", "LANGSMITH_TRACING", "LANGSMITH_TRACING_V2", "LANGSMITH_OTEL_ENABLED"):
    os.environ[flag] = "false"
for secret in ("LANGSMITH_API_KEY", "LANGCHAIN_API_KEY", "LANGGRAPH_API_KEY"):
    os.environ.pop(secret, None)

os.environ["LANGGRAPH_STRICT_MSGPACK"] = "true"

from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

BRIDGE = Path(__file__).with_name("bridge.mjs").resolve()
TERMINAL = frozenset(("COMPLETED", "DENIED", "BLOCKED", "FAILED", "CANCELLED", "BUDGET_EXHAUSTED", "UNCERTAIN_EFFECT"))
TIME_LIMIT = 15.0
NODE = which("node")
BRIDGE_ENV = {key: value for key, value in os.environ.items() if key.upper() in
              {"PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE", "USERNAME", "USER", "LOGNAME"}}


class State(TypedDict):
    record: dict


class HarnessError(Exception):
    """An error with a stable local diagnostic code."""


def bridge(method, **params):
    request = json.dumps({"method": method, "pid": os.getpid(), **params}, ensure_ascii=True)
    if len(request) > 90000:
        raise HarnessError("BRIDGE_INPUT_LIMIT")
    if NODE is None:
        raise HarnessError("NODE_UNAVAILABLE")
    child = subprocess.run(
        [NODE, "--no-warnings", str(BRIDGE)],
        input=request, encoding="utf-8", stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        timeout=8, check=False, shell=False, env=BRIDGE_ENV,
    )
    if len(child.stdout) > 120000:
        raise HarnessError("BRIDGE_OUTPUT_LIMIT")
    try:
        output = json.loads(child.stdout)
        if child.returncode or "result" not in output:
            raise HarnessError(output.get("code", "HARNESS_BRIDGE"))
        return output["result"]
    except (ValueError, TypeError) as exc:
        raise HarnessError("HARNESS_BRIDGE") from exc


def approval_request(record):
    request = record["request"]
    proposal = record["proposal"]
    return {
        "caseId": record["caseId"], "runId": record["runId"], "taskId": record["taskId"],
        "correlationId": record["correlationId"], "requestId": request["id"],
        "actionFingerprint": record["fingerprint"], "capability": proposal["capability"],
        "input": proposal["input"], "scope": proposal["scope"],
        "issuedAt": request["issuedAt"], "expiresAt": request["expiresAt"],
    }


def build(checkpointer, bridge_state, deadline):
    def execute(name):
        def run(state):
            data = state["record"]
            distinction = interrupt(approval_request(data)) if name == "approval" else None
            result = bridge("node", **bridge_state, node=name, record=data, response=distinction,
                            remaining=int((deadline - monotonic()) * 1000))
            if result.get("crash"):
                os._exit(86)
            return {"record": result}
        return run

    def go(normal):
        return lambda state: "terminate" if state["record"]["status"] in TERMINAL else normal

    sequence = ("init", "requirements", "risk", "design", "policy", "approval", "prepare", "effect", "reconcile", "terminate")
    graph = StateGraph(State)
    for name in sequence:
        graph.add_node(name, execute(name))
    graph.add_edge(START, "init")
    for source, target in zip(sequence[:8], sequence[1:9]):
        graph.add_conditional_edges(source, go(target), [target, "terminate"])
    graph.add_edge("reconcile", "terminate")
    graph.add_edge("terminate", END)
    return graph.compile(checkpointer=checkpointer)


def peak_rss():
    if os.name == "nt":
        return None
    import resource
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss


def payload(graph, config, current, args, fixture):
    record = current.values["record"]
    history = [
        {"id": item.config["configurable"].get("checkpoint_id"), "next": list(item.next),
         "revision": item.values.get("record", {}).get("revision")}
        for item in graph.get_state_history(config, limit=30)
    ]
    pending = any(task.interrupts for task in current.tasks)
    return {
        "schemaVersion": 1, "runtime": "python", "engine": "LANGGRAPH", "runId": args["runId"],
        "pid": os.getpid(), "launcherPid": os.getppid(), "fixture": fixture, "state": record, "pending": pending,
        "resources": {"cpuMs": round(process_time() * 1000), "peakRssKb": peak_rss()},
        "next": list(current.next), "checkpoint": current.config["configurable"].get("checkpoint_id"),
        "history": history, "request": approval_request(record) if pending else None,
    }


def main():
    deadline = monotonic() + TIME_LIMIT
    session = bridge("open", args=sys.argv[1:])
    args = session["args"]
    fixture = session["metadata"]["fixtureMode"]
    bridge_state = {"runId": args["runId"], "launcherPid": os.getppid()}
    config = {"configurable": {"thread_id": args["runId"]}, "recursion_limit": 20}
    try:
        with SqliteSaver.from_conn_string(session["checkpoint"]) as checkpointer:
            graph = build(checkpointer, bridge_state, deadline)
            before = graph.get_state(config)
            record = before.values.get("record")
            pending = any(item.interrupts for item in before.tasks)
            command = args["command"]
            if command != "start" and (
                not record or record.get("schemaVersion") != 1 or record.get("runId") != args["runId"]
                or (not fixture and record.get("caseId") != "happy")
            ):
                raise HarnessError("INCOMPATIBLE_CHECKPOINT")
            invoked = False
            if command == "start":
                graph.invoke({"record": session["state"]}, config, durability="sync")
                invoked = True
            elif command == "resume" and args["decision"]:
                if not pending or record["status"] != "WAITING_APPROVAL":
                    print(json.dumps({"code": "NO_PENDING_APPROVAL", "runId": args["runId"]}))
                    return 3
                graph.invoke(Command(resume=args["decision"]), config, durability="sync")
                invoked = True
            elif command == "recover" and not pending and before.next:
                graph.invoke(None, config, durability="sync")
                invoked = True
            elif command != "inspect" and not (command == "recover" and not pending and not before.next and record["status"] in TERMINAL) and not (command == "resume" and pending):
                print(json.dumps({"code": "NO_PENDING_APPROVAL", "runId": args["runId"]}))
                return 3
            current = graph.get_state(config)
            if invoked and bridge("marker", **bridge_state, record=current.values["record"]):
                os._exit(86)
            print(json.dumps(payload(graph, config, current, args, fixture)))
            return 0
    finally:
        bridge("close", **bridge_state)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (HarnessError, OSError, subprocess.TimeoutExpired, sqlite3.Error) as exc:
        code = str(exc) if isinstance(exc, HarnessError) and str(exc).replace("_", "").isalpha() and str(exc).isupper() else "HARNESS_RUNTIME"
        print(json.dumps({"code": code}))
        sys.exit(4 if code == "INCOMPATIBLE_CHECKPOINT" else 2)
