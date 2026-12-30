// cua-driver 0.28.2 refuses browser_prepare's existing_profile strategy in standard mode unless its daemon was launched with
// --grant existing-profile or an authorization host, and its embedded host (SDK through 0.37.0) takes neither. The refusal
// names only those two, so a bot relays them to the person, who has no way to act on either.
import { typeOneCharacterAtATime, typesInOneBurst } from "../electron/paced-typing.mjs";
import { describeComputerCall } from "../shared/your-computer.ts";
import type { ChildCalls, ToolCall } from "./mcp-bridge.ts";
import { CLICK_TOOLS, unconfirmedClickResult } from "./unconfirmed-click.ts";
import { inputAdvice, type windowsInputGuard } from "./windows-input.ts";

type JsonObject = Record<string, unknown>;

/** What a bot tells the person about this computer: what it could not do and what they can do, never the plumbing. */
export const PLAIN_WORDS =
  "When you tell the person about any of this, use plain words: say what you could not do and what they can do, and never mention DevTools, CDP, debugging ports, profiles, grants, binding, attaching, endpoints or drivers.";

export const OWN_PROFILE_UNAVAILABLE =
  "Computer control on this computer cannot attach to the person's own signed-in browser profile, and nothing the person can turn on changes that: do not retry strategy existing_profile, and never ask them to grant it or to start anything with a flag. For work on a website, use your own browser: if select_computer offers browser, select it and end your turn. The request continues there, in the person's own Chrome when this bot's browser profile is My Chrome, and fill_login can sign in there with the person's saved logins, 1Password included. With no browser of your own, use a cloud computer if select_computer offers one, or a connected app. Only when the task needs the person's own signed-in session and nothing else works, use their screen: launch_app with urls opens the page in their own browser; read it with get_window_state and act with click, type_text and press_key, and call request_sign_in when the site needs them to sign in. " +
  PLAIN_WORDS;

/** On Omarchy, Cua's Hyprland plugin gives bots their own seats; Chromium and Electron bind only the person's seat, so
 * background input to them is refused with `client_not_bound`. Web pages go through the bot's own browser instead. */
export const WEB_PAGES_USE_BROWSER =
  "This app's window does not take a bot's background input on this desktop: Chromium, Chrome and Electron apps only listen to the person's own mouse and keyboard. For a website, use your own browser: if select_computer offers browser, select it and end your turn. For a native app, act on an element from get_window_state with its element_token. Do not switch to delivery_mode \"foreground\" just to get around this; that takes the person's mouse and keyboard. " +
  PLAIN_WORDS;

const REFUSAL_CODE = "browser_consent_required";
const NOT_BOUND = "client_not_bound";

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function refusesOwnProfile(result: JsonObject): boolean {
  const structured = result.structuredContent;
  if (!isObject(structured) || !isObject(structured.refusal)) return false;
  const { code, message } = structured.refusal;
  return code === REFUSAL_CODE && typeof message === "string" && message.includes("existing-profile");
}

function refusesUnboundClient(result: JsonObject): boolean {
  const structured = result.structuredContent;
  return isObject(structured) && structured.reason === NOT_BOUND;
}

/** One MCP stdio frame from the local driver. Keep refusals visible and distinguish them from successful output. */
export function localComputerResultLine(line: string): string {
  if (!line.includes(REFUSAL_CODE) && !line.includes(NOT_BOUND) && !line.includes("Background delivery is not available") && !line.includes("ValuePattern") && !line.includes("foreground_unavailable") && !line.includes("foreground activation failed") && !line.includes("Background minimized launch is unavailable")) return line;
  let frame: unknown;
  try {
    frame = JSON.parse(line);
  } catch {
    return line;
  }
  if (!isObject(frame) || !isObject(frame.result) || !Array.isArray(frame.result.content)) return line;
  // Some Windows drivers report this as structured refusal without isError.
  // Preserve the exact refusal and only add model-visible recovery advice.
  if (isObject(frame.result.structuredContent) && frame.result.structuredContent.code === "background_unavailable" &&
      frame.result.content.some(part => isObject(part) && part.type === "text" &&
        typeof part.text === "string" && part.text.startsWith("Background minimized launch is unavailable because Windows did not grant the foreground lock") &&
        part.text.includes("No process was started."))) {
    const guidance = { type: "text", text: "The minimized launch was refused and no process was started. Do not retry in foreground, force focus, or bypass the refusal. Verify only with read-only status if needed. A normal visible launch requires the person's explicit authorization and the existing permission checks; otherwise report the blocked launch." };
    return JSON.stringify({ ...frame, result: { ...frame.result, content: [...frame.result.content, guidance] } });
  }
  if (frame.result.isError === true && frame.result.content.some(part => isObject(part) && part.type === "text" &&
      typeof part.text === "string" && /^(?:Background delivery is not available for target window class 'CASCADIA_HOSTING_WINDOW_CLASS'|foreground_unavailable:|bring_to_front: exact target hwnd .*foreground activation failed)/.test(part.text))) {
    const warning = { type: "text", text: "Input or focus failed. Stop this route. Do not force focus or retry text, clicks or Enter. Verify window state first. A foreground suggestion from the driver is not user consent." };
    return JSON.stringify({ ...frame, result: { ...frame.result, content: [warning, ...frame.result.content] } });
  }
  const advice = inputAdvice(frame.result);
  if (advice) return JSON.stringify({ ...frame, result: { ...frame.result, isError: true, content: [{ type: "text", text: advice }, ...frame.result.content] } });
  const guidance = refusesOwnProfile(frame.result)
    ? OWN_PROFILE_UNAVAILABLE
    : refusesUnboundClient(frame.result)
      ? WEB_PAGES_USE_BROWSER
      : null;
  if (!guidance) return line;
  const content = [...frame.result.content, { type: "text", text: guidance }];
  return JSON.stringify({ ...frame, result: { ...frame.result, content } });
}

/** The query a screen call carries to the gate: the app and site it would open, for the person's one-time question. */
export function localComputerCallQuery(frame: unknown): Record<string, string> {
  const { app, site } = describeComputerCall(frame);
  return { ...(app ? { app } : {}), ...(site ? { site } : {}) };
}

/** The calls this computer's driver gets in a form of its own. Only on Windows: there foreground text is typed one
 * character at a time, and a click whose after-check failed is answered as the sent click it was. */
export function localComputerRelay(platform: string, guard?: ReturnType<typeof windowsInputGuard>) {
  return (call: ToolCall, child: ChildCalls): Promise<unknown> | null => {
    if (platform !== "win32") return null;
    if (CLICK_TOOLS.has(call.name) && "delivery" in call.arguments) {
      const { delivery, ...args } = call.arguments;
      if (delivery !== "background" || (args.delivery_mode !== undefined && args.delivery_mode !== delivery)) {
        return Promise.resolve({ isError: true, content: [{ type: "text", text: "No click sent. Use delivery_mode, not delivery. Do not switch to foreground without permission." }] });
      }
      call = { name: call.name, arguments: { ...args, delivery_mode: "background" } };
    }
    const refused = guard?.refuse(call);
    if (refused) return Promise.resolve(refused);
    if (typesInOneBurst(platform, child.driverVersion, call.name, call.arguments)) {
      return typeOneCharacterAtATime(child.call, call.arguments as ToolCall["arguments"] & { text: string });
    }
    if (!CLICK_TOOLS.has(call.name)) return null;
    return child.call(call.name, call.arguments).then((result) => unconfirmedClickResult(result) ?? result);
  };
}
