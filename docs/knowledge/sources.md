# Nguồn và bộ thu thập của Limix Knowledge Engine

## Thành phần đã đối chiếu

| Thành phần | Phiên bản và commit | Giấy phép và cách tích hợp |
| --- | --- | --- |
| Obsidian Skills | 1.2.3, `9c9560a870fd490b0e1a847f2c8401a50e2d931d` | MIT. Bảy skill trong `skills/` gồm Markdown, Bases, JSON Canvas, CLI, Headless, Defuddle và Knap. Limix quản lý bản tiếng Việt và nguồn riêng tại `limix/skills/`. [Nguồn](https://github.com/obsidianmd/obsidian-skills/tree/9c9560a870fd490b0e1a847f2c8401a50e2d931d/plugins/obsidian/skills) |
| Monolith | 2.9.0, `949f8f329222b65ce88b860090ba19810f36d9e1` | CC0-1.0. Binary tùy chọn do quản trị viên cài. Adapter dùng cú pháp của đúng phiên bản 2.9.0. [README và mã nguồn](https://github.com/Y2Z/monolith/tree/949f8f329222b65ce88b860090ba19810f36d9e1) |
| Defuddle | 0.19.13, `aabdc3156a69a45a14fce20b9e4d6c6f571dfb0d` | MIT. Worker gọi API Node với HTML có sẵn, `markdown: true`, `useAsync: false` và hàm fetch từ chối mọi yêu cầu. Bản runtime dùng linkedom. [API](https://github.com/kepano/defuddle/blob/aabdc3156a69a45a14fce20b9e4d6c6f571dfb0d/src/node.ts) |
| Knap | 0.6.0, `94fef4d1aa704a9b593b3c0e51940bacd6e1366c` | MIT. Skill gốc chỉ định gói npm `knap`; trường repository trong gói dẫn tới `obsidianmd/knap`. CLI yêu cầu Node 20+. Worker gọi thư viện `createEngine` với dữ liệu JSON, giới hạn độ sâu, số phép tính và dung lượng. [Mã nguồn](https://github.com/obsidianmd/knap/tree/94fef4d1aa704a9b593b3c0e51940bacd6e1366c) |
| parse5 | 7.3.0, `d34155ca54783a382f6b5ecc1803c770553c19e6` | MIT. Phân tích HTML5 thành cây tĩnh để dựng bản lưu chỉ có văn bản và các phần tử được cho phép. [Mã nguồn](https://github.com/inikulin/parse5/tree/d34155ca54783a382f6b5ecc1803c770553c19e6) |
| Agent Reach | Skill Limix 1.0.0, `c70ae6da5d39bc90e09ad2ae0575ccc89f31e284` | MIT. Skill đọc nguồn theo nền tảng đã có trong Limix. Bot có thể dùng nó để tìm nguồn, sau đó đưa URL công khai vào luồng thu thập. Nền tảng yêu cầu đăng nhập tiếp tục dùng cơ chế quyền của công cụ đó. [Nguồn](https://github.com/Panniantong/Agent-Reach/tree/c70ae6da5d39bc90e09ad2ae0575ccc89f31e284) |
| JSON Canvas | Đặc tả 1.0, `456f843cb293df4f4ab1763e22ccb46a80b307c8` | MIT. Tài liệu và định dạng tệp. [Đặc tả](https://jsoncanvas.org/spec/1.0/) · [Nguồn](https://github.com/obsidianmd/jsoncanvas/tree/456f843cb293df4f4ab1763e22ccb46a80b307c8) |
| Obsidian Headless | Gói npm 0.0.14, `783aa551569245d7db862de187a9e45ee9bd2cf0` | Gói ghi `UNLICENSED`, không phân phối cùng Limix. Công cụ `ob` cần Node 22+ và tài khoản/gói dịch vụ phù hợp khi sử dụng Sync hoặc Publish. Người dùng có thể quản lý vault cục bộ độc lập. [Tài liệu](https://help.obsidian.md/headless) · [Manifest](https://github.com/obsidianmd/obsidian-headless/blob/783aa551569245d7db862de187a9e45ee9bd2cf0/package.json) |
| Obsidian CLI | Theo phiên bản Obsidian Desktop do người dùng cài | Skill đọc các lệnh qua `obsidian help`. Limix không phân phối mã hoặc binary của Obsidian Desktop. [Tài liệu](https://help.obsidian.md/cli) |

Thư viện Node và phiên bản chuyển tiếp nằm trong [pnpm-lock.yaml](../../pnpm-lock.yaml). Bản build mang theo [giấy phép của 29 gói có mã trong worker](../../third_party/knowledge/NOTICES.txt) tại `dist-server/licenses/knowledge.txt`. Danh sách được đối chiếu với `metafile.inputs` của esbuild. Khi nâng phiên bản, kiểm lại metadata, giấy phép và worker sau khi đóng gói.

## Cài công cụ lưu HTML tùy chọn

Ứng dụng chạy Node 24+. Defuddle, Knap và parser đi theo bản build. Bật Kho Tri Thức, bật quyền thu thập cho bot và bật lưu HTML nếu cần. Khi thiếu Monolith, Limix vẫn tạo bản HTML ngoại tuyến từ những phần tử an toàn.

Trên Linux x86-64, các lệnh sau đặt binary dưới tài khoản đang chạy Limix. Trên bản triển khai container, binary và biến môi trường cần nằm **trong container chạy dịch vụ**.

```sh
mkdir -p "$HOME/.local/bin"
curl --fail --location https://github.com/Y2Z/monolith/releases/download/v2.9.0/monolith-gnu-linux-x86_64 -o "$HOME/.local/bin/limix-monolith-2.9.0"
echo "f418388e4824953da6bedb4a07c4247944c86a0985fb94d72478fa83d58e775b  $HOME/.local/bin/limix-monolith-2.9.0" | sha256sum -c -
chmod 755 "$HOME/.local/bin/limix-monolith-2.9.0"
export LIMIX_KNOWLEDGE_MONOLITH="$HOME/.local/bin/limix-monolith-2.9.0"
"$LIMIX_KNOWLEDGE_MONOLITH" --version
```

Trên Windows x64, dùng PowerShell trong môi trường chạy Limix.

```powershell
$bin = Join-Path $env:LOCALAPPDATA "LimixTools/monolith-2.9.0.exe"
New-Item -ItemType Directory -Force -Path (Split-Path $bin) | Out-Null
Invoke-WebRequest https://github.com/Y2Z/monolith/releases/download/v2.9.0/monolith.exe -OutFile $bin
if ((Get-FileHash $bin -Algorithm SHA256).Hash -ne "B68131927D93CAD1C40874C5B8C7D55980FBF8897C292F66782DDA61612A461C") { throw "Unexpected Monolith binary" }
$env:LIMIX_KNOWLEDGE_MONOLITH = $bin
& $bin --version
```

Các checksum trên được đo từ hai artifact chính thức của bản 2.9.0. Lưu biến môi trường vào cấu hình tiến trình hoặc dịch vụ trước khi khởi động lại. Để quay về bộ lưu HTML đi kèm, bỏ biến môi trường và khởi động lại Limix. [Artifact chính thức](https://github.com/Y2Z/monolith/releases/tag/v2.9.0)

## Quy trình, giới hạn và khôi phục

Mỗi bước lưu trạng thái trong SQLite theo workspace, người dùng và bot. Đọc lại cùng yêu cầu sẽ dùng bản đã lưu. Chọn làm mới để tải lại. Nếu SHA-256 của trang giữ nguyên, bước trích xuất và xuất bản được bỏ qua. Bước thất bại tiếp tục từ checkpoint gần nhất khi gọi lại cùng URL và chế độ lưu. Một bước có tối đa ba lần thử trước khi cần yêu cầu làm mới. Khi tiến trình chết đột ngột, lease hết hạn trong 65 giây. Dữ liệu thu thập có trạng thái chưa xác minh cho đến khi người có quyền kiểm duyệt.

Mỗi lần tải dùng HTTP(S) công khai trên cổng chuẩn, không cookie, tối đa 1 MiB, năm đích kể cả chuyển hướng. Kiểm tra toàn bộ câu trả lời DNS trước từng kết nối và kết nối tới chính IP đã xét. Adapter chỉ nhận HTML, yêu cầu máy chủ trả nội dung không nén. Có tối đa bốn tác vụ đồng thời, 12 lượt chạy/phút và 250 URL/chế độ trong mỗi phân vùng. Worker có giới hạn bộ nhớ, thời gian và không nhận môi trường của tiến trình chủ. Tự động hóa định kỳ phải dùng nguồn được phép, tần suất phù hợp và cơ chế Routine hiện có.

HTML ngoại tuyến giữ tiêu đề, văn bản, bảng và cấu trúc bài viết. Liên kết hoạt động, ảnh, frame, style, form và script được loại trước khi gọi Monolith. Không tải tài nguyên phụ. Kết quả được chuẩn hóa lần nữa với chính sách CSP chặn mạng. Mở qua iframe `sandbox=""`. Với trang ứng dụng cần JavaScript hoặc đăng nhập, người dùng có thể mở bằng trình duyệt hiện có theo quyền của bot và nhập nội dung được phép bằng import Markdown. Bộ thu thập URL chưa tự động chuyển sang phiên trình duyệt có đăng nhập.

Knap trả bản xem trước trong bộ nhớ. Mỗi batch có tối đa 32 tệp `.md`, các tên tệp phải khác nhau, chỉ biến vô hướng được chấp nhận. Chỉ bước import được ủy quyền mới ghi vault. Xóa tài liệu trong Limix sẽ dọn bản lưu và checkpoint theo phạm vi. SQLite gộp các bản HTML trùng nội dung trong cùng phân vùng. Không đưa HTML thô vào prompt hay chạy suy luận AI trong pipeline thu thập.
