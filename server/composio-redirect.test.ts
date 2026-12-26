import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import { forgetProjectAuthConfigs, projectAuthConfigs } from "./composio-project.ts";

const servers: Server[] = [];
async function listen(server: Server) {
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
afterEach(async () => {
  vi.unstubAllEnvs();
  forgetProjectAuthConfigs();
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => {
    server.closeAllConnections();
    server.close(() => resolve());
  })));
});
it.each([302, 307, 308])("refuses a %i redirect on a project-key request", async status => {
  let reached = false;
  const target = await listen(createServer((_req, res) => { reached = true; res.end("{}"); }));
  let requested = false;
  const source = await listen(createServer((req, res) => {
    requested = req.headers["x-api-key"] === "ak_test_only";
    res.writeHead(status, { location: target + "/unexpected" }); res.end();
  }));
  vi.stubEnv("OMB_COMPOSIO_API", source + "/api/v3.1");
  const result = await projectAuthConfigs("ak_test_only", { fresh: true });
  expect(requested).toBe(true);
  expect(reached).toBe(false);
  expect(result.readError).toBeTruthy();
});
