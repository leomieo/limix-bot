# API giọng nói theo tài khoản Limix

Vào https://vc.limixmedia.com để mở **Quản lý tài khoản · API giọng nói**, rồi đăng nhập bằng tài khoản Limix Bot. Tạo một khóa cho cả nghe và đọc. Khóa đầy đủ chỉ hiện khi tạo hoặc cấp lại; cấp lại vô hiệu khóa trước, thu hồi ngắt quyền gọi mới. Hạn mức là 30 yêu cầu/phút cho cả hai chức năng cộng lại.

- `POST /v1/transcribe`: gửi dữ liệu PCM16 mono 16 kHz (0,1–12 giây) với `Content-Type: application/octet-stream`; nhận JSON có trường `text`.
- `POST /v1/audio/speech`: gửi JSON `input` (tối đa 500 ký tự), `voice` (mặc định `truc_ly`), `response_format` (`wav` hoặc `pcm`); nhận âm thanh.
- Gửi khóa qua `Authorization: Bearer …` từ ứng dụng khách. Không đặt khóa trong URL, mã nguồn trình duyệt hoặc nhật ký.
- Chế độ Gọi tiếng Việt tích hợp trong Limix vẫn dùng kết nối riêng và không yêu cầu khóa theo tài khoản.

## Cấu hình cho máy khách

- Địa chỉ gốc: `https://vc.limixmedia.com`. Hệ thống dùng HTTPS chuẩn (cổng 443).
- Đọc: `https://vc.limixmedia.com/v1/audio/speech`.
- Nghe: `https://vc.limixmedia.com/v1/transcribe`.
- Mỗi ứng dụng giữ khóa ở máy chủ hoặc kho bí mật cục bộ. Không nhập khóa công khai vào cấu hình dịch vụ gọi nội bộ của Limix.

## Vận hành

Triển khai migration D1 `0027_limix_voice_keys.sql` và Worker có đường dẫn mới trên `bot.limixmedia.com`. Dùng một bí mật riêng cho kết nối CT100 → Worker. Worker chỉ lưu dấu vân tay khóa của người dùng, không lưu khóa rõ. Sau khi đường đăng nhập quản lý hoạt động, cài `public-gateway.py` vào dịch vụ TTS hiện có trên CT100, với credential bổ sung `voice-gateway-secret`. Giữ credential khóa TTS cũ và cổng loopback 18083. Chỉ công bố hostname vc.limixmedia.com cho cổng này trong DNS và ingress của tunnel CT100. Không đổi kết nối riêng dành cho cuộc gọi Limix.

Để quay lui, khôi phục script và cấu hình dịch vụ TTS trước đó, rồi chọn lại phiên bản Worker cũ. Không cần xóa bảng D1. Không giảm kiểm tra xác thực để phục hồi đường công khai.
