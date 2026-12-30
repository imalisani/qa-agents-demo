"""Check extracted JAR coordinates against OSV without executing Java."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import re
from urllib.request import Request, urlopen
from zipfile import ZipFile

API = "https://api.osv.dev/v1/"
CATALOG = json.loads(Path(__file__).with_name("jmeter-jar-catalog.json").read_bytes())


def fetch(name, body=None):
    query = Request(API+name, data=json.dumps(body).encode("utf-8") if body is not None else None,
                    headers={"Content-Type":"application/json"})
    with urlopen(query, timeout=25) as response:
        return json.load(response)


def coordinates(jar):
    if jar.name in CATALOG:
        component, version, digest = CATALOG[jar.name]
        if sha256(jar.read_bytes()).hexdigest() != digest:
            raise ValueError("JAR differs from verified Maven catalog: " + jar.name)
        return component, version
    with ZipFile(jar) as archive:
        for name in archive.namelist():
            if not name.startswith("META-INF/maven/") or not name.endswith("/pom.properties"):
                continue
            properties = dict(line.split("=",1) for line in archive.read(name).decode("latin-1").splitlines()
                              if "=" in line and not line.startswith("#"))
            if {"groupId","artifactId","version"} <= properties.keys() and jar.name.startswith(properties["artifactId"]+"-"):
                return properties["groupId"]+":"+properties["artifactId"], properties["version"]
    if re.fullmatch(r"ApacheJMeter_(core|components|http)\.jar",jar.name):
        return "org.apache.jmeter:"+jar.stem, "5.6.3"
    return None


def main():
    home = Path(os.environ["LAB_JMETER_HOME"]).resolve()
    jars = {jar.name:coordinates(jar) for jar in sorted((home/"lib").glob("**/*.jar"))}
    covered = [(name,pair) for name,pair in jars.items() if pair]
    if not covered:
        raise ValueError("no Maven coordinates found")
    response = fetch("querybatch", {"queries":[
        {"package":{"ecosystem":"Maven","name":name},"version":version} for _,(name,version) in covered
    ]})
    jobs = response["results"]
    if len(jobs) != len(covered):
        raise ValueError("partial OSV response")
    ids = sorted({v["id"] for row in jobs for v in row.get("vulns",[])})
    if any(not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", item) for item in ids):
        raise ValueError("unexpected advisory identity")
    with ThreadPoolExecutor(max_workers=8) as pool:
        details = dict(zip(ids,pool.map(fetch,("vulns/"+item for item in ids))))
    for alias in sorted({alias for row in details.values() for alias in row.get("aliases",[])
                         if re.fullmatch(r"GHSA-[a-z0-9-]+", alias) and alias not in details}):
        details[alias] = fetch("vulns/"+alias)
    ranks = {"LOW":1,"MODERATE":2,"MEDIUM":2,"HIGH":3,"CRITICAL":4}

    def severity(item):
        if item.startswith("MAL-"):
            return "CRITICAL"
        main = details[item]
        values = [main, *(details[alias] for alias in main.get("aliases",[]) if alias in details)]
        grades = [entry.get("database_specific",{}).get("severity","").upper() for entry in values]
        return max((g for g in grades if g in ranks),key=ranks.get,default="UNRATED")

    issues = []
    for (jar,(group,version)),row in zip(covered,jobs):
        for entry in row.get("vulns",[]):
            issues.append(dict(jar=jar,package=group,version=version,id=entry["id"],
                               severity=severity(entry["id"])))
    target = Path("test-results/performance-experiment")
    if target.resolve() != Path.cwd()/target:
        raise ValueError("audit output must remain within the checkout")
    target.mkdir(exist_ok=True, parents=True)
    unknown = [name for name,pair in jars.items() if pair is None]
    (target/"jmeter-security.json").write_text(
        json.dumps({"identifiedJars":len(covered),"unknownCoordinates":unknown,"advisories":issues},indent=2)+"\n",
        encoding="utf-8")
    blocked = [item for item in issues if item["severity"] in {"HIGH","CRITICAL","UNRATED"}]
    print(f"OSV identified {len(covered)}/{len(jars)} JAR coordinates; {len(blocked)} high, critical or unclassified matches")
    for item in blocked:
        print(item)
    if unknown:
        raise ValueError("unresolved JMeter coordinates: " + ", ".join(unknown))
    raise SystemExit(bool(blocked))


if __name__ == "__main__":
    main()
