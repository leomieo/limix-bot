# Limix 3D Creator

## Cài đặt và sử dụng

1. Trên máy chạy Limix Bot, dùng Node.js 24 và chạy `npm run setup --prefix skills/sculta-modeling/engine` một lần. Trình cài đặt dùng `npm ci --ignore-scripts`, đọc checksum trong lockfile và đặt runtime theo phiên bản trong thư mục riêng của tài khoản chạy host. Lệnh chạy lại được với cùng bản đã cài. Geometry worker dùng runtime đã cài kể cả khi máy mất mạng.
2. Trong **Bản mẫu → Khám phá → Bot dựng sẵn**, tìm **Limix 3D Creator** và chọn **Dùng mẫu**. Chọn AI Model trong tab Model. Ở phần danh tính, xác nhận trạng thái Sculta và đặt đơn vị, thư mục con trong workspace của bot, định dạng, kích thước PNG, số lần sửa và ngân sách engine. Mặc định là mm, STL kèm GLB, 512 px, 10 giây, 128 MiB WASM và 3 lần sửa.
3. Nhắn “Tạo khối lập phương cạnh 20 mm, xuất GLB và STL”. Khi hình học sẵn sàng, chọn nút **Xem mô hình 3D** cạnh tệp GLB ngay trong chat. Kéo chuột trái để xoay, kéo chuột phải để dịch, cuộn để zoom. Các nút cho phép đặt lại góc nhìn, bật lưới, bật khung dây và tải tệp. PNG bốn góc vẫn có trong kết quả. Khi cuộc trò chuyện có nhiều GLB, chọn tệp hoặc phiên bản khác ngay trong trình xem. Danh sách lấy từ các tin nhắn đang mở. Mỗi lần xem hoặc tải dùng quyền của chính tin nhắn chứa tệp đã chọn. Dùng mã phiên bản để yêu cầu “Tăng cạnh lên 25 mm”. Mỗi lần ghi thành công tạo thư mục phiên bản riêng có mã nguồn và báo cáo.
4. Để nhập mesh, đính kèm một tệp GLB, STL hoặc OBJ tối đa 4 MiB trong cùng tin nhắn. Ví dụ “Nhập mesh reference.glb, dùng mm”. Với STL và OBJ, xác nhận đơn vị nếu cần kích thước chính xác. Chọn mã phiên bản được trả về khi muốn sửa hoặc xuất lại.
5. Để tắt plugin cho một bot, bỏ kỹ năng `sculta-modeling` trong Skills. Để gỡ engine dùng `npm run remove --prefix skills/sculta-modeling/engine` trên tài khoản đã cài. Các bản xuất trong workspace được giữ lại. Khi có bản ghim tiếp theo, cần cập nhật lockfile, thử lại bộ kiểm tra và kiểm chứng nâng cấp trước khi phân phối.

## Kiến trúc

Bot mẫu `limix-3d-sculta` được đăng ký trong danh mục sẵn có. Luồng tạo bot qua API dùng cấu hình riêng và bật bundled skill. Plugin `limix.sculta-3d` dùng cổng MCP theo phiên và quyền của Limix Bot. Máy chủ plugin khám phá schema MCP chính thức và chỉ cung cấp tám wrapper có schema giới hạn. Worker Node dùng bản Rust/WASM chính thức qua API Sculta. CLI `spec` nạp cú pháp khi được hỏi. Tài liệu workflow lấy nguyên bản từ gói đã ghim, song song với các ghi chú in 3D và vật liệu do Limix Bot cung cấp. API model dùng tiền tố chỉ dẫn ổn định và nạp tham chiếu theo nhu cầu.

Mỗi bot có workspace và tùy chọn riêng. Công cụ nhận mã hoặc ID phiên bản, không nhận đường dẫn tùy ý. Khi nhập, công cụ chỉ nhận tên chính xác của mesh đính kèm trong tin nhắn người dùng hiện tại ở chat trực tiếp. Worker nhận byte qua bộ nhớ. Kết quả giữ bản mesh nguồn trong phiên bản để các bước xác thực, chỉnh sửa và xuất lại có cùng đầu vào. Node permission giới hạn đọc của worker và WASM không có host imports. Ghi tệp đi qua thư mục tạm và rename theo UUID, sau khi kiểm tra hình học và dung lượng. Công việc hình học có timeout, hủy tiến trình và giới hạn bộ nhớ tuyến tính WASM. Báo cáo ghi invariants và lint. Log công cụ chỉ ghi tên, trạng thái và thời lượng. Lỗi lặp và số lần sửa được chặn trong phiên MCP. Giới hạn CPU ở host là thời gian chạy tiến trình, chưa có CPU quota theo bot hoặc giới hạn RSS tổng cho Node. Host có BotBox bật sẽ không mount runtime host này.

