import { officialPluginUpdateUrls } from "../shared/plugin-maintenance-source.ts";

const repositoryPattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const maximumBytes = 256 * 1024;

function parseVersion(value: string, repository: string) {
  const numeric = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/i.exec(value)?.slice(1).map(Number);
  if (numeric) return numeric;
  const threeRevision = repository.toLowerCase() === "mrdoob/three.js" ? /^r(\d{1,9})$/i.exec(value) : null;
  return threeRevision ? [0, Number(threeRevision[1]), 0] : undefined;
}

function compareVersions(a: number[], b: number[]) {
  return a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;
}

export class PluginReleaseError extends Error {}

const request = (fetchImpl: typeof fetch, url: string) => fetchImpl(url, {
  redirect: "error", signal: AbortSignal.timeout(10_000), headers: { accept: "application/json", "user-agent": "LimixBot-plugin-check" },
});

async function readMetadata(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) {
    if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
      throw new PluginReleaseError("Upstream rate limit reached. Check again later.");
    }
    throw new PluginReleaseError(`Release metadata unavailable (${response.status})`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumBytes) throw new PluginReleaseError("Release metadata exceeds limit");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new PluginReleaseError("Invalid release metadata"); }
}

function field(metadata: unknown, name: string) {
  return metadata && typeof metadata === "object" && name in metadata ? (metadata as Record<string, unknown>)[name] : undefined;
}
function validLabel(value: unknown): value is string {
  return typeof value === "string" && value.length <= 128 && !!value.trim() && !/[\x00-\x1f]/.test(value);
}

// Tags are a source version reference, not proof that an installer was released.
// Only strict stable version tags are comparable; prereleases are ignored.
async function latestStableTag(repository: string, fetchImpl: typeof fetch) {
  const data = await readMetadata(await request(fetchImpl, `https://api.github.com/repos/${repository}/tags?per_page=30`));
  if (!Array.isArray(data) || data.length > 30) throw new PluginReleaseError("Invalid tag metadata");
  const candidates = data.flatMap(row => {
    const name = field(row, "name");
    const parsed = validLabel(name) ? parseVersion(name, repository) : undefined;
    return parsed && typeof name === "string" ? [{ name, parsed }] : [];
  });
  candidates.sort((a, b) => compareVersions(b.parsed, a.parsed));
  if (!candidates.length) throw new PluginReleaseError("No comparable stable upstream version tags");
  return candidates[0]!.name;
}

export async function checkPluginRelease(repository: string, version: string, fetchImpl: typeof fetch = fetch) {
  if (!repositoryPattern.test(repository) || repository.split("/").some(part => part === "." || part === "..")) throw new PluginReleaseError("Invalid repository");
  const normalized = repository.toLowerCase();
  const sources = officialPluginUpdateUrls(repository);
  let latest: string;
  let url: string;
  if (normalized === "greensock/gsap") {
    // The published npm package is authoritative; this repository has tags but no GitHub Releases.
    const data = await readMetadata(await request(fetchImpl, "https://registry.npmjs.org/gsap/latest"));
    const value = field(data, "version");
    if (field(data, "name") !== "gsap" || !validLabel(value) || !parseVersion(value, repository)) throw new PluginReleaseError("Invalid GSAP package metadata");
    latest = value; url = sources.npm!;
  } else if (normalized === "blender/blender") {
    // Blender posts source version tags in the mirror and installers at blender.org.
    latest = await latestStableTag(repository, fetchImpl); url = sources.publisher!;
  } else {
    const response = await request(fetchImpl, `https://api.github.com/repos/${repository}/releases/latest`);
    if (response.status === 404) {
      await response.body?.cancel().catch(() => undefined);
      latest = await latestStableTag(repository, fetchImpl); url = sources.tags;
    } else {
      const value = field(await readMetadata(response), "tag_name");
      if (!validLabel(value)) throw new PluginReleaseError("Invalid release metadata");
      latest = value; url = sources.release;
    }
  }
  const a = parseVersion(version, repository), b = parseVersion(latest, repository);
  const updateAvailable = a && b ? compareVersions(b, a) > 0 : null;
  return { version, latest, updateAvailable, url };
}
