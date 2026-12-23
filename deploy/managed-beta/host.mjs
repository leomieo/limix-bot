import { availableParallelism, totalmem } from "node:os";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { updateStore, scanUpdate, updateHome, recoverHome, latestManagedRelease, pullManagedImage } from "./updater.mjs";
import { createManualUpdateStager, serviceManualUpdate } from "./manual-update.mjs";
import { BACKUP_PROGRESS_VOLUME } from "./backup-progress.mjs";
import { dockerInvocation } from "./docker-backend.mjs";
import { execFile } from "node:child_process";
import { createHmac } from "node:crypto";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const run = promisify(execFile);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const composeFile = fileURLToPath(new URL("./compose.yaml", import.meta.url));
const prefix = "limix-home-";

export function homeComposeArgs(id, args, storageDir = process.env.LIMIX_WORKING_STORAGE_DIR) {
  const files = ["-f", composeFile];
  if (storageDir) {
    if (!isAbsolute(storageDir) || !uuid.test(id)) throw new Error("Invalid working storage configuration");
    const override = join(storageDir, id + ".yaml");
    if (existsSync(override)) files.push("-f", override);
  }
  return ["compose", ...files, "-p", prefix + id, ...args];
}
export const EDGE_NETWORK = "limix-managed-edge";
export const TUNNEL_CONTAINER = "limix-managed-tunnel";
export const TUNNEL_IMAGE = "cloudflare/cloudflared:2026.9.3";

async function docker(args, extraEnv = {}, timeout = args[0] === "pull" || args[0] === "run" ? 1800000 : 90000) {
  const env = { ...process.env, ...extraEnv };
  delete env.LIMIX_BETA_HOST_TOKEN;
  const invocation = dockerInvocation(args, env);
  const result = await run(invocation.file, invocation.args, { env: invocation.env, windowsHide: true, timeout });
  return result.stdout.trim();
}

/** The home's OMB_CLOUD_BOOTSTRAP_SECRET, the key the Limix Cloud Admin signs its pairing requests with. The Worker
 * derives the same from the shared host token (cloudflare/control-plane/src/limix-cloud-admin.ts homeBootstrapSecret). */
export function homeBootstrapSecret(hostToken, workspaceId) {
  return createHmac("sha256", hostToken).update("limix-cloud-bootstrap-v1:" + workspaceId).digest("base64url");
}

export function desktopToken(hostToken, workspaceId) {
  return "box_omb_" + createHmac("sha256", hostToken).update("limix-desktop-v1:" + workspaceId).digest("base64url");
}


function originFor(id, origins) {
  const origin = origins?.[id];
  if (typeof origin !== "string" || !new RegExp(`^https://lc-${id.replace(/-/g, "")}\\.[a-z0-9.-]+$`).test(origin)) return null;
  return origin;
}

