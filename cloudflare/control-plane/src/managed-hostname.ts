const reservedLabels = new Set(["bot", "admin", "accounts", "cloud", "tiktok", "www"]);

export function managedAccountHostname(principal: string, suffix: string): string | null {
  if (!principal.startsWith("limix:")) return null;
  const label = principal.slice("limix:".length);
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label) ||
    reservedLabels.has(label) || label.startsWith("lc-") || label.startsWith("xn--")) return null;
  return `${label}.${suffix}`;
}
