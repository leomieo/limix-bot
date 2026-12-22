# Vietnamese call service / Dịch vụ gọi tiếng Việt

## Tiếng Việt

Trong **Cài đặt → AI → Giọng nói và cuộc gọi → Dịch vụ**, chọn **Tiếng Việt (nội bộ)** trên thiết bị muốn gọi. Lựa chọn này không đổi mô hình của bot, nhà cung cấp giọng dùng để đọc ngoài cuộc gọi, hoặc lựa chọn trên thiết bị khác. Khi chưa cấu hình dịch vụ, mục vẫn hiện nhưng không chọn được. Nếu dịch vụ mất kết nối, không tự chuyển sang OpenAI, Azure hay Fish Audio. Người dùng đăng nhập Limix như thường lệ và cấp quyền mic khi bấm Gọi.

Mỗi workspace thử nghiệm cần ba biến phía máy chủ:

```text
LIMIX_LOCAL_STT_PORT=18084
LIMIX_LOCAL_CALL_TTS_PORT=18082
LIMIX_LOCAL_CALL_VOICE_ID=truc_ly
```

Cả hai cổng phải ở loopback trong cùng không gian mạng với tiến trình Limix. Không mở cổng mô hình hoặc API quản trị ra Internet. Không đưa khóa vận hành vào giao diện, tệp mã nguồn hoặc biến môi trường gửi tới trình duyệt.

Trên Mini LT, có thể dùng `pve-stdio.py` trong một lệnh SSH cưỡng chế, chỉ dành cho khóa chuyển tiếp tiếng nói và địa chỉ nguồn của VM103. Ghim khóa nhận diện Proxmox đã đối chiếu; giới hạn khóa chuyển tiếp bằng `restrict`, `from` và `command`. Không dùng khóa này như một khóa quản trị. Chép mã vào thư mục do root sở hữu và không cho tài khoản dịch vụ sửa. Chạy `namespace-relay.py` phía VM103 trong đúng không gian mạng của container Limix thử nghiệm, bằng `nsenter --target PID --net`; giữ khóa dịch vụ ngoài container. Kiểm tra lại PID và nhãn workspace mỗi khi container đổi; dừng relay khi hết thử nghiệm. Chỉ đặt ba biến trong override Compose của workspace đã duyệt.

Trước khi bật: thử mẫu tổng hợp có cả nghe lẫn đọc, xác nhận không đổi cấu hình giọng trừ chế độ Gọi, rồi thử mic/loa thật và chen lời. Gỡ ba biến và dừng relay là cách tắt thử nghiệm; không ảnh hưởng dữ liệu bot.

## English

Choose **Vietnamese (local)** under **Settings → AI → Voice and calls → Service**. The device keeps its call preference separately from regular readout and bot model settings. The option stays visible but unavailable until the server is configured. Do not substitute a hosted audio service when local audio fails.

Set the three variables above in the approved test workspace, not globally. The two fixed loopback ports must be accessible from the app's own network namespace. The optional Proxmox relay uses a dedicated strict-pinned SSH identity, a source-restricted forced command with no shell or forwarding rights, guest ID 100, and only the two loopback speech ports. The VM-side relay listens only within the selected container's namespace. Do not publish the upstream ports or put the private identity in the app. For teardown, remove the workspace override and close the relay. Verify synthetic round-trip audio and test a real microphone, speaker, interruption, and hang-up before marking the service ready.
