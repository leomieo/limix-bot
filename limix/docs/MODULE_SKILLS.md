# MODULE_SKILLS.md — Skill mặc định của Limix Bot (mốc S1)

**Quyết định của chủ dự án (2026-11-11):** đưa skill/tool từ GitHub vào làm mặc định; bot chỉ dùng khi cần; cập nhật
**theo bản phát hành Limix** (gom bản mới → chủ dự án duyệt → phát hành, app tự cập nhật); **gói sẵn Python** trong
file cài. Skill riêng của chủ dự án: làm sau.

## Skill đi kèm (ĐÃ LÀM, chờ build)

| id | Nguồn (ghim commit) | Giấy phép | Cần trên máy khách | Bật |
|---|---|---|---|---|
| `ui-ux-pro-max` | nextlevelbuilder/ui-ux-pro-max-skill `6ae86f6` | MIT | Python (đi kèm) | Có |
| `agent-reach` | Panniantong/Agent-Reach `c70ae6d` | MIT | uv (đi kèm) cài lệnh `agent-reach` lần đầu, hỏi người dùng trước; vài kênh phải đăng nhập | Có |
| `rea-video` | JuneYaooo/rea-video `3669923` | Apache-2.0 (có NOTICE) | uv cài `rea-video` lần đầu (~vài trăm MB thư viện) + **ffmpeg** (chưa đi kèm); tùy chọn khóa API mô hình xem ảnh | Có |

- Danh sách và từ khóa kích hoạt: `limix/skills/sources.json`. Bot nhận skill khi tin nhắn chứa một từ khóa
  (`server/skill-library.ts` `selectBundledSkills`), theo cùng cơ chế với các kỹ năng tích hợp.
- `python3 limix/skills/sync.py` dựng lại `limix/overlay/skills/<id>/` từ commit đã ghim (SKILL.md gốc + đoạn mở đầu
  "Limix Bot" hướng dẫn chạy, `manifest.json`, `LICENSE`/`NOTICE`); rebrand chép sang `skills/`.
- **Cập nhật:** `python3 limix/skills/sync.py --update` → xem `git diff limix/` (skill bên ngoài có thể bảo bot chạy lệnh
  trên máy khách) → chủ dự án duyệt → commit → build phát hành.
- Thử (2026-11-11): bộ đọc manifest (luật của `parseSkillManifest`) nhận đủ 8 skill; câu "Thiết kế giao diện landing
  page…" → ui-ux-pro-max; "đọc bài reddit…" → agent-reach; "phân tích video…" → rea-video; "chào bạn" → không skill;
  script `search.py` của ui-ux-pro-max chạy được bằng Python. CHƯA thử: bot thật dùng skill trên Windows.

## Python và uv đi kèm (ĐÃ LÀM, chờ build)

- Workflow Windows tải **CPython 3.12.16** (python-build-standalone `20261026`, bản `install_only_stripped`) và
  **uv 0.13.5**, kiểm SHA-256 ghim sẵn, đặt vào `resources/limix-runtime/{python,uv}` (+ `python3.exe`).
- `electron/limix-runtime.mjs` (bước rebrand 8g): `OMB_EXTRA_PATH` (máy chủ đặt lên đầu PATH của mọi engine,
  `server/env-path.ts`), `UV_PYTHON`, công cụ cài bằng uv vào `userData/limix-tools` (giữ qua cập nhật, không cần admin).
- File cài nặng thêm khoảng 35–45 MB.

## REA

`reverse-engineer-anything` có sẵn cho mọi bot để kiểm tra tệp phần mềm được phép phân tích và đối chiếu các bản phát hành.
Limix Bot đóng gói hướng dẫn sử dụng, tài liệu ghi nhận bằng chứng từ nguồn đã ghim và giấy phép MIT.

Trên Windows, mở **Cài đặt → Kỹ năng → Công cụ cho kỹ năng** để thêm **rea (MCP)** khi cần. Sau khi thêm, bật máy chủ và cấp quyền cho bot trong **Ứng dụng → Máy chủ MCP**. Java, JADX và Ghidra có thể cài riêng khi cần. Cấu hình MCP đã đăng ký giữ phiên bản hiện có.

Cập nhật tài liệu nguồn bằng `python limix/skills/sync.py --update --skill reverse-engineer-anything`. Xem các thay đổi trong thư mục kỹ năng trước khi đưa vào bản phát hành.

## Obsidian

Trong **Bot → Kỹ năng → Kho kỹ năng**, tìm **Obsidian** rồi chọn **Thêm** cho từng kỹ năng cần dùng. Ví dụ, sau khi thêm `json-canvas`, nhắn “Tạo sơ đồ Obsidian gồm ba thẻ” hoặc gọi trực tiếp `/json-canvas`.

| Kỹ năng | Công việc | Điều kiện |
|---|---|---|
| `obsidian-markdown`, `obsidian-bases`, `json-canvas` | Soạn ghi chú, tạo bảng và vẽ sơ đồ | Bot có quyền đọc hoặc ghi ở thư mục vault đích. |
| `obsidian-cli` | Tìm và thao tác ghi chú trong ứng dụng desktop | Obsidian đang mở, đã bật CLI trên cùng máy chạy lệnh. |
| `obsidian-headless` | Đồng bộ hoặc xuất bản vault từ máy chủ | Lệnh `ob`, Node.js 22 trở lên và gói Obsidian Sync hoặc Publish tương ứng. |
| `defuddle` | Trích nội dung trang web thành Markdown | Lệnh `defuddle` trên máy chạy bot. |
| `knap` | Tạo ghi chú theo mẫu từ JSON hoặc CSV | Lệnh `knap` và Node.js 20 trở lên. |

Trên My Cloud, chọn thư mục vault mà bot trên máy chủ có thể truy cập. Việc gán skill cho bot và việc đồng bộ vault qua Obsidian Sync là hai thao tác riêng.

Mỗi skill giữ hướng dẫn tiếng Anh, tài liệu tham chiếu và giấy phép MIT của bản nguồn đã ghim. Luồng dựng ghép thêm hướng dẫn từ `limix/skills/obsidian-vi/` và tạo cùng một gói cho thư mục runtime và overlay. [Bộ skill Obsidian 1.2.3](https://github.com/obsidianmd/obsidian-skills/tree/9c9560a870fd490b0e1a847f2c8401a50e2d931d/plugins/obsidian/skills)
