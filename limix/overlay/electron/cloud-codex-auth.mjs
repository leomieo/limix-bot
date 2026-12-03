export const CLOUD_CODEX_AUTH_BYTES = 64 * 1024;

const fields = (value, allowed) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).every((name) => allowed.includes(name));
const token = (value) => typeof value === "string" && value.length > 0 && value.length <= CLOUD_CODEX_AUTH_BYTES && !/\s/u.test(value);

/** The file-backed ChatGPT login understood by the Codex CLI. Other credential modes and extra data never travel. */
export function parseCloudCodexAuth(value) {
  if (!fields(value, ["auth_mode", "OPENAI_API_KEY", "tokens", "last_refresh"]) || (value.auth_mode != null && value.auth_mode !== "chatgpt") || value.OPENAI_API_KEY != null) return null;
  const tokens = value.tokens;
  if (!fields(tokens, ["id_token", "access_token", "refresh_token", "account_id", "oauth_provenance", "login_owner_id"])
    || !token(tokens.id_token) || !/^[\w-]+\.[\w-]+\.[\w-]+$/u.test(tokens.id_token) || !token(tokens.access_token) || !token(tokens.refresh_token)
    || [tokens.account_id, tokens.login_owner_id].some((id) => id != null && (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,256}$/u.test(id)))) return null;
  const provenance = tokens.oauth_provenance;
  if (provenance != null && (!fields(provenance, ["issuer", "client_id"]) || provenance.issuer !== "https://auth.openai.com" || provenance.client_id !== "app_EMoamEEZ73f0CkXaXp7hrann")) return null;
  const refreshed = value.last_refresh;
  if (refreshed != null && (typeof refreshed !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/u.test(refreshed) || !Number.isFinite(Date.parse(refreshed)))) return null;
  const auth = {
    auth_mode: "chatgpt",
    OPENAI_API_KEY: null,
    tokens: {
      id_token: tokens.id_token, access_token: tokens.access_token, refresh_token: tokens.refresh_token,
      ...(tokens.account_id != null ? { account_id: tokens.account_id } : {}),
      ...(tokens.login_owner_id != null ? { login_owner_id: tokens.login_owner_id } : {}),
      ...(provenance != null ? { oauth_provenance: { issuer: provenance.issuer, client_id: provenance.client_id } } : {}),
    },
    ...(refreshed != null ? { last_refresh: refreshed } : {}),
  };
  return Buffer.byteLength(JSON.stringify(auth)) <= CLOUD_CODEX_AUTH_BYTES ? auth : null;
}
