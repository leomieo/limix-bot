export function isEarlierComputerCall(sentAt: unknown, turnStartedAt: number | undefined): boolean {
  if (sentAt === undefined || sentAt === null) return false;
  const time = typeof sentAt === "number" ? sentAt : typeof sentAt === "string" && /^\d+$/.test(sentAt) ? Number(sentAt) : NaN;
  return !Number.isSafeInteger(time) || time < 0 || (turnStartedAt !== undefined && time < turnStartedAt);
}
