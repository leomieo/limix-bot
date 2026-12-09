# Kiểm chứng Bộ công nghệ sáng tạo bằng AI

Chạy từ checkout Limix Bot. Mỗi bài khởi chạy máy chủ và dữ liệu riêng, dùng URL ngẫu nhiên do fixture trả về. Engine mặc định là mô phỏng. Nhật ký máy chủ còn lại sau khi fixture đóng.

## Mẫu bot, plugin và chạy công cụ

```powershell
node node_modules/vitest/vitest.mjs run server/creative-stack.e2e.test.ts --silent=false
$env:LIMIX_VERIFY_CREATIVE_FFMPEG = (Get-Command ffmpeg).Source
node node_modules/vitest/vitest.mjs run server/creative-stack.e2e.test.ts --silent=false
```

Lần đầu kiểm tra host thiếu FFmpeg, xuất SRT và nguồn cảnh. Lần sau cung cấp đúng binary FFmpeg vào fixture để kiểm tra H.264 và xuất hai MP4 thật. Test kiểm tra cả bảy mẫu, mặc định hỏi quyền, không điều khiển máy, phiên bản plugin được chia sẻ, quyền riêng mỗi bot, danh mục Skill ngắn và tra bảng màu theo yêu cầu. Luồng website nối Designer, Web Builder và Auditor. Luồng video nối Video Creator và Animator. Fixture kiểm tra bytes và SHA-256 của tệp thực tế ở từng chat, sự trở lại của kết quả bàn giao và không tạo tệp mới khi gọi lặp trong một lượt. Bài test cũng thử mã mẫu sai, hai mẫu xung đột, máy ghép cặp, lời gọi thiếu bearer, thao tác ngoài quyền và đầu vào HTML chứa thẻ script.

Đây là kiểm thử giao thức và hệ thống kết xuất. Engine thử nghiệm chọn lời gọi theo kịch bản nên kết quả không đo chất lượng tự điều phối của model thật.

## Giao diện và kích thước trang

```powershell
$env:OMB_CDP_CHROME = "C:\Program Files\Google\Chrome\Application\chrome.exe"
node --experimental-strip-types scripts/verify-creative-stack-ui.ts
```

Test dùng renderer thật với Chrome headless và profile tạm. Mở **Bản mẫu**, tìm nhóm tiếng Việt, kiểm tra đủ bảy thẻ và trạng thái chưa cài FFmpeg, rồi tạo Web Builder bằng dialog thật. Preview HTML do renderer sáng tạo tạo được đo ở 320 và 1280 px. Kiểm tra trang không tràn ngang và phím Tab tới liên kết đầu tiên. Hai lệnh tiếp theo kiểm tra gallery kể cả khi không có Chrome và cấu trúc của cả bảy Hybrid Skills.

Chrome cũng mở **Bản mẫu Nhóm**, thêm Creative Stack và xác nhận phòng chat mở với đủ bảy thành viên. `server/creative-team.e2e.test.ts` kiểm tra bản xem trước bị sửa bị từ chối, quyền plugin được gán theo vai trò, và UI Designer gửi một tệp hệ thiết kế thật từ phòng chat.

```powershell
node node_modules/vitest/vitest.mjs run src/components/industry-gallery.test.ts src/lib/create-configured-bot.test.ts src/lib/ready-bots.test.ts
Get-ChildItem skills -Directory -Filter 'creative-*' | ForEach-Object {
  python -B skills/limix-bot-factory/scripts/bot_factory.py skill-check --path $_.FullName
}
```


## Bản server đóng gói

Sau khi build server, đặt `LIMIX_VERIFY_CREATIVE_BUNDLE=1` và trỏ `LIMIX_VERIFY_CREATIVE_FFMPEG` vào FFmpeg để chạy lại ca E2E trên `dist-server/index.js`. Bài thử xác minh server bundle, kỹ năng, cầu nối MCP và đầu ra mà không cài bộ Electron vào máy.

## Kết nối ngoài, ghép âm thanh và model thật

Fixture E2E nạp MCP qua Kho Plugin và kiểm tra giới hạn công cụ của từng bot. Bài thử Figma dùng máy chủ mô phỏng. Để kiểm thử trên Figma thật, cần một kết nối có quyền đọc file thử nghiệm. Đặt `LIMIX_VERIFY_CREATIVE_REMBG_PYTHON` và `LIMIX_VERIFY_CREATIVE_REMBG_MODEL` để chạy model tách nền thật. Bài thử tải PNG từ chat rồi đo alpha để xác nhận ảnh có vùng trong suốt và vùng giữ lại. Khi có FFmpeg, bài thử tạo hai nguồn WAV và đo cả hai tần số sau khi giải mã MP4 để kiểm tra lời thoại lẫn nhạc nền. FFprobe xác nhận codec H.264 và AAC nếu có sẵn.

Script `scripts/verify-creative-blender.ts` nhận ba đường dẫn đến Blender portable, Python chứa `mcp-for-blender==2.5.2` và `blender_mcp/bundled/addon.py`. Script mở Blender headless, điều phối hàng đợi addon trên luồng chính, chạy server MCP thật và kiểm tra bot đọc đối tượng đã tạo trong cảnh fixture. Đường kiểm thử này không dùng trình điều khiển GUI.

Script `scripts/verify-creative-stack-live.ts` dùng `LIMIX_CREATIVE_LIVE_URL`, `LIMIX_CREATIVE_LIVE_KEY` và `LIMIX_CREATIVE_LIVE_MODEL` cho một provider hỗ trợ Chat Completions và tool calls. Đặt thêm `LIMIX_VERIFY_CREATIVE_FFMPEG` và `LIMIX_VERIFY_CREATIVE_FFPROBE`. Script tạo riêng bot, WAV tổng hợp và lời nhắc tiếng Việt. Chỉ đạt khi bot đã chọn đúng model, nhận được biên nhận MCP khớp SHA-256 của tệp tải từ chat và FFprobe xác nhận MP4 dọc có audio.

Với provider chỉ phục vụ giao thức Codex, đặt thêm `LIMIX_CREATIVE_LIVE_CODEX_CLI` trỏ tới CLI Codex đã cài. Lượt này chỉ dùng dữ liệu tổng hợp. Fixture cấp thêm quyền công cụ native để driver tương thích. Mẫu Creative mặc định yêu cầu driver có thể tắt toàn bộ các công cụ native.

Trên nền Limix Bot 0.3.172, lượt kiểm thử GPT‑6.1 Sol gọi `creative_artifact` và xuất `preview.mp4` 360 × 640, 12 khung hình, H.264 và AAC. SHA-256 của tệp tải từ chat khớp biên nhận MCP. Blender 4.5.17 đọc được `LimixFixtureCube` qua MCP thật, còn lệnh thực thi Python bị từ chối. U²-NetP chạy trên CPU và trả PNG 192 × 192 có alpha qua chat.
