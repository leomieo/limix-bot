import { describe, expect, it, vi } from "vitest";
import { createManagedUpdate, createManagedUpdateRoutes, MANAGED_UPDATE_PATH } from "./managed-update.ts";
import type { RouteContext } from "./routes/table.ts";

describe("owner-controlled Cloud update", () => {
  it("downloads without consent to replace and installs only the staged version", () => {
    const update = createManagedUpdate("0.3.183", () => 0);
    expect(update.requestCheck()).toBe(false);
    expect(update.hostIntent()).toMatchObject({mode:"idle"});
    expect(update.requestCheck()).toBe(true);
    const intent = update.hostIntent();
    expect(intent.mode).toBe("check");
    expect(update.hostReport({id:"other-home",phase:"ready",target:"0.3.184"})).toBe(false);
    expect(update.requestInstall("0.3.184")).toBe(false);
    expect(update.hostReport({id:intent.id,phase:"downloading",target:"0.3.184",notes:"Release notes"})).toBe(true);
    expect(update.view()).toMatchObject({phase:"downloading",latest:"0.3.184",notes:"Release notes"});
    expect(update.hostReport({id:intent.id,phase:"ready",target:"0.3.182"})).toBe(false);
    expect(update.hostReport({id:intent.id,phase:"ready",target:"0.3.184",notes:"Release notes"})).toBe(true);
    expect(update.hostIntent().mode).toBe("hold");
    expect(update.requestInstall("0.3.185")).toBe(false);
    expect(update.requestInstall("0.3.184")).toBe(true);
    expect(update.requestInstall("0.3.184")).toBe(true);
    expect(update.hostIntent()).toMatchObject({mode:"install",target:"0.3.184"});
    expect(update.mayPrepare("another", "0.3.184")).toBe(false);
    expect(update.mayPrepare(intent.id, "0.3.184")).toBe(true);
    update.markUpdating();
    expect(update.view().phase).toBe("updating");
    expect(update.mayPrepare(intent.id, "0.3.184")).toBe(false);
  });

  it("shows a background discovery without creating a download or install ticket", () => {
    let now = 10_000;
    const update = createManagedUpdate("0.3.184", () => now);
    const other = createManagedUpdate("0.3.184", () => now);
    expect(update.hostIntent()).toMatchObject({mode:"idle",scan:0});
    expect(update.hostReport({phase:"scan",checkedAt:now,target:"0.3.185",notes:"New release"})).toBe(true);
    expect(update.view()).toMatchObject({phase:"available",latest:"0.3.185",notes:"New release"});
    expect(other.view().phase).toBe("idle");
    expect(update.hostIntent()).toMatchObject({mode:"idle",scan:now});
    expect(update.requestInstall("0.3.185")).toBe(false);
    expect(update.requestCheck()).toBe(true);
    const check = update.hostIntent();
    expect(update.hostReport({phase:"ready",id:check.id,target:"0.3.185"})).toBe(true);
    now += 3 * 60 * 60_000;
    expect(update.hostReport({phase:"scan",checkedAt:now,target:"0.3.186"})).toBe(true);
    expect(update.view()).toMatchObject({phase:"ready",latest:"0.3.185"});
    expect(update.requestInstall("0.3.186")).toBe(false);
    now += 24 * 60 * 60_000;
    expect(update.hostIntent().mode).toBe("idle");
    expect(update.view()).toMatchObject({phase:"available",latest:"0.3.186"});
    expect(update.requestInstall("0.3.186")).toBe(false);
    expect(update.hostReport({phase:"scan",checkedAt:now-24*60*60_000-1,target:"0.3.187"})).toBe(false);
  });

  it("turns a stalled check into an actionable error and refuses a stale completion", () => {
    let now=0;
    const update=createManagedUpdate("0.3.188",()=>now);
    update.hostIntent();
    expect(update.requestCheck()).toBe(true);
    const stalled=update.hostIntent();
    now=120_000;
    expect(update.view()).toMatchObject({phase:"error",hostReady:true});
    expect(update.hostReport({id:stalled.id,phase:"ready",target:"0.3.191"})).toBe(false);
    expect(update.requestCheck()).toBe(true);
    expect(update.hostIntent()).toMatchObject({mode:"check"});
    expect(update.hostIntent().id).not.toBe(stalled.id);
  });

  it("bounds downloading separately and does not extend the deadline on duplicate status reports", () => {
    let now=0;
    const update=createManagedUpdate("0.3.188",()=>now);
    update.hostIntent();
    update.requestCheck();
    const {id}=update.hostIntent();
    now=60_000;
    expect(update.hostReport({id,phase:"downloading",target:"0.3.191"})).toBe(true);
    now=9*60_000;
    expect(update.hostReport({id,phase:"downloading",target:"0.3.191"})).toBe(true);
    now=11*60_000;
    expect(update.view()).toMatchObject({phase:"error",hostReady:true});
    expect(update.requestInstall("0.3.191")).toBe(false);
    expect(update.requestCheck()).toBe(true);
  });

  it("hosts without a recent heartbeat cannot take an install request", () => {
    let now=0;
    const update=createManagedUpdate("0.3.183",()=>now);
    update.hostIntent();
    update.requestCheck();
    const ticket=update.hostIntent();
    update.hostReport({id:ticket.id,phase:"ready",target:"0.3.185"});
    now=4*60_000;
    expect(update.requestInstall("0.3.185")).toBe(false);
    expect(update.view().hostReady).toBe(false);
  });

  it("only a signed-in admin can submit a request, not a client or loopback service", async () => {
    const update = createManagedUpdate("0.3.183", ()=>0);
    update.hostIntent();
    const route=createManagedUpdateRoutes(update);
    const call=async(auth: unknown, body: unknown, contentType="application/json")=>{
      const json=vi.fn();
      await route({ req:{headers:{"content-type":contentType}}, res:{setHeader:vi.fn()}, path:MANAGED_UPDATE_PATH, auth,
        method:"POST", json, readBody:async()=>body } as unknown as RouteContext);
      return json.mock.calls[0]?.[1];
    };
    expect(await call({kind:"session",scopes:["client"]},{action:"check"})).toBe(403);
    expect(await call({kind:"loopback",scopes:["admin"]},{action:"check"})).toBe(403);
    expect(await call({kind:"session",scopes:["admin"]},{action:"check"},"text/plain")).toBe(415);
    expect(await call({kind:"session",scopes:["admin"]},{action:"check"})).toBe(202);
  });
});
