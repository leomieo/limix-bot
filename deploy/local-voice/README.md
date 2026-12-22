# Vietnamese call service / Dịch vụ gọi tiếng Việt

## Tiếng Việt

Trong **Cài đặt → AI → Giọng nói và cuộc gọi → Dịch vụ**, chọn **Tiếng Việt (nội bộ)** trên thiết bị muốn gọi. Lựa chọn này không đổi mô hình của bot, nhà cung cấp giọng đọc ngoài cuộc gọi hoặc lựa chọn trên thiết bị khác. Nếu chưa có dịch vụ, mục vẫn hiện nhưng không chọn được. Khi mất dịch vụ, không tự chuyển sang OpenAI, Azure hay Fish Audio. Người dùng đăng nhập Limix như thường lệ và chỉ cấp quyền mic khi bấm Gọi.

Mỗi workspace thử nghiệm cần ba biến phía máy chủ:

```text
LIMIX_LOCAL_CALL_API_PORT=18085
LIMIX_LOCAL_CALL_VOICE_ID=truc_ly
LIMIX_LOCAL_CALL_API_KEY=<khóa dịch vụ đọc từ tệp môi trường được bảo vệ>
```

Trên CT100, chạy `call-gateway.py --key-file /đường/dẫn/được/bảo/vệ` dưới tài khoản dịch vụ không được đăng nhập. API chỉ lắng nghe `127.0.0.1:18085`. Một khóa Bearer áp dụng cho cả `/v1/transcribe` và `/v1/audio/speech`; yêu cầu thiếu hoặc sai khóa bị từ chối. PhoWhisper và VieNeu giữ hai cổng loopback riêng. Không nối bộ nhận dạng vào cổng TTS công khai cũ và không gửi khóa tới trình duyệt.

Mạng của container Limix cũng phải thấy API tại `127.0.0.1:18085`. Phía Proxmox, dùng `pve-stdio.py` làm lệnh cưỡng chế riêng cho relay, giới hạn địa chỉ nguồn VM103, bật `restrict`, giữ tệp root sở hữu, và ghim khóa nhận diện Proxmox. Khóa SSH của relay chỉ được chạy lệnh `voice`, không thể dùng để quản trị hoặc chuyển tiếp tùy ý. Phía VM103, `watch-namespace.py` theo dõi PID và nhãn của đúng workspace để chạy `namespace-relay.py` trong không gian mạng của container đó. Khóa SSH và tệp môi trường chứa khóa API nên ở ngoài dữ liệu bot, quyền `0600`. Chỉ đưa tệp môi trường vào override Compose của workspace đã duyệt khi phiên bản hỗ trợ API đã sẵn sàng.

Trước khi bật: thử cả nghe và đọc qua API với nội dung tổng hợp, xác minh thiếu/sai khóa trả 401, rồi thử bằng mic/loa thật, chen lời và gác máy. Để tắt, gỡ cấu hình ở workspace và dừng relay; không cần xóa dữ liệu bot.

## English

Choose **Vietnamese (local)** under **Settings → AI → Voice and calls → Service**. The device's call preference is independent from regular readout and the bot model. Missing local services never cause a hosted fallback.

Run `call-gateway.py` on CT100 as an unprivileged, noninteractive service with an owner-only key file. The single authenticated loopback endpoint serves both fixed speech operations. Use the optional source-restricted, pinned SSH relay to expose it only inside the intended Limix container network namespace. `watch-namespace.py` tracks the exact container through restarts. Keep both the relay identity and the shared API key in owner-only host files, outside bot data and the browser. Configure the three variables above only in the designated workspace. Verify an authenticated synthetic round trip and physical microphone, speaker, interruption and hang-up before enabling a normal rollout.
