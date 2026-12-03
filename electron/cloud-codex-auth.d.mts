export const CLOUD_CODEX_AUTH_BYTES: number;
export interface CloudCodexAuth {
  auth_mode: "chatgpt";
  OPENAI_API_KEY: null;
  tokens: { id_token: string; access_token: string; refresh_token: string; account_id?: string; login_owner_id?: string; oauth_provenance?: { issuer: string; client_id: string } };
  last_refresh?: string;
}
export function parseCloudCodexAuth(value: unknown): CloudCodexAuth | null;
