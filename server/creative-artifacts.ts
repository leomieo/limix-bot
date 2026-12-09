import { execFile } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { availableParallelism, freemem, tmpdir } from "node:os";
import { basename, delimiter, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { serverMayRunFrom, serverPath } from "./bot-box/program-trust.ts";
import { rasterizeSvg } from "./data/render.ts";
import { CreativeError, type CreativeInput } from "./creative-contract.ts";
import type { CreativeMediaFile } from "./creative-media.ts";
import { removeCreativeBackground } from "./creative-rembg.ts";

export { CreativeError } from "./creative-contract.ts";

const exec = promisify(execFile);
const font = "sans-serif";
const maxMediaBytes = 8 * 1024 * 1024;
const fps = 12;
let rendering = false;
const renderQueue: Array<() => void> = [];
let checked: { expires: number; check: Promise<"ready" | "missing" | "incompatible"> } | undefined;

function ffmpegPath(): string {
  const executable = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const configured = process.env.LIMIX_CREATIVE_FFMPEG;
  const path = serverPath(process.env.PATH ?? process.env.Path);
  const candidates = configured ? [configured] : path.split(delimiter).filter(isAbsolute).map(dir => resolve(dir, executable));
  for (const file of candidates) {
    if (!isAbsolute(file) || basename(file).toLowerCase() !== executable || !serverMayRunFrom(file)) continue;
    if (process.platform === "win32" && file.startsWith("\\\\")) continue;
    try {
      const real = realpathSync(file);
      if (serverMayRunFrom(real) && statSync(real).isFile()) return real;
    } catch { continue; }
  }
  return "";
}

function runFfmpeg(binary: string, args: string[], signal?: AbortSignal, cwd = tmpdir()) {
  const env = { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR, PATH: "", Path: "" };
  return exec(binary, ["-hide_banner", "-v", "error", "-nostdin", ...args], { cwd, env, signal, timeout: 30_000, maxBuffer: 128 * 1024, windowsHide: true });
}

const codecArgs = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-threads", "1"];

export function probeCreativeVideo(): Promise<"ready" | "missing" | "incompatible"> {
  if (checked && checked.expires > Date.now()) return checked.check;
  const check = (async () => {
    const binary = ffmpegPath();
    if (!binary) return "missing";
    try {
      await runFfmpeg(binary, ["-f", "lavfi", "-i", "color=black:s=32x32", "-frames:v", "1", ...codecArgs, "-f", "null", "-"], AbortSignal.timeout(5_000));
      return "ready";
    } catch { return "incompatible"; }
  })();
  checked = { expires: Date.now() + 30_000, check };
  return check;
}

const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
const text = (value: string, x: number, y: number, size: number, fill: string, weight = 400) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${fill}" font-weight="${weight}">${escape(value)}</text>`;
const rect = (x: number, y: number, width: number, height: number, fill: string, radius = 0) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}"/>`;
const svg = (width: number, height: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;

interface Artifact { name: string; mime: string; data: Buffer }

const artifact = (name: string, mime: string, value: string | Buffer): Artifact =>
  ({ name, mime, data: typeof value === "string" ? Buffer.from(value) : value });
const json = (name: string, value: unknown) => artifact(name, "application/json", JSON.stringify(value, null, 2) + "\n");
const palette = (input: CreativeInput) => ({ foreground: input.foreground ?? "#f6f4e9", background: input.background ?? "#102723", accent: input.accent ?? "#73d5b1" });

function lines(value: string, limit: number): string[] {
  const result: string[] = [];
  let current = "";
  for (const word of value.split(/\s+/)) {
    if (current && current.length + word.length + 1 > limit) {
      result.push(current);
      current = "";
    }
    const characters = [...word];
    while (characters.length > limit) result.push(characters.splice(0, limit).join(""));
    current = current ? current + " " + characters.join("") : characters.join("");
  }
  if (current) result.push(current);
  return result;
}

function dimensions(input: CreativeInput): [number, number] {
  const length = input.quality === "preview" ? 640 : 480;
  if (input.aspect === "square") return [length, length];
  const shorter = Math.round(length * 9 / 32) * 2;
  return input.aspect === "vertical" ? [shorter, length] : [length, shorter];
}

function card(input: CreativeInput, width: number, height: number, progress = 1, caption = input.caption ?? "") {
  const colors = palette(input);
  const left = Math.round(width * 0.09);
  const titleSize = Math.floor(width * 0.068);
  const captionSize = Math.floor(width * 0.035);
  const title = lines(input.title, 19);
  const subtitle = lines(caption, 41);
  const top = Math.max(titleSize * 1.7, (height - title.length * titleSize * 1.15 - subtitle.length * captionSize * 1.25) / 2);
  return svg(width, height, [
    rect(0, 0, width, height, colors.background),
    rect(left, top - titleSize * 1.5, width * 0.15 * progress, height * 0.022, colors.accent, 3),
    ...title.map((line, index) => text(line, left, top + index * titleSize * 1.05, titleSize, colors.foreground, 700)),
    ...subtitle.map((line, index) => text(line, left, top + (title.length + 0.4) * titleSize + index * captionSize * 1.1, captionSize, colors.foreground)),
    rect(left, height * 0.94, (width - left * 2) * progress, 2, colors.accent),
  ].join(""));
}

const faceColors = ["#65c7a5", "#299c92", "#80dcca", "#2a7368", "#b5ebe0", "#429f87"];
function scene(input: CreativeInput, width: number, height: number, progress: number) {
  const colors = palette(input);
  const cube = input.shape !== "pyramid";
  const vertices = cube
    ? [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
    : [[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[0,1,0]];
  const faces = cube ? [[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]]
    : [[0,1,2,3],[0,4,1],[1,4,2],[2,4,3],[3,4,0]];
  const angle = progress * 2 * Math.PI;
  const points = vertices.map(([x = 0,y = 0,z = 0]) => {
    const rx = x * Math.cos(angle) - z * Math.sin(angle);
    const rz = x * Math.sin(angle) + z * Math.cos(angle);
    const depth = y * 0.35 + rz * 0.94;
    const scale = Math.min(width, height) * 0.84 / (5 - depth);
    return { x: width / 2 + rx * scale, y: height / 2 - (y * 0.94 - rz * 0.35) * scale, depth };
  });
  const polygons = faces.map((face, index) => {
    const vertices = face.map(vertex => points[vertex]!);
    return { depth: vertices.reduce((sum, vertex) => sum + vertex.depth, 0) / vertices.length,
      markup: `<polygon points="${vertices.map(vertex => `${vertex.x.toFixed(2)},${vertex.y.toFixed(2)}`).join(" ")}" fill="${index === 0 ? colors.accent : faceColors[index]}"/>` };
  }).sort((a, b) => a.depth - b.depth);
  return svg(width, height, rect(0, 0, width, height, colors.background) + polygons.map(face => face.markup).join(""));
}

function png(markup: string) { return rasterizeSvg(markup, { font: { defaultFontFamily: font } }); }

function luminance(hex: string) {
  const components = (hex.slice(1).match(/../g) ?? []).map(value => {
    const channel = Number.parseInt(value, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * components[0]! + 0.7152 * components[1]! + 0.0722 * components[2]!;
}

function contrast(first: string, second: string) {
  const a = luminance(first), b = luminance(second);
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return { colors: [first, second], ratio: Number(ratio.toFixed(4)), threshold: 4.5, pass: ratio >= 4.5 };
}

function website(input: CreativeInput): Artifact {
  const { background, foreground, accent } = palette(input);
  const body = (input.items ?? []).map((item, index) => `<section id="item-${index+1}"><h2>${escape(item)}</h2></section>`).join("");
  const more = input.items?.length ? `<a href="#item-1">${input.language === "vi" ? "Xem chi tiết" : "View details"}</a>` : "";
  return artifact("landing-page.html", "text/html", `<!doctype html>
<html lang="${input.language ?? "en"}">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(input.title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:${background};color:${foreground};font:1rem/1.65 system-ui,sans-serif;overflow-wrap:anywhere}
main{width:min(100% - 3rem,68rem);margin:auto;padding:clamp(2rem,11vw,8rem) 0}
header{max-width:46rem;border-block-start:.25rem solid ${accent};padding-block:2rem 3rem}
h1{font-size:clamp(2.3rem,7vw,5.5rem);letter-spacing:-.04em;line-height:1.06;margin:.2em 0}p{max-width:55ch}
a{display:inline-block;color:inherit;text-decoration-thickness:.13em;text-underline-offset:.3em;padding:.6rem 0}a:focus-visible{outline:.2rem solid currentColor;outline-offset:.4rem}
article{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1.5rem}
section{border-block-start:1px solid currentColor;padding-block:1rem}
</style>
<main>
<header><h1>${escape(input.title)}</h1>${input.caption ? `<p>${escape(input.caption)}</p>` : ""}${more}</header>
${body ? `<article>${body}</article>` : ""}
</main>
</html>
`);
}

function diagram(input: CreativeInput): Artifact {
  const { background, foreground, accent } = palette(input);
  const rows = (input.items ?? []).map(item => lines(item, 50));
  if (!rows.length) throw new CreativeError(400, "A diagram needs at least one step in items.");
  const width = 760;
  let y = 98;
  const heading = lines(input.title, 50).map((line, index) => text(line, 48, 48 + index * 28, 26, foreground, 700));
  if (heading.length > 1) y += 28;
  const nodes = rows.map((row, index) => {
    const top = y;
    const height = 28 + row.length * 24;
    y += height + 26;
    return [
      rect(48, top, 6, height, accent, 3),
      text(String(index + 1), 72, top + 30, 16, foreground, 700),
      ...row.map((line, lineIndex) => text(line, 118, top + 30 + lineIndex * 24, 19, foreground)),
      ...(index < rows.length - 1 ? [rect(49, y - 23, 3, 18, accent, 1)] : []),
    ].join("");
  });
  return artifact("diagram.svg", "image/svg+xml", svg(width, y, rect(0, 0, width, y, background) + heading.join("") + nodes.join("")));
}

function captions(input: CreativeInput) {
  const entries = input.items?.length ? input.items : input.caption ? [input.caption] : [input.title];
  const stamp = (time: number) => `00:00:${String(Math.floor(time / 1000)).padStart(2, "0")},${String(time % 1000).padStart(3, "0")}`;
  const window = (input.duration ?? 4) * 1000 / entries.length;
  return entries.map((entry, index) => `${index + 1}\n${stamp(Math.round(index * window))} --> ${stamp(Math.round((index + 1) * window))}\n${entry}\n`).join("\n");
}

async function acquireRenderSlot(signal: AbortSignal) {
  signal.throwIfAborted();
  if (rendering) {
    if (renderQueue.length >= 2) throw new CreativeError(429, "The preview render queue is full.");
    await new Promise<void>((ready, reject) => {
      const next = () => {
        signal.removeEventListener("abort", cancel);
        ready();
      };
      const cancel = () => {
        const index = renderQueue.indexOf(next);
        if (index >= 0) renderQueue.splice(index, 1);
        reject(signal.reason);
      };
      renderQueue.push(next);
      signal.addEventListener("abort", cancel, { once: true });
    });
  }
  rendering = true;
  return () => {
    const next = renderQueue.shift();
    if (next) next();
    else rendering = false;
  };
}

type MediaLoader = (name: string, kind: "audio" | "image") => Promise<CreativeMediaFile>;

const noMedia: MediaLoader = () => Promise.reject(new CreativeError(400, "This request has no authorized media attachments."));

async function audioMix(input: CreativeInput, directory: string, loadMedia: MediaLoader, signal: AbortSignal) {
  const tracks: Array<{ name: string; gain: number }> = [];
  if (input.voice_attachment) tracks.push({ name: input.voice_attachment, gain: 1 });
  if (input.music_attachment) tracks.push({ name: input.music_attachment, gain: input.music_gain ?? (tracks.length ? 0.25 : 1) });
  const sources: string[] = [];
  const filters: string[] = [];
  for (const [index, track] of tracks.entries()) {
    signal.throwIfAborted();
    const { bytes, format } = await loadMedia(track.name, "audio");
    if (format !== "wav" && format !== "mp3") throw new CreativeError(400, "Attach WAV or MP3 audio.");
    const name = "track-" + index + "." + format;
    await writeFile(join(directory, name), bytes, { flag: "wx", mode: 0o600, signal });
    sources.push("-protocol_whitelist", "file", "-threads", "1", "-t", String(input.duration ?? 4), "-f", format, "-i", name);
    filters.push(`[${index + 1}:a:0]aresample=48000,apad,volume=${track.gain}[track${index}]`);
  }
  if (!tracks.length) return { sources, codec: [] };
  const output = tracks.length === 1 ? "track0" : "mix";
  if (tracks.length === 2) filters.push("[track0][track1]amix=inputs=2:normalize=0,alimiter=limit=0.95:level=0[mix]");
  return {
    sources, codec: ["-filter_complex_threads", "1", "-filter_complex", filters.join(";"),
      "-map", "0:v:0", "-map", "[" + output + "]", "-c:a", "aac", "-b:a", "128k", "-t", String(input.duration ?? 4)],
  };
}

async function video(input: CreativeInput, signal: AbortSignal, media: MediaLoader): Promise<Artifact> {
  const release = await acquireRenderSlot(signal);
  let scratch: string | undefined;
  try {
    if (availableParallelism() < 1 || freemem() < 256 * 1024 * 1024) throw new CreativeError(503, "CPU preview requires at least 256 MiB of available RAM.");
    if (await probeCreativeVideo() !== "ready") throw new CreativeError(503, "FFmpeg with the H.264 encoder is unavailable. Export the source or captions instead.");
    signal.throwIfAborted();
    const binary = ffmpegPath();
    scratch = await mkdtemp(join(tmpdir(), "limix-creative-"));
    const audio = await audioMix(input, scratch, media, signal);
    const [width, height] = dimensions(input);
    const count = (input.duration ?? 4) * fps;
    for (let index = 0; index < count; index++) {
      signal.throwIfAborted();
      const progress = index / count;
      const entries = input.items ?? [];
      const image = input.operation === "scene" ? scene(input, width, height, progress)
        : card(input, width, height, Math.min(1, progress * 4 + 0.05), entries[Math.floor(progress * entries.length)] ?? input.caption);
      await writeFile(join(scratch, `frame-${String(index).padStart(3, "0")}.png`), png(image), { flag: "wx", mode: 0o600 });
    }
    const output = join(scratch, "preview.mp4");
    await runFfmpeg(binary, ["-protocol_whitelist", "file", "-framerate", String(fps), "-i", "frame-%03d.png", ...audio.sources, ...codecArgs, ...audio.codec, "-movflags", "+faststart", "-n", output], signal, scratch);
    if (statSync(output).size > maxMediaBytes) throw new CreativeError(422, "Preview exceeds the export size limit.");
    return artifact(input.operation === "scene" ? "scene.mp4" : "preview.mp4", "video/mp4", await readFile(output, { signal }));
  } finally {
    try { if (scratch) await rm(scratch, { recursive: true, force: true }); }
    finally { release(); }
  }
}

export async function renderCreative(input: CreativeInput, signal: AbortSignal, media: MediaLoader = noMedia): Promise<Artifact> {
  signal.throwIfAborted();
  if (input.output === "source") return json("creative-source.json", { schemaVersion: 1, ...input, output: "preview", ...palette(input) });
  if (input.output === "captions") {
    if (input.operation !== "video") throw new CreativeError(400, "Only the video operation supports SRT captions.");
    return artifact("captions.srt", "application/x-subrip", captions(input));
  }
  if (input.output === "svg" && input.operation !== "graphic" && input.operation !== "diagram") throw new CreativeError(400, "SVG is available for graphics and diagrams.");
  switch (input.operation) {
    case "design": return json("design-system.json", {
      schemaVersion: 1, name: input.title, brief: input.caption ?? "", palette: palette(input),
      typography: { body: "system-ui", scale: [14, 16, 20, 28, 40] },
      spacing: [4, 8, 12, 16, 24, 32, 48], components: input.items ?? [],
    });
    case "website": return website(input);
    case "diagram": return diagram(input);
    case "graphic": {
      if (input.image_attachment) {
        const stop = AbortSignal.any([signal, AbortSignal.timeout(45_000)]);
        const release = await acquireRenderSlot(stop);
        try {
          const file = await media(input.image_attachment, "image");
          return artifact("transparent-background.png", "image/png", await removeCreativeBackground(file.bytes, stop));
        } finally { release(); }
      }
      const [width, height] = dimensions(input);
      const markup = card(input, width, height);
      return input.output === "svg" ? artifact("graphic.svg", "image/svg+xml", markup) : artifact("graphic.png", "image/png", png(markup));
    }
    case "audit": {
      if (!input.foreground || !input.background) throw new CreativeError(400, "Provide the actual foreground and background colors to audit.");
      return json("quality-report.json", {
        schemaVersion: 1, title: input.title, method: "WCAG 2.2 AA normal text contrast (1.4.3)",
        checks: [
          { pair: "foreground/background", ...contrast(input.foreground, input.background) },
          ...(input.accent ? [{ pair: "accent/background (if used as text)", ...contrast(input.accent, input.background) }] : []),
        ],
        unchecked: ["keyboard", "responsive layout", "subjective design quality", "media", "asset availability"],
      });
    }
    case "scene":
    case "video": return video(input, AbortSignal.any([signal, AbortSignal.timeout(60_000)]), media);
  }
}
