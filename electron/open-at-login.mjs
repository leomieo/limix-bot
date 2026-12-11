// While this computer is lent, the app starts with the person's session, out of sight, so My Cloud's bots can use it
// again after a restart without anyone opening it. Lending only ever removes a login item it added, and only such a
// launch starts hidden: one the person set up themselves, here or in the system's settings, opens the window.
import fs from "node:fs";
import path from "node:path";

export const HIDDEN_ARG = "--omb-hidden";
const MARK = "X-OpenMausBot-Lending=true";
/** Windows keeps one Run entry per name, so the person's own entry has a name apart from lending's (the app's). */
const CHOSEN_NAME = "Limix Bot at login";

/** Desktop Entry Exec quoting: the path in double quotes, with ", `, $ and \ escaped. */
const quoted = (value) => `"${value.replace(/["`$\\]/g, (match) => `\\${match}`)}"`;

export function autostartEntry(exec, { lending = true } = {}) {
  return ["[Desktop Entry]", "Type=Application", "Name=Limix Bot", `Exec=${quoted(exec)}${lending ? ` ${HIDDEN_ARG}` : ""}`, "NoDisplay=true",
    "X-GNOME-Autostart-enabled=true", ...(lending ? [MARK] : []), ""].join("\n");
}

/**
 * `file`: where this app records that it added the login item (macOS, where a login item carries no arguments), and
 * that the person turned Open at login off (Windows, where lending then adds no entry of its own).
 * `follow(on)` keeps the login item in step with lending; `startedHidden()` says this launch came from it.
 * `chosen()` and `choose(on)`: the person's own login item, which opens the window and which lending never removes; on
 * Windows, whether Windows starts the app at sign-in at all, as its Startup apps list shows.
 */
export function createOpenAtLogin({ app, file, platform = process.platform, env = process.env, home, argv = process.argv, execPath = process.execPath }) {
  const autostart = path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "autostart", "openmausbot.desktop");
  const saved = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")) ?? {}; } catch { return {}; } };
  const store = (fields) => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ ...saved(), ...fields })); } catch {} };
  const added = () => saved().added === true;
  const remember = (value) => store({ added: value });
  /** Electron 43.7.9 parses Windows' query path as a command line, so spaces need surrounding quotes.
   * https://github.com/electron/electron/pull/54364 */
  const windowsQuery = (args = []) => app.getLoginItemSettings({ path: `"${execPath}"`, args });
  const windowsItems = () => windowsQuery().launchItems ?? [];
  const windowsStartsApp = () => windowsItems().filter(item => item.enabled !== false);
  const visibleWindowsEntry = () => windowsItems().find(item => item.name === CHOSEN_NAME && !(item.args?.length));
  const removeLendingDuplicate = () => {
    const visible = visibleWindowsEntry();
    if (visible && visible.enabled !== false && windowsQuery([HIDDEN_ARG]).openAtLogin) {
      app.setLoginItemSettings({ openAtLogin: false, args: [HIDDEN_ARG], path: execPath });
    }
  };
  if (platform === "win32" && app.isPackaged && app.whenReady) app.whenReady().then(removeLendingDuplicate).catch(() => {});
  const ours = () => { try { return fs.readFileSync(autostart, "utf8").includes(MARK); } catch { return false; } };
  return {
    follow(on) {
      if (!app.isPackaged) return;
      try {
        if (platform === "linux") {
          if (on && !fs.existsSync(autostart)) {
            fs.mkdirSync(path.dirname(autostart), { recursive: true });
            fs.writeFileSync(autostart, autostartEntry(env.APPIMAGE || execPath));
          } else if (!on && ours()) fs.rmSync(autostart, { force: true });
          return;
        }
        if (platform === "win32") {
          const settings = { args: [HIDDEN_ARG], path: execPath };
          if (on && visibleWindowsEntry()) {
            removeLendingDuplicate();
            return;
          }
          if (on && saved().declined === true) return;
          if (windowsQuery(settings.args).openAtLogin !== on) app.setLoginItemSettings({ openAtLogin: on, ...settings });
          return;
        }
        const set = app.getLoginItemSettings().openAtLogin === true;
        if (on && !set) { app.setLoginItemSettings({ openAtLogin: true }); remember(true); }
        else if (!on && set && added()) { app.setLoginItemSettings({ openAtLogin: false }); remember(false); }
        else if (!set && added()) remember(false);
      } catch {}
    },
    available: () => app.isPackaged,
    chosen() {
      try {
        if (platform === "linux") return fs.existsSync(autostart) && !ours();
        if (platform === "win32") return windowsStartsApp().length > 0;
        return app.getLoginItemSettings().openAtLogin === true && !added();
      } catch { return false; }
    },
    choose(on) {
      if (!app.isPackaged) return;
      if (platform === "linux") {
        if (on) {
          fs.mkdirSync(path.dirname(autostart), { recursive: true });
          fs.writeFileSync(autostart, autostartEntry(env.APPIMAGE || execPath, { lending: false }));
        } else if (!ours()) fs.rmSync(autostart, { force: true });
        return;
      }
      if (platform === "win32") {
        if (on) {
          app.setLoginItemSettings({ openAtLogin: true, enabled: true, path: execPath, args: [], name: CHOSEN_NAME });
          removeLendingDuplicate();
        }
        else for (const item of windowsItems()) app.setLoginItemSettings({ openAtLogin: false, path: execPath, args: item.args ?? [], name: item.name });
        store({ declined: !on });
        return;
      }
      app.setLoginItemSettings({ openAtLogin: on });
      remember(false);
    },
    startedHidden() {
      if (platform === "darwin") {
        try { return app.getLoginItemSettings().wasOpenedAtLogin === true && added(); } catch { return false; }
      }
      return argv.includes(HIDDEN_ARG);
    },
  };
}

/** Settings' switch, on this computer's own page or My Cloud's page once it is home (`guard`); `changed` redraws the
 * app menu's item. */
export function installOpenAtLogin({ ipcMain, guard, loginItem, changed }) {
  const state = () => ({ available: loginItem.available(), on: loginItem.chosen() });
  ipcMain.handle("open-at-login:state", guard("open-at-login:state", state));
  ipcMain.handle("open-at-login:set", guard("open-at-login:set", (_event, on) => {
    loginItem.choose(on === true);
    changed();
    const next = state();
    if (next.available && next.on !== (on === true)) throw new Error("The system did not apply the startup setting. Check this app in the system startup settings.");
    return next;
  }));
}
