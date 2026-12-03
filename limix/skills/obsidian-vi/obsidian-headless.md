## Hướng dẫn tiếng Việt

Dùng `ob` trên máy chủ để đồng bộ vault qua Obsidian Sync hoặc xuất bản qua Obsidian Publish. Mỗi dịch vụ cần gói đang hoạt động tương ứng. Kiểm tra `ob --help` trên máy sẽ chạy tác vụ. Gói Obsidian Headless cần Node.js 22 trở lên.

Cho người dùng nhập thông tin đăng nhập và mã xác thực trong phiên `ob login` của họ. Dùng `ob sync-list-local` và `ob sync-list-remote` để xác định đúng vault. Ví dụ, chạy `ob sync-status --path "./NghienCuu"` để xem trạng thái vault đã thiết lập. Trước lần đồng bộ đầu, người dùng xác nhận đúng vault và sao lưu thư mục. Chỉ dùng một tiến trình Sync cho mỗi bản vault trên cùng máy.

Với site đã thiết lập, xem trước bằng `ob publish --path "./NghienCuu" --dry-run`, kiểm tra danh sách thay đổi cùng người dùng rồi mới xuất bản.
