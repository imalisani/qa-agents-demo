"""Decode a bounded, private copy of a Python LangGraph checkpoint store."""
import json
import sys
import os

os.environ["LANGGRAPH_STRICT_MSGPACK"] = "true"
from langgraph.checkpoint.sqlite import SqliteSaver

filename, run_id, *ids = sys.argv[1:]
with SqliteSaver.from_conn_string(filename) as reader:
    result = []
    for checkpoint_id in ids:
        row = reader.get_tuple({"configurable": {"thread_id": run_id, "checkpoint_id": checkpoint_id}})
        if row is None:
            raise ValueError("Missing checkpoint")
        result.append({"id": checkpoint_id, "record": row.checkpoint["channel_values"].get("record"),
                       "parent": row.parent_config["configurable"]["checkpoint_id"] if row.parent_config else None})
print(json.dumps(result))
