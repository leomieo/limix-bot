# Kiểm chứng Kho Plugin kết hợp

## Kiến trúc đã đối chiếu

| Khu vực | Đường đi của dữ liệu |
| --- | --- |
| Desktop | Electron phục vụ giao diện React. Nút kho mở `PluginLibrary`; quản trị qua `/api/limix/plugins`. |
| Registry cũ | `server/plugin-hub.ts` đồng bộ catalog, tải gói đối chiếu SHA-256, lưu chỉ dẫn và liên kết bot/nhóm trong `plugin-library.json`. Bot có thể ghi đè lựa chọn của nhóm. |
| Registry mở rộng | Cùng API và tệp dữ liệu, thêm manifest có phiên bản, danh sách chờ duyệt, lịch sử, pin song song và provenance MCP. Gói một tệp dùng adapter cũ. |
| Skills và MCP | `shared/skill-md.ts` đọc Skill; danh mục Skill dùng lại từ thư viện hiện có trong Studio. `server/mcp-app-connections.ts` và `server/mcp-http.ts` giữ transport hiện tại. Adapter mới chỉ gọi phương thức mở rộng khi server hỗ trợ. |
| Runtime | Ba nơi dựng ngữ cảnh trong `server/index.ts` dùng cùng registry. Danh mục gọn dẫn bot đến `plugin_read` qua agents MCP và bearer giới hạn theo lượt. Nội dung được trả qua tool result; dữ liệu phiên khác hoặc phiên bản đã thu hồi bị từ chối. |
| Phân quyền | API quản trị xác minh chủ sở hữu/admin. Quyền MCP của bot và managed policy vẫn kiểm soát truy cập. Cấu hình kết nối dùng lại Vault/OAuth hiện có. Elicitation cần con người xác nhận ngay cả trong Full Access. |
| Bot Factory | CLI và MCP writer tạo BotSpec nháp chứa danh sách ID/digest. Host áp dụng danh sách sau thao tác xác nhận cho đúng bot. |
| Dữ liệu | Chuyển schema của tệp JSON theo lối ghi nguyên tử, sao lưu v1 trước khi ghi v2. Cơ sở dữ liệu hội thoại không cần migration. Không thêm thư viện npm, crate hoặc dependency Python. |

## Bài kiểm tra có thể chạy lại

Từ thư mục repository với Node 24+, pnpm và toolchain Rust của dự án:

```text
node scripts/prepare-limix-native.mjs --current
cargo test --locked --manifest-path native/tool-gateway/Cargo.toml
python -m unittest discover -s tools/limix-bot-factory/tests
pnpm typecheck
pnpm build
pnpm build:server
pnpm exec vitest run server/hybrid-plugin.e2e.test.ts server/hybrid-elicitation.e2e.test.ts server/plugin-hub-hybrid.test.ts server/mcp-skills.test.ts server/mcp-gate-tasks.test.ts server/plugin-passages.test.ts
node scripts/benchmark-plugin-search.mjs
```

Đặt `LIMIX_VERIFY_PLUGIN_BUNDLE=1` khi chạy `server/hybrid-plugin.e2e.test.ts` để dùng bundle. Đặt `LIMIX_VERIFY_PLUGIN_CATALOG=1` và chạy `server/plugin-library.e2e.test.ts` để tải plugin legacy từ kho công khai vào fixture. Bài kiểm tra chạy với thư mục dữ liệu và home tạm theo quy trình [verification](README.md).

**Kết quả ghi nhận trên Windows x64.** Fixture xác nhận đầu ra mô hình thử nghiệm hợp lệ chỉ tạo bản nháp, gán nguyên tử theo pin, đọc từ agent tool thật, tách bot, nguồn remote và thu hồi giữa lượt. Gateway stdio xuất Skill cho đúng grant và từ chối sau khi thu hồi. Chrome chạy với frontend build và server riêng đã nhập gói, duyệt, bật cho bot, rồi đối chiếu lại giá trị lưu qua API. Các bộ kiểm thử transport bao gồm stdio, Streamable HTTP, xử lý server lỗi, sai digest, capability giả trong handshake cũ, cursor lặp và thay đổi manifest. Dữ liệu cho Task, Elicitation và công cụ nghiên cứu đến từ server/engine thử nghiệm cục bộ. Các số đo này không phải kiểm định một nhà cung cấp mô hình thương mại.

**Benchmark truy xuất.** Dữ liệu tổng hợp 184.889 byte, 3.600 dòng, 40 vòng, Node 24.14.0. Trung vị truy vấn đầu tiên gồm chi phí lập chỉ mục Rust là 7,68 ms, đường quét TypeScript là 8,10 ms. Nhóm bốn truy vấn cùng tài nguyên sau đó mất 0,70 ms với chỉ mục Rust và 32,44 ms với đường quét TypeScript. Hai đường trả về cùng dòng và nội dung trên tập này. Phép đo so sánh hai đường triển khai của sản phẩm, gồm cả khác biệt thuật toán và cache. Chưa đo bộ nhớ, hiệu năng tổng thể của chat hoặc độ trễ nhà cung cấp.

## Giới hạn vận hành

