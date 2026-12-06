import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { officeHarness, officeArchive } from "./cli-office.ts";
import { cliImage, officeContract, type CliContract } from "../shared/cli-contract.ts";
import { z } from "zod";

export const contractSchema = z.object({
  slug: z.string().regex(/^[a-z][a-z0-9-]{1,47}$/), version: z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/),
  source: z.string().min(1).max(4000),
  cases: z.array(z.object({ text: z.string().max(1024), expected: z.string().max(2048) }).strict()).min(2).max(12),
}).strict();
export const invocationSchema = z.object({
  plugin_id: z.string().regex(/^cli\.[a-z][a-z0-9-]{0,47}$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/), text: z.string().max(8192),
}).strict();

export const pythonHarness = `import ast, json, sys
def main():
    payload = json.load(sys.stdin)
    package = payload["package"]
    tree = ast.parse(package["source"])
    if len(tree.body) != 1 or type(tree.body[0]) is not ast.FunctionDef:
        raise ValueError()
    fn = tree.body[0]
    expected_name = package["slug"].replace("-", "_")
    a = fn.args
    if (fn.name != expected_name or fn.decorator_list or fn.returns or fn.type_params
        or a.defaults or a.kwonlyargs or a.posonlyargs or a.vararg or a.kwarg
        or len(a.args) != 1 or a.args[0].arg != "text" or a.args[0].annotation
        or len(fn.body) != 1 or type(fn.body[0]) is not ast.Return):
        raise ValueError()
    expression = fn.body[0].value
    methods = {"upper", "lower", "casefold", "strip", "lstrip", "rstrip", "capitalize", "title", "swapcase"}
    for depth in range(9):
        if type(expression) is ast.Name and expression.id == "text":
            break
        if (depth == 8 or type(expression) is not ast.Call or expression.args or expression.keywords
            or type(expression.func) is not ast.Attribute or expression.func.attr not in methods):
            raise ValueError()
        expression = expression.func.value
    namespace = {"__builtins__": {}}
    exec(compile(tree, "<reviewed-cli>", "exec"), namespace)
    command = namespace[expected_name]
    if sys.argv[1:] == ["test", "--json"]:
        for case in package["cases"]:
            if command(case["text"]) != case["expected"]:
                raise ValueError()
        return {"passed": len(package["cases"])}
    if sys.argv[1:] != [package["slug"], "--json"]:
        raise ValueError()
    result = command(payload["text"])
    if len(result.encode()) > 32768:
        raise ValueError()
    return {"result": result}
try:
    print(json.dumps(main(), ensure_ascii=False))
except Exception:
    sys.exit(2)
`;

function docker(config: string, args: string[], input: string, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const binary = process.env.LIMIX_CLI_DOCKER ?? "docker";
    const env = Object.fromEntries(["PATH", "SystemRoot", "TEMP", "TMP", "HOME", "USERPROFILE"].flatMap(key => {
      const value = process.env[key];
      return value ? [[key, value]] : [];
    }));
    const child = spawn(binary, ["--config", config, ...args], { env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"], signal });
    const chunks: Buffer[] = [];
    let bytes = 0;
    child.on("error", reject);
    child.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 65536) child.kill();
      else chunks.push(chunk);
    });
    child.once("close", code => code === 0 && bytes <= 65536 ? resolve(Buffer.concat(chunks).toString("utf8")) : reject(Error("CLI_SANDBOX_FAILED")));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

const isolationCheck = `import os
if os.geteuid() == 0 or os.statvfs("/").f_flag & os.ST_RDONLY == 0:
    raise RuntimeError("unconfined")
with open("/proc/self/status") as status:
    fields = dict(line.split(":", 1) for line in status if ":" in line)
if int(fields["CapEff"], 16) != 0 or int(fields["NoNewPrivs"]) != 1:
    raise RuntimeError("privileges")
if set(os.listdir("/sys/class/net")) != {"lo"}:
    raise RuntimeError("network")
`;
const startVenv = isolationCheck + `import sys, venv
venv.EnvBuilder(with_pip=False, symlinks=True).create("/tmp/venv")
binary = "/tmp/venv/bin/python"
os.execv(binary, [binary, "-I", "-B", "-c", *sys.argv[1:]])
`;
export function cliRuntimeDigest(office:boolean) {
  return createHash("sha256").update([cliImage,startVenv,office ? officeHarness : pythonHarness].join("\n").replaceAll("\r\n","\n")).digest("hex");
}
let running = 0;
export async function runSandbox(contract: CliContract, text?: string, cancel?: AbortSignal) {
  contractSchema.parse(contract);
  if (text !== undefined && text.length > 8192) throw Error("CLI_INPUT_LIMIT");
  if (running >= 4) throw Error("CLI_BUSY");
  const name = "limix-cli-" + randomUUID();
  const timeout = AbortSignal.timeout(20000);
  const signal = cancel ? AbortSignal.any([timeout, cancel]) : timeout;
  signal.throwIfAborted();
  running++;
  let config: string | undefined;
  try {
    config = await mkdtemp(join(tmpdir(), "limix-cli-config-"));
    const office = contract.slug === officeContract.slug;
    if (office && JSON.stringify(contractSchema.parse(contract)) !== JSON.stringify(officeContract)) throw Error("CLI_INTEGRITY");
    const archive = office ? await officeArchive() : undefined;
    await docker(config, ["create", "--pull=never", "-i", "--name", name, "--label", "limix.cli.owner=" + process.pid, "--network=none", "--read-only",
      "--user=65534:65534", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--ipc=none", "--ulimit=nofile=64:64", "--pids-limit=8",
      "--memory=64m", "--memory-swap=64m", "--cpus=0.5", "--log-driver=none",
      "--tmpfs=/tmp:rw,nosuid,nodev,noexec,size=8m,mode=1777",
      "--entrypoint=python3", cliImage, "-I", "-B", "-c", startVenv, office ? officeHarness : pythonHarness, text === undefined ? "test" : contract.slug, "--json"], "", AbortSignal.timeout(8000));
    signal.throwIfAborted();
    const output = await docker(config, ["start", "-ai", name], JSON.stringify({ package: contract, text, archive }), signal);
    const data = JSON.parse(output);
    return text === undefined ? z.object({ passed: z.literal(contract.cases.length) }).strict().parse(data)
      : office ? z.object({odt:z.string().max(60000).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict().parse(data)
      : z.object({ result: z.string().max(32768) }).strict().parse(data);
  } finally {
    try { if (config) await docker(config, ["rm", "-f", name], "", AbortSignal.timeout(8000)); }
    finally { running--; if (config) await rm(config, {recursive:true, force:true}); }
  }
}
