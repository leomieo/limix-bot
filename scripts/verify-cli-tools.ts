import assert from "node:assert/strict";
import { launchVerificationServer } from "./control-omb.ts";
import { mountPreview, fixtureApi } from "./testing/preview-fixture.ts";
import { officeContract } from "../shared/cli-contract.ts";
const {chromium} = await import(process.env.OMB_VERIFY_PLAYWRIGHT || "playwright");
if (!process.env.LIMIX_CLI_DOCKER) throw Error("Set LIMIX_CLI_DOCKER to the local Docker CLI executable.");
const fixture = await launchVerificationServer({},undefined,undefined,undefined,undefined,undefined,[],undefined,undefined,undefined,process.env.LIMIX_CLI_DOCKER);
try {
  await fixtureApi(fixture.info.url,{headers:{origin:fixture.info.url}})("POST","/api/limix/plugins",{action:"build-cli",contract:officeContract});
  const preview = await mountPreview(fixture,{entry:"/scripts/testing/cli-tools-preview.tsx",route:"/__cli-tools.html",title:"Limix Bot CLI fixture",proxyHeaders:{origin:fixture.info.url}});
  try {
    const browser = await chromium.launch({headless:true,executablePath:process.env.OMB_VERIFY_BROWSER_CHROME || undefined});
    try {
      const page = await browser.newPage({viewport:{width:1100,height:900}});
      page.on("pageerror",(cause:Error)=>console.error(cause.message));
      await page.goto(preview.previewUrl);
      await page.getByRole("button",{name:/Nhập plugin từ file|Import plugin from file/}).waitFor();
      assert.equal(await page.getByRole("button",{name:/Plugin Studio|CLI-Anything|Thêm plugin|Add plugin/}).count(),0);
      await page.getByRole("button",{name:/Kiểm duyệt|Review/}).click();
      await page.getByRole("button",{name:/Duyệt phiên bản này|Approve this version/}).click();
      await page.getByText(/Đã duyệt plugin|Plugin approved/).waitFor({timeout:60000});
      const state = await fixtureApi(fixture.info.url)("GET","/api/limix/plugins");
      assert.equal(state.installed.length,1);
      assert.equal(state.installed[0].id,"cli.libreoffice-writer");
      assert.deepEqual(state.installed[0].bots,{});
      console.log(JSON.stringify({reviewed:state.installed[0].id,quality:state.installed[0].cliQuality}));
    } finally {await browser.close();}
  } finally {await preview.close();}
} finally {await fixture.close();}
