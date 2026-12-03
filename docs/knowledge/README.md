# Kho Tri Thức của Limix Bot

## Kiến trúc và quyết định

```mermaid
flowchart LR
    UI[Plugin Kho Tri Thức] --> HTTP[API có xác thực]
    Bot[Phiên làm việc của bot] --> MCP[Tool MCP theo quyền]
    HTTP --> Host[Knowledge Host]
    MCP --> Host
    Host --> DB[(SQLite và FTS5)]
    DB --> Vault[Tệp Markdown, Canvas và Bases]
    Host --> Worker[Worker xử lý nội dung]
    Host --> Embed[Dịch vụ embedding tùy chọn]
```

1. Dùng chung danh mục Hybrid Plugin và cổng công cụ của từng lượt chạy. Máy chủ kiểm tra quyền theo workspace, người dùng và bot. Quản trị viên cấp quyền trong **Plugin → Kho Tri Thức**. Quyền thu thập web, lưu HTML, bộ nhớ, chia sẻ và tìm kiếm ngữ nghĩa bật riêng.
2. Ghi tài liệu, phiên bản, đoạn trích, liên kết, nhật ký thay đổi và hàng đợi xuất tệp trong SQLite. Hàng đợi cho phép ghi tiếp ra thư mục vault sau khi tiến trình khởi động lại. Tệp Markdown dùng được độc lập với Obsidian Desktop. Dữ liệu được tạo trong thư mục dữ liệu của từng máy chủ khi sử dụng tính năng.
3. Tìm kiếm toàn văn chạy trên máy chủ. Khi bật ngữ nghĩa, máy chủ gửi câu hỏi và tối đa 32 tiêu đề kèm đoạn ngắn mà tài khoản có quyền đọc tới endpoint quản trị viên cấu hình. Kết quả trả về kèm nguồn và phiên bản. Khi dịch vụ không sẵn sàng, tìm kiếm toàn văn tiếp tục phục vụ.
4. Bộ thu thập kiểm tra URL và từng lần chuyển hướng trước khi tải. Worker tách nội dung thành Markdown. Trang thu thập có trạng thái nguồn riêng để người dùng duyệt. Tác vụ định kỳ dùng lịch chạy hiện có của bot. Chi tiết bộ chuyển đổi, giấy phép và cách cài Monolith nằm trong [hồ sơ nguồn](sources.md).

## Triển khai và khôi phục

Cài Limix Bot trên máy tính hoặc cập nhật máy chủ Cloud đồng bộ với phiên bản ứng dụng. Máy chủ cần thư mục dữ liệu bền vững, có quyền ghi. Chọn bot trong Kho Tri Thức và bật các quyền cần dùng. Tạo một ghi chú thử, tìm một câu trong ghi chú và mở trích dẫn. Có thể xuất dữ liệu trong bảng quản lý.

Để dùng embedding, cấu hình biến môi trường trên tiến trình máy chủ rồi khởi động lại. Đặt `LIMIX_KNOWLEDGE_EMBED_PROVIDER` thành `ollama` hoặc `openai`, đặt `LIMIX_KNOWLEDGE_EMBED_MODEL` và `LIMIX_KNOWLEDGE_EMBED_URL` thành model và URL endpoint đầy đủ. Endpoint hỗ trợ HTTPS hoặc HTTP loopback. Dịch vụ yêu cầu xác thực dùng `LIMIX_KNOWLEDGE_EMBED_KEY`. Đối với tài liệu riêng, chọn endpoint phù hợp với quyền chia sẻ dữ liệu của workspace.

Trước khi nâng cấp, dừng máy chủ và sao lưu toàn bộ thư mục dữ liệu. Để thu hồi tính năng cho một bot, tắt plugin trong bảng quản lý. Để quay lại bản phần mềm cũ, dừng máy chủ, giữ riêng một bản dữ liệu hiện tại và chạy bản cũ với bản sao lưu trước nâng cấp. Dữ liệu mới hơn thời điểm sao lưu cần được xuất trước khi quay lại.

## Kiểm thử và giới hạn

Các bài thử dùng thư mục dữ liệu tạm. Bộ kiểm thử gồm [kho, giao dịch và tìm kiếm](../../server/knowledge/core.test.ts), [thu thập và phục hồi](../../server/knowledge-collection.test.ts), [quyền HTTP và MCP](../../server/knowledge-engine.e2e.test.ts) và [giao diện trong trình duyệt](../../scripts/testing/knowledge-vault-ui.e2e.test.ts). Fixture benchmark gồm 200 tài liệu, 304.890 byte và 200 truy vấn tham chiếu riêng biệt. Lần đo trên Windows thu được 200/200 kết quả đầu đúng, thời gian nhập 1.935 ms, trung vị tìm kiếm 4,88 ms và phân vị 95 là 9,55 ms. Số đo phụ thuộc dữ liệu và thiết bị.

Bộ thu thập chỉ nhận trang HTML công khai tối đa 1 MiB. Tìm kiếm ngữ nghĩa giới hạn tập ứng viên và cần người quản trị chọn dịch vụ. Hiệu năng trên dữ liệu khách hàng, nhà cung cấp embedding thật và hoạt động 24/7 trên Mini LT cần được đánh giá trên máy đích.