export async function reconcile(homes, capacity, report, command = docker, { origins = {}, accountOrigins = {}, hostToken = "", power = {}, resources = {}, images = {}, gateway = "1" } = {}) {
  if (!Array.isArray(homes) || !homes.every(id => typeof id === "string" && uuid.test(id)) ||
      new Set(homes).size !== homes.length || !Number.isSafeInteger(capacity) || capacity < 1) {
    throw new Error("Invalid host assignments or capacity");
  }
  for (const limit of Object.values(resources)) {
    if (!limit || !Number.isInteger(limit.cpus) || limit.cpus < 1 || limit.cpus > 16 || !Number.isInteger(limit.memoryGb) || limit.memoryGb < 2 || limit.memoryGb > 32) throw new Error("Invalid resource override");
  }
  const running = await command(["ps", "--filter", "label=com.limix.managed-home=beta-xeon",
    "--format", '{{.Label "com.docker.compose.project"}}']);
  const resident = new Set(running.split(/\r?\n/));
  const eligible = homes.filter(id => power[id] !== "asleep" || gateway !== "0");
  const active = new Set(eligible.filter(id => resident.has(prefix + id)));

  const listed = await command(["ps", "-a", "--filter", "label=com.limix.managed-home=beta-xeon",
    "--format", '{{.Label "com.docker.compose.project"}}']);
  const compose = (id, args, env = {}) => command(homeComposeArgs(id, args), env);
  const refusedSleep = new Set();
  for (const project of new Set(listed.split(/\r?\n/))) {
    const id = project.slice(prefix.length);
    if (project.startsWith(prefix) && uuid.test(id) && (!homes.includes(id) || (power[id] === "asleep" && gateway === "0"))) {
      if (power[id] === "asleep" && gateway === "0") {
        const container = await compose(id, ["ps", "-q", "home"]);
        if (container) {
          const prepared = await command(["exec", "-e", "LIMIX_PROBE_SECRET", "-e", "LIMIX_PROBE_HOST", container, "node", "/opt/limix-power-probe.mjs"],
            { LIMIX_PROBE_SECRET: homeBootstrapSecret(hostToken, id), LIMIX_PROBE_HOST: new URL(originFor(id, origins)).host }).catch(() => "unknown");
          if (prepared !== "prepared") { refusedSleep.add(id); continue; }
        }
      }
      await compose(id, ["stop"]);
    }
  }
  for (const id of eligible) {
    if (active.size + refusedSleep.size >= capacity) break;
    active.add(id);
  }
  for (const id of homes) {
    let state = "waiting_capacity";
    if (power[id] === "asleep" && gateway === "0") state = "asleep";
    if (active.has(id)) {
      // A Cloud home cannot start without its own address: it waits, as setting up, for the Worker to route it.
      const origin = originFor(id, origins);
      if (!origin || !hostToken) state = "starting";
      else try {
        const env = { ...(images[id] ? { LIMIX_HOME_IMAGE: images[id] } : {}), LIMIX_HOME_ID: id, LIMIX_HOME_ORIGIN: origin, ...(accountOrigins[id] ? { LIMIX_HOME_ACCOUNT_ORIGIN: accountOrigins[id] } : {}), LIMIX_DESKTOP_TOKEN: desktopToken(hostToken, id), LIMIX_HOME_SECRET: homeBootstrapSecret(hostToken, id), LIMIX_HOME_GATEWAY: gateway, ...(resources[id] ? { LIMIX_HOME_CPUS: String(resources[id].cpus), LIMIX_HOME_MEMORY_GB: String(resources[id].memoryGb) } : {}) };
        // --remove-orphans: a home from the earlier beta still has its separate edge container.
        await compose(id, ["up", "-d", "--no-build", "--remove-orphans", "home", "desktop"], env);
        const container = await compose(id, ["ps", "-q", "home"], env);
        const health = container && await command(["inspect", "--format", "{{.State.Health.Status}}", container]);
        state = health === "healthy" ? "running" : health === "starting" ? "starting" : "failed";
      } catch { state = "failed"; }
    }
    await report(id, refusedSleep.has(id) ? "running" : state);
  }
}

/** The shared edge network and the host's own Cloudflare Tunnel connector; the token reaches Docker only by environment. */
export async function ensureTunnel(token, command = docker) {
  if (typeof token !== "string" || !/^[\x21-\x7e]{20,4096}$/.test(token)) throw new Error("Invalid tunnel token");
  const networks = await command(["network", "ls", "--filter", "name=^" + EDGE_NETWORK + "$", "--format", "{{.Name}}"]);
  if (!networks.split(/\r?\n/).includes(EDGE_NETWORK)) await command(["network", "create", EDGE_NETWORK]);
  const running = await command(["ps", "-a", "--filter", "name=^" + TUNNEL_CONTAINER + "$", "--format", "{{.State}}"]);
  if (running === "running") return "running";
  if (running) {
    await command(["start", TUNNEL_CONTAINER]);
    return "started";
  }
  await command(["run", "-d", "--name", TUNNEL_CONTAINER, "--restart", "unless-stopped", "--network", EDGE_NETWORK,
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true", "--memory", "128m", "--pids-limit", "64",
    "-e", "TUNNEL_TOKEN", TUNNEL_IMAGE, "tunnel", "--no-autoupdate", "run"], { TUNNEL_TOKEN: token });
  return "created";
}

