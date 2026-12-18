import { expect, it, vi } from "vitest";
import { AppConnections } from "./mcp-app-connections.ts";

it("lets one caller stop waiting for shared tools without cancelling another", async () => {
  let finish!: (result: unknown) => void;
  const pending = new Promise<unknown>((resolve) => { finish = resolve; });
  const request = vi.fn(() => pending);
  const open = vi.fn(async () => ({ request, close: async () => {}, closed: false, extensions: undefined, serverInfo: undefined }));
  const apps = new AppConnections({ open });
  const server = { command: "fixture", args: [], env: {} };
  try {
    await expect(apps.tools("test", server, AbortSignal.abort())).rejects.toThrow("aborted");
    expect(open).not.toHaveBeenCalled();
    const first = apps.tools("test", server, new AbortController().signal);
    const stop = new AbortController();
    const second = apps.tools("test", server, stop.signal);
    stop.abort();
    await expect(second).rejects.toThrow("aborted");
    finish({ tools: [{ name: "list" }] });
    await expect(first).resolves.toEqual([{ name: "list" }]);
    expect(request).toHaveBeenCalledOnce();
    await expect(apps.tools("test", server, AbortSignal.abort())).rejects.toThrow("aborted");
  } finally {
    apps.closeAll();
  }
});
