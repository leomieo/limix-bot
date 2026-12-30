const studio = /\blimix[\s_-]*studio\b/i;

export function studioToolsPrompt(servers: readonly string[]) {
  if (!servers.includes("limix_hub")) return "";
  return " limix_hub is a dedicated Limix Studio connection. Use it only for Limix Studio work. For Studio tasks, inspect the tools actually exposed on this connection first, before controlling the screen or requesting a login. Prefer the authorized matching tool, for example studio_styles for styles. Confirm project identity and supported operations before writing. script_save only saves a script, it does not insert it into an open project. If a capability is missing, use a supported Studio API or import, or authorized shell tools, then the UI if needed. Check existing jobs and outputs before changing routes. Never submit work twice. Keep the user's chosen Studio provider. Verify its connection inside Studio separately from this chat. If none is chosen and a login is needed, ask which provider to use.";
}

export function studioSignInConflict(site: string, reason: string, userText: string, driver: string | undefined) {
  if (!studio.test(reason) && !studio.test(userText)) return false;
  if (!/(^|\.)claude\.ai\.?$/i.test(site)) return false;
  const explicitClaude = /(?:\buse|\bchoose|\bsign in (?:to|with)|dùng|chọn|đăng nhập|kết nối)\s+(?:với\s+|bằng\s+|vào\s+)?claude\b/i;
  if (explicitClaude.test(userText) && !/(?:không|đừng|don't|do not)\s+(?:dùng|chọn|use|choose)\s+claude/i.test(userText)) return false;
  return driver === "codex" || /\bcodex\b/i.test(userText);
}
