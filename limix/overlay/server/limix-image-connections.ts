import { normalizeImageGenerationUrl } from "../shared/image-generation.ts";
import type { InstanceConfigMap } from "./contracts.ts";

/** Only explicitly saved endpoint/key pairs can be copied; never borrow another instance's credentials. */
export function savedImageConnections(instances: InstanceConfigMap) {
  return Object.entries(instances).flatMap(([id, instance]) => {
    if (instance.enabled === false) return [];
    const config = instance.config as Record<string, unknown> | undefined;
    if (!config) return [];
    let rawUrl: unknown, key: string | undefined;
    if (instance.driver === "openai-compat") {
      rawUrl = config.url;
      const keyEnv = typeof config.apiKeyEnv === "string" ? config.apiKeyEnv : "OPENAI_COMPAT_API_KEY";
      key = typeof config.key === "string" ? config.key : instance.environment?.[keyEnv];
    } else if (instance.driver === "codex" && config.endpoint && typeof config.endpoint === "object" && !Array.isArray(config.endpoint)) {
      rawUrl = (config.endpoint as Record<string, unknown>).url;
      key = instance.environment?.OPENMAUSBOT_CODEX_API_KEY;
    } else return [];
    if (typeof rawUrl !== "string" || !key?.trim()) return [];
    try {
      const url = normalizeImageGenerationUrl(rawUrl);
      return [{ id, name: instance.displayName || id, url, key: key.trim() }];
    } catch { return []; }
  });
}
