/** Hold the screen only for an active visible call. Does not bypass OS lock. */
export function keepCallScreenAwake(
  onChange: (held: boolean) => void,
  doc: Document = document,
  nav: Navigator = navigator,
): () => void {
  let closed = false;
  let pending = false;
  let lock: WakeLockSentinel | undefined;
  const release = () => {
    const previous = lock;
    lock = undefined;
    onChange(false);
    if (previous && !previous.released) void previous.release().catch(() => {});
  };
  const acquire = async () => {
    if (closed || pending || doc.visibilityState !== "visible" || !nav.wakeLock || (lock && !lock.released)) return;
    pending = true;
    try {
      const next = await nav.wakeLock.request("screen");
      if (closed || doc.visibilityState !== "visible") { await next.release().catch(() => {}); return; }
      lock = next;
      onChange(!next.released);
      next.addEventListener("release", () => {
        if (lock !== next) return;
        lock = undefined;
        if (!closed) onChange(false);
      }, { once: true });
    } catch {
      if (!closed) onChange(false);
    } finally { pending = false; }
  };
  const visibility = () => { if (doc.visibilityState === "visible") void acquire(); else release(); };
  doc.addEventListener("visibilitychange", visibility);
  void acquire();
  return () => {
    if (closed) return;
    closed = true;
    doc.removeEventListener("visibilitychange", visibility);
    const previous = lock;
    lock = undefined;
    if (previous && !previous.released) void previous.release().catch(() => {});
  };
}
