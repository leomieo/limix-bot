import { strict as assert } from "node:assert";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeTempDir } from "../server/testing/cleanup.ts";
import { renderCreative } from "../server/creative-artifacts.ts";
import { fetchTeamCatalog } from "../server/team-library.ts";
import { CREATIVE_BOTS, CREATIVE_GROUP } from "../shared/creative-templates.ts";
import { launchVerificationServer } from "./control-omb.ts";
import { openHeadlessChrome } from "./testing/headless-chrome.ts";
import { fixtureApi, mountPreview } from "./testing/preview-fixture.ts";

async function verify() {
  const fixture = await launchVerificationServer({ FAKE_CLAUDE_VERSION: "2.1.284" });
  const path = mkdtempSync(join(tmpdir(), "limix-creative-chrome-"));
  let page: Awaited<ReturnType<typeof openHeadlessChrome>> | undefined;
  let preview: Awaited<ReturnType<typeof mountPreview>> | undefined;
  try {
    const api = fixtureApi(fixture.info.url, { headers: { origin: fixture.info.url } });
    await api("PATCH", "/api/config", { language: "vi" });
    await api("POST", "/api/bots", { name: "Bot kiểm chứng" });
    const offlineCatalog = (res: import("node:http").ServerResponse) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ bots: [], teams: [] }));
    };
    const landing = await renderCreative({ operation: "website", title: "Nhà sách Sài Gòn",
      caption: "Tìm sách hay cho tháng này", items: ["Bộ sưu tập", "Liên hệ"], language: "vi" }, new AbortController().signal);
    const teams = await fetchTeamCatalog(async () => new Response(null, { status: 503 }));
    preview = await mountPreview(fixture, {
      entry: "/scripts/testing/threads-preview.tsx", route: "/__creative.html", title: "Limix Creative Stack isolated verification", logLevel: "warn",
      extraRoutes: [
        { path: "/api/limix/bots", method: "GET", handler: (_req, res) => offlineCatalog(res) },
        { path: "/api/team-library/catalog", method: "GET", handler: (_req, res) => {
          res.setHeader("content-type", "application/json"); res.end(JSON.stringify(teams));
        } },
        { path: "/landing", method: "GET", handler: (_req, res) => { res.setHeader("content-type", "text/html; charset=utf-8"); res.end(landing.data); } },
      ],
    });
    page = await openHeadlessChrome(path);
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "try { localStorage.setItem('omb-language', 'vi'); } catch {}",
    });
    await page.send("Page.navigate", { url: preview.previewUrl });
    const visibleButton = (label: string, selector = "button") =>
      `[...document.querySelectorAll(${JSON.stringify(selector)})].find(el => el.getClientRects().length && (el.getAttribute('aria-label') === ${JSON.stringify(label)} || el.textContent.trim() === ${JSON.stringify(label)}))`;
    const click = async (expression: string) => { await page!.until(expression, 20_000); await page!.evaluate(`${expression}.click()`); };
    await click(visibleButton("Tạo mới hoặc chia sẻ"));
    await click(visibleButton("Bản mẫu", '[role="menuitem"]'));
    const group = `document.getElementById(${JSON.stringify(CREATIVE_GROUP.id)})`;
    await page.until(group, 20_000);
    assert.deepEqual(await page.evaluate(`[...${group}.querySelectorAll('[data-ready-bot]')].map(node => node.dataset.readyBot)`), CREATIVE_BOTS.map(bot => bot.id));
    assert.equal(await page.evaluate(`${group}.querySelector('h4').textContent`), CREATIVE_GROUP.vi);
    await click(visibleButton(CREATIVE_GROUP.vi));
    assert.equal(await page.evaluate("document.querySelectorAll('[data-ready-bot]').length"), 7);
    if (process.env.LIMIX_CREATIVE_SCREENSHOT) writeFileSync(process.env.LIMIX_CREATIVE_SCREENSHOT, await page.capture());
    await click(`document.querySelector('[data-ready-bot-details="limix-video-creator"]')`);
    await page.until("document.body.textContent.includes('Chưa cài đặt trên máy chủ')", 10_000);
    await click(visibleButton("Đóng", "[data-details-close]"));
    await page.until("!document.querySelector('[data-details-close]')", 10_000);
    await click(`document.querySelector('[data-ready-bot="limix-web-builder"] button[aria-label^="Dùng mẫu Limix Web Builder"]')`);
    await page.until(visibleButton("Tạo bot"), 20_000).catch(async error => {
      console.error(await page!.evaluate("[...document.querySelectorAll('[role=dialog]')].map(el => ({ name: el.getAttribute('aria-label'), text: el.textContent.slice(-600) }))"));
      throw error;
    });
    await page.until("[...document.querySelectorAll('input')].some(input => input.value === 'Limix Web Builder')", 15_000);
    await click(visibleButton("Tạo bot"));
    await page.until(`(async () => (await (await fetch('/api/bots?messages=0')).json()).bots.some(bot => bot.name === 'Limix Web Builder'))()`, 15_000);
    await page.until("!document.querySelector('[role=dialog]') && document.querySelector('main')?.textContent?.includes('Limix Web Builder')", 15_000);
    console.log(JSON.stringify({ logPath: fixture.info.logPath, gallery: 7, created: "Limix Web Builder" }));

    await click(visibleButton("Tạo mới hoặc chia sẻ"));
    await click(visibleButton("Bản mẫu", '[role="menuitem"]'));
    await click(visibleButton("Bản mẫu Nhóm", '[role="tab"]'));
    const team = `document.querySelector('[data-team-template="${CREATIVE_GROUP.id}"]')`;
    await page.until(team, 20_000).catch(async error => {
      console.error(await page!.evaluate("document.body.innerText.slice(-1600)"));
      throw error;
    });
    assert.equal(await page.evaluate(`${team}.querySelector('h3')?.textContent`), CREATIVE_GROUP.vi);
    if (process.env.LIMIX_CREATIVE_TEAM_SCREENSHOT) writeFileSync(process.env.LIMIX_CREATIVE_TEAM_SCREENSHOT, await page.capture());
    await click(`${team}.querySelector('button:last-child')`);
    await click(visibleButton("Thêm nhóm"));
    await page.until(`(async () => {
      const result = await (await fetch('/api/bots?messages=0')).json();
      return result.groups.some(one => one.name === ${JSON.stringify(CREATIVE_GROUP.vi)} && one.memberIds.length === 7);
    })()`, 20_000);
    await page.until(`document.querySelector('main')?.textContent?.includes(${JSON.stringify(CREATIVE_GROUP.vi)})`, 15_000);
    console.log(JSON.stringify({ team: CREATIVE_GROUP.vi, members: 7 }));

    for (const width of [320, 1280]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await page.send("Page.navigate", { url: new URL("/landing", preview.previewUrl).href });
      await page.until("document.querySelector('h1')?.textContent === 'Nhà sách Sài Gòn'", 10_000);
      assert.equal(await page.evaluate("document.documentElement.scrollWidth"), width);
      assert.equal(await page.evaluate("document.querySelectorAll('h1').length"), 1);
      await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      assert.equal(await page.evaluate("document.activeElement?.getAttribute('href')"), "#item-1");
    }
    console.log(JSON.stringify({ widths: [320, 1280], keyboardFocus: "#item-1" }));
  } finally {
    page?.close();
    await preview?.close();
    await fixture.close();
    await removeTempDir(path);
  }
}

await verify();