- Pin giữ nguyên cho tới khi được người quản trị đổi. Chưa có chính sách tự động đổi pin theo lịch hoặc đánh giá tự động bằng mô hình trả phí.
- Runtime xử lý framework/guardrails dưới dạng dữ liệu có nguồn gốc; host thực thi giới hạn quyền. Chưa hỗ trợ cài mã tùy ý, trình quét dependency đa hệ sinh thái cho plugin nhị phân hoặc tác nhân con do gói tự đăng ký.
- Registry được quản lý từ cùng màn hình plugin. Skill nhận từ MCP giữ namespace riêng để không che Skill cùng tên trên máy. Nội dung động không có digest bất biến chỉ được khám phá.
- Hỗ trợ Tasks giới hạn theo kết nối đã thương lượng. Gateway không khôi phục handle sau khi tiến trình kết thúc. Server có thể có chính sách lưu task riêng.
- Bản hiện tại không bật file upload qua MCP, form đa trường tùy ý, Elicitation qua URL hoặc chia sẻ công cụ thực thi tùy ý ra Gateway ngoài. Gateway ngoài chia sẻ dữ liệu qua một công cụ đọc và MCP Resources/Skills.
- Hurdle adapter tiếp nhận bản ghi v2/v3 do con người cung cấp, thu gọn trường và gắn với phiên bản đang duyệt. Báo cáo Hurdle không tự chứng thực nguồn hoặc cấp quyền chạy.

[Hướng dẫn sử dụng, phát triển gói và rollback](../hybrid-plugins.md)

## File inventory

202/202 Vitest checks across 19 suites, 31/31 Bot Factory Python checks, 4/4 Rust checks and the separate bundled-server fixture passed on Windows. The inventory lists editable sources and tests. Matching product overlays live under `limix/overlay/`. The integration patch is forward/reverse replay-tested against the preceding revision.

### New

- `docs/hybrid-plugins.md`
- `docs/verification/hybrid-plugins.md`
- `examples/hybrid-plugin/hybrid-customer-support.json`
- `examples/hybrid-plugin/local-research.json`
- `examples/hybrid-plugin/remote-research.json`
- `examples/hybrid-plugin/research-server.mjs`
- `limix/patches/hybrid-plugins.json`
- `native/tool-gateway/src/retrieval.rs`
- `scripts/benchmark-plugin-search.mjs`
- `server/drivers/elicited-consent.test.ts`
- `server/drivers/elicited-consent.ts`
- `server/hybrid-elicitation.e2e.test.ts`
- `server/hybrid-plugin-gateway.ts`
- `server/hybrid-plugin-manifest.ts`
- `server/hybrid-plugin.e2e.test.ts`
- `server/mcp-gate-tasks.test.ts`
- `server/mcp-gate-tasks.ts`
- `server/mcp-skills.test.ts`
- `server/mcp-skills.ts`
- `server/plugin-hub-hybrid.test.ts`
- `server/plugin-passages.test.ts`
- `server/plugin-passages.ts`
- `server/routes/plugin-mcp.ts`
- `server/routes/plugin-studio.ts`
- `src/components/FactoryPluginPins.dom.test.ts`
- `src/components/FactoryPluginPins.tsx`
- `src/components/HurdleReview.tsx`
- `src/components/HybridMcpSkills.tsx`
- `src/components/HybridPluginStudio.tsx`
- `src/components/PluginExecutionConsent.tsx`
- `src/components/PluginHistory.tsx`
- `src/lib/hybrid-plugin-ui.ts`

### Modified

- `limix/rebrand.py`
- `native/tool-gateway/src/lib.rs`
- `scripts/bundle-server.mjs`
- `server/agents-turn.ts`
- `server/auto-approve.ts`
- `server/bot-box/env.ts`
- `server/drivers/agents-call.ts`
- `server/drivers/agents-catalog-profile.ts`
- `server/drivers/agents-catalog.ts`
- `server/drivers/agents-mcp-env.ts`
- `server/drivers/claude-elicitation.test.ts`
- `server/drivers/claude-elicitation.ts`
- `server/index.ts`
- `server/mcp-app-connections.ts`
- `server/mcp-gate.test.ts`
- `server/mcp-gate.ts`
- `server/mcp-http.ts`
- `server/mcp-native-response.ts`
- `server/mcp-strict-handshake.test.ts`
- `server/plugin-hub.ts`
- `server/side-jobs.ts`
- `shared/plugin-hub.ts`
- `shared/runtime-events.ts`
- `skills/limix-bot-factory/SKILL.md`
- `skills/limix-bot-factory/assets/schemas/bot-spec.schema.json`
- `skills/limix-bot-factory/references/vi.md`
- `skills/limix-bot-factory/scripts/factorylib/cli.py`
- `skills/limix-bot-factory/scripts/factorylib/core.py`
- `skills/limix-bot-factory/scripts/factorylib/engine.py`
- `skills/limix-bot-factory/scripts/mcp_server.py`
- `src/components/PluginLibrary.dom.test.ts`
- `src/components/PluginLibrary.tsx`
- `tools/limix-bot-factory/tests/test_factory.py`
