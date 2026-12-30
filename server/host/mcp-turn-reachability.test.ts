import { describe, expect, it, vi } from "vitest";
import { createMcpTurnReachability } from "./mcp-turn-reachability.ts";
import type { RemoteMcpSpec } from "../contracts.ts";
import { directMcpConnection } from "./mcp-direct.ts";
const url = (port: number): RemoteMcpSpec => ({ type: "http", url: `http://127.0.0.1:${port}/mcp`, headers: { authorization: "fixture-secret" } });
describe("turn URL reachability", () => {
  it("excludes only failed eligible servers, tries briefly and recovers without changing configuration", async () => {
    let up = false;
    const probe = vi.fn(async (address: string, _patient: boolean) => address === url(2).url || up);
    const tell = vi.fn();
    const reach = createMcpTurnReachability({ probe, tell });
    const mounted = { offline: url(1), healthy: url(2), denied: url(3), command: { command: "test", args: [], env: {} } };
    const eligible = (name: string) => name !== "denied";
    const first = await reach("b1", mounted, eligible);
    expect(Object.keys(first.servers)).toEqual(["healthy", "denied", "command"]);
    expect(first.off.map(x => x.name)).toEqual(["offline"]);
    expect(probe.mock.calls.map(x => x[0])).toEqual([url(1).url, url(2).url]);
    expect(tell).toHaveBeenCalledTimes(1);
    probe.mockClear();
    await reach("b1", mounted, eligible);
    expect(probe.mock.calls[0][1]).toBe(false);
    expect(tell).toHaveBeenCalledTimes(1);
    up = true;
    expect((await reach("b1", mounted, eligible)).servers).toEqual(mounted);
    expect(mounted.offline).toEqual(url(1));
  });
  it("does not omit a server when the probe cannot run or when not eligible", async () => {
    const probe = vi.fn(async () => { throw new Error("helper unavailable"); });
    const reach = createMcpTurnReachability({ probe, tell: vi.fn() });
    const servers = { x: url(1) };
    expect(await reach("b", servers, () => false)).toEqual({ servers, off: [] });
    expect(probe).not.toHaveBeenCalled();
    expect(await reach("b", servers, () => true)).toEqual({ servers, off: [] });
  });
  it("does not carry downtime to another bot or moved address", async () => {
    const probe = vi.fn(async (_address: string, _patient: boolean) => false);
    const tell = vi.fn();
    const reach = createMcpTurnReachability({ probe, tell });
    const servers = { x: url(1) };
    await reach("a", servers, () => true);
    await reach("b", servers, () => true);
    await reach("a", { x: url(2) }, () => true);
    expect(probe.mock.calls.map(call => call[1])).toEqual([true, true, true]);
    expect(tell).toHaveBeenCalledTimes(3);
  });
  it("never judges a possibly proxied connection", () => {
    expect(directMcpConnection({})).toBe(true);
    for (const name of ["HTTP_PROXY", "https_proxy", "ALL_PROXY", "NODE_USE_ENV_PROXY"]) {
      expect(directMcpConnection({ [name]: "1" })).toBe(false);
    }
  });
});
