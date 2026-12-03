## Hướng dẫn tiếng Việt

Dùng Knap để tạo ghi chú từ mẫu Markdown và dữ liệu JSON hoặc CSV. Kiểm tra `knap --help` trên máy chạy bot. Công cụ cần Node.js 20 trở lên. Tên trường trong mẫu phải khớp với khóa JSON hoặc tiêu đề cột CSV.

Ví dụ với mẫu `mau.md` có dòng `# {{ title }}` và tệp `du-an.json` chứa `{"title":"Kế hoạch tháng"}`. Kiểm tra mẫu, sau đó kết xuất ra màn hình để xem kết quả.

```sh
knap validate mau.md
knap render mau.md --data du-an.json
```

Thêm `-o "Ke-hoach-thang.md"` khi đã xác định đúng tệp đích vì tùy chọn này có thể ghi đè. Để tạo nhiều ghi chú, dùng `knap batch` với `--dry-run` trước để xem danh sách đường dẫn. Nếu hai dòng dữ liệu cho cùng tên tệp, sửa mẫu đặt tên để mỗi ghi chú có một tên riêng.
