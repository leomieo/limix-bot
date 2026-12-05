import { lstat, mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";

const sources = {
  cloudDrive: { root: "/mnt/limix-account-cloud", variable: "LIMIX_CLOUD_DRIVE_ROOT" },
  googleDrive: { root: "/mnt/limix-account-google", variable: "LIMIX_GOOGLE_DRIVE_ROOT" },
};
const slug = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

async function directory(path) {
  const actual = await realpath(path);
  if (!(await stat(actual)).isDirectory()) throw new Error("Expected a storage directory.");
  return actual;
}

async function within(root, type, id) {
  const path = join(root, type, id);
  if ((await lstat(path)).isSymbolicLink() || await directory(path) !== path) throw new Error("Storage account and shared folders cannot be links.");
  return path;
}

function bind(source, target, writable) {
  return { type: "bind", source, target, read_only: !writable, bind: { create_host_path: false } };
}

export async function accountStorageOverrides({ roots, accounts, shared = [] }) {
  const rootEntries = Object.entries(roots);
  if (!rootEntries.length || !Array.isArray(accounts) || !accounts.length || !Array.isArray(shared)) throw new Error("Expected drive roots, accounts and shared folders.");
  const qualified = new Map();
  for (const [source, path] of rootEntries) {
    if (!Object.hasOwn(sources, source) || typeof path !== "string" || !isAbsolute(path)) throw new Error("Invalid drive root.");
    qualified.set(source, await directory(path));
  }

  const identities = new Set();
  const workspaces = new Set();
  for (const { id, homes } of accounts) {
    if (typeof id !== "string" || !slug.test(id) || identities.has(id) || !Array.isArray(homes) || homes.length === 0) throw new Error("Invalid or repeated Limix account.");
    identities.add(id);
    for (const home of homes) {
      if (typeof home !== "string" || !uuid.test(home) || workspaces.has(home)) throw new Error("Invalid or repeated Cloud workspace.");
      workspaces.add(home);
    }
  }

  const grants = new Map();
  for (const { id, source, access } of shared) {
    if (typeof id !== "string" || !slug.test(id) || !qualified.has(source) || grants.has(source + "/" + id)
      || !access || typeof access !== "object" || Array.isArray(access)) throw new Error("Invalid or repeated shared folder.");
    for (const [account, permission] of Object.entries(access)) {
      if (!identities.has(account) || (permission !== "read" && permission !== "write")) throw new Error("Invalid shared folder grant.");
    }
    grants.set(source + "/" + id, { id, source, access, path: await within(qualified.get(source), "shared", id) });
  }

  const overrides = new Map();
  for (const { id, homes } of accounts) {
    const environment = {};
    const volumes = [];
    for (const [source, root] of qualified) {
      const target = sources[source].root;
      environment[sources[source].variable] = target;
      volumes.push(bind(await within(root, "accounts", id), target + "/Private", true));
      for (const grant of grants.values()) {
        if (grant.source !== source || !Object.hasOwn(grant.access, id)) continue;
        volumes.push(bind(grant.path, target + "/Shared/" + grant.id, grant.access[id] === "write"));
      }
    }
    for (const home of homes) overrides.set(home, { services: { home: { environment, volumes } } });
  }
  return overrides;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error("Usage: node working-storage-accounts.mjs <manifest.json> <new-output-directory>");
  const overrides = await accountStorageOverrides(JSON.parse(await readFile(input, "utf8")));
  await mkdir(output, { mode: 0o700 });
  for (const [home, value] of overrides) {
    await writeFile(join(output, home + ".yaml"), JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  }
  process.stdout.write(`Prepared storage for ${overrides.size} Cloud workspaces.\n`);
}
