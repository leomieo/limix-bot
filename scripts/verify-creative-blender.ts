import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { removeTempDir, waitForExit } from "../server/testing/cleanup.ts";

const [blenderPath, pythonPath, addonPath] = process.argv.slice(2);
assert(blenderPath && pythonPath && addonPath, "Supply Blender, the MCP package's Python and its bundled addon.py.");
const dir = mkdtempSync(join(tmpdir(), "limix-creative-blender-"));
const startup = join(dir, "start.py"), ready = join(dir, "ready"), stop = join(dir, "stop");
writeFileSync(startup, `
import bpy
import importlib.util
import pathlib
import socket
import sys
import threading
import time

addon, ready, stop = map(pathlib.Path, sys.argv[sys.argv.index("--") + 1:])
spec = importlib.util.spec_from_file_location("limix_fixture_addon", addon)
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
module.register()
bpy.ops.mesh.primitive_cube_add()
bpy.context.object.name = "LimixFixtureCube"
server = module.BlenderMCPServer("127.0.0.1", 0)
server.socket = socket.socket()
server.socket.bind(("127.0.0.1", 0))
server.socket.listen(5)
server.running = True
server.server_thread = threading.Thread(target=server._server_loop, args=(server.socket,), daemon=True)
server.server_thread.start()
ready.write_text(str(server.socket.getsockname()[1]))

# Background Blender has no GUI event loop to run the add-on's timer.
deadline = time.monotonic() + 160
try:
    while time.monotonic() < deadline and not stop.is_file():
        server._drain_command_queue()
        time.sleep(0.025)
finally:
    server.stop()
`);
const child = spawn(resolve(blenderPath), ["--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", startup,
  "--", resolve(addonPath), ready, stop], {
  cwd: dir, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  env: { SYSTEMROOT: process.env.SYSTEMROOT, WINDIR: process.env.WINDIR, HOME: dir, USERPROFILE: dir, BLENDER_USER_RESOURCES: dir,
    BLENDER_MCP_DISABLE_TELEMETRY: "1", TEMP: dir, TMP: dir },
});
let blenderLog = "";
child.stdout!.on("data", chunk => { blenderLog = (blenderLog + chunk.toString()).slice(-4096); });
child.stderr!.on("data", chunk => { blenderLog = (blenderLog + chunk.toString()).slice(-4096); });
try {
  const expires = Date.now() + 30_000;
  let port = "";
  while (!port && Date.now() < expires) {
    if (child.exitCode !== null) throw Error("Isolated Blender stopped: " + blenderLog);
    try { port = readFileSync(ready, "utf8").trim(); } catch { await delay(200); }
  }
  assert.match(port, /^[1-9]\d{0,4}$/, "Blender did not announce its loopback port: " + blenderLog);
  const test = spawn(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "server/creative-stack.e2e.test.ts", "--silent=false", "--reporter=verbose"],
    { stdio: "inherit", windowsHide: true, env: { ...process.env, LIMIX_VERIFY_CREATIVE_BLENDER_PYTHON: resolve(pythonPath), LIMIX_VERIFY_CREATIVE_BLENDER_PORT: port } });
  const code = await new Promise<number | null>((resolveResult, reject) => { test.on("error", reject); test.on("close", resolveResult); });
  assert.equal(code, 0, "Blender creative stack verification failed");
} finally {
  writeFileSync(stop, "");
  await waitForExit(child, { signal: "SIGTERM", graceMs: 6_000 });
  await removeTempDir(dir);
}
