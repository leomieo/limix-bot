import type { ToolCall } from "./mcp-bridge.ts";

type Fields = Record<string, unknown>;
const record = (v: unknown): v is Fields => v !== null && typeof v === "object" && !Array.isArray(v);
const textOf = (result: Fields) => Array.isArray(result.content) && record(result.content[0]) ? result.content[0].text : undefined;
const NO_VALUE = /^set_value: element \[\d+\] does not implement ValuePattern or RangeValuePattern/;
const NO_BACKGROUND = /^Background delivery is not available for target window class '[^'\r\n]+' on this event kind \(text_input\)/;

const chooseTextRoute = "Stop background typing in this window. Check the field and any pending work before changing routes. Use an authorized app integration or supported import if available. Do not replay text, send Enter, or force foreground input.";
const chooseField = "Read get_window_state and select a fresh editable element advertising set_value. A label or button cannot accept text. Check existing content before replacing it. If there is no writable field, use a supported app integration or import.";

export function inputAdvice(result: Fields): string | undefined {
  const text = textOf(result);
  if (typeof text !== "string") return;
  const code = record(result.structuredContent) ? result.structuredContent.code : undefined;
  if (NO_BACKGROUND.test(text) && (code === "background_unavailable" || result.isError === true)) return chooseTextRoute;
  if (NO_VALUE.test(text) && (code === "tool_invocation_failed" || result.isError === true)) return chooseField;
}

function windowKey(fields: Fields) {
  const { pid, window_id } = fields;
  return Number.isSafeInteger(pid) && Number.isSafeInteger(window_id) ? `${pid}/${window_id}` : undefined;
}

function blocked(text: string) {
  return { isError: true, content: [{ type: "text", text: "No input sent. " + text }] };
}

export function windowsInputGuard() {
  const windows = new Map<string, Map<string, boolean | undefined>>();
  const failures = new Map<string, number>();
  const remember = (key: string) => {
    if (failures.size >= 128) failures.delete(failures.keys().next().value!);
    failures.set(key, Date.now() + 60_000);
  };
  const recent = (key: string) => (failures.get(key) ?? 0) > Date.now();

  function snapshot(result: unknown) {
    if (!record(result) || result.isError || !record(result.structuredContent)) return;
    const state = result.structuredContent;
    const key = windowKey(state);
    if (!key) return;
    const entries = new Map<string, boolean | undefined>();
    // cua-driver 0.45.4 on Windows defaults to tree_markdown and addresses each row as snapshot_id:index.
    if (typeof state.tree_markdown === "string" && typeof state.snapshot_id === "string" && /^s[\da-f]+$/i.test(state.snapshot_id)) {
      for (const line of state.tree_markdown.slice(0, 1_048_576).split(/\r?\n/, 4096)) {
        const row = /^\s*- \[(\d+)\] \w+/.exec(line);
        if (!row) continue;
        const actions = /[ \[]actions=\[([\w, ]*)\]\]\s*$/.exec(line);
        const token = state.snapshot_id + ":" + row[1];
        entries.set(token, actions?.[1]?.split(/,\s*/).includes("set_value"));
      }
    }
    for (const item of Array.isArray(state.elements) ? state.elements.slice(0, 4096) : []) {
      if (!record(item) || typeof item.element_token !== "string" || item.element_token.length > 256) continue;
      const actions = item.actions ?? item.supported_actions;
      const writable = Array.isArray(actions) && actions.every(a => typeof a === "string")
        ? actions.includes("set_value") : undefined;
      entries.set(item.element_token, writable);
    }
    if (!entries.size) return;
    windows.delete(key);
    if (windows.size >= 8) windows.delete(windows.keys().next().value!);
    windows.set(key, entries);
  }

  function target(args: Fields) {
    const token = typeof args.element_token === "string" ? args.element_token : undefined;
    const explicit = windowKey(args);
    const matches = token ? [...windows].filter(([, elements]) => elements.has(token)) : [];
    const key = explicit ?? (matches.length === 1 ? matches[0]![0] : undefined);
    return { key, token };
  }

  function observe({ name, arguments: args }: ToolCall) {
    if (name === "get_window_state" || name === "get_accessibility_tree") return snapshot;
    if (name !== "set_value" && name !== "type_text") return;
    const { key, token } = target(args);
    return (result: unknown) => {
      if (!record(result)) return;
      const advice = inputAdvice(result);
      if (advice === chooseTextRoute && (key || token)) remember("text:" + (key ?? token));
      if (advice === chooseField && token) remember("value:" + token);
    };
  }

  function refuse({ name, arguments: args }: ToolCall) {
    if (name !== "set_value" && name !== "type_text") return;
    const { key, token } = target(args);
    // cua-driver 0.45.4 type_text with an element_token also writes via ValuePattern.
    if (token && (recent("value:" + token) || (key && windows.get(key)?.get(token) === false))) return blocked(chooseField);
    if (name === "type_text" && args.delivery_mode !== "foreground" &&
        ((key && recent("text:" + key)) || (token && recent("text:" + token)))) return blocked(chooseTextRoute);
  }

  return { observe, refuse, reset() { windows.clear(); failures.clear(); } };
}
