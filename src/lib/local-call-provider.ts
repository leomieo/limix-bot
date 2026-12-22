import { useSyncExternalStore } from "react";

const storageKey = "limix.local-call-provider.v1";
const watchers = new Set<() => void>();

export function parseLocalCallProvider(value: string | null): boolean {
  return value === "vietnamese";
}

function read(): boolean {
  try { return parseLocalCallProvider(globalThis.localStorage?.getItem(storageKey) ?? null); }
  catch { return false; }
}

let local = read();

export function setLocalCallProvider(enabled: boolean) {
  if (enabled === local) return;
  local = enabled;
  try { globalThis.localStorage?.setItem(storageKey, enabled ? "vietnamese" : ""); } catch {}
  for (const notify of watchers) notify();
}

function subscribe(notify: () => void) {
  watchers.add(notify);
  return () => { watchers.delete(notify); };
}

export function useLocalCallProvider() {
  return useSyncExternalStore(subscribe, () => local, () => false);
}
