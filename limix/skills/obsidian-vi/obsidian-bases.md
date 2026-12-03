## Hướng dẫn tiếng Việt

Dùng tệp `.base` để tạo một bảng tổng hợp từ thuộc tính của ghi chú. Ví dụ dưới đây liệt kê ghi chú có thuộc tính `trang_thai` bằng `dang_lam`.

```yaml
filters: 'trang_thai == "dang_lam"'
views:
  - type: table
    name: Việc đang làm
    order:
      - file.name
      - trang_thai
```

Lưu tệp trong vault được chọn. Kiểm tra cú pháp YAML và đối chiếu tên thuộc tính với một ghi chú thực tế. Để kiểm tra bảng hiển thị, mở tệp bằng Obsidian với tiện ích lõi Bases đã bật. Nếu bảng trống, kiểm tra xem ghi chú có đúng giá trị lọc hay chưa.
