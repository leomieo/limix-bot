# REA Video Hybrid Plugin (Limix)

## Tiếng Việt

Gói `limix.rea-video` 1.0.0 dành cho Limix Bot chạy local trên Windows. Đây là gói **Plugin kết hợp** dùng bộ REA Video đã cài, không phải kho plugin thứ hai và không cần tự cài tool trong mỗi cuộc hội thoại.

### Cài và cấp quyền một lần

1. Trong Limix Bot, vào **Plugin → Máy chủ MCP → Quản lý kết nối MCP**. Nhập cấu hình stdio `rea-video-mcp.local.json` (file mẫu được tạo riêng trong thư mục Import của dự án REA-Video, không commit file cấu hình máy vào Git). Kiểm tra lại `--input-root`: chỉ cấp đúng thư mục chứa video muốn cho bot đọc; `--report-root` phải là thư mục riêng đã tồn tại, không được nằm trong cây input. Không chia sẻ root cả ổ đĩa. Để server tắt cho bot khác nếu không cần.
2. Bấm kiểm tra kết nối; danh sách phải có đủ 6 công cụ REA. Sau đó bật server cho bot cần phân tích.
3. Vào **Plugin Studio**, nhập `rea-video.json`, kiểm tra manifest và gửi duyệt. Duyệt đúng mã SHA, gán plugin cho **Limix AI Video Creator** và bật. Đây là bước quản trị thật; file JSON không tự cấp quyền.
4. Gửi bot: “Dùng Plugin REA Video phân tích file [tên video trong thư mục cấp quyền]”. Bot phải chạy probe, start, status, report và frame trực tiếp; không mở Explorer/PowerShell. Nếu chưa có phân tích, báo lỗi cụ thể, không kết luận từ metadata. Quyền đọc/ghi/công cụ vẫn theo mode của bot; plugin không vượt qua phê duyệt và không hứa không bao giờ hỏi quyền.
5. Kết quả được ghi vào thư mục reports theo mã UUID. Công cụ chỉ truy xuất job của phiên MCP đang chạy. Nếu lượt bị dừng, dữ liệu đã ghi có thể còn trên đĩa; kiểm tra trước khi chạy lại. Không bật VLM/ASR/OCR/stems từ wrapper này; bản phân tích đầy đủ các lớp đó cần mở rộng qua công cụ rõ phạm vi. Không tự upload video.

### Source, bảo mật và kiểm thử

- Source chính `examples/hybrid-plugin/rea-video-server.mjs`, `rea-video.json`, `rea-video-smoke.py`; bản mirror `limix/overlay/examples/hybrid-plugin/`.
- REA Video upstream `JuneYaooo/rea-video`, commit `3669923645e3953632e7406a57fb883e0ba8a6e0`, Apache-2.0; giữ nguyên các references upstream trong thành phần resources có nhãn informational. Các tool schema và core skill dùng tiếng Anh. Lớp hướng dẫn riêng tiếng Việt.
- Executable và hai root do người quản trị cung cấp; tool không nhận lệnh shell, URL, cờ tùy ý hoặc đường dẫn output tùy ý. Input chỉ video tương đối trong root local, cấm traversal/ADS/link và kiểm tra kích thước/thời lượng. File report/ảnh chỉ do job hiện tại tạo. Bật UTF-8, spawn không qua shell, Windows hide; dữ liệu nguyên gốc giữ nguyên. Đây là giới hạn ứng dụng trên desktop tin cậy, không phải sandbox mã độc đa người thuê. Không cấp root chứa dữ liệu nhạy cảm.
- 512 MiB, 10 phút video, mỗi chiều tối đa 4096px; một job xử lý cùng lúc và tối đa 16 job mỗi phiên. Giới hạn frame 1 MiB phù hợp khung MCP 2 MiB.
- Test: `node --check examples/hybrid-plugin/rea-video-server.mjs`; `python examples/hybrid-plugin/rea-video-smoke.py` (tạo video thử không có âm thanh bằng FFmpeg, chạy probe/analysis/report/frame, từ chối đường dẫn sai/cờ lạ và kiểm tra chống lặp).
- Manifest dùng schema hiện có; không chỉnh setting phê duyệt toàn hệ thống. Phải kiểm thử live bot sau khi import; không coi smoke test độc lập là bot đã được cài plugin. Không tự phát hành bản app.

### Logo chinh thuc
Bản nguồn 1.0.1 thêm icon REA Video chính thức vào registry và giao diện Limix; chỉ nhập file 1.0.1 sau khi cài bản app hỗ trợ icon. Bản 1.0.0 để nhập app hiện tại dùng icon video chung. Logo REA Video được lấy từ kho JuneYaooo/rea-video docs/brand/app-icon.svg, không phải tài sản riêng của Limix Media.

## Bản 1.1.0: cài một lần trên máy mới (Windows)

Sau khi duyệt gói REA Video 1.1.0 trong bản Limix hỗ trợ mới, Kho Plugin tự hiển thị mục Thiết lập REA Video đầy đủ. Bấm **Cài phần còn thiếu**. Bộ cài gắn với ID REA Video cố định: kiểm tra Node/FFmpeg; tạo môi trường uv riêng; cài gói upstream OCR/ASR đã pin; tải mô hình và xác minh checksum; thử chạy OCR, đọc model ASR, VAD và tách âm. Chỉ khi kiểm thử đạt mới báo bộ local sẵn sàng; lần tiếp theo dùng lại. Chọn thư mục video riêng → tạo kết nối MCP → thử và bật → cấp cho bot cần dùng. Không cần chạy PowerShell mỗi lần. Không tự bật API VLM hoặc dịch vụ trả phí. ASR gốc SenseVoice không xác nhận hỗ trợ tiếng Việt; báo kết quả thực tế, không đoán. 

Trên bản Limix hiện tại chưa có UI này: có thể nhập thủ công rea-video-1.1.0-full-compat.json và rea-video-mcp.full.local.json trong thư mục Import trên PC đã cài đủ; bản chính 1.1.0-full dùng logo tím và cần bản Limix mới. Không chia sẻ cấu hình local chứa đường dẫn PC sang máy khác; bản mới tự tạo cấu hình sau khi chọn thư mục. 
