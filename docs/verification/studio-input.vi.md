# Limix Bot · Điều khiển Windows và Limix Studio

Bản sửa được kiểm tra ngày 31/12/2026 trong nhánh `fix/studio-input-codex-20261231`, trên nền `1911f7beea`. Bản chạy cục bộ dùng phần giao diện Windows 0.3.214 với máy chủ được biên dịch lại trên nền 0.3.215. Chưa phát hành và chưa thay đổi bản cài đang chạy.

## Phạm vi

- Với thao tác bấm trên Windows, đổi tham số cũ `delivery: background` thành `delivery_mode: background`. Từ chối giá trị mâu thuẫn hoặc đổi sang chế độ tiền cảnh qua tên tham số cũ.
- Đọc quyền ghi của phần tử từ cả danh sách cấu trúc và cây văn bản do trình điều khiển trả về. Nếu biết phần tử không hỗ trợ ghi, dừng trước khi gửi. Khi thiếu thông tin, trình điều khiển vẫn kiểm tra khả năng ghi. Sau khi cửa sổ từ chối gõ nền, chặn lặp lại đường nhập đó trong 60 giây trong cùng phiên điều khiển. Không gửi lại nội dung hoặc tự động chiếm bàn phím.
- Chỉ thêm hướng dẫn ưu tiên `limix_hub` cho việc liên quan đến Limix Studio khi kết nối có mặt trong lượt. Không tự thêm cổng, cấp quyền hay thay đổi máy chủ MCP. Tên công cụ và phạm vi thực thi phụ thuộc máy chủ đang kết nối. Hướng dẫn cho mô hình không bảo đảm mọi lượt đều gọi đúng công cụ.
- Khi nhận diện tác vụ Limix Studio từ lý do đăng nhập hoặc tin nhắn người dùng gần nhất, ngăn thẻ đăng nhập Claude ngoài ý muốn nếu lượt dùng Codex hoặc người dùng nhắc Codex. Cho phép yêu cầu chọn Claude rõ ràng. Không đổi nhà cung cấp mặc định.
- Bỏ tham số khởi động Codex CLI đã bị từ chối trên cấu hình endpoint tương ứng. Không sửa cấu hình CLI của người dùng.

## Kiểm tra

Bộ kiểm tra 15 tệp đạt 187/187. Bài kiểm tra riêng về lệnh bị giữ sang lượt kế tiếp đạt 1/1, 12 bài khác được loại theo bộ lọc. Kiểm tra kiểu máy chủ, biên dịch và đóng gói máy chủ đều đạt.

```powershell
node node_modules/vitest/vitest.mjs run server/windows-input.test.ts server/studio-routing.test.ts server/local-computer-guidance.test.ts server/mcp-bridge.test.ts server/local-computer-proxy.test.ts server/system-prompt.test.ts server/routes/sign-in.test.ts server/xingchi-turn-images.test.ts server/routes/plugin-read-recovery.test.ts server/mcp-turn-reachability.e2e.test.ts server/hybrid-plugin.e2e.test.ts server/plugin-hub-hybrid.test.ts server/host/mcp-turn-reachability.test.ts server/host/mcp-servers-host.test.ts server/saved-steps/journal-tap.test.ts --maxWorkers=3
node node_modules/vitest/vitest.mjs run server/host-lazy-claim.e2e.test.ts -t "never performs a call that was still queued"
node --max-old-space-size=8192 node_modules/typescript/bin/tsc -p tsconfig.server.json --noEmit
pnpm build:server
node scripts/smoke-packaged-server.mjs
python -B limix/rebrand.py . limix/brand-assets
```

- Đã chạy trình điều khiển Windows 0.45.4 thật trong tiến trình nhúng riêng trên hai cửa sổ thử WinForms và Electron. Bản đóng gói từ chối ghi vào nút trước khi gửi. Đọc lại sau thao tác nền thấy tên nút đổi thành `Clicked` và ô nhập chứa `LimixFixture123`. Kiểm tra cửa sổ từ chối gõ nền dùng lỗi mô phỏng đúng định dạng.
- Codex CLI 0.180.0 thật khởi động được với bộ tham số mới. Dùng máy chủ Responses trên loopback và tài khoản giả, xác nhận yêu cầu ghi `store: false`, trả lời `FIXTURE_OK` và kết thúc lượt. Chưa xác minh tài khoản AI thật.
- Máy chủ đóng gói chạy ngoài kho mã, tìm được 15 đường dẫn tiến trình phụ, gọi được MCP, xuất được bản sao lưu mã hóa với danh tính giả trong môi trường thử, kiểm tra quyền trên loopback đạt. Đã xác nhận hướng dẫn MCP chỉ xuất hiện khi cổng thử kết nối được.
- Không dùng phiên Limix Studio, hội thoại, tài khoản hay cổng MCP thật để thử thao tác ghi. Chưa kiểm tra dựng video hoàn chỉnh hoặc cập nhật tự động.
