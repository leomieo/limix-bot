# Kho Plugin kết hợp / Hybrid Plugin Architecture

## Sử dụng trong Limix Bot

1. Mở **Plugin → Kho plugin** từ thanh bên. Kết nối ứng dụng và máy chủ MCP nằm cùng màn hình. Các plugin đã cài và phạm vi bot/nhóm cũ vẫn nằm trong kho này.
2. Trong **Plugin Studio**, soạn gói, nhập JSON, hoặc chọn **Tạo bản nháp từ mô tả** và bot viết bản nháp. Mô hình của bot nhận mô tả khi bạn nhấn tạo. Đọc manifest, nội dung kỹ năng, máy chủ yêu cầu và các cảnh báo trước khi gửi kiểm duyệt.
3. Mở **Kiểm duyệt**. Để gắn gói đã duyệt trực tiếp cho một bot, mở hồ sơ bot rồi chọn **Thư viện → Plugin của bot** hoặc **Plugin của bot** trong cài đặt nâng cao. Duyệt đúng phiên bản và SHA-256. Sau đó vào **Kho plugin**, chọn bot hoặc nhóm và bật gói. Một bot có thể chọn phiên bản khác với nhóm. Mã xác nhận thay đổi khi nội dung thay đổi.
4. Để dùng MCP, thêm và kiểm tra server trong **Máy chủ MCP → Quản lý kết nối MCP**. Chọn server đã bật, bấm **Khám phá năng lực**, sau đó xem các công cụ, tài nguyên hoặc mẫu prompt mà server công bố. Với Skill có bản kê tệp cố định, chọn **Xem kỹ năng → Gửi bản đã xem để duyệt**. Bot có công cụ chỉ đọc được sau khi duyệt, gán và xác nhận riêng cho phép dùng nội dung từ server này trong phạm vi công cụ của bot. Bản chỉ duyệt để xem vẫn mở được trong giao diện quản trị. Mỗi lượt bot chỉ đọc Skill từ một nguồn MCP; kết quả mang nhãn server, URI và revision. Đổi nội dung, cấu hình kết nối hoặc thông tin đăng nhập có thể yêu cầu duyệt lại.
5. Để dùng lại lựa chọn của Bot Factory, tạo bản nháp BotSpec có một hoặc nhiều tham số `--plugin ID@SHA256`. Trong kho, chọn bot, nhập BotSpec, kiểm tra danh sách và xác nhận. Máy chủ kiểm tra toàn bộ danh sách trước khi lưu. BotSpec không chứa API key.

### Gói mẫu

Các tệp JSON nằm trong [examples/hybrid-plugin](../examples/hybrid-plugin). Nhập từng tệp bằng Plugin Studio.

| Gói | Cách thử |
| --- | --- |
| `local-research.json` | Gán cho bot và yêu cầu lập bản tóm tắt theo checklist. Nội dung nằm ở component `resources/evidence-checklist`. |
| `remote-research.json` | Tạo MCP server dùng stdio tên `research-mcp`. Đặt lệnh là đường dẫn Node 24+, tham số là đường dẫn tuyệt đối đến `examples/hybrid-plugin/research-server.mjs`. Khám phá Skill `research-notes`, đọc tài liệu tiếng Việt đi kèm và thử công cụ `lookup_note`. |
| `hybrid-customer-support.json` | Bật cùng server mẫu, gán gói cho bot rồi hỏi về chính sách đổi trả. Gói có Skill, quy trình chăm sóc, tài liệu chính sách và quy tắc rà soát. Dữ liệu là ví dụ. |
| `workspace-inspection.json` | Chọn thư mục dự án cục bộ trong hồ sơ bot, nhập và duyệt gói, gán cho bot rồi mở cuộc trò chuyện tại thư mục đó. Limix tự cấp server `limix-workspace-read` theo lượt. |

`limix-workspace-read` có `batch_search`, `quick_outline` và `read_slices`. Mỗi lời gọi đọc lại tệp văn bản UTF-8 trong thư mục được gán cho cả bot và cuộc trò chuyện. Kết quả có đường dẫn tương đối, số dòng và dấu hiệu khi bị giới hạn. Tệp ẩn, liên kết và các thư mục dependency hoặc build nằm ngoài phạm vi. Tìm trong toàn thư mục có giới hạn quét. Truyền đường dẫn cụ thể để đọc trực tiếp tệp đã biết.

