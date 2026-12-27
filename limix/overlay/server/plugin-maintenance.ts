const repositoryPattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const parseVersion = (value: string) => /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/i.exec(value)?.slice(1).map(Number);
const maximumBytes = 256 * 1024;

export async function checkPluginRelease(repository: string, version: string, fetchImpl: typeof fetch = fetch) {
  if (!repositoryPattern.test(repository) || repository.split("/").some(part => part === "." || part === "..")) throw new Error("Invalid repository");
  const response = await fetchImpl(`https://api.github.com/repos/${repository}/releases/latest`, {
    redirect: "error", signal: AbortSignal.timeout(10_000), headers: { accept: "application/vnd.github+json", "user-agent": "LimixBot-plugin-check" },
  });
  if (!response.ok || !response.body) throw new Error(`Release metadata unavailable (${response.status})`);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumBytes) throw new Error("Release metadata exceeds limit");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  const release: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!release || typeof release !== "object" || !("tag_name" in release) || typeof release.tag_name !== "string" || release.tag_name.length > 128 || !release.tag_name.trim() || /[\x00-\x1f]/.test(release.tag_name)) throw new Error("Invalid release metadata");
  const latest = release.tag_name;
  const a = parseVersion(version), b = parseVersion(latest);
  const firstDifference = a && b ? b.findIndex((n, i) => n !== a[i]) : -1;
  const updateAvailable = a && b ? firstDifference >= 0 && b[firstDifference]! > a[firstDifference]! : null;
  return { version, latest, updateAvailable, url: `https://github.com/${repository}/releases/latest` };
}
