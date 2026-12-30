import type { McpServerSpec, RemoteMcpSpec } from "../contracts.ts";
import { connects } from "./mcp-reach.ts";

export type UnreachableMcp = { name: string; error: string; unreachable: true };
export function createMcpTurnReachability(options: {
  probe?: (url: string, patient: boolean, eligible: () => boolean) => Promise<boolean>;
  tell: (botId: string, name: string) => void;
  now?: () => number;
}) {
  const probe = options.probe ?? connects;
  const now = options.now ?? Date.now;
  const away = new Map<string, number>();
  const recovered = new Map<string, number>();
  const notified = new Set<string>();
  const inFlight = new Map<string, Promise<boolean | undefined>>();
  const keyFor = (botId: string, name: string, spec: RemoteMcpSpec) => JSON.stringify([botId, name, spec.url]);
  return async (botId: string, servers: Record<string, McpServerSpec>, eligible: (name: string, spec: RemoteMcpSpec) => boolean) => {
    const off: UnreachableMcp[] = [];
    const entries = await Promise.all(Object.entries(servers).map(async ([name, spec]) => {
      if (!("url" in spec) || !eligible(name, spec)) return [name, spec] as const;
      const key = keyFor(botId, name, spec);
      let pending = inFlight.get(key);
      if (!pending) {
        const patient = !away.has(key) || now() - away.get(key)! >= 30 * 60_000;
        pending = probe(spec.url, patient, () => eligible(name, spec)).catch(() => undefined);
        inFlight.set(key, pending);
        void pending.finally(() => { if (inFlight.get(key) === pending) inFlight.delete(key); });
      }
      const open = await pending;
      if (!eligible(name, spec)) return null;
      if (open === undefined) return [name, spec] as const;
      if (open) {
        if (away.delete(key)) recovered.set(key, now());
        if (now() - (recovered.get(key) ?? now()) >= 30 * 60_000) { notified.delete(key); recovered.delete(key); }
        return [name, spec] as const;
      }
      if (!away.has(key)) {
        if (away.size >= 512) away.delete(away.keys().next().value!);
        away.set(key, now());
        if (now() - (recovered.get(key) ?? now()) >= 30 * 60_000) notified.delete(key);
        recovered.delete(key);
        if (!notified.has(key)) {
          if (notified.size >= 512) {
            const oldest = notified.values().next().value!;
            notified.delete(oldest); recovered.delete(oldest);
          }
          notified.add(key); options.tell(botId, name);
        }
      } else if (now() - away.get(key)! >= 30 * 60_000) away.set(key, now());
      off.push({ name, error: "No connection to its address could be made.", unreachable: true });
      return null;
    }));
    return { servers: Object.fromEntries(entries.filter((one): one is NonNullable<typeof one> => one !== null)), off: off.sort((a, b) => a.name.localeCompare(b.name)) };
  };
}
