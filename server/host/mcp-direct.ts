export function directMcpConnection(env: Record<string, string | undefined> = process.env): boolean {
  return !["HTTP_PROXY", "http_proxy", "HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy", "NODE_USE_ENV_PROXY"].some(name => Boolean(env[name]));
}
