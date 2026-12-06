# Công cụ dòng lệnh của Limix Bot

## Cài và sử dụng

Bản tích hợp cần Node theo phiên bản của dự án và Docker chạy Linux containers trên máy chủ Limix Bot. Với Windows, dùng Docker Desktop ở chế độ Linux. Từ checkout đã có dependencies, chạy `pnpm run build` và `pnpm run build:server` để tạo giao diện và server. Cài ảnh đã ghim trên máy chạy server một lần.

```sh
docker pull python@sha256:c5ba3deef00c7758561a0f03c26f44f10589263d40e732b8748e0d1f38f6dd89
```

1. Mở **Plugin → CLI-Anything / Công cụ dòng lệnh**. Tìm LibreOffice, mở kết quả CLI-Hub và chọn **Kiểm thử và gửi duyệt lệnh tạo tệp ODT**.
2. Trong **Kiểm duyệt**, xem quyền, nguồn, ca kiểm thử, điểm và SHA-256. Chọn **Duyệt phiên bản này**. Mở **Danh sách**, chọn phạm vi bot hoặc nhóm rồi bật đúng phiên bản.
3. Trong chat của bot đó, yêu cầu “Tạo tệp ODT chứa đoạn văn này”. Tệp được đính kèm vào cuộc trò chuyện sau khi runtime đã mở lại gói ZIP, kiểm tra MIME, CRC và đối chiếu nội dung đoạn văn trong XML.
4. Để tạo công cụ, vào **Bản mẫu → Phát triển & Tự động hóa**, thêm **CLI Tool Builder**. Trong chat riêng, cung cấp mã nguồn và hai ví dụ đầu vào/đầu ra. Khi quyền soạn kỹ năng đang bật, bot dùng `cli_submit` để gửi bản chờ duyệt. Trong tab CLI, chủ sở hữu cũng có thể chọn bot để soạn nháp bằng model hiện có hoặc nhập hợp đồng JSON trực tiếp.
5. Ví dụ chạy ngoại tuyến nằm trong `examples/hybrid-plugin/cli-normalize-label.json`. Nhập manifest qua **Plugin Studio** hoặc dùng ví dụ đã điền sẵn trong tab CLI. Bộ dựng xác thực một hàm Python thuần với các phép biến đổi chuỗi được hỗ trợ. Hướng dẫn chi tiết nằm trong skill của Builder.

## Kiến trúc và quyền

Plugin Hub lưu các bản chờ duyệt, manifest đã cài, digest, kết quả đánh giá, gán bot/nhóm và 250 sự kiện gần nhất. Mỗi lượt chat dùng bearer do host cấp. Server lấy danh tính bot từ bearer, đối chiếu quyền MCP và phiên bản đang được gán trước khi chạy, rồi kiểm tra lại trước khi trả kết quả. Giao diện quản trị dùng cổng owner/admin của kho. Bot có quyền soạn chỉ gửi bản chờ duyệt và không có tool tự duyệt.

| Thành phần | Điểm tích hợp |
|---|---|
| Khám phá | Chỉ mục CLI-Hub ngoại tuyến, làm mới qua commit GitHub, tìm repository, dò tên chương trình trong PATH máy chủ. Các kết quả bên ngoài chỉ chứa metadata. |
| Builder | BotSpec của Factory, gallery tích hợp, English Core, hướng dẫn tiếng Việt và hàm sinh bản nháp trong Plugin Studio. |
| Runtime | Docker tạo container riêng mỗi lần chạy. Dùng venv tạm, người dùng 65534, rootfs chỉ đọc, mạng tắt, không gắn thư mục máy chủ, cấm tăng quyền và bỏ toàn bộ Linux capabilities. |
| Giới hạn | 64 MiB RAM, 0,5 CPU, 8 PID, tmpfs 8 MiB, tối đa 4 tác vụ đồng thời mỗi tiến trình server, thời hạn 20 giây với thời gian dọn dẹp riêng. Runtime hủy theo lượt chat, không tự thử lại. |
| Tool cho bot | `cli_discover` trả tối đa năm bản đã gán và năm ứng viên. `cli_submit` kiểm tra và gửi duyệt. `cli_transform` chỉ chấp nhận digest, ID và chuỗi đầu vào. Hợp đồng MCP cho từng công cụ nằm trong resource `mcp-contract`. |
| Phiên bản | Bản mới phải qua kiểm thử và phê duyệt. Chọn SHA cụ thể để chuyển bot. Bản đang dùng tiếp tục hoạt động trong khi bản mới chờ. |
| Đầu ra | Văn bản JSON hoặc biên nhận tệp ODT với số byte và SHA-256. Các lần gọi trùng trong một lượt dùng lại kết quả. Nhật ký thực thi ghi bot, plugin, phiên bản, thời điểm và kết quả, không lưu đoạn văn đã xử lý. |

