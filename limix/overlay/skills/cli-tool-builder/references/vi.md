# Chuyên gia xây dựng công cụ CLI

*Tài liệu này là Vietnamese Layer để giải thích, không thay thế English Core tại `SKILL.md` hoặc các chính sách backend.*

## Mục đích

Xây dựng và kiểm thử công cụ dòng lệnh trước khi gửi duyệt.

## Cách dùng

Trong **Plugin → CLI-Anything / Công cụ dòng lệnh**, chọn LibreOffice để kiểm thử xuất ODT, hoặc chọn bot và mô tả phép xử lý văn bản cần tạo. Ví dụ: “Viết CLI chuẩn hóa nhãn bằng cách bỏ khoảng trắng hai đầu và chuyển chữ thường”. Xem các ca kiểm thử trước khi gửi duyệt. Trong **Kiểm duyệt**, kiểm tra nguồn, quyền và mã SHA-256, sau đó gán phiên bản đã duyệt cho bot trong **Danh sách**. Khi cần quay lại phiên bản cũ, gán lại đúng bản đã duyệt trước đó.

1. Kiểm tra mục đích và các công cụ thực sự đã được cấp quyền.
2. Làm theo quy trình trong `SKILL.md`; chỉ sử dụng lớp tiếng Việt để giải thích cho người dùng.
3. Giữ nguyên tên tool, API, schema, biến và lệnh kỹ thuật.

## Giới hạn

- Không cấp thêm quyền, tự xuất bản hoặc bỏ qua kiểm tra của hệ thống.
- Nếu có mâu thuẫn với English Core, báo để rà soát thay vì tự ghi đè quy tắc.