Limix cấp kết nối này cho lượt chạy cục bộ có engine hỗ trợ MCP và gói đã được duyệt, gán, bật. Quyền công cụ, gói và thư mục được kiểm tra lại khi gọi và trước khi trả dữ liệu. Lượt chạy Cloud, VM, VPS và lượt khách bị giới hạn không được cấp kết nối cục bộ này.

## Định dạng và thực thi

`server/hybrid-plugin-manifest.ts` kiểm tra định dạng nội bộ `1.0.0`. Mỗi gói có ID ổn định, phiên bản, loại, giấy phép, nhãn tiếng Anh/tiếng Việt và thành phần. Lõi kỹ năng do Limix tạo dùng tiếng Anh trong `SKILL.md`; metadata giao diện cung cấp tiếng Việt. Đối với Skill do MCP cung cấp, Limix giữ nguyên văn và nguồn. Các trường cấu hình lạ bị từ chối. Tham khảo các tệp mẫu để tạo gói mới.

`skills`, `resources`, `frameworks` và `guardrails` chứa văn bản đã duyệt. Framework mô tả các bước. Quyền thực thi do host kiểm soát. `tools` và `mcpServers` tham chiếu công cụ và server đã cấu hình. Cài manifest không cấp quyền shell, tạo credential hoặc chạy script. Bot chỉ nhận danh mục tên ngắn trong prompt. Khi cần nội dung, bot gọi `plugin_read` với `plugin_id`, `sha256`, `kind` và `name`. Host kiểm tra bearer của lượt, bot, phạm vi công cụ, bản đã duyệt và server có thể dùng. Mỗi bearer có ngân sách 32 lượt đọc. Đối với Skill từ xa, `file_uri` hoặc `directory_uri` cho phép đọc phần hỗ trợ thuộc đúng manifest.

Khi gọi `plugin_read` với `kind: "resources"` và `query`, host trả tối đa ba dòng kèm số dòng. Chỉ mục tìm theo từ, xếp hạng theo số từ truy vấn khác nhau khớp dòng và giữ thứ tự gốc khi bằng điểm. Rust/WASM giữ chỉ mục của tài nguyên lớn vừa dùng theo SHA-256 và tên component. TypeScript xử lý tài nguyên nhỏ và dự phòng khi thiếu WASM. Đặt `LIMIX_PLUGIN_SEARCH=typescript` để dùng đường TypeScript. Có thể chạy `node scripts/prepare-limix-native.mjs --current` và `node scripts/benchmark-plugin-search.mjs` để so cả truy vấn đầu tiên lẫn nhóm truy vấn sau khi đã lập chỉ mục.

### Limix MCP Gateway cho client bên ngoài

Gateway stdio chỉ mở khi quản trị viên khởi chạy nó. Mỗi client có token riêng và danh sách chính xác những Skill/tài nguyên cục bộ được phép đọc. Tạo tệp JSON chứa mảng các mục theo mẫu sau, thay SHA-256 bằng giá trị của phiên bản đã duyệt.

```json
[{"id":"limix.local-research","sha256":"<sha256>","kind":"skills","name":"research-brief"}]
```

Dùng Node 24+ trong checkout hoặc thay `server/hybrid-plugin-gateway.ts` bằng đường dẫn tới `hybrid-plugin-gateway.js` trong thư mục server đã build. Trỏ `DATA_DIR` đến thư mục dữ liệu Limix Bot mà người quản trị định chia sẻ.

```text
node server/hybrid-plugin-gateway.ts grant DATA_DIR research-client PINS.json
node server/hybrid-plugin-gateway.ts serve DATA_DIR research-client
node server/hybrid-plugin-gateway.ts revoke DATA_DIR research-client
```

Lệnh `grant` in token một lần. Đặt giá trị vào biến môi trường `LIMIX_PLUGIN_GATEWAY_TOKEN` riêng của tiến trình `serve` qua cấu hình bảo mật của MCP client. Thu hồi có hiệu lực từ yêu cầu tiếp theo. Gateway giới hạn 120 yêu cầu mỗi phút mỗi tiến trình, ghi tên phương thức vào nhật ký của client và cung cấp `read_plugin_resource`, `resources/list`, `resources/read`, `skills/list`, `skills/get`. Chỉ các bản nội dung cục bộ được chia sẻ rõ ràng mới xuất hiện. Chạy chương trình dưới tài khoản hệ điều hành tin cậy, có quyền truy cập thư mục dữ liệu. Đây là giao diện stdio cho tiến trình cục bộ.

