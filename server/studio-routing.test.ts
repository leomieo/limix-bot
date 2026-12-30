import { expect, it } from "vitest";
import { studioSignInConflict } from "./studio-routing.ts";
import { customMcpPrompt } from "./system-prompt.ts";
import { endpointCodexArgs } from "./drivers/codex-endpoint-config.ts";
import { XINGCHI_URL } from "../shared/xingchi.ts";

it("only introduces the dedicated Studio connection when mounted", () => {
  expect(customMcpPrompt(["limix_hub"])).toContain("only for Limix Studio work");
  expect(customMcpPrompt(["limix_hub"])).toContain("studio_styles");
  expect(customMcpPrompt(["unrelated", "limix_hub_test"])).not.toContain("studio_styles");
  expect(customMcpPrompt([], [{ name: "limix_hub", unreachable: true, error: "offline" }])).not.toContain("studio_styles");
});

it("keeps Studio login aligned with the user's provider without blocking unrelated sites", () => {
  const reason = "Kết nối tài khoản ở mục Claude trong Limix Studio";
  expect(studioSignInConflict("claude.ai", reason, "tạo video", "codex")).toBe(true);
  expect(studioSignInConflict("claude.ai", reason, "tôi dùng codex rồi", undefined)).toBe(true);
  expect(studioSignInConflict("claude.ai", reason, "đừng dùng Claude", "codex")).toBe(true);
  expect(studioSignInConflict("claude.ai", reason, "dùng Claude cho video", "codex")).toBe(false);
  expect(studioSignInConflict("claude.ai", "Read my chat", "mở trang Claude", "codex")).toBe(false);
  expect(studioSignInConflict("chatgpt.com", reason, "tôi dùng codex rồi", "codex")).toBe(false);
  expect(studioSignInConflict("claude.ai", reason, "tạo video", "claudeAgent")).toBe(false);
});

it("uses supported Codex overrides and retains endpoint-specific model routing", () => {
  const args = endpointCodexArgs({ profile: "xingchi", url: XINGCHI_URL, models: ["test"] });
  expect(args.some(value => value.startsWith("disable_response_storage="))).toBe(false);
  expect(args).toContain("features.api_key_model_discovery=true");
  expect(args).toContain('model_providers.openmaus_endpoint.wire_api="responses"');
  expect(args).toContain('cli_auth_credentials_store="ephemeral"');
});
