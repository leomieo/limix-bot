import { expect, it, vi } from "vitest";
import { checkPluginRelease } from "./plugin-maintenance.ts";
const response = (tag_name: string) => new Response(JSON.stringify({tag_name, html_url:"https://evil.invalid/"}));
it("checks only fixed official metadata and compares semver", async () => {
  const fetchImpl = vi.fn(async () => response("v1.2.0"));
  expect(await checkPluginRelease("owner/repo","1.1.9",fetchImpl)).toEqual({version:"1.1.9",latest:"v1.2.0",updateAvailable:true,url:"https://github.com/owner/repo/releases/latest"});
  expect(fetchImpl).toHaveBeenCalledWith("https://api.github.com/repos/owner/repo/releases/latest",expect.objectContaining({redirect:"error"}));
  expect((await checkPluginRelease("owner/repo","2.0.0",fetchImpl)).updateAvailable).toBe(false);
  expect((await checkPluginRelease("owner/repo","rolling",fetchImpl)).updateAvailable).toBeNull();
  await expect(checkPluginRelease("owner/../bad","1.0.0",fetchImpl)).rejects.toThrow("Invalid repository");
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});
it("refuses malformed, oversized and failed metadata", async () => {
  await expect(checkPluginRelease("owner/repo","1.0.0",vi.fn(async()=>new Response("{}")))).rejects.toThrow("Invalid release metadata");
  await expect(checkPluginRelease("owner/repo","1.0.0",vi.fn(async()=>new Response("x".repeat(300_000))))).rejects.toThrow("exceeds limit");
  await expect(checkPluginRelease("owner/repo","1.0.0",vi.fn(async()=>new Response("",{status:404})))).rejects.toThrow("404");
});
it("checks GSAP against npm and Blender against highest stable source tag", async () => {
  const gsap = vi.fn(async () => new Response(JSON.stringify({name:"gsap",version:"3.15.1"})));
  expect(await checkPluginRelease("greensock/GSAP","3.15.1",gsap)).toEqual({version:"3.15.1",latest:"3.15.1",updateAvailable:false,url:"https://www.npmjs.com/package/gsap"});
  expect(gsap).toHaveBeenCalledExactlyOnceWith("https://registry.npmjs.org/gsap/latest",expect.objectContaining({redirect:"error"}));
  const blender = vi.fn(async () => new Response(JSON.stringify([{name:"v5.4.0-beta"},{name:"v5.2.6"},{name:"v5.3.1"},{name:"v5.3.0"}])));
  expect(await checkPluginRelease("blender/blender","5.2.5",blender)).toEqual({version:"5.2.5",latest:"v5.3.1",updateAvailable:true,url:"https://www.blender.org/download/"});
  expect(blender).toHaveBeenCalledExactlyOnceWith("https://api.github.com/repos/blender/blender/tags?per_page=30",expect.objectContaining({redirect:"error"}));
});
it("compares Three.js r tags with npm 0.x.0 versions", async () => {
  const fetchImpl = vi.fn(async () => response("r188"));
  expect((await checkPluginRelease("mrdoob/three.js","0.187.0",fetchImpl)).updateAvailable).toBe(true);
  expect((await checkPluginRelease("mrdoob/three.js","0.188.0",fetchImpl)).updateAvailable).toBe(false);
  expect((await checkPluginRelease("owner/other","0.188.0",fetchImpl)).updateAvailable).toBeNull();
});
it("falls back to comparable stable tags only for a 404, preserving rate limits and bad metadata", async () => {
  const fallback = vi.fn(async (url: string | URL | Request) => String(url).endsWith("/releases/latest")
    ? new Response("",{status:404}) : new Response(JSON.stringify([{name:"v1.3.0-rc.1"},{name:"v1.2.2"},{name:"v1.1.0"}])));
  expect(await checkPluginRelease("owner/repo","1.1.0",fallback)).toEqual({version:"1.1.0",latest:"v1.2.2",updateAvailable:true,url:"https://github.com/owner/repo/tags"});
  expect(fallback).toHaveBeenCalledTimes(2);
  const limited = vi.fn(async () => new Response("",{status:403,headers:{"x-ratelimit-remaining":"0"}}));
  await expect(checkPluginRelease("owner/repo","1.0.0",limited)).rejects.toThrow("rate limit");
  expect(limited).toHaveBeenCalledTimes(1);
  await expect(checkPluginRelease("blender/blender","5.2.5",vi.fn(async()=>new Response(JSON.stringify([{name:"v6.0.0-alpha"}]))))).rejects.toThrow("No comparable stable");
  await expect(checkPluginRelease("greensock/GSAP","3.15.1",vi.fn(async()=>new Response(JSON.stringify({name:"other",version:"99.0.0"}))))).rejects.toThrow("Invalid GSAP");
});