`LIMIX_CLI_DOCKER` cho phép người vận hành chỉ định đường dẫn Docker CLI. Runtime dùng cấu hình Docker tạm không chứa registry credentials, không tự kéo image và chỉ gửi dữ liệu của lần gọi vào container. Socket Docker thuộc supervisor của host. Container chạy công cụ không được cấp socket này.

## Đánh giá và giới hạn

Bảo mật 25 điểm yêu cầu qua kiểm tra manifest và phép kiểm tra thật bên trong sandbox về UID, rootfs, capabilities, quyền tăng đặc quyền và interface mạng. Chức năng 25 điểm yêu cầu mọi ca kiểm thử đạt. Độ ổn định 15 điểm yêu cầu một ca chạy lại ở container khác. Tích hợp 15 điểm kiểm tra schema yêu cầu và kiểu kết quả. Hiệu năng 10 điểm khi cả phép đánh giá kết thúc trong 10 giây. Tài liệu 10 điểm kiểm tra các thành phần Hybrid. Ngưỡng mặc định là 85, chỉnh tại server bằng `LIMIX_CLI_MIN_SCORE`. Lỗi sandbox, kiểm thử chức năng, schema, digest hoặc cảnh báo của scanner chặn duyệt. Báo cáo Hurdle tuỳ chọn có verdict khác `pass` cũng chặn duyệt. Điểm đánh giá áp dụng cho các phép đo này.

Bản dựng hỗ trợ thật thao tác **tạo ODT một đoạn văn** của harness LibreOffice và các hàm biến đổi chuỗi giới hạn. Tìm thấy Blender, GIMP, Inkscape hoặc một repository không cấp quyền cài hay chạy nó. Tính năng tìm trong PATH kiểm tra tên file chương trình trên host, không xác nhận chương trình đó hoạt động trong môi trường của bot. Trình dựng chưa tự chuyển API bất kỳ, ứng dụng GUI đóng hoặc bộ dependencies tùy ý thành CLI. Chưa có bộ cài chung cho toàn bộ CLI-Hub, quét CVE liên tục cho image, đo token từ nhà cung cấp hoặc benchmark so sánh mọi phương thức định tuyến. Giao diện dùng hàng chờ và lịch sử của Plugin Hub. Các trạng thái vòng đời riêng như Deprecated và Quarantined chưa có bộ quản lý độc lập.

## Kiểm thử lại

Đặt `LIMIX_CLI_DOCKER` thành đường dẫn đầy đủ của Docker CLI để bật các test Docker. Hai test Docker sẽ được bỏ qua nếu biến này chưa có. Tests E2E khởi chạy server và home tạm bằng `launchVerificationServer`, với fake engine chỉ cho bước soạn nháp và mở lượt chat. Docker, plugin registry, MCP dispatch, xuất tệp, quyền và audit đều chạy thật.

```sh
pnpm exec vitest run server/cli-sandbox.test.ts server/cli-tools.e2e.test.ts server/plugin-hub-hybrid.test.ts src/components/CliTools.dom.test.ts
node --experimental-strip-types scripts/verify-cli-tools.ts
node --experimental-strip-types scripts/export-cli-package.ts example ./cli-exports
python skills/limix-bot-factory/scripts/bot_factory.py validate --spec skills/limix-bot-factory/assets/templates/cli-tool-builder.json
```

Smoke giao diện dùng Playwright và Chromium. Có thể chỉ định module bằng `OMB_VERIFY_PLAYWRIGHT` và trình duyệt bằng `OMB_VERIFY_BROWSER_CHROME`. Lệnh export tạo thư mục riêng gồm manifest, contract, CLI cho hàm văn bản và skill có đủ `SKILL.md`, `references/vi.md`, `assets/hybrid-policy.json`.

## Bảo trì và rollback

