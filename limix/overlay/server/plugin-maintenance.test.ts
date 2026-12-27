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
