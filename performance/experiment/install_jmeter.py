"""Build the fixed HTTP-only JMeter distribution used by this experiment."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import tarfile
import tempfile
from urllib.request import urlopen

ARCHIVE = "apache-jmeter-5.6.3"
DIGEST = "5978a1a35edb5a7d428e270564ff49d2b1b257a65e17a759d259a9283fc17093e522fe46f474a043864aea6910683486340706d745fcdf3db1505fd71e689083"
APACHE = "https://downloads.apache.org/jmeter/binaries/"
CENTRAL = "https://repo.maven.apache.org/maven2/"
OPTIONAL = re.compile(r"^(?:batik-|lets-plot-batik-|platf-batik-|tika-|dnsjava-|httpclient5-|httpcore5-|freemarker-|plot-api-jvm-|bshclient[.]jar$)")


def download(url, path, expected, maximum):
    digest = hashlib.sha512() if len(expected) == 128 else hashlib.sha256()
    total = 0
    with urlopen(url,timeout=35) as remote, path.open("wb") as file:
        while block := remote.read(65536):
            total += len(block)
            if total > maximum:
                raise ValueError("download size limit")
            file.write(block)
            digest.update(block)
    if digest.hexdigest() != expected:
        raise ValueError("dependency checksum mismatch: " + path.name)


def extract(archive, root):
    with tarfile.open(archive) as package:
        members = package.getmembers()
        if len(members) > 12000 or sum(member.size for member in members) > 400_000_000:
            raise ValueError("JMeter archive limits")
        for entry in members:
            parts = PurePosixPath(entry.name).parts
            if (not parts or parts[0] != ARCHIVE or ".." in parts or "\\" in entry.name or ":" in entry.name
                    or not (entry.isdir() or entry.isfile())):
                raise ValueError("unsupported archive entry")
        if hasattr(tarfile, "data_filter"):
            package.extractall(root, members=members, filter="data")
        else:
            package.extractall(root, members=members)


def install():
    parent = Path(tempfile.mkdtemp(prefix="performance-jmeter-", dir=os.getenv("RUNNER_TEMP"))).resolve()
    path = parent / (ARCHIVE + ".tgz")
    download(APACHE+path.name, path, DIGEST, 100_000_000)
    extract(path, parent)
    lib = parent / ARCHIVE / "lib"
    patches = json.loads(Path(__file__).with_name("jmeter-dependencies.json").read_bytes())
    for spec in patches:
        group, artifact, version = spec["coordinate"].split(":")
        name = f"{artifact}-{version}.jar"
        url = f"{CENTRAL}{group.replace('.', '/')}/{artifact}/{version}/{name}"
        download(url, lib/name, spec["sha256"], 25_000_000)
        (lib/spec["original"]).unlink()
    for jar in lib.glob("*.jar"):
        if OPTIONAL.match(jar.name):
            jar.unlink()
    modules = {"ApacheJMeter_core.jar","ApacheJMeter_components.jar","ApacheJMeter_http.jar"}
    for jar in (lib/"ext").glob("ApacheJMeter_*.jar"):
        if jar.name not in modules:
            jar.unlink()
    print(parent / ARCHIVE)


if __name__ == "__main__":
    install()
