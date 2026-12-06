"""Reproduce the reviewed non-interactive LibreOffice harness archive. No packages are installed."""
import hashlib
import io
import json
import sys
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZIP_STORED, ZipFile, ZipInfo

REV = "34f519533bc175d2fe287ab8316b0dd99bb9cc43"
ROOT = f"https://raw.githubusercontent.com/HKUDS/CLI-Anything/{REV}/"
PACKAGE = "cli_anything/libreoffice/"
MODULES = ["__init__", "__main__", "libreoffice_cli", "core/__init__", "core/calc",
           "core/document", "core/export", "core/importer", "core/impress", "core/session",
           "core/styles", "core/writer", "utils/__init__", "utils/lo_backend", "utils/odf_utils"]
WHEELS = [
    ("click", "8.3.1", "981153a64e25f12d547d3426c367a4857371575ee7ad18df2a6183ab0545b2a6"),
    ("defusedxml", "0.7.1", "a352e7e428770286cc899e2542b6cdaedb2b4953ff269a210103ec58f6198a61"),
]

def fetch(url):
    with urlopen(url, timeout=30) as response:
        return response.read()

def assemble():
    files = {"cli_anything/__init__.py": b"", "__main__.py": b"from cli_anything.libreoffice.libreoffice_cli import main\nmain()\n",
             "LICENSE.upstream": fetch(ROOT + "LICENSE")}
    for name in MODULES:
        path = PACKAGE + name + ".py"
        files[path] = fetch(ROOT + "libreoffice/agent-harness/" + path)
    for name, version, digest in WHEELS:
        metadata = json.loads(fetch(f"https://pypi.org/pypi/{name}/{version}/json"))
        if any(not finding.get("withdrawn") for finding in metadata.get("vulnerabilities", [])):
            raise ValueError(f"Review published advisories for {name} {version} before packaging")
        releases = metadata["urls"]
        wheel = next(row for row in releases if row["digests"]["sha256"] == digest)
        data = fetch(wheel["url"])
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("Wheel digest mismatch")
        with ZipFile(io.BytesIO(data)) as archive:
            for member in archive.namelist():
                if member.startswith(name + "/") or "LICENSE" in member.upper():
                    files[member] = archive.read(member)
    output = io.BytesIO()
    with ZipFile(output, "w", ZIP_STORED) as archive:
        for name, data in sorted(files.items()):
            archive.writestr(ZipInfo(name), data)
    return output.getvalue()

if __name__ == "__main__":
    artifact = assemble()
    target = Path(sys.argv[1])
    with target.open("xb") as file:
        file.write(artifact)
    print(hashlib.sha256(artifact).hexdigest())
