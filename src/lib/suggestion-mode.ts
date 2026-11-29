import { useSyncExternalStore } from "react";

const key = "limix.chat-suggestions";
const change = "limix-chat-suggestions-changed";
export type SuggestionMode = "auto" | "local" | "off";
let sessionMode: SuggestionMode | undefined;

function read(): SuggestionMode {
  try {
    const value = localStorage.getItem(key);
    return sessionMode ?? (value === "off" || value === "local" ? value : "auto");
  } catch {
    return sessionMode ?? "auto";
  }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(change, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(change, listener);
  };
}

export function setSuggestionMode(value: SuggestionMode) {
  try {
    localStorage.setItem(key, value);
    sessionMode = undefined;
  } catch {
    sessionMode = value;
  }
  window.dispatchEvent(new Event(change));
}

export const useSuggestionMode = () => useSyncExternalStore(subscribe, read, () => "auto" as const);
