"""Stage only bounded performance evidence for the CI upload."""
import json
from pathlib import Path
import re

root = Path.cwd()
source = root / "test-results/performance-experiment"
destination = root / "test-results/performance-publish"
if source.resolve() != source or destination.resolve() != destination:
    raise ValueError("unsafe artifact namespace")
destination.mkdir(parents=True, exist_ok=True)
ALLOWED = {"audit.json","jmeter-security.json","index.json"}
TRIAL = {"k6.ndjson","jmeter.jtl","lighthouse.json","jmeter.log","runner.log",
         "report.json","receipt.json","context.json","resources.csv"}
remaining = 24 * 1024**2
excluded = []
if source.is_dir():
    targets = [source / name for name in sorted(ALLOWED)]
    for child in sorted(source.iterdir()):
        if child.is_dir() and child.resolve()==child and re.fullmatch(r"[a-f0-9]{32}", child.name):
            targets.extend(child / name for name in sorted(TRIAL))
    for path in targets:
        if not path.is_file() or path.resolve() != path:
            continue
        relative = path.relative_to(source)
        with path.open("rb") as handle:
            data = handle.read(2**21+1)
        if len(data) > min(2**21,remaining):
            excluded.append(str(relative))
            continue
        copy = destination / relative
        copy.parent.mkdir(exist_ok=True, parents=True)
        copy.write_bytes(data)
        remaining -= len(data)
(destination / "collection.json").write_text(json.dumps({"boundedExclusions":excluded})+"\n", encoding="utf-8")
