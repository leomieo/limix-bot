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

## Chọn đường nội bộ hoặc công khai trong Limix

Trong Cài đặt → AI → Giọng nói và cuộc gọi, chọn Tiếng Việt (Limix Voice), rồi chọn Cổng API Limix Voice:

- Nội bộ: dùng đường chuyển tiếp riêng (ví dụ loopback 127.0.0.1:18085 trong container Limix trên VM103), không qua Cloudflare. Quản trị viên có thể cấu hình LIMIX_LOCAL_CALL_API_ORIGIN là origin HTTPS trên một IPv4 LAN được chỉ định (ví dụ https://192.168.1.100:18085). Máy chủ LAN phải có chứng chỉ hợp lệ cho IP đó, được hệ thống tin cậy. HTTP chỉ dùng với cổng loopback, không gửi khóa rõ qua mạng LAN.
- Công khai: chỉ dùng https://vc.limixmedia.com và khóa Limix Voice của tài khoản.
- Tự động: giữ hành vi của 0.3.190. Nếu chọn rõ Nội bộ hoặc Công khai, dịch vụ không tự chuyển đường khi cổng thiếu cấu hình hoặc gặp lỗi.

Không mở cổng CT100 ra Internet chỉ để bật chế độ nội bộ. Không dùng khóa công khai làm khóa chuyển tiếp.
