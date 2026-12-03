## Hướng dẫn tiếng Việt

Dùng lệnh `obsidian` khi cần tra cứu hay thao tác trong ứng dụng Obsidian Desktop đang mở trên cùng máy. Kiểm tra `obsidian help`. Nếu thiếu lệnh, bật CLI trong cài đặt Obsidian Desktop. Khi chạy từ WSL để điều khiển ứng dụng Windows, dùng `Obsidian.com` trong thư mục cài đặt.

Ví dụ tìm mười kết quả trong vault có tên “Công việc”.

```sh
obsidian vault="Công việc" search query="bàn giao" limit=10
```

Đặt `vault=` ngay sau tên lệnh. Đọc nội dung trả về vì CLI có thể báo lỗi trong văn bản dù mã thoát bằng 0. Trên máy Cloud chỉ có thư mục vault và thiếu ứng dụng desktop, có thể đọc hoặc sửa trực tiếp các tệp ghi chú.
