import { createServer } from "node:http";
import { cp, mkdir, readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { launchVerificationServer } from "../control-omb.ts";
import { fixtureApi, mountPreview } from "./preview-fixture.ts";

const browserModule = process.env.OMB_VERIFY_PLAYWRIGHT;
const browserExecutable = process.env.OMB_VERIFY_BROWSER_CHROME;
const scultaPackage = process.env.SCULTA_TEST_PACKAGE;

it.skipIf(!browserModule || !browserExecutable || !scultaPackage)("creates a Sculta bot, previews and downloads GLB, and imports the downloaded mesh through the chat UI", async () => {
  const toolRequests: unknown[] = [];
  const modelRevisions: string[] = [];
  const provider = createServer(async (req, res) => {
    if (req.url === "/v1/models") {
      res.setHeader("content-type","application/json");
      res.end(JSON.stringify({data:[{id:"sculta-ui-fixture"}]}));
      return;
    }
    if (req.method !== "POST" || req.url !== "/v1/chat/completions") { res.writeHead(404).end(); return; }
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const { messages, tools } = JSON.parse(raw);
    const last = messages.at(-1);
    const write = (delta: object, reason: string) => {
      res.setHeader("content-type","text/event-stream");
      res.end("data: " + JSON.stringify({choices:[{index:0,delta,finish_reason:reason}]}) + "\n\ndata: [DONE]\n\n");
    };
    if (last?.role === "tool") {
      const payload = JSON.parse(last.content);
      const result = payload.ok ? JSON.parse(payload.result) : {};
      if (result.revision) modelRevisions.push(result.revision);
      write({content: result.markdown ? "Sculta results\n\n" + result.markdown : String(payload.result)}, "stop");
      return;
    }
    const editing = String(last.content).includes("Đổi chiều dài lên 48 mm");
    const action = editing ? "sculta_edit_model" : "sculta_create_model";
    const name = tools?.find((tool: {function: { name: string }}) => tool.function.name.endsWith(action))?.function.name;
    if (!name) { write({content:"Sculta fixture"}, "stop"); return; }
    const args = editing
      ? {revision:modelRevisions[0],script:"part = box(48,18,6)",unit:"mm"}
      : String(last.content).includes("reference.glb") || String(last.content).includes("Nhập mesh")
      ? {attachment:"reference.glb", unit:"mm"}
      : {script:"part = box(32,18,6)", unit:"mm"};
    toolRequests.push(args);
    write({tool_calls:[{ index:0, id:"ui-geometry", type:"function", function:{ name, arguments:JSON.stringify(args) } }]}, "tool_calls");
  });
  await new Promise<void>(resolve => provider.listen(0,"127.0.0.1",resolve));
  const fixture = await launchVerificationServer().catch(error => { provider.close(); throw error; });
  const address = provider.address();
  if (!address || typeof address === "string") throw Error("Fixture provider address unavailable");
  const { browser, preview } = await (async () => {
    const { chromium } = await import(browserModule!);
    const preview = await mountPreview(fixture, {entry:"/scripts/testing/threads-preview.tsx", route:"/__sculta.html", title:"Limix Bot 3D verification", logLevel:"error"});
    try {
      const browser = await chromium.launch({executablePath:browserExecutable, headless:true, args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
      return { browser, preview };
    } catch (error) {
      await preview.close();
      throw error;
    }
  })().catch(async error => {
    provider.closeAllConnections();
    provider.close();
    await fixture.close();
    throw error;
  });
  const evidence = join(dirname(fixture.info.logPath),"sculta-ui-" + fixture.info.pid);
  await mkdir(evidence,{recursive:true});
  const page = await browser.newPage({viewport:{width:1280,height:880},acceptDownloads:true});
  page.setDefaultTimeout(12000);
  const errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  try {
    await cp(scultaPackage!,join(fixture.info.dataDir,".limix-engines/sculta/0.4.6/node_modules/sculta-3d"),{recursive:true});
    const api = fixtureApi(fixture.info.url);
    const selection = {instanceId:"openaiCompat",model:"sculta-ui-fixture"};
    await api("PATCH","/api/config", {
      language:"en", openaiCompat:{key:"fixture-only",url:`http://127.0.0.1:${address.port}/v1`,model:selection.model},
      newBotDefaults:{profile:{modelSelection:selection},skills:[],memory:{},routines:[]},
    });
    await api("POST","/api/instances/openaiCompat/refresh-models",{});
    const { bots } = await api("GET","/api/bots");
    for (const bot of bots) await api("PATCH",`/api/bots/${bot.id}`,{welcomed:true});
    await page.route("**/api/limix/bots", (route: { fulfill(options: object): Promise<void> }) => route.fulfill({json:{bots:[]}}));
    await page.goto(preview.previewUrl,{waitUntil:"domcontentloaded", timeout:45000});
    await page.getByRole("button",{name:"New or share",exact:true}).click({timeout:30000});
    await page.getByRole("menuitem",{name:"Templates",exact:true}).click();
    const card = page.locator('[data-ready-bot="limix-3d-sculta"]');
    if (!await card.isVisible()) {
      const discover = page.getByRole("tab",{name:"Explore",exact:true});
      if (await discover.count()) await discover.first().click();
    }
    await card.getByRole("button",{name:/Use template/}).click();
    await page.getByText("Sculta 0.4.6 installed",{exact:true}).waitFor();
    await page.screenshot({path:join(evidence,"01-template.png")});
    await page.getByRole("button",{name:"Create bot",exact:true}).click();
    const composer = page.locator("textarea:visible").last();
    await composer.fill("Tạo một khối 32 × 18 × 6 mm và xuất GLB.");
    await composer.press("Enter");
    await page.getByRole("button",{name:"Allow once",exact:true}).last().click();
    const models = page.getByRole("button",{name:"View 3D model",exact:true});
    await models.first().click();
    const dialog = page.locator("dialog[open]");
    const canvas = dialog.locator('[data-glb-viewer="ready"] canvas');
    await canvas.waitFor({timeout:20000});
    await dialog.getByText(/Dimensions 32 × 6 × 18 mm/).waitFor();
    await dialog.getByText(/Materials/).waitFor();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw Error("The GLB canvas has no layout");
    const before = await canvas.screenshot();
    await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
    await page.mouse.down();
    await page.mouse.move(bounds.x+bounds.width/2+85,bounds.y+bounds.height/2+45,{steps:8});
    await page.mouse.up();
    const rotated = await canvas.screenshot();
    expect(rotated.equals(before)).toBe(false);
    await page.mouse.wheel(0,-160);
    await expect.poll(async () => (await canvas.screenshot()).equals(rotated)).toBe(false);
    await dialog.getByRole("button",{name:"Wireframe",exact:true}).click();
    expect(await dialog.getByRole("button",{name:"Wireframe",exact:true}).getAttribute("aria-pressed")).toBe("true");
    await dialog.getByRole("button",{name:"Grid",exact:true}).click();
    await dialog.getByRole("button",{name:"Reset view",exact:true}).click();
    await page.screenshot({path:join(evidence,"02-glb-viewer.png")});
    const saved = page.waitForEvent("download");
    await dialog.getByRole("button",{name:/model\.glb/i}).click();
    const file = await saved;
    const imported = join(evidence,"reference.glb");
    await file.saveAs(imported);
    expect((await readFile(imported)).toString("ascii",0,4)).toBe("glTF");
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await page.locator('input[type="file"]').last().setInputFiles(imported);
    await page.getByText("reference.glb",{exact:true}).last().waitFor();
    await composer.fill("Nhập mesh reference.glb, dùng mm.");
    await composer.press("Enter");
    await page.getByRole("button",{name:"Allow once",exact:true}).last().click();
    await expect.poll(async () => page.getByText("Sculta results",{exact:true}).count(),{timeout:20000}).toBe(2);
    expect(toolRequests).toContainEqual({attachment:"reference.glb",unit:"mm"});
    const resultBots = (await api("GET","/api/bots")).bots as Array<{id:string;name:string}>;
    const modelingBot = resultBots.find(bot=>bot.name === "Limix 3D Creator");
    const workspace = join(fixture.info.dataDir,"workspaces",modelingBot!.id,"sculta");
    const revisions = await readdir(workspace);
    expect(revisions).toHaveLength(2);
    const sources = await Promise.all(revisions.map(revision => readFile(join(workspace,revision,"input.glb")).catch(() => null)));
    expect(sources.find(source=>source !== null)).toEqual(await readFile(imported));
    await page.screenshot({path:join(evidence,"03-import-result.png")});
    await composer.fill("Đổi chiều dài lên 48 mm cho khối đầu tiên.");
    await composer.press("Enter");
    await page.getByRole("button",{name:"Allow once",exact:true}).last().click();
    await expect.poll(async () => page.getByText("Sculta results",{exact:true}).count(),{timeout:20000}).toBe(3);
    const reads: string[] = [];
    page.on("request", (request: { url(): string }) => {
      if (/\/messages\/.*\/file$/.test(request.url())) reads.push(request.url());
    });
    await models.first().click();
    await dialog.getByText(/Dimensions 32 × 6 × 18 mm/).waitFor();
    const versions = dialog.getByRole("combobox",{name:"Models in this conversation"});
    expect(await versions.locator("option").count()).toBe(3);
    expect(reads).toHaveLength(1);
    await versions.selectOption({index:2});
    await dialog.getByText(/Dimensions 48 × 6 × 18 mm/).waitFor();
    expect(reads).toHaveLength(2);
    expect(reads[1]).not.toBe(reads[0]);
    const editedDownload = page.waitForEvent("download");
    await dialog.getByRole("button",{name:/model\.glb/i}).click();
    const edited = join(evidence,"edited-48mm.glb");
    await (await editedDownload).saveAs(edited);
    const expectedEdit = join(workspace,modelRevisions[2]!,"model.glb");
    expect(await readFile(edited)).toEqual(await readFile(expectedEdit));
    const denied = await fetch(reads[0]!, {
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({path:expectedEdit}),
    });
    expect(denied.status).toBe(403);
    await versions.selectOption({index:0});
    await dialog.getByText(/Dimensions 32 × 6 × 18 mm/).waitFor();
    await versions.selectOption({index:2});
    await dialog.getByText(/Dimensions 48 × 6 × 18 mm/).waitFor();
    await page.screenshot({path:join(evidence,"04-model-versions.png")});
    expect(errors).toEqual([]);
    console.log("Sculta UI evidence:",evidence);
  } catch (error) {
    await page.screenshot({path:join(evidence,"failure.png")}).catch(() => {});
    console.log("Sculta UI failure:",evidence, (await page.locator("body").innerText().catch(() => "")).slice(-2200));
    throw error;
  } finally {
    await browser.close();
    await preview.close();
    await fixture.close();
    provider.closeAllConnections();
    provider.close();
  }
}, 150000);
