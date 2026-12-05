# Thư mục làm việc trên Google Drive và Mini LT VM106

Trong cài đặt bot hoặc phòng nhóm, mở **Thư mục làm việc → Thêm thư mục làm việc**. Có thể thêm nhiều thư mục từ các nguồn khác nhau. Gỡ thư mục khỏi danh sách sẽ gỡ cấu hình truy cập cho các lượt sau. Thư mục chính vẫn là nơi bot chạy lệnh với đường dẫn tương đối. Hãy dùng đường dẫn đầy đủ khi yêu cầu bot làm việc trong một thư mục bổ sung.

- **Máy local** dùng đường dẫn của máy đang chạy Limix Bot local. Có thể chọn bằng hộp thoại trên ứng dụng desktop.
- **Máy Cloud** dùng đường dẫn mà tiến trình Limix Bot trên Cloud nhìn thấy.
- **Google Drive** dùng thư mục đã được gắn bởi ứng dụng hoặc dịch vụ Google Drive trên máy chạy Limix Bot. Kết nối Google Drive ở mục Ứng dụng kết nối cấp công cụ truy cập theo API và quản lý đăng nhập riêng với ổ đĩa của hệ điều hành.
- **Ổ đĩa Cloud (Mini LT VM106)** dùng thư mục dự án được xuất từ ổ đĩa đã có trên VM106. Có thể dùng giao thức chia sẻ hiện tại của VM, chẳng hạn SMB hoặc NFS, để gắn ổ đĩa vào máy chạy Limix Bot.

## Tại máy local hoặc máy chủ tự quản lý

Gắn từng ổ bằng tài khoản mà tiến trình Limix Bot có thể đọc hoặc ghi theo quyền mong muốn. Đặt biến môi trường sau cho tiến trình Limix Bot, rồi khởi động lại ứng dụng hoặc dịch vụ.

| Nguồn | Biến môi trường |
| --- | --- |
| Google Drive | `LIMIX_GOOGLE_DRIVE_ROOT` |
| Ổ đĩa Cloud (Mini LT VM106) | `LIMIX_CLOUD_DRIVE_ROOT` |

Dùng đường dẫn tuyệt đối đến một thư mục dự án **bên trong** ổ đã gắn. Khi kết nối mất, thư mục này cần biến mất cùng ổ để Limix Bot không ghi vào thư mục cục bộ trống ở điểm gắn. Trên Windows, đường dẫn UNC có thể dùng được khi tài khoản chạy Limix Bot đã có quyền truy cập thư mục chia sẻ.

## Tại máy chạy Limix Bot Cloud

Trên máy chạy container Cloud, gắn phần lưu trữ dự án đã xuất từ VM106. Với Google Drive, dùng phần lưu trữ dự án của tài khoản đã kết nối trên máy chạy container. Cấp cho người dùng hệ điều hành của container quyền tương ứng tại từng thư mục.

Đặt `LIMIX_WORKING_STORAGE_DIR` cho dịch vụ quản lý Cloud, trỏ đến một thư mục cấu hình do quản trị viên của máy chủ quản lý. Tạo `<workspace-id>.yaml` trong thư mục đó cho đúng workspace. Ví dụ khi đã có cả hai ổ:

```yaml
services:
  home:
    environment:
      LIMIX_GOOGLE_DRIVE_ROOT: /mnt/limix-google-drive/projects
      LIMIX_CLOUD_DRIVE_ROOT: /mnt/limix-cloud-drive/projects
    volumes:
      - type: bind
        source: /srv/limix-storage/google-drive
        target: /mnt/limix-google-drive
        bind:
          create_host_path: false
      - type: bind
        source: /srv/limix-storage/vm106
        target: /mnt/limix-cloud-drive
        bind:
          create_host_path: false
```

Thay đường dẫn ở máy chủ và tên thư mục dự án theo ổ đã gắn. Nếu chỉ có một nguồn, cấu hình đúng một biến và một bind mount. Tệp cấu hình áp dụng theo ID workspace khi dịch vụ quản lý khởi tạo hoặc tạo lại container. Dữ liệu trên các ổ này có vòng đời và bản sao lưu do hệ thống lưu trữ quản lý.