## Phiên bản và giấy phép

Gói `sculta-3d@0.4.6` có checksum trong `skills/sculta-modeling/engine/package-lock.json` và npm gitHead `c2d1aa94b5be42c4445678d0114efd30eaaed51a`. Tag Git `v0.4.6` cũ vẫn dùng tên Forma. API và script ở đây dùng đúng gói npm đã đổi tên. Gói khai báo GPL-3.0-or-later, cung cấp LICENSE, skill gốc và WASM, và không khai báo dependency npm. Rust có dependency riêng trong Cargo.lock. Tham chiếu upstream giữ tại hồ sơ kỹ thuật này. [Mã nguồn commit ghim](https://github.com/wrong-nebula/sculta/tree/c2d1aa94b5be42c4445678d0114efd30eaaed51a) · [Tài liệu setup](https://raw.githubusercontent.com/wrong-nebula/sculta/main/docs/agent-setup.md) · [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html)

Runtime được tải riêng qua npm, chạy trong tiến trình riêng. Trước phát hành thương mại hoặc đóng gói kèm, cần đánh giá cách tích hợp và các nghĩa vụ về thông báo bản quyền, giấy phép, mã nguồn tương ứng và khả năng cài bản sửa đổi tùy cách phân phối.

## Kiểm thử

- `node --test scripts/testing/sculta-modeling.mjs` có 12 ca, trong đó ca nhập mesh dùng cả GLB, STL và OBJ, kiểm đơn vị và sửa lại geometry từ mesh đã lưu. Linux dùng container `--network none`. Các ca tạo hộp vít bốn lỗ, bánh răng xuyên tâm, bàn năm chi tiết, bình trang trí, khối lập phương 20 mm, sửa thành 25 mm, kiểm GLB, STL, 3MF, STEP, OBJ, PNG và SVG, lỗi cú pháp, chặn lặp, hủy, bộ nhớ, timeout, workspace và đồng thời.
- `server/sculta-bot.e2e.test.ts` kiểm qua API và cổng MCP của một Limix Bot cô lập. Tạo bot từ mẫu, nhận diện engine, tạo tệp thật từ yêu cầu tiếng Việt, tách bot thứ hai, bật và gỡ kỹ năng. Đặt `SCULTA_TEST_PACKAGE` trỏ tới gói npm đã cài nếu test runner dùng home riêng.
- `server/sculta-inference.e2e.test.ts` chạy thật Qwen2.5-Coder-0.5B-Instruct trên CPU với quyền truy cập Hub tắt. Fixture đóng gói chuỗi Sculta-Pipe do model sinh thành function call OpenAI-compatible, đi qua thẻ duyệt công cụ, kiểm tệp và tải GLB qua quyền của đúng tin nhắn. Model sinh `part = box(32,18,6)` từ câu tiếng Việt. Nhà cung cấp loopback dùng mẫu xác định để chuyển kết quả công cụ thành câu trả lời. Bật bằng `SCULTA_TEST_INFERENCE=1`, đặt `SCULTA_TEST_PACKAGE` trỏ tới gói Sculta đã cài và `SCULTA_TEST_HF_CACHE` trỏ tới cache đã có checkpoint ghim trong `scripts/testing/sculta-local-inference.py`.
- Native Windows build từ commit ghim chạy `inspect` trên GLB thực và tái tạo kiểm tra flange của tài liệu chính thức với `WT=ok NM=0 B=0 g=5`, sáu mặt phẳng và năm bề mặt trụ. CLI WASM hỗ trợ `spec`, `eval`, `lint`, `render`, `draw`. Ở bản này, `inspect` trên tệp là lệnh native, còn wrapper dùng API WASM để đọc invariants.

- 55 ca Vitest khác đã qua, gồm danh mục Bản mẫu, hộp tạo bot, cổng MCP, tạo bot CSKH và kiểm tra hồi quy lớp cấu hình. Trình cài đặt đã chạy cài mới, chạy lại cùng bản ghim và gỡ trong home tạm. Kiểm tra danh mục bằng DOM fixture cũng nằm trong nhóm này.

### Kiểm tra giao diện đầy đủ

`scripts/testing/sculta-chat-ui.e2e.test.ts` chạy giao diện Limix Bot thật trên Chromium Headless Shell, app được proxy vào server tạm. Cấu hình dùng nhà cung cấp loopback để trả function call xác định, còn Sculta, quyền duyệt, API tệp, WebGL, trình tải xuống và tệp nhập đều chạy thật. Đặt `OMB_VERIFY_PLAYWRIGHT` tới module Playwright, `OMB_VERIFY_BROWSER_CHROME` tới Chromium và `SCULTA_TEST_PACKAGE` tới gói npm đã cài. Chạy `pnpm exec vitest run scripts/testing/sculta-chat-ui.e2e.test.ts`.

Fixture mở Bản mẫu, tạo bot, gửi yêu cầu tạo khối, bấm Allow once, xoay và zoom GLB trong chat, đổi lưới và khung dây, đặt lại camera, tải GLB qua trình duyệt, đính kèm lại rồi xác minh byte mesh nguồn trong phiên bản nhập. Fixture còn sửa chiều dài từ 32 lên 48 mm, đổi qua lại giữa các bản trong viewer và kiểm tra tệp tải xuống đúng bản được chọn. Yêu cầu tải bản mới bằng quyền của tin nhắn bản cũ bị từ chối. Ảnh chụp và GLB kiểm chứng nằm trong thư mục mà test in ra. Trên Windows, `server/message-file.test.ts` dùng junction để kiểm tra đường dẫn thoát workspace. Trên POSIX, bộ kiểm tra vẫn dùng symlink.

## Tệp

- Mẫu và tùy chọn dùng chung trong `shared/sculta-template.ts`, `shared/sculta-options.ts` và đăng ký tại `shared/ready-bots.ts`.
- Giao diện tại `src/components/ScultaOptions.tsx`, `LimixBotGallery.tsx`, `NewBotDialog.tsx`, locale Anh và Việt. Luồng tạo dùng `src/lib/bot-creation-draft.ts` và `src/lib/create-configured-bot.ts`.
- Mount MCP và cài skill dùng `server/sculta-tools.ts`, `server/routes/bots-create.ts`, `server/industry-care.ts`, `server/index.ts`. Adapter, worker, phụ thuộc ghim, Hybrid Skill và tài liệu theo chủ đề nằm dưới `skills/sculta-modeling/`.
- Kiểm thử nằm trong các tệp nêu trên, `scripts/testing/sculta-local-inference.py` và `src/components/industry-gallery.test.ts`. Overlay và patch tái dựng Limix nằm trong `limix/`. Viewer nằm trong `src/components/GlbFilePreview.tsx` và `GlbViewer.tsx`. Three.js MIT có giấy phép ở `public/three-LICENSE.txt`.

## Phần còn lại

Trình xem đọc GLB tự chứa tối đa 16 MiB qua quyền của đúng tin nhắn. GLB cần codec nén ngoài, texture từ URL hoặc WebGL không khả dụng sẽ hiện lỗi và giữ nút tải. Mesh nhập phải qua kiểm tra topology nghiêm ngặt. Workspace riêng cho phép chọn thư mục con. Chưa đo RSS hoặc CPU quota của tiến trình, chưa kiểm trên macOS, chưa kiểm bộ cài thương mại hay nâng cấp sang phiên bản Sculta khác. Mô hình Qwen kiểm chứng một yêu cầu tiếng Việt cụ thể với prompt fixture. Chất lượng xử lý yêu cầu tự do phụ thuộc model đã chọn. Với model trực tuyến, nội dung gửi qua API của nhà cung cấp.

Có thể mở rộng bằng GLB hợp chuẩn. Blender MCP xử lý rig và animation, Hullyeah xử lý mesh, BoneDry xử lý skeleton, Jolteon render, RootCause dựng môi trường, Remotion và HyperFrames dựng video. Các công cụ này là hướng tích hợp tùy chọn. Ví dụ đa engine upstream minh họa trao đổi Sculta, Hullyeah, BoneDry và Jolteon. [Ví dụ goal planner](https://github.com/wrong-nebula/sculta/tree/c2d1aa94b5be42c4445678d0114efd30eaaed51a/examples/goal-planner)
