import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { officeChecksum } from "../shared/cli-contract.ts";

export async function officeArchive() {
  const file = join(process.env.OMB_SKILLS_DIR || "skills", "cli-tool-builder", "assets", "libreoffice.pyz");
  const archive = await readFile(file);
  if (createHash("sha256").update(archive).digest("hex") !== officeChecksum) throw Error("CLI_INTEGRITY");
  return archive.toString("base64");
}

export const officeHarness = `import base64, json, os, pathlib, subprocess, sys, zipfile
from xml.etree import ElementTree
payload = json.load(sys.stdin)
os.chdir("/tmp")
pathlib.Path("office.pyz").write_bytes(base64.b64decode(payload["archive"], validate=True))
def run(*args):
    result = subprocess.run([sys.executable, "-I", "-B", "office.pyz", "--json", *args], check=True, capture_output=True, timeout=5)
    return json.loads(result.stdout)
def render(text):
    run("document", "new", "--type", "writer", "--output", "document.json")
    run("--project", "document.json", "writer", "add-paragraph", "--text", text)
    run("--project", "document.json", "export", "render", "document.odt", "--preset", "odt", "--overwrite")
    with zipfile.ZipFile("document.odt") as doc:
        if doc.read("mimetype") != b"application/vnd.oasis.opendocument.text" or doc.testzip():
            raise ValueError()
        xml = ElementTree.fromstring(doc.read("content.xml"))
        paragraph = xml.find(".//{urn:oasis:names:tc:opendocument:xmlns:text:1.0}p")
        if paragraph is None or "".join(paragraph.itertext()) != text:
            raise ValueError()
    return pathlib.Path("document.odt").read_bytes()
if sys.argv[1:] == ["test", "--json"]:
    for case in payload["package"]["cases"]:
        if case["expected"] != case["text"]:
            raise ValueError()
        render(case["text"])
    print(json.dumps({"passed":len(payload["package"]["cases"])}))
elif sys.argv[1:] == ["libreoffice-writer", "--json"]:
    print(json.dumps({"odt":base64.b64encode(render(payload["text"])).decode()}))
else:
    sys.exit(2)
`;