if (import.meta.main) {
  console.log("Limix Cloud host starting; Node", process.version);
  const token = process.env.LIMIX_BETA_HOST_TOKEN;
  const capacity = Number(process.env.LIMIX_BETA_CAPACITY ?? 1);
  if (!token || token.length < 43 || !process.env.LIMIX_HOME_IMAGE) throw new Error("Set host token and runtime image");
  const base = "https://accounts.limixmedia.com/v1/managed-cloud/host/";
  const call = async (path, report) => {
    const response = await fetch(base + path, { method: report ? "POST" : "GET", redirect: "error",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: report && JSON.stringify(report), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("Control plane HTTP " + response.status);
    return response.json();
  };
  const wakeName = "limix-managed-wake";
  console.log("Connecting Cloud control plane and tunnel");
  await ensureTunnel((await call("tunnel")).token);
  console.log("Cloud tunnel ready; preparing wake proxy");
  const wakeRunning = await docker(["ps", "-a", "--filter", "name=^"+wakeName+"$", "--format", "{{.State}}"]);
  const progressImage = await docker(["image", "inspect", "--format",
    '{{index .Config.Labels "com.limix.backup-progress"}}', process.env.LIMIX_HOME_IMAGE]).catch(() => "") === "1";
  const proxyHasProgress = Boolean(wakeRunning && await docker(["inspect","--format",
    '{{range .Mounts}}{{println .Name}}{{end}}',wakeName]).then(s=>s.split(/\r?\n/).includes(BACKUP_PROGRESS_VOLUME)).catch(()=>false));
  const startWake = (withProgress) => docker(["run", "-d", "--name", wakeName, "--restart", "unless-stopped", "--network", EDGE_NETWORK,
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true", "--read-only", "--user", "1000:1000", "--memory", "128m", "--pids-limit", "64",
    ...(withProgress ? ["--mount", "type=volume,source="+BACKUP_PROGRESS_VOLUME+",target=/var/lib/limix-update-progress,readonly"] : []),
    "--no-healthcheck", "-e", "LIMIX_WAKE_HOST_TOKEN", "-e", "LIMIX_WAKE_SUFFIX", "--entrypoint", "node", process.env.LIMIX_HOME_IMAGE, "/opt/limix-wake-proxy.mjs"],
    { LIMIX_WAKE_HOST_TOKEN: createHmac("sha256", token).update("limix-wake-proxy-v1").digest("base64url"), LIMIX_WAKE_SUFFIX: process.env.LIMIX_WAKE_SUFFIX || "limixmedia.com" });
  let progressEnabled = proxyHasProgress;
  if (!wakeRunning) {
    await startWake(progressImage);
    progressEnabled = progressImage;
  } else if (progressImage && !proxyHasProgress) {
    const previous = wakeName + "-prior";
    await docker(["rename", wakeName, previous]);
    try {
      if (wakeRunning === "running") await docker(["stop", previous]);
      await startWake(true);
      await delay(1000);
      if (await docker(["inspect","--format","{{.State.Running}}",wakeName]) !== "true")
        throw new Error("New wake proxy did not start");
      progressEnabled = true;
    } catch {
      await docker(["rm", "-f", wakeName]).catch(() => {});
      await docker(["rename", previous, wakeName]);
      await docker(["start", wakeName]);
      console.warn("Backup progress unavailable; previous wake proxy restored.");
    }
    if (progressEnabled) await docker(["rm", previous]).catch(() => {});
  } else if (wakeRunning !== "running") await docker(["start", wakeName]);
  const updates = updateStore();
  const stageManualUpdate = createManualUpdateStager();
  let tunnelReady = true;
  for (;;) {
    try {
      if (!tunnelReady) {
        console.log("Tunnel connector:", await ensureTunnel((await call("tunnel")).token));
        tunnelReady = true;
      }
      const { homes, origins, accountOrigins, routing, power, resources } = await call("assignments?"+new URLSearchParams({ cpus:String(availableParallelism()), memoryGb:String(totalmem()/1024**3), capacity:String(capacity), accountHostnames: process.env.LIMIX_ACCOUNT_HOSTNAMES ?? "1" }));
      console.log("Cloud assignments:", homes.length, "routing:", routing);
      if (routing !== "ready") console.warn("Public addresses are still being set up; retrying next round.");
      if (!Array.isArray(homes) || !homes.every(id => typeof id === "string" && uuid.test(id))) throw new Error("Invalid update assignments");
      for (const limit of Object.values(resources ?? {})) {
        if (!limit || !Number.isInteger(limit.cpus) || limit.cpus < 1 || limit.cpus > 16 || !Number.isInteger(limit.memoryGb) || limit.memoryGb < 2 || limit.memoryGb > 32) throw new Error("Invalid resource override");
      }
      const updateCompose = (id, args, image) => {
        if (!uuid.test(id) || !originFor(id, origins)) throw new Error("Invalid update home");
        const limit = resources?.[id];
        return docker(homeComposeArgs(id, args), {
          LIMIX_HOME_IMAGE: image || updates.state.homes[id]?.image || process.env.LIMIX_HOME_IMAGE,
          LIMIX_HOME_ID: id, LIMIX_HOME_ORIGIN: originFor(id, origins), ...(accountOrigins?.[id] ? { LIMIX_HOME_ACCOUNT_ORIGIN: accountOrigins[id] } : {}), LIMIX_DESKTOP_TOKEN: desktopToken(token, id), LIMIX_HOME_SECRET: homeBootstrapSecret(token, id),
          LIMIX_HOME_GATEWAY: process.env.LIMIX_HOME_GATEWAY ?? "1",
          ...(limit ? { LIMIX_HOME_CPUS: String(limit.cpus), LIMIX_HOME_MEMORY_GB: String(limit.memoryGb) } : {}),
        });
      };
      for (const id of homes) await recoverHome({id,command:docker,compose:updateCompose,store:updates});
      await scanUpdate({store:updates}).catch(() => console.warn("Cloud update scan failed; retrying in five minutes."));
      const probeScript = readFileSync(new URL("./power-probe.mjs", import.meta.url), "utf8");
      const probe = (id, container, action, payload) => docker(
        ["exec","-e","LIMIX_PROBE_SECRET","-e","LIMIX_PROBE_HOST","-e","LIMIX_UPDATE_PROBE",container,"node","--input-type=module","-e",probeScript,"--",action],
        {LIMIX_PROBE_SECRET:homeBootstrapSecret(token,id), LIMIX_PROBE_HOST:new URL(originFor(id,origins)).host, LIMIX_UPDATE_PROBE:JSON.stringify(payload ?? {})}
      ).catch(()=>"unknown");
      let release;
      for (const id of homes) {
        if (power?.[id] === "asleep" || !originFor(id,origins)) continue;
        const entry=updates.state.homes[id];
        const container=await updateCompose(id,['ps','-q','home'],entry?.image).catch(()=>'');
        if(!container)continue;
        let intent;
        try { intent=JSON.parse(await probe(id,container,'--update-intent')); } catch { continue; }
        const report = async (payload) => {
          const up=await updateCompose(id,['ps','-q','home'],updates.state.homes[id]?.image).catch(()=>'');
          return Boolean(up && await probe(id,up,'--update-status',payload)==='reported');
        };
        const apply = (candidate, payload) => updateHome({
          id, target:candidate.target ?? candidate.image, tag:candidate.tag, command:docker, compose:updateCompose, store:updates,
          progressTicket: progressEnabled ? candidate.requestId : undefined,
          prepare: async (homeId,c) => await probe(homeId,c,'--prepare-update',payload)==='prepared'
        });
        try {
          const options={id,intent,store:updates,latest:()=>release??=latestManagedRelease(),
            pull:(tag)=>pullManagedImage((args)=>docker(args,{},480_000),tag), report,
            apply:(candidate)=>apply(candidate,{manualUpdateId:candidate.requestId,version:candidate.tag.slice(1)})};
          if(intent.mode==='check' && !process.argv.includes("--once")) {
            void stageManualUpdate(options).catch(() => console.warn("Cloud update staging failed:",id));
          } else if(intent.mode!=='legacy') await serviceManualUpdate(options);
          const discovery=updates.state.discovery;
          if (intent.mode==='idle' && Number.isSafeInteger(intent.scan) && discovery && intent.scan<discovery.checkedAt) {
            await report({phase:'scan',target:discovery.tag.slice(1),notes:discovery.notes,checkedAt:discovery.checkedAt});
          }
        } catch {
          console.warn("Cloud home update failed:",id);
          if(updates.state.homes[id]?.pending)throw new Error("Cloud update recovery requires attention");
        }
      }
      const images=Object.fromEntries(Object.entries(updates.state.homes).filter(([,entry])=>entry.image).map(([id,entry])=>[id,entry.image]));
      await reconcile(homes, capacity, (id, state) => call("assignments", { id, state, sleepBlocked: process.env.LIMIX_HOME_GATEWAY !== "0" }), docker, { origins, accountOrigins, hostToken: token, power, resources, images, gateway: process.env.LIMIX_HOME_GATEWAY ?? "1" });
    } catch (error) {
      console.error("Host reconciliation failed:", error.message);
      if (process.argv.includes("--once")) process.exitCode = 1;
    }
    if (process.argv.includes("--once")) break;
    await delay(30000);
    if (tunnelReady && await docker(["ps", "--filter", "name=^" + TUNNEL_CONTAINER + "$", "--format", "{{.State}}"]).catch(() => "") !== "running") tunnelReady = false;
  }
}
