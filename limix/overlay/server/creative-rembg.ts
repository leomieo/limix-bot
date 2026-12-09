import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { freemem, tmpdir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { serverMayRunFrom } from "./bot-box/program-trust.ts";
import { CreativeError } from "./creative-contract.ts";

const run = promisify(execFile);
const version = "2.0.90";
const weightBytes = 4574861;
const weightHash = "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8";
const maxPngBytes = 8 * 1024 * 1024;
let checked = "";

const worker = `
from importlib.metadata import version
import warnings
from pathlib import Path
import sys

if version("rembg") != sys.argv[1]:
    raise ValueError("Unsupported rembg version")

import onnxruntime
from PIL import Image, ImageChops, ImageOps
from rembg.sessions.u2netp import U2netpSession

class LocalU2netp(U2netpSession):
    @classmethod
    def download_models(cls, *args, **kwargs):
        return Path("model.onnx").resolve(strict=True)

Image.MAX_IMAGE_PIXELS = 12000000
warnings.simplefilter("error", Image.DecompressionBombWarning)
options = onnxruntime.SessionOptions()
options.intra_op_num_threads = 1
options.inter_op_num_threads = 1

with Image.open("input.img", formats=["PNG", "JPEG"]) as original:
    if max(original.size) > 4096 or getattr(original, "is_animated", False):
        raise ValueError("Unsupported image dimensions or animation")
    source = ImageOps.exif_transpose(original).convert("RGBA")
    session = LocalU2netp("u2netp", options, providers=["CPUExecutionProvider"])
    mask = session.predict(source)[0]
    source.putalpha(ImageChops.multiply(source.getchannel("A"), mask))
    result = Image.frombytes("RGBA", source.size, source.tobytes())
    result.save("transparent.png", format="PNG")
`;

function trustedFile(path: string | undefined) {
  if (!path || !isAbsolute(path) || !serverMayRunFrom(path) || (process.platform === "win32" && path.startsWith("\\\\"))) return null;
  try {
    const real = realpathSync(path);
    const stat = statSync(real);
    return serverMayRunFrom(real) && stat.isFile() ? { path, stat } : null;
  } catch { return null; }
}

function runtime() {
  const python = trustedFile(process.env.LIMIX_CREATIVE_REMBG_PYTHON);
  const model = trustedFile(process.env.LIMIX_CREATIVE_REMBG_MODEL);
  if (!python || !model || !/^python(?:3(?:\.\d+)?)?(?:\.exe)?$/i.test(basename(python.path)) || model.stat.size !== weightBytes) return null;
  return { python: python.path, model: model.path, identity: JSON.stringify([python.path, python.stat.mtimeMs, model.path, model.stat.mtimeMs]) };
}

export function creativeBackgroundStatus() {
  const configured = runtime();
  return configured ? (checked === configured.identity ? "ready" : "configured") : "missing";
}

export async function removeCreativeBackground(bytes: Buffer, signal: AbortSignal): Promise<Buffer> {
  const configured = runtime();
  if (!configured) throw new CreativeError(503, "Configure a dedicated rembg Python environment and the verified u2netp model on the host.");
  if (freemem() < 384 * 1024 * 1024) throw new CreativeError(503, "Background removal needs at least 384 MiB of available RAM.");
  checked = "";
  const weight = await readFile(configured.model, { signal });
  if (createHash("sha256").update(weight).digest("hex") !== weightHash) throw new CreativeError(422, "The background removal model did not match its expected checksum.");
  const directory = await mkdtemp(join(tmpdir(), "limix-matte-"));
  try {
    await writeFile(join(directory, "model.onnx"), weight, { mode: 0o600, signal });
    await writeFile(join(directory, "input.img"), bytes, { mode: 0o600, signal });
    const { SystemRoot, WINDIR } = process.env;
    await run(configured.python, ["-I", "-B", "-c", worker, version], {
      cwd: directory, windowsHide: true, signal, timeout: 35_000, maxBuffer: 64 * 1024,
      env: { SystemRoot, WINDIR, HOME: directory, USERPROFILE: directory, TEMP: directory, TMP: directory, PATH: "", NUMBA_DISABLE_JIT: "1" },
    });
    const output = join(directory, "transparent.png");
    if (statSync(output).size > maxPngBytes) throw new CreativeError(422, "The transparent PNG exceeds the export limit. Try a smaller input.");
    const result = await readFile(output, { signal });
    checked = configured.identity;
    return result;
  } catch (error) {
    if (signal.aborted || error instanceof CreativeError) throw error;
    throw new CreativeError(422, "Background removal failed. Check the rembg installation and use a still PNG or JPEG within 4096 px.");
  } finally { await rm(directory, { recursive: true, force: true }); }
}
