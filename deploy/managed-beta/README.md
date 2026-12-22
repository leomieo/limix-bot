# Limix Cloud managed runtime

[Tiếng Việt](#tiếng-việt) · [English](#english)

## Tiếng Việt

Mỗi máy Cloud được cấp phát có vùng lưu trữ và phiên đăng nhập riêng. Bot có thể nhận tin từ kênh đã kết nối khi môi trường của bot đang chạy và có mạng. Nếu tự vận hành trên Windows, xem [hướng dẫn Limix Cloud Server](../windows-server-app/README.md).

Máy chủ có thể kiểm tra bản cập nhật định kỳ. Máy Cloud đang bận sẽ được hoãn cập nhật. Hệ thống tạo bản sao dữ liệu trước khi đổi image và thử khôi phục nếu bản mới không khởi động. Cần đủ chỗ lưu bản sao và có thể gián đoạn ngắn.

## Cập nhật từ giao diện

Cập nhật mã trình quản lý Cloud trên máy chủ một lần để hỗ trợ giao thức mới, cùng phiên bản máy Cloud có giao diện mới. Chủ hoặc quản trị viên mở **Cài đặt → Chung → Cập nhật**, bấm kiểm tra để máy chủ tìm bản ổn định, hiển thị ghi chú và tải gói đã xác minh. **Cập nhật** yêu cầu cài đúng bản đã tải, chỉ cho máy hiện tại. Nếu đang có bot, cuộc gọi hoặc tác vụ bận, yêu cầu chờ; quy trình sao lưu và khôi phục không đổi. Chỉ tải gói không khởi động lại máy.

Trình quản lý tự kiểm tra thông tin bản phát hành mỗi 3 tiếng, kể cả khi không ai mở giao diện. Quét nền không tải gói, không cài và không khởi động lại máy. Bấm Kiểm tra bản cập nhật để tải ngay; gói tải sẵn giữ tối đa 24 giờ để chờ bạn bấm Cập nhật. Nếu ứng dụng Cloud chưa phát hiện trình quản lý mới, giao diện không cung cấp nút cài và không được cấp quyền truy cập Docker.

## English

Each provisioned Cloud machine has separate storage and sign-in sessions. Bots can receive messages from connected channels while their environment is running and online. For hosting on Windows, see the [Limix Cloud Server guide](../windows-server-app/README.md).

The host checks release information every three hours without downloading or installing an image. Check for updates in Settings to download the verified package, then explicitly choose Install update. Updates are deferred while a Cloud machine is busy. The host takes a data snapshot before replacing the image and attempts recovery if the new version fails to start. Allow disk space for snapshots and a brief interruption.

### Tiến độ sao lưu cập nhật / Update backup progress

Tiến độ được tính theo số byte của luồng TAR dữ liệu đã xử lý, không theo thời gian.
Bước đo ban đầu không hiện phần trăm. Sau khi ghi xong tệp nén mới hiện 100%; bước
kiểm tra bản mới và khôi phục vẫn tách riêng. Proxy đọc trạng thái từ volume riêng
ngay cả khi ứng dụng Cloud đang dừng.

Progress counts actual archive-input bytes. Measuring is indeterminate. 100% means
the compressed backup was finalized, not that the upgrade succeeded. Deploy the
host manager and its managed image together, setting LIMIX_HOME_IMAGE to the new
verified managed image. The first host restart replaces the wake proxy to add its
read-only progress volume; schedule it in a maintenance window. Older proxies
fall back to the existing update status. A workspace's owner-issued ticket permits
only its current numeric backup status, not its files or update controls.