Chỉ mục tích hợp lấy từ `HKUDS/CLI-Anything`, commit `34f519533bc175d2fe287ab8316b0dd99bb9cc43`. Kho công bố Apache-2.0. Metadata của CLI-Hub 0.4.1 và harness LibreOffice 1.0.1 khai MIT. CLI-Hub cần Python từ 3.10, Click và Requests. Các lệnh upstream gồm list, search, info, install, update, uninstall, launch. Runtime của Limix đọc registry JSON trực tiếp, không chạy trình cài upstream. Nếu kiểm tra CLI-Hub bằng tay, biến upstream tắt telemetry là `CLI_HUB_NO_ANALYTICS=1`. [Mã nguồn đã ghim](https://github.com/HKUDS/CLI-Anything/tree/34f519533bc175d2fe287ab8316b0dd99bb9cc43) · [HARNESS](https://github.com/HKUDS/CLI-Anything/blob/34f519533bc175d2fe287ab8316b0dd99bb9cc43/cli-anything-plugin/HARNESS.md).

Để cập nhật Writer, đối chiếu thay đổi trong CLI, backend ODF, cú pháp và dependencies. Script `scripts/build-cli-office.py` lấy đúng module upstream, kiểm tra SHA-256 của wheel Click và defusedxml, kiểm tra advisory do PyPI công bố, giữ giấy phép trong archive và bỏ REPL. Dựng vào tệp mới, so sánh hash, kiểm tra nội dung, cập nhật revision, checksum, phiên bản trong mã và chạy lại fixture. Chế độ sử dụng chỉ mở archive nếu hash trùng pin. Không cần cài LibreOffice GUI hoặc tài khoản bên ngoài cho phép xuất ODT này.

Để rollback một CLI cùng runtime, vào **Plugin → Danh sách**, chọn bot và gán lại digest đã duyệt trước đó. Xác minh kết quả trong lượt chat rồi mới gỡ bản lỗi. Khi thay runtime hoặc archive đóng gói cùng app, digest cũ có thể không còn khớp. Giữ checkout và bộ tài nguyên cũ để phục hồi đồng bộ. Trên bản phát hành, dùng cơ chế rollback app hiện có. Công việc này chưa xuất bản release hoặc cập nhật máy chủ đang phục vụ.

## Bằng chứng nghiệm thu ngày 07-12-2026

Lượt hồi quy gồm 10 tệp và 92 ca đã đạt. Sau khi bổ sung kiểm tra rollback và gallery, lượt cuối chạy trên bản server đóng gói đạt 15/15 ca trong 5 tệp. Hai lượt có ca chồng lặp. Bước dựng lại thương hiệu từ bản sao sạch cũng đã đối chiếu thành công các tệp bàn giao.

Trên Windows với Docker Desktop ở chế độ Linux containers, fixture đã chạy Builder gửi bản nháp, chủ sở hữu duyệt, gán một bot, gọi công cụ trong chat, kiểm tra SHA của ODT đính kèm, thu hồi quyền và đổi qua lại giữa hai phiên bản đã duyệt. Bot thứ hai được kiểm tra độc lập. Chromium đã mở giao diện tiếng Việt và duyệt Writer. Hai ca đánh giá của Writer trong lượt đo này đạt 100/100 và mất khoảng 9,8 giây tổng cộng. Đây là thời gian kiểm tra trước khi duyệt trên máy thử.

Trên Linux, tiến trình điều phối Node 24 chạy với UID 65534 đã thực hiện hai ca Writer và hai phép biến đổi văn bản đồng thời qua Docker. Kiểm tra này dùng Linux container với Docker daemon có sẵn. Chưa chạy bộ cài trên một bản phân phối Linux độc lập. Chat dùng model giả lập để kiểm tra đường chuyển bản nháp và gọi tool. Chưa đo token hoặc chất lượng sinh code với model thật.

Tệp mẫu đã xuất tại `artifacts/cli-anything/kiem-chung.odt`, SHA-256 `131ed3c200ae5592ab09439fac1653a240459ccf275c64205bd2b4aa3c7b7dda`. Trong cùng thư mục có BotPack của Builder và ZIP chứa CLI chuẩn hóa nhãn, manifest, hợp đồng MCP và Hybrid Skill.

Bộ sinh hiện nhận hàm Python biến đổi một chuỗi bằng tập phương thức đã mở. Harness phần mềm kiểm chứng trực tiếp là Writer xuất ODT. Các ứng viên khác trong CLI-Hub cần bổ sung và kiểm tra adapter trước khi chạy. Một số trạng thái vòng đời thể hiện qua kết quả kiểm thử hoặc quyền gán thay vì bản ghi trạng thái riêng. Kiểm tra dependency theo advisory của PyPI chưa bao phủ lỗ hổng của toàn image Docker.

## Danh sách tệp bàn giao

| Thay đổi | Đường dẫn |
|---|---|
| Tạo | `artifacts/cli-anything/cli-tool-builder.botpack.zip` |
| Tạo | `artifacts/cli-anything/kiem-chung.odt` |
| Tạo | `artifacts/cli-anything/normalize-label.zip` |
| Tạo | `docs/verification/cli-anything.md` |
| Tạo | `examples/hybrid-plugin/cli-normalize-label.json` |
| Tạo | `limix/patches/cli-anything.json` |
| Sửa | `limix/rebrand.py` |
| Sửa | `limix/rebuild.py` |
| Tạo | `scripts/build-cli-office.py` |
| Sửa | `scripts/control-omb.ts` |
| Tạo | `scripts/export-cli-package.ts` |
| Tạo | `scripts/testing/cli-tools-preview.tsx` |
| Tạo | `scripts/verify-cli-tools.ts` |
| Sửa | `server/agents-bridge-names.ts` |
| Sửa | `server/agents-turn.ts` |
| Tạo | `server/cli-hub-index.ts` |
| Tạo | `server/cli-office.ts` |
| Tạo | `server/cli-package.ts` |
| Tạo | `server/cli-quality.ts` |
| Tạo | `server/cli-sandbox.test.ts` |
| Tạo | `server/cli-sandbox.ts` |
| Tạo | `server/cli-tools.e2e.test.ts` |
| Sửa | `server/drivers/agents-call.ts` |
| Sửa | `server/drivers/agents-catalog-profile.ts` |
| Sửa | `server/drivers/agents-catalog.ts` |
| Sửa | `server/index.ts` |
| Sửa | `server/plugin-hub.ts` |
| Sửa | `server/routes/plugin-studio.ts` |
| Tạo | `shared/cli-contract.ts` |
| Tạo | `shared/cli-hub-index.json` |
| Sửa | `shared/plugin-hub.ts` |
| Sửa | `shared/ready-bots.ts` |
| Tạo | `skills/cli-tool-builder/SKILL.md` |
| Tạo | `skills/cli-tool-builder/agents/openai.yaml` |
| Tạo | `skills/cli-tool-builder/assets/hybrid-policy.json` |
| Tạo | `skills/cli-tool-builder/assets/libreoffice.pyz` |
| Tạo | `skills/cli-tool-builder/manifest.json` |
| Tạo | `skills/cli-tool-builder/references/vi.md` |
| Tạo | `skills/limix-bot-factory/assets/templates/cli-tool-builder.json` |
| Tạo | `src/components/CliTools.dom.test.ts` |
| Tạo | `src/components/CliTools.tsx` |
| Sửa | `src/components/LimixBotGallery.tsx` |
| Sửa | `src/components/PluginHistory.tsx` |
| Sửa | `src/components/PluginLibrary.tsx` |
| Sửa | `src/components/ReadyBotGallery.tsx` |
| Sửa | `src/components/industry-gallery.test.ts` |
| Sửa | `src/locales/en.json` |
| Sửa | `src/locales/vi.json` |

Các bản sao phục vụ dựng lại sản phẩm nằm dưới `limix/overlay/` ở các đường dẫn tương ứng sau.

- `limix/overlay/docs/verification/cli-anything.md`
- `limix/overlay/examples/hybrid-plugin/cli-normalize-label.json`
- `limix/overlay/scripts/build-cli-office.py`
- `limix/overlay/scripts/export-cli-package.ts`
- `limix/overlay/scripts/testing/cli-tools-preview.tsx`
- `limix/overlay/scripts/verify-cli-tools.ts`
- `limix/overlay/server/cli-hub-index.ts`
- `limix/overlay/server/cli-office.ts`
- `limix/overlay/server/cli-package.ts`
- `limix/overlay/server/cli-quality.ts`
- `limix/overlay/server/cli-sandbox.test.ts`
- `limix/overlay/server/cli-sandbox.ts`
- `limix/overlay/server/cli-tools.e2e.test.ts`
- `limix/overlay/shared/cli-contract.ts`
- `limix/overlay/shared/cli-hub-index.json`
- `limix/overlay/skills/cli-tool-builder/SKILL.md`
- `limix/overlay/skills/cli-tool-builder/agents/openai.yaml`
- `limix/overlay/skills/cli-tool-builder/assets/hybrid-policy.json`
- `limix/overlay/skills/cli-tool-builder/assets/libreoffice.pyz`
- `limix/overlay/skills/cli-tool-builder/manifest.json`
- `limix/overlay/skills/cli-tool-builder/references/vi.md`
- `limix/overlay/skills/limix-bot-factory/assets/templates/cli-tool-builder.json`
- `limix/overlay/src/components/CliTools.dom.test.ts`
- `limix/overlay/src/components/CliTools.tsx`