## Lưu trữ và quay lui

Plugin Manager, API `/api/limix/plugins`, công tắc team/bot và nguồn catalog công khai được dùng lại. Thư viện nằm trong `plugin-library.json`, tách khỏi cơ sở dữ liệu hội thoại. Lần ghi đầu tiên vào thư viện cũ sao lưu nguyên bản sang `plugin-library.pre-hybrid.json` và lưu định dạng 2 bằng ghi tệp nguyên tử. Catalog cũ vẫn tải gói như trước. Mục catalog cho manifest mới thêm `schemaVersion: "1.0.0"` và `type`. SHA-256 trong catalog kiểm tra byte của tệp tải về; SHA-256 hiển thị khi duyệt xác định nội dung manifest đã chuẩn hóa. Tải một bản mới đưa nó vào hàng kiểm duyệt và giữ pin đang dùng của bot. Mở kho để xem chưa kích hoạt migration. Thư viện mới tạo không cần bản sao cũ.

Để tắt một gói, chọn bot hoặc nhóm rồi tắt đúng phiên bản. Để hạ phiên bản ứng dụng sau migration, dừng app/server, sao lưu thư mục dữ liệu hiện tại và thay `plugin-library.json` bằng bản `plugin-library.pre-hybrid.json` tương ứng trước khi khởi động bản cũ. Các thay đổi sau mốc sao lưu chỉ còn trong bản dữ liệu hiện tại đã giữ. Xóa/tắt grant Gateway riêng nếu cần thu hồi quyền của client ngoài.

## Phạm vi kiểm chứng

Bộ kiểm thử sử dụng thư mục dữ liệu, bot, MCP server và engine kiểm thử biệt lập. Có kiểm tra cho dữ liệu cũ, pin theo bot, quyền truy cập bị thu hồi, từ chối nội dung thay đổi, bộ đệm, phân trang, khôi phục bản sao và từ chối quyền ngoài manifest. Báo cáo Hurdle do người duyệt nhập thuộc đúng phiên bản đang xét; đây là bằng chứng do người duyệt cung cấp. Cảnh báo văn bản là tín hiệu rà soát, không đảm bảo phát hiện mọi prompt injection.

Tool Gateway stdio đàm phán MCP Tasks và cô lập handle theo kết nối. Có hỗ trợ lấy trạng thái/kết quả và yêu cầu hủy trong thời gian handle còn hiệu lực. Duy trì một task qua khởi động lại Gateway và `tasks/update` chưa được hỗ trợ. Elicitation của Claude driver có thẻ xác nhận cho mẫu được host hỗ trợ, kể cả khi bot có Full Access. File Uploads theo extension, form hoặc URL elicitation tùy ý, thực thi plugin nhị phân, RAG vector và tự động nâng phiên bản đã gán thuộc phạm vi chưa triển khai. Discovery quản trị hiện chỉ dành cho server chung, đã bật và được policy cho phép trên host có thể kết nối trực tiếp.

### Nguồn kỹ thuật

- Giao thức, phiên bản, thương lượng và danh tính Skill theo server + URI. [MCP specification](https://modelcontextprotocol.io/) · [SEP-2640](https://modelcontextprotocol.io/seps/2640-skills-extension) · [Skills extension](https://skills.extensions.modelcontextprotocol.io/specification/beta/skills) · [MCP Working Group](https://github.com/modelcontextprotocol/ext-skills) · [MCP repositories](https://github.com/modelcontextprotocol)
- Định dạng Skill, mô hình plugin và tình trạng công bố từ nhà cung cấp. [Agent Skills](https://agentskills.io/) · [Claude Code Plugins](https://code.claude.com/docs/en/plugins) · [Anthropic announcement](https://claude.com/resources/articles/skills-over-mcp-tasks-and-more)
- Cơ chế tác vụ, xác nhận và đánh giá ngoài. [MCP Tasks](https://modelcontextprotocol.io/extensions/tasks/overview) · [MCP Elicitation](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation) · [Together Hurdle](https://www.together.ai/blog/introducing-hurdle-run-agent-evals-on-your-api-skills-and-docs)
