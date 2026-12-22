export const BACKUP_PROGRESS_VOLUME = "limix-managed-update-progress";

export async function backupWithProgress(source, archive, progress, ticket) {
  const { spawn } = await import("node:child_process");
  const { createWriteStream } = await import("node:fs");
  const { chmod, rename, rm, writeFile } = await import("node:fs/promises");
  const { Transform, Writable } = await import("node:stream");
  const { pipeline } = await import("node:stream/promises");
  const { createGzip } = await import("node:zlib");

  async function publish(phase, percent) {
    const temp = progress + ".tmp";
    try {
      await writeFile(temp, JSON.stringify({ ticket, phase, percent, at: Date.now() }), { mode: 0o644 });
      await chmod(temp, 0o644);
      await rename(temp, progress);
    } catch { /* Progress is advisory; the archive remains authoritative. */ }
  }
  async function tarTo(target) {
    const child = spawn("tar", ["-cf", "-", "-C", source, "."], { stdio: ["ignore", "pipe", "inherit"] });
    const exit = new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", code => code === 0 ? resolve() : reject(new Error("tar failed: " + code)));
    });
    try { await Promise.all([exit, target(child.stdout)]); }
    catch (error) { child.kill(); throw error; }
  }

  let total = 0, done = 0, shown = -1, last = 0;
  const partial = archive + ".partial";
  try {
    await publish("preparing", null);
    await tarTo(stream => pipeline(stream, new Writable({
      write(chunk, _encoding, next) { total += chunk.length; next(); },
    })));
    if (!Number.isSafeInteger(total) || total <= 0) throw new Error("Invalid backup size");
    await publish("backing-up", 0);
    const counter = new Transform({ transform(chunk, _encoding, next) {
      done += chunk.length;
      const percent = Math.min(99, Math.floor(100 * done / total));
      if (percent > shown && Date.now() - last >= 500) {
        shown = percent; last = Date.now();
        void publish("backing-up", percent).then(() => next(null, chunk), next);
      } else next(null, chunk);
    } });
    await tarTo(stream => pipeline(stream, counter, createGzip(), createWriteStream(partial, { mode: 0o600 })));
    if (done !== total) throw new Error("Backup source size changed");
    await rename(partial, archive);
    await publish("complete", 100);
  } catch (error) {
    await rm(partial, { force: true }).catch(() => {});
    await publish("error", null);
    throw error;
  }
}
