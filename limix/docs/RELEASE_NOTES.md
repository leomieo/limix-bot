Limix Bot 0.3.215

## Tiếng Việt

- Sửa khởi động Codex CLI 0.180.0 và thao tác bấm trên Windows.
- Kiểm tra khả năng nhập liệu của phần tử và dừng lặp khi cửa sổ từ chối nhập nền.
- Ưu tiên cổng riêng limix_hub cho Limix Studio khi được cấp quyền, kiểm tra nhà cung cấp AI trước khi yêu cầu đăng nhập.

- **Đọc Plugin**: Chấp nhận cả tên loại thành phần số ít và số nhiều, giúp bot tránh lỗi khi gọi Skill, Resource, Framework hoặc Guardrail.
- **Khôi phục lời gọi**: Khi bot gọi sai tên hoặc mã phiên bản của plugin local đang được gắn, trả hướng dẫn sửa đúng tham số thay vì lặp lỗi chung. Không tự chuyển phiên bản, không cấp quyền cho bot khác và không bỏ kiểm tra digest.
- **Chat nhóm và Goal Mode**: Báo rõ quyền công cụ không hợp lệ trước khi kết nối công cụ hoặc bắt đầu lượt chạy, giữ nguyên cơ chế từ chối an toàn.

## English

- Fix Codex CLI 0.180.0 startup and Windows click arguments.
- Check editable capabilities and stop repeated background typing after a refusal.
- Prefer the authorized dedicated limix_hub connection for Limix Studio and check the selected AI provider before requesting sign-in.

- **Plugin reads**: Accept singular and plural component-kind names for skills, resources, frameworks and guardrails.
- **Read recovery**: For an assigned local plugin, return actionable exact-argument guidance when the component name or revision is wrong. Never silently change revision or grant cross-bot access.
- **Room and Goal Mode**: Report invalid persisted tool selections before tool setup or provider dispatch, retaining fail-closed behavior.

Limix Bot 0.3.214

## Tiếng Việt

- **MCP mất kết nối**: Tạm bỏ máy chủ URL không thể truy cập trong lượt sử dụng phù hợp; tự thử lại và nhận công cụ khi máy chủ hoạt động. Cấu hình và quyền của bot không thay đổi.
- **Computer Use**: Từ chối lệnh còn xếp hàng của lượt trò chuyện đã kết thúc; không ghi nhận nhầm vào nhật ký lượt mới.

## English

- **MCP reachability**: Temporarily omit an unreachable URL server for eligible turns, retry and restore it when reachable, without changing settings or bot permissions.
- **Computer Use**: Reject queued calls originating before the current turn and exclude their late journal entries.

Limix Bot 0.3.213

## Tiếng Việt

- **Đường dẫn trong chat** - Hiển thị đúng đường dẫn có dấu cách, tiếng Việt hoặc ký tự phần trăm khi sao chép và mở trong thư mục. Thư mục được mở trực tiếp; tệp được chọn trong trình quản lý tệp, không chạy chương trình.
- **Thư mục phiên bản** - Mở đúng thư mục Windows có tên chứa số phiên bản, đồng thời giữ kiểm tra thư mục thật và từ chối đường dẫn chương trình hoặc chia sẻ mạng.

## English

- **Chat file paths** - Decode Markdown link escapes once for native reveal and clipboard operations without changing message-scoped download authorization. Open linked directories directly; reveal files without launching them.
- **Versioned folders** - Allow verified ordinary Windows versioned output directories while retaining application-bundle and network-share checks.

Limix Bot 0.3.212

## Tiếng Việt

- **Gửi tóm tắt qua Telegram** - Yêu cầu bot trong chat riêng trên máy tính gửi bản tóm tắt sang Telegram. Tin nhắn được gửi qua bot Telegram đã liên kết với chủ bot và tuân theo thiết lập duyệt gửi hiện có.

## English

- **Send summaries to Telegram** - Ask the bot in a private desktop conversation to send a summary to Telegram. Delivery uses the existing bot owner link and follows the bot's outbound approval settings.

Limix Bot 0.3.211

## Tiếng Việt

- **Skill trong Plugins** - Menu / của bot tự hiện Skill từ plugin đã duyệt và được gắn trực tiếp hoặc kế thừa từ nhóm. Chọn Skill gọi đúng thành phần đã duyệt; không tự cấp quyền hoặc yêu cầu cài MCP chỉ để đọc hướng dẫn.
- **Tránh trùng lặp** - Skill riêng và lệnh tích hợp giữ ưu tiên; tên plugin bị trùng không tự chọn nhầm.

- **Kiểm tra cập nhật thành phần** - Dùng nguồn npm chính thức cho GSAP, tag ổn định cho Blender và kho không có Releases; so sánh đúng nhãn r của Three.js.
- **Plugins theo nhóm** - Mở Thiết lập từng bot, chọn Theo nhóm, Bật riêng hoặc Tắt riêng; hiển thị số bot đang bật và giữ gắn riêng khi gỡ nhóm.

## English

- **Plugin skills** - The bot's slash menu discovers reviewed skills from directly assigned and inherited plugins, and explicit calls target the reviewed component without granting permissions.
- **Collision safety** - Keep ordinary skills and built-in commands intact; avoid ambiguous plugin skill names.
- **Component updates** - Use the official npm registry for GSAP and stable source tags for Blender and repositories without GitHub Releases; compare Three.js revision tags correctly.
- **Group plugins** - Manage individual bot overrides directly in group settings, with inherit, enable and disable choices.

Limix Bot 0.3.210

## Tiếng Việt

- **Tìm kiếm trên Windows** - Phân biệt tìm kiếm không có kết quả với lỗi thực thi; hướng dẫn bot tách lệnh tìm kiếm và kiểm tra mã thoát ngay lập tức. Giữ nguyên lỗi thật, không tự chạy lại lệnh.
- **Kiểm thử** - Bổ sung tình huống PowerShell trả mã 1 khi ripgrep không tìm thấy kết quả, cùng kiểm thử lỗi tệp không tồn tại.

## English

- **Windows search** - Distinguish empty search results from execution errors; guide bots to isolate searches and capture the exit code immediately. Preserve real failures and do not automatically rerun commands.
- **Verification** - Add a PowerShell/ripgrep no-match regression and a missing-file failure check.

Limix Bot 0.3.209

## Tiếng Việt

- **Độ ổn định lệnh Windows** - Nhận diện lỗi cú pháp PowerShell, JavaScript và môi trường kiểm thử trình duyệt; hướng dẫn bot đổi cách xử lý khi lỗi lặp lại. Không chạy lại lệnh tự động, không đổi quyền và không che lỗi thật.
- **Kiểm thử** - Bổ sung kiểm thử trực tiếp luồng Codex trên Windows trước khi đóng gói.

## English

- **Windows command recovery** - Recognize repeated PowerShell syntax, JavaScript parsing and browser-test harness errors and send bounded recovery guidance. No automatic command replay, permission changes or hidden failures.
- **Verification** - Add Windows Codex recovery regression checks before packaging.

Limix Bot 0.3.208

## Tiếng Việt

- **Tạo ảnh** - Dùng lại kết nối API Codex Endpoint đã lưu, chọn model tạo ảnh từ danh sách được hỗ trợ, mở Tạo ảnh ngay trong chế độ đơn giản. Hỗ trợ GPT Image qua 9Router khi đã có khóa hợp lệ.
- **Menu tệp** - Nhấn chuột phải vào liên kết tệp hoặc thư mục trong chat để sao chép đường dẫn, lưu, xem trước hoặc hiển thị trong thư mục trên máy cục bộ.
- **Plugins** - Kho plugin dạng thẻ trực quan, danh sách plugin của bot và nhóm gọn hơn, phân biệt plugin trực tiếp và kế thừa.
- **Độ ổn định** - Giảm câu hỏi lặp, tôn trọng thời gian chờ của nhà cung cấp; cải thiện hướng dẫn phục hồi lỗi lệnh Windows và mở ứng dụng nền.
- **Tệp được cấp quyền** - Đọc theo phạm vi dòng và tìm kiếm nội dung trong tệp được chia sẻ hoặc ổ làm việc, giữ nguyên phân quyền.

## English

- **Image generation** - Reuse saved Codex Endpoint connections, discover supported image models, and access image settings in Simple mode. GPT Image works through compatible 9Router connections with valid credentials.
- **File menu** - Right-click chat file and folder links to copy paths, save, preview or reveal in the local file manager.
- **Plugins** - Visual card library and clearer direct/inherited assignments for bots and groups.
- **Reliability** - Reduce repeated questions, respect provider retry delays, and improve Windows command and background-launch recovery guidance.
- **Authorized files** - Read line ranges and search shared or working-drive files while retaining existing grants.

Limix Bot 0.3.206

## Tiếng Việt

- **Plugins** - Đổi tên mục, giảm các tab trùng; giữ nhập plugin từ file, kiểm duyệt và khám phá MCP.
- **Skill mặc định** - Chỉ giữ năm skill gốc của OpenMausBot đang có. Skill chuyên môn được gắn theo plugin hoặc do người dùng chọn, không gắn tự động cho bot chính.
- **Bot mẫu và kho skill** - Danh sách gọn hơn, giảm mẫu trùng và skill cũ; không làm thay đổi bot và plugin đã cấu hình.

## English

- **Plugins** - Simplified navigation; file import, review and MCP discovery remain available.
- **Default skills** - Keep five existing OpenMausBot native skills. Optional skills come from explicit assignments or plugins, not automatic main-bot enrollment.
- **Template and skill libraries** - Curated smaller catalogs; existing configured bots and plugins are preserved.

Limix Bot 0.3.205

## Tiếng Việt

- **Kế hoạch dự án** - Chế độ Mục tiêu hiển thị danh sách công việc, số việc hoàn thành/đang làm/đang chờ, bot phụ trách, phụ thuộc và kết quả do bot báo cáo.
- **Tiếp tục công việc** - Khi chạy lại cùng mục tiêu chưa hoàn thành, giữ kế hoạch của đúng cuộc trò chuyện và kiểm tra lại các kết quả cũ.
- **Gợi ý trên điện thoại** - Nhấn dấu cách hoặc chạm để điền gợi ý vào bản nháp, không tự gửi. Máy tính vẫn dùng Tab.

## English

- **Project plan** - Goal Mode shows a durable checklist with counts, owners, dependencies and agent-reported results.
- **Resume work** - An explicit rerun of the same unfinished goal can retain its conversation's plan and revisit prior results.
- **Phone suggestions** - Press Space or tap to insert a suggestion into the draft without sending. Desktop retains Tab.

Limix Bot 0.3.204

## Tiếng Việt

- **Plugin kết hợp** - Hỗ trợ biểu tượng PNG nhúng, quản lý thành phần, kiểm tra cập nhật và cài đặt công cụ được hỗ trợ.
- **Gắn plugin theo nhóm hoặc từng bot** - Bot tự nhận danh mục skill của plugin đã được duyệt. Giữ nguyên quyền truy cập công cụ.
- **Giao diện gọn hơn** - Bỏ mục Kho Tri Thức trùng lặp, giữ dữ liệu và Máy chủ MCP; mở mục Quyết định và trích xuất trong cài đặt đơn giản.
- **Bot Mẫu** - Hiện các vai trò thiết yếu trước, vẫn tìm và mở các mẫu chuyên ngành.
- **Trình duyệt** - Cải thiện khôi phục khi mất kết nối và tránh lặp thao tác.

## English

- **Hybrid Plugins** - Embedded PNG icons, component maintenance, update checks and installation of supported tools.
- **Group and individual assignment** - Bots discover approved plugin skills automatically while preserving tool permissions.
- **Simpler navigation** - Remove duplicate Knowledge tab without deleting documents or MCP servers; expose decision and extraction settings.
- **Bot templates** - Show essential roles first while keeping specialist templates searchable.
- **Browser** - Improve recovery after disconnects and avoid repeated actions.

Limix Bot 0.3.203

## Tiếng Việt

- **Ưu tiên Host Shell** — Khi Host Shell khả dụng, model local được hướng dẫn chạy lệnh nền trước. Limix Bot chặn yêu cầu mở PowerShell, CMD hoặc Terminal trực tiếp qua Computer Use. Các ứng dụng khác vẫn đi qua luồng quyền hiện có.

## English

- **Prefer Host Shell** — When Host Shell is available, local models are instructed to run commands in the background. Limix Bot blocks direct Computer Use launches of PowerShell, Command Prompt and other terminal apps. Other apps retain their existing approval flow.

Limix Bot 0.3.202

## Tiếng Việt

- **Host Shell** — Model local tương thích OpenAI như Qwen có thể chạy PowerShell nền trên máy Windows và nhận đầu ra cùng mã thoát ngay trong chat. Bật Host Shell trong cài đặt OpenAI-compatible. Chế độ Toàn quyền thi hành lệnh mà không hỏi từng lần.

## English

- **Host Shell** — Local OpenAI-compatible models can run background commands directly on the host and receive output and exit codes in chat. Enable Host Shell in the OpenAI-compatible settings. Full access runs commands without asking each time.

Limix Bot 0.3.201

## Tiếng Việt

- **Chống thao tác lặp** — Không chạy lại công cụ đã chạm giới hạn lặp khi bot tiếp tục tác vụ.
- **Điều khiển máy tính** — Ghi nhận lỗi kích hoạt cửa sổ ngay cả khi công cụ không trả mã lỗi bổ sung, giúp bot không tiếp tục nhập phím sai.

## English

- **Repeat protection** — A tool that has reached its repeat limit is not dispatched again during turn continuation.
- **Computer control** — Report window activation failures even when the driver omits the supplemental error code, discouraging repeated input.

Limix Bot 0.3.200

## Tiếng Việt

- **Tiếp tục tác vụ dài** — Bot dùng model cục bộ có thể tiếp tục phần việc còn lại sau bước 64 trong cùng lượt chat và giữ các kết quả công cụ.
- **Hạn chế thao tác lặp** — Bot nhận biết ảnh cửa sổ giống nhau và dùng lại kết quả của yêu cầu nhập văn bản, đặt giá trị hoặc hỏi người dùng đã hoàn tất khi yêu cầu trùng khớp.

## English

- **Continue long tasks** — Bots using local models can continue unfinished work in the same turn after step 64 and retain tool results.
- **Reduce repeated actions** — Bots detect identical window screenshots and reuse completed text entry, value setting, or user question results when the request matches.

Limix Bot 0.3.199

## Tiếng Việt

- **Phiên chat đang bận** — Khi phiên bị khóa ghi, Limix Bot chờ và thử mở lại đúng phiên trước khi gửi tin nhắn. Bạn có thể bấm Dừng trong lúc chờ.
- **Kết nối AI** — Khi luồng phản hồi bị ngắt trước khi có câu trả lời, bot có thể thử lại bước nhận phản hồi và giữ kết quả công cụ đã chạy. Bot dừng nếu phát hiện yêu cầu lặp thao tác sau khi kết nối lại.
- **Máy tính và PowerShell** — Hướng dẫn bot phân biệt máy thật với máy ảo, kiểm tra tệp tùy chọn và định dạng bộ cài, tránh gửi phím lặp khi Windows từ chối nhận dữ liệu.

## English

- **Busy conversations** — Limix Bot waits and retries opening the same conversation when another writer holds the lock. You can stop the wait before your message is submitted.
- **AI connections** — When a response stream disconnects before an answer appears, the bot can retry the current request with previous tool results. It stops if it detects a repeated operation on reconnect.
- **Computer control and PowerShell** — Updated guidance distinguishes the host from a virtual machine, checks optional files and installer formats, and discourages repeated keystrokes after Windows rejects input.

Limix Bot 0.3.198

## Tiếng Việt

- **PowerShell trên Windows** — Hướng dẫn bot kiểm tra cổng mạng và đường dẫn tùy chọn riêng để giảm báo lỗi khi không tìm thấy.
- **Trạng thái lệnh** — Hiển thị thất bại khi lệnh trả mã khác 0, kể cả khi bộ chạy báo đã hoàn tất.
- **Công cụ MCP** — Thống nhất cách nạp công cụ dựng hình 3D và chăm sóc khách hàng trong chat riêng và chat nhóm.

## English

- **Windows PowerShell** — Guide bots to check optional paths and TCP listeners separately to reduce false alarms when they are absent.
- **Command status** — Report nonzero exit codes as failures even when the runner reports completion.
- **MCP tools** — Load 3D modeling and customer care tools consistently in direct and group chats.

Limix Bot 0.3.197

## Tiếng Việt

- **Bot chính:** Ưu tiên bot chuyên môn đã cấu hình ngay cả khi tìm kiếm theo cách gọi khác; theo dõi kết quả đã xác minh và việc còn chờ thay vì giao lại việc trùng.
- **Mục tiêu nhóm:** Giữ trạng thái chờ người dùng hoặc đang tạm dừng khi khởi động lại.
- **Lịch tự động:** Lịch chạy một lần đến hạn khi bot bị tạm dừng được giữ lại và chạy khi tiếp tục.
- **Kết nối ứng dụng:** Tăng bảo vệ khóa API và thông tin phiên kết nối khi gặp chuyển hướng.

## English

- **Main bot:** Prefer configured specialists even when a request is phrased differently; track verified and pending outcomes instead of duplicating work.
- **Team goals:** Preserve waiting-for-input and paused states across restarts.
- **Automations:** Keep one-time schedules due during a bot pause and run them when resumed.
- **App connections:** Strengthen protection of API keys and session credentials when redirected.

Limix Bot 0.3.196

## Tiếng Việt

- Gỡ cổng 9Router tích hợp và xóa kết nối của cổng này khi nâng cấp. Kết nối tùy chỉnh 9Router LM vẫn dùng được theo cấu hình riêng. Bot từng dùng cổng bị gỡ giữ lựa chọn model và cần được cấu hình lại để tiếp tục chạy.

## English

- Remove the built-in 9Router preset and clear its saved connections on upgrade. The custom 9Router LM connection keeps its separate configuration. Bots that used the removed preset retain their model selection and need a new connection before they can run.

Limix Bot 0.3.195

## Tiếng Việt

- **Kho Plugin:** Nhập plugin từ file JSON ngay trong kho; xem thành phần và kiểm duyệt trước khi cài.
- **REA Video (Windows):** Thiết lập công cụ phân tích video cục bộ, nhận dạng chữ, lời nói và tách âm thanh. Chọn cài phần còn thiếu và kiểm tra kết nối trước khi bật cho bot. Nhận dạng tiếng Việt chưa được xác thực.
- **Kho Tri Thức:** Đóng gói bộ kỹ năng Obsidian, kiểm tra công cụ thiếu; nút cài đặt từng công cụ tùy chọn. Không tự đăng nhập hoặc cấp quyền.
- **Bot chính:** Ưu tiên tìm và dùng lại bot phù hợp đã cấu hình khi lập nhóm thay vì đề xuất bot trùng.

## English

- **Plugin library:** Import plugin JSON files directly from the library; inspect and review components before installation.
- **REA Video (Windows):** Set up local video analysis, OCR, speech recognition and audio separation. Install missing components on request and test the connection before enabling it. Vietnamese speech recognition is not validated.
- **Knowledge Vault:** Package Obsidian skills and check missing tools; install optional tools individually. No automatic login or access grants.
- **Main bot:** Prefer matching configured bots when assembling a team instead of proposing duplicates.

Limix Bot 0.3.194

## Tiếng Việt

- **Trách nhiệm của bot chính:** Theo dõi mục tiêu dài hạn, tiến độ, bằng chứng và tiêu chí hoàn thành trong Hoạt động.
- Liên kết mục tiêu với lịch tự động, tạm gác hoặc đóng khi cần.
- **Memory Dream:** Xem và duyệt đề xuất của bot; bot có thể ghi nhớ mục tiêu đang mở trong cuộc trò chuyện riêng.

## English

- **Main-bot Responsibilities:** Track long-term goals, progress, evidence and completion criteria in Activity.
- Link goals to existing automations, pause or close them as needed.
- **Memory Dream:** Review the bot's suggestions; the bot can recall open goals in private conversations.

Limix Bot 0.3.193

## Tiếng Việt

- **Ghi âm thành văn bản:** Ghi âm tối đa 60 giây ngay ô chat, lọc tạp âm và tiếng vọng. Tự gửi đoạn nhận dạng hoàn chỉnh; giữ đoạn chưa rõ để sửa.
- **Cuộc gọi:** Nghe tin nhắn tiến độ trong khi bot xử lý việc lâu, tiếp nhận câu trả lời khi hoàn tất.
- Giữ màn hình sáng khi gọi trên trình duyệt hỗ trợ, tiếp tục phát âm thanh khi quay lại. Trên iPhone, cuộc gọi web không hỗ trợ mic khi khóa màn hình.
- Nhận dạng tiếng Việt: nhắc nói lại khi câu chưa rõ.

## English

- **Voice dictation:** Record up to 60 seconds in chat with noise and echo suppression. Send complete transcriptions automatically; review unclear ones.
- **Calls:** Hear progress updates while the bot works and receive the final reply when it is ready.
- Keep the screen awake during supported browser calls and resume audio on return. Web calls on iPhone do not support microphone access with the screen locked.
- Vietnamese speech recognition prompts you to repeat unclear speech.

Limix Bot 0.3.192

## Tiếng Việt

- **Cập nhật Cloud:** Hiển thị phần trăm sao lưu dữ liệu khi cài bản mới.
- **Limix Voice:** Có chuông chờ và lời chào khi bắt đầu cuộc gọi.
- Khi gác máy, xem và chỉnh sửa bản bàn giao nháp của cuộc gọi, gồm việc đã nhận, tiến độ và việc còn chờ. Không tự gửi.

## English

- **Cloud updates:** See backup progress as a percentage during installation.
- **Limix Voice:** Hear a ringing tone and greeting when a call starts.
- After hanging up, review and edit a call handoff draft covering requests, progress and pending work. It is not sent automatically.

Limix Bot 0.3.191

## Tiếng Việt

- Chọn cổng API Limix Voice trong **Cài đặt → AI → Giọng nói và cuộc gọi**: tự động, kết nối nội bộ hoặc cổng công khai.
- Quản trị viên có thể phân loại quyền thoại theo tài khoản Cloud; tài khoản nội bộ được dùng kết nối riêng đã cấu hình.

## English

- Choose the Limix Voice API route in **Settings → AI → Voice and calls**: automatic, private or public.
- Administrators can classify Cloud accounts for voice access; internal accounts can use a configured private connection.

Limix Bot 0.3.190

## Tiếng Việt

- Thêm **Limix Voice** trong Cài đặt → AI → Giọng nói và cuộc gọi; một khóa API dùng cho cả nghe và đọc.
- Đăng nhập [Limix Voice](https://vc.limixmedia.com) bằng tài khoản Limix để tạo, cấp lại hoặc thu hồi khóa API. Kết nối nội bộ đã được cấp quyền không cần nhập khóa cá nhân.

## English

- Adds **Limix Voice** in Settings → AI → Voice and calls; one API key supports speech recognition and playback.
- Sign in to [Limix Voice](https://vc.limixmedia.com) with your Limix account to create, replace or revoke an API key. Authorized private connections do not require a personal key.

Limix Bot 0.3.189

## Tiếng Việt

- Thêm lựa chọn **Tiếng Việt (nội bộ)** trong Cài đặt → AI → Giọng nói và cuộc gọi, hỗ trợ nghe và đọc tiếng Việt cùng mô hình bot đang chọn. Kết nối do quản trị viên cấu hình.

## English

- Adds **Vietnamese (local)** in Settings → AI → Voice and calls, with Vietnamese recognition and speech using the bot's selected model. Requires an administrator-configured connection.

Limix Bot 0.3.188

## Tiếng Việt

- Thử nghiệm **gọi thoại hai chiều bằng tiếng Việt**, dùng dịch vụ nghe và đọc nội bộ đã cấu hình. Chưa bật mặc định.

## English

- Preview **two-way Vietnamese voice calls** using configured private speech services. Not enabled by default.

Limix Bot 0.3.187

## Tiếng Việt

- Thử nghiệm giọng đọc tiếng Việt trong cuộc gọi Live trên web và desktop khi có dịch vụ giọng đọc đã cấu hình. Nhà cung cấp Live vẫn xử lý mic và tính phí theo dịch vụ.

## English

- Preview Vietnamese speech in Live calls on web and desktop with a configured voice service. The Live provider still processes microphone audio and bills usage.

Limix Bot 0.3.186

## Tiếng Việt

Không có tính năng mới.

## English

No new features.

Limix Bot 0.3.185

## Tiếng Việt

- Limix Cloud tự kiểm tra thông tin bản cập nhật mỗi 3 giờ. Người dùng vẫn chủ động tải và cài đặt.

## English

- Limix Cloud automatically checks for release information every three hours. Download and installation remain user-controlled.

Limix Bot 0.3.184

## Tiếng Việt

- Xem phiên bản mới và ghi chú phát hành ngay trên Limix Cloud, tải trước bản cập nhật rồi bấm Cập nhật để cài.

## English

- View new versions and release notes in Limix Cloud, download an update and select Install update to apply it.

Limix Bot 0.3.183

## Tiếng Việt

- Thêm **9Router** trong Cài đặt → AI của bạn; kết nối bằng khóa API, tải danh sách mô hình hoặc chọn Combo.

## English

- Adds **9Router** in Settings → Your AI, with API-key connection, model discovery and Combo selection.

Limix Bot 0.3.182

## Tiếng Việt

- Gửi trực tiếp một video MP4 tối đa 12 MiB trong chat khi dùng mô hình hỗ trợ video trên máy chủ tương thích OpenAI cùng máy.

## English

- Send one MP4 up to 12 MiB directly in chat with a video-capable model on a local OpenAI-compatible server.

Limix Bot 0.3.181

## Tiếng Việt

- **Kho Tri Thức:** Cấp hoặc thu hồi quyền đọc tài liệu riêng cho từng bot. Sửa nội dung sẽ thu hồi quyền đã cấp.

## English

- **Knowledge Vault:** Grant or revoke read access to private documents for selected bots. Editing content clears existing grants.

Limix Bot 0.3.180

## Tiếng Việt

- Nút nhận và trả quyền điều khiển trình duyệt có trạng thái chờ xác nhận.
- Thêm tùy chọn kết nối lại khi trình duyệt mở chậm.

## English

- Browser control handoff buttons show when confirmation is pending.
- Adds a reconnect option when a browser is slow to open.

Limix Bot 0.3.179

## Tiếng Việt

- Dùng `/swarm` để chia việc song song và gộp kết quả.
- Tải từng câu trả lời dưới dạng Markdown.
- Xem hạn mức đã dùng, phần còn lại và giờ đặt lại theo múi giờ địa phương khi nhà cung cấp hỗ trợ.

## English

- Use `/swarm` to split work into parallel tasks and combine results.
- Download individual replies as Markdown.
- See used and remaining allowances and local reset times where supported by the provider.

Limix Bot 0.3.178

## Tiếng Việt

Không có tính năng mới.

## English

No new features.

Limix Bot 0.3.177

## Tiếng Việt

Không có tính năng mới.

## English

No new features.

Limix Bot 0.3.176

## Tiếng Việt

- Thẻ bàn giao hiển thị nhãn liên kết tệp.
- Trong thiết lập nhóm, xem thư mục từng bot và thêm nhiều thư mục chia sẻ cho nhóm hoặc một bot.

## English

- Handoff cards display file-link labels.
- In team settings, view each bot's folders and add multiple shared folders for the team or one bot.

Limix Bot 0.3.175

## Tiếng Việt

- Nhóm Creative Stack hỗ trợ dùng AI mặc định hiện có, kể cả Codex.

## English

- Creative Stack teams support your existing default AI, including Codex.

Limix Bot 0.3.174

## Tiếng Việt

- Tạo nhóm **Bộ công nghệ sáng tạo bằng AI** từ Bản mẫu Nhóm, gồm bảy bot và một phòng chat chung.
- Mỗi bot có công cụ theo vai trò; Limix UI Designer trả lời mặc định trong phòng.

Lưu ý cài đặt: Bộ cài desktop của phiên bản này chưa được ký; bản macOS chưa được notarize.

## English

- Create an **AI Creative Stack** team from Team templates, with seven bots and a shared chat room.
- Each bot has role-specific tools; Limix UI Designer replies by default.

Installation note: Desktop installers for this version are unsigned; macOS builds are not notarized.

Limix Bot 0.3.173

## Tiếng Việt

- Bảy mẫu Creative Stack giúp tạo giao diện, website, video, cảnh 3D, sơ đồ, đồ họa và báo cáo kiểm tra; tải sản phẩm từ chat.
- Ghép lời thoại và nhạc WAV/MP3 vào video xem trước khi có FFmpeg; xuất PNG nền trong suốt khi đã bật công cụ tách nền.
- Quản trị viên có thể bật kết nối chỉ đọc với Figma và Blender cho từng bot.

Lưu ý cài đặt: Bộ cài desktop của phiên bản này chưa được ký; bản macOS chưa được notarize.

## English

- Seven Creative Stack templates for interfaces, websites, videos, 3D scenes, diagrams, graphics and quality reports; download results from chat.
- Mix WAV/MP3 voice and music into video previews with FFmpeg; export transparent PNGs with background removal configured.
- Administrators can enable read-only Figma and Blender connections per bot.

Installation note: Desktop installers for this version are unsigned; macOS builds are not notarized.

Limix Bot 0.3.172

## Tiếng Việt

- Tạo Limix 3D Creator từ Bản mẫu để dựng, kiểm tra và xuất mô hình trong workspace riêng.
- Xem, xoay, đổi phiên bản và tải GLB ngay trong chat. Đính kèm GLB, STL hoặc OBJ để nhập mesh.
- Cài engine hình học riêng trên máy chạy bot. Xem hướng dẫn ở docs/verification/sculta-3d.vi.md.

## English

- Create a Limix 3D Creator bot from Templates to build, validate and export models in a private workspace.
- Open, rotate, switch versions and download GLB in chat. Attach a GLB, STL or OBJ file to import it.
- Install the geometry engine separately on the bot host. See docs/verification/sculta-3d.vi.md for setup.

Limix Bot 0.3.171

## Tiếng Việt

- Gỡ kết nối FCC khỏi cài đặt AI trên máy tính và Cloud. Khi khởi động, Limix Bot dọn cấu hình kết nối cũ được nhận diện và khóa gateway đã lưu.

## English

- Remove FCC from desktop and Cloud AI settings and clean up recognized legacy connections and stored gateway credentials on startup.

Limix Bot 0.3.170

## Tiếng Việt

- Trong Plugin → Công cụ dòng lệnh, tìm CLI, kiểm thử, duyệt và gán một phiên bản cho bot. Có thể chuyển lại bản đã duyệt trước đó.
- Thêm bot mẫu CLI Tool Builder để tạo công cụ xử lý văn bản và gửi duyệt. Bot được cấp quyền có thể tạo và đính kèm tài liệu ODT bằng Writer.
- Để chạy CLI, máy chủ cần Docker ở chế độ Linux containers và image Python đúng digest. Xem hướng dẫn tại docs/verification/cli-anything.md.

## English

- Discover, test, review and assign versioned command-line tools under Plugins. Owners can restore a previously approved version.
- Use the CLI Tool Builder template to create text-processing tools for review. Authorized bots can generate and attach Writer ODT documents.
- CLI execution requires Docker with Linux containers and the pinned Python image. See docs/verification/cli-anything.md for setup.

Limix Bot 0.3.169

## Tiếng Việt

- Trên Cloud, mở Kỹ năng → Công cụ để kiểm tra yêu cầu và cài Defuddle, Knap hoặc Obsidian Headless cho các bot của tài khoản.
- Sửa cảnh báo thiếu gói Python do ví dụ minh họa trong tài liệu Superpowers.

## English

- In Cloud, open Skills → Tools to inspect requirements and install Defuddle, Knap or Obsidian Headless for your bots.
- Fixed a missing Python package warning caused by a documentation example in Superpowers.

Limix Bot 0.3.168

## Tiếng Việt

- Mở rộng từng thư mục làm việc để xem và đối chiếu toàn bộ đường dẫn.
- Limix Bot Cloud tự thử lại khi kết nối bị gián đoạn trong lúc đăng nhập và hiển thị nút đăng nhập lại nếu cần.

## English

- Expand individual working folders to see and compare their full paths.
- Limix Bot Cloud retries interrupted sign-in connections and offers a sign-in link when needed.

Limix Bot 0.3.167

## Tiếng Việt

- Cloud phản hồi nhanh hơn khi mở cuộc trò chuyện có nhiều lượt chạy tự động.
- Bot có thể đọc đầy đủ kết quả công việc được bàn giao.
- Danh sách model OpenCode được làm mới sau khi bạn đổi cấu hình.

## English

- Cloud responds faster when opening conversations with many routine runs.
- Bots can read the full result of a handoff.
- OpenCode refreshes its model list after configuration changes.

Limix Bot 0.3.166

## Tiếng Việt

- Có thể chọn thư mục từ ổ đã kết nối với tài khoản Limix và áp dụng cho nhiều bot Local cùng lúc trong Thiết lập nhóm.

## English

- Choose a folder on a drive connected to your Limix account and assign it to several Local bots at once in Team settings.

Limix Bot 0.3.165

## Tiếng Việt

- Quản lý thiết bị và thu hồi mã ghép nối từ trang đăng nhập Limix Bot Cloud.
- Phiên được ghép qua QR hoặc liên kết có mã có hiệu lực tối đa 24 giờ. Phiên đăng nhập trực tiếp bằng tài khoản Limix được giữ cho đến khi bạn đăng xuất hoặc thu hồi.

## English

- Manage devices and revoke pairing codes from the Limix Bot Cloud sign-in page.
- Sessions paired through a QR code or pairing link last at most 24 hours. Direct Limix account sessions remain active until sign-out or revocation.

Limix Bot 0.3.164

## Tiếng Việt

- Tab Thư viện ưu tiên tệp đã chia sẻ gần đây và gom các tệp chưa chia sẻ vào một mục thu gọn.
- Mục Thư mục làm việc ưu tiên bộ chọn thư mục cho bot và thu gọn phần cấu hình đường dẫn chạy lệnh.

## English

- The Library shows recent shared files first and groups unshared files in a collapsible section.
- Working folders puts the folder picker first and collapses the command-folder settings.

Limix Bot 0.3.163

## Tiếng Việt

- Tài khoản Cloud beta đã được duyệt có thể đăng nhập tại bot.limixmedia.com để vào thẳng Bot Cloud của mình mà không cần nhập mã.

## English

- Approved Cloud beta accounts can sign in at bot.limixmedia.com to open their own Bot Cloud without entering a code.

Limix Bot 0.3.162

## Tiếng Việt

- Chép tệp và thư mục từ Limix Local vào bộ nhớ Cloud hoặc Google Drive qua trang Tệp.
- Quản trị viên có thể gắn thư mục riêng cho từng tài khoản và cấp quyền đọc hoặc ghi với từng thư mục chung.

## English

- Copy files and folders from Limix Local to Cloud storage or Google Drive from Files.
- Administrators can mount private folders per account and grant read or write access to individual shared folders.

Limix Bot 0.3.161

## Tiếng Việt

- Thêm nhiều thư mục làm việc cho bot và nhóm. Chọn thư mục từ máy local, máy Cloud, Google Drive hoặc ổ đĩa Cloud được gắn trên máy chủ.

## English

- Add multiple working folders to bots and groups. Choose folders from the local computer, Cloud, Google Drive, or a Cloud Drive mounted on the server.
Limix Bot 0.3.160

## Tiếng Việt

- Trong Cài đặt → AI, chọn Kết nối FCC dưới Claude hoặc Codex. Limix Bot Cloud nhận API key của NVIDIA NIM, OpenRouter hoặc Groq và ID model cho bot. Trên máy tính, bạn có thể kết nối máy chủ FCC riêng.

## English

- Connect an FCC endpoint under Claude or Codex in Settings → AI. Limix Bot Cloud accepts a provider API key and model ID for NVIDIA NIM, OpenRouter or Groq. On desktop, connect an existing FCC server.

Limix Bot 0.3.159

## Tiếng Việt

- Limix Bot Cloud hỗ trợ thêm nhiều tài khoản ChatGPT trong Cài đặt → AI → Codex. Mỗi tài khoản có tên riêng và đăng nhập bằng mã thiết bị.

## English

- Limix Bot Cloud supports adding multiple ChatGPT accounts in Settings → AI → Codex. Give each account a name and sign in with its own device code.


Limix Bot 0.3.158

## Tiếng Việt

- Phòng chat của nhóm xuất hiện ngay dưới tên nhóm trong thanh bên. Khi mở bản cập nhật, Limix Bot cũng xếp lại các phòng cũ chưa được gán nhóm nếu danh sách thành viên khớp với lần thiết lập đã duyệt. Lịch sử trò chuyện được giữ nguyên.

## English

- Team chat rooms now appear under their team's name in the sidebar. On startup, Limix Bot also files previously unassigned rooms whose members match their approved team setup. Conversation history is preserved.

Limix Bot 0.3.157

## Tiếng Việt

- Khi thao tác trong trình duyệt phản hồi chậm, Limix Bot kết nối lại với tab đang mở. Phím Enter đã gửi sẽ không bị nhấn lại, giúp tránh gửi biểu mẫu hai lần.

## English

- When browser input is slow to respond, Limix Bot reconnects to the open tab. It avoids repeating Enter so a form is not submitted twice.

Limix Bot 0.3.156

## Tiếng Việt

- Khi sao chép bot lên My Cloud, Limix Bot tự sao chép các kết nối AI được hỗ trợ. Với agent cần đăng nhập riêng, bạn có thể mở cài đặt AI trên Cloud ngay sau khi gửi yêu cầu.

## English

- Copying bots to My Cloud automatically copies supported AI connections. For agents that need a separate sign-in, you can open Cloud AI settings after submitting the copy.

Limix Bot 0.3.155

## Tiếng Việt

- Sửa lỗi chọn công cụ khi Siêu bot CSKH dùng Codex và các agent tương tự. Trong cuộc trò chuyện của người vận hành, bot có thể đề xuất lịch nhắn một lần.

## English

- Fixed tool selection for the Customer Support Bot on Codex and similar agents. The bot can now propose one-time reminders in operator conversations.

Limix Bot 0.3.154

## Tiếng Việt

- My Cloud hiện sau khi đăng nhập và dùng một mục cho cả địa chỉ cũ lẫn địa chỉ mới.
- Trưởng nhóm giao việc trong nhóm mình. Trợ lý tổng có thể điều phối giữa các nhóm.
- Mô tả kỹ năng thu gọn còn hai dòng. Bấm vào mô tả dài để đọc hết.
- Gắn Zalo, Telegram, Discord và Facebook Page cho Trợ lý tổng. Messenger cá nhân có trên bản desktop hỗ trợ.

## English

- My Cloud appears after sign-in and uses a single entry for its old and new addresses.
- Group leaders assign work within their groups. The main assistant can coordinate across groups.
- Skill descriptions collapse to two lines. Click a longer description to read it in full.
- Connect Zalo, Telegram, Discord, and Facebook Pages to the main assistant. Personal Messenger is available in supported desktop builds.

Limix Bot 0.3.153

## Tiếng Việt

- Khi đăng xuất Limix Cloud, biểu tượng My Cloud biến mất khỏi thanh bên.
- Khi gỡ tài khoản Claude, ChatGPT hoặc endpoint đang dùng, bạn có thể chuyển các bot sang agent khác đã sẵn sàng. Lượt đang chạy sẽ dừng. Nếu chưa có agent thay thế, ứng dụng giữ lại tài khoản.

## English

- Signing out of Limix Cloud removes the My Cloud icon from the sidebar.
- Removing a Claude or ChatGPT account or a custom endpoint can switch its bots to another ready agent. Active turns stop. If no replacement is ready, the account stays available.

Limix Bot 0.3.152

## Tiếng Việt

- Bot có thể tiếp tục dùng phiên ChatGPT còn hiệu lực khi một bot khác đang cập nhật đăng nhập. Nếu tiến trình giữ khóa đã thoát, Limix Bot tự thu hồi khóa khi cần làm mới phiên.

## English

- Bots can use a valid ChatGPT session while another bot updates the sign-in. Limix Bot recovers a lock left by an exited process when it needs to refresh the session.

Limix Bot 0.3.151

## Tiếng Việt

- Sao chép workspace lên My Cloud bằng một lần bấm và tiếp tục dùng bản trên máy. Với agent cần phiên riêng, bạn đăng nhập trong cài đặt AI trên Cloud.
- Cài đặt hội thoại, bộ nhớ và ngân sách có thể đi cùng bot. Khi việc sao chép tạm dừng, menu tài khoản hiển thị trạng thái chờ.

## English

- Copy your workspace to My Cloud in one click and keep using your local copy. Sign in through Cloud AI settings for agents that need their own session.
- Conversation, memory and budget preferences travel with your bots. The account menu shows when a return to your computer is waiting to resume.

Limix Bot 0.3.150

## Tiếng Việt

- Khi dùng gói ChatGPT, ứng dụng hiển thị đúng lúc bot đang chờ phản hồi và báo rõ nếu lượt chạy không khởi động được.
- Bạn có thể đưa cả nhóm bot từ My Cloud về máy ngay cả khi mỗi nơi đang mở một cuộc trò chuyện khác nhau. Lịch sử được gộp, còn nhóm, bộ nhớ và kết nối AI đã lưu trên máy được giữ lại.

## English

- For ChatGPT plans, the waiting notice appears at the right time and the conversation shows an error if the turn fails to start.
- Bring all bots back from My Cloud even when different conversations are open on each device. Chat history is merged and existing local groups, memory and AI connections are kept.

Limix Bot 0.3.149

## Tiếng Việt

- Đưa cả nhóm bot từ My Cloud về máy và dùng tiếp lịch sử chat, nhóm, bộ nhớ và kết nối AI trên máy.
- Cài đặt → Limix Cloud hiển thị lý do khi lượt đưa bot về bị chặn và cho phép thử lại khi Cloud sẵn sàng.

## English

- Bring all bots back from My Cloud and keep using your local chat history, groups, memory and AI connections.
- Settings → Limix Cloud explains blocked returns and offers a retry when My Cloud is ready.

Limix Bot 0.3.148

## Tiếng Việt

- Khi đưa bot về từ My Cloud, lịch sử chat trên Cloud được gộp với lịch sử trên máy. Nhóm và kết nối AI đã lưu trên máy được giữ lại.
- Trong Cài đặt → Limix Cloud, có thể đưa các bot đã chuyển về cùng một lần, hoặc tiếp tục một lượt đưa về đang chờ.

## English

- Returning bots from My Cloud merges Cloud chats with local history and keeps local groups and AI connections.
- In Settings → Limix Cloud, bring moved bots back together or resume a pending workspace return.

Limix Bot 0.3.147

## Tiếng Việt

- Sửa lỗi Limix Bot có thể dừng ở màn hình “Đang mở Limix Bot…” sau khi đăng xuất My Cloud trên máy từng chuyển bot lên Cloud. Ứng dụng nay mở được không gian làm việc trên máy tính.

## English

- Fixed a startup hang after signing out of My Cloud on a computer that previously moved its bots to Cloud. Limix Bot now opens the local workspace.

Limix Bot 0.3.146

## Tiếng Việt

- Khi chuyển lên My Cloud, bot và lịch sử vẫn dùng được trên máy tính. Lịch chạy tự động chuyển sang Cloud. Trong ứng dụng máy tính, mở My Cloud, nhấp chuột phải vào bot rồi chọn **Thêm → Chuyển về máy tính này** để lấy bot và hội thoại.
- Thêm Kho Tri Thức trong mục Plugin. Quản trị viên có thể bật theo từng bot để tìm ghi chú có trích dẫn, thu thập nguồn web và quản lý bộ nhớ.

## English

- My Cloud transfers keep bots and their local conversations available on the computer. Scheduled work runs on Cloud. In the desktop app, open My Cloud and right-click a bot, then choose **More → Bring to this computer** to retrieve it with its conversations.
- Knowledge Vault is available under Plugins. Administrators can enable cited note search, web collection and memory tools per bot.

Limix Bot 0.3.145

## Tiếng Việt

- Kho kỹ năng có bảy kỹ năng Obsidian kèm hướng dẫn tiếng Việt. Thêm kỹ năng theo từng bot để soạn ghi chú, tạo bảng và sơ đồ, trích nội dung web hoặc tạo ghi chú theo mẫu.
- Khi chuyển bot sang My Cloud, bot giữ lựa chọn AI được Cloud hỗ trợ. Bạn có thể mang theo phiên ChatGPT hoặc kết nối tài khoản trong cài đặt AI trên Cloud.

## English

- The skill store includes seven Obsidian skills with Vietnamese guides. Add them per bot to write notes, build views and canvases, extract web content, or generate notes from templates.
- Bots moved to My Cloud keep the AI selections supported there. You can bring your ChatGPT sign-in or connect an account in Cloud AI settings.

Limix Bot 0.3.144

## Tiếng Việt

- Hiển thị đúng tiếng Việt cho tên và mô tả của cả ba lựa chọn khi chuyển bot sang My Cloud.

## English

- Show all three My Cloud bot transfer options and their descriptions in Vietnamese when Vietnamese is selected.

Limix Bot 0.3.143

## Tiếng Việt

- Khi tạo tác vụ lặp cho một bot, chọn **Dùng mẫu theo dõi thay đổi** để đặt nguồn cần kiểm tra và điều kiện đáng báo. Bot không báo khi kết quả không đổi. Nếu không đọc được nguồn, bot báo lỗi mà không ghi đè mốc so sánh.
- Tác vụ đọc Gmail hoặc Google Calendar báo rõ ứng dụng nào cần kết nối lại. Các nguồn vẫn hoạt động tiếp tục được kiểm tra.

## English

- When creating a repeating task for one bot, choose **Use a change-watch template** to specify what to check and what is worth reporting. Unchanged results stay quiet. A source failure is reported without replacing the comparison baseline.
- Scheduled Gmail and Google Calendar checks show which connection needs attention while continuing to check available sources.

Limix Bot 0.3.142

## Tiếng Việt

- Trong Thiết lập nhóm → Thư mục làm việc, bấm vào tên bot để chọn thư mục cho riêng bot đó. Có thể dùng lại thư mục một bot trong nhóm đang dùng hoặc chọn một thư mục khác. Chọn Tất cả thành viên để áp dụng cùng một thư mục cho cả nhóm.

## English

- In Team settings → Working folder, select a bot to set its working folder. Reuse a folder already in use by a team bot or choose another one. Select All team members to apply one folder to the whole team.

Limix Bot 0.3.141

## Tiếng Việt

- Trình duyệt tích hợp tự kết nối lại khi luồng hình gián đoạn. Nếu đang giữ chuột hoặc phím, Limix Bot xác nhận thao tác nhả trước khi trả lại quyền điều khiển.
- Bảng trình duyệt bỏ thông báo mất kết nối trùng lặp, hiển thị hướng dẫn khởi động lại bằng tiếng Việt và báo lý do nếu yêu cầu khởi động lại bị từ chối.

## English

- The built-in browser reconnects when its live view drops. If a mouse button or key is held, Limix Bot confirms its release before restoring control.
- The browser panel avoids duplicate disconnect notices, translates restart guidance into Vietnamese, and shows why a restart request was refused.

Limix Bot 0.3.140

## Tiếng Việt

- Trong chat riêng, tin nhắn dùng **Gửi ngay** chỉ xuất hiện một lần, kể cả khi bot vừa trả lời xong.
- Plugin Tra cứu mã nguồn có thể gộp truy vấn, xem khai báo và đọc theo dòng trong thư mục dự án cục bộ được cấp cho bot.

## English

- In direct chats, a message sent with **Send now** appears once, even when the bot has just finished replying.
- The Workspace inspection plugin can batch searches, list declarations, and read line ranges in the local project folder assigned to the bot.

Limix Bot 0.3.139

## Tiếng Việt

- Gợi ý tin nhắn tiếp theo xuất hiện nhanh hơn. Nhấn Tab để chèn và chỉnh sửa.
- Khi bot dùng Codex đang làm việc, nút Gửi ngay có thể đưa ảnh đang chờ vào lượt hiện tại trong cả chat riêng và phòng nhóm.

## English

- Next-message suggestions appear faster. Press Tab to insert and edit.
- Send now can deliver queued images into a running Codex turn in direct and group chats.

Limix Bot 0.3.138

## Tiếng Việt

- Gợi ý trong chat riêng bám theo cuộc trò chuyện đang mở. Nhấn Tab để chèn bản nháp hoặc Esc để bỏ qua.
- Trong Cài đặt, bạn có thể chọn Tự động, Chỉ dùng quy tắc cục bộ hoặc Tắt. Chat nhóm dùng quy tắc cục bộ.

## English

- Suggestions in direct chats follow the current conversation. Press Tab to insert an editable draft or Esc to dismiss.
- Settings offers Automatic, Local rules only, and Off. Group chats use local rules.

Limix Bot 0.3.137

## Tiếng Việt

- Sau khi bot trả lời, gợi ý tin nhắn tiếp theo hiện bằng chữ mờ trong ô nhập trống. Nhấn Tab để chèn gợi ý, rồi chỉnh sửa trước khi gửi. Tính năng này thay thế nút Dùng văn bản vừa soạn.
- Trong **Bản mẫu → Nhập**, chọn tệp Limix Skill/MCP rồi bấm **Thêm bot** để nhập một bot riêng. Lịch định kỳ được nhập ở trạng thái tạm dừng.

## English

- After the bot replies, a contextual follow-up appears as faint text in the empty composer. Press Tab to insert it and edit it before sending. This replaces Use this draft.
- In **Templates → Import**, select the Limix Skill/MCP file and choose **Add bot** to import a standalone bot. Imported routines start paused.

Limix Bot 0.3.136

## Tiếng Việt

- Trong chat riêng, gõ `/context` để xem mức sử dụng ngữ cảnh hoặc `/compact` để tóm tắt tin nhắn cũ. Cả hai lệnh chạy ngay trong chat mà không gửi tin nhắn cho bot.
- Hỗ trợ đăng nhập vào máy chủ MCP yêu cầu xác thực OAuth bằng client secret khi đăng ký.
- Claude Code thử kết nối lại MCP tùy chỉnh ở lượt kế tiếp nếu kết nối lúc khởi động thất bại.

## English

- Enter `/context` to view context usage or `/compact` to summarize older messages in a direct conversation. Both commands run without sending a message to the bot.
- Sign in to MCP servers that require OAuth client-secret authentication during registration.
- Claude Code retries a custom MCP connection on the next turn if it failed at startup.

Limix Bot 0.3.135

## Tiếng Việt

- Trong chat riêng, nút Dùng văn bản vừa soạn và phím Tab hoạt động cả khi bản ghi công cụ xuất hiện sau câu trả lời của bot.

## English

- In a direct chat, Use this draft and the Tab shortcut remain available when a tool activity entry follows the bot's written response.

Limix Bot 0.3.134

## Tiếng Việt

- Trong chat riêng, nhấn Tab hoặc bấm Dùng văn bản vừa soạn để đưa nội dung bot viết vào ô nhập và chỉnh sửa trước khi gửi.
- Bot dùng Gemini (Antigravity) có thể tiếp tục cuộc trò chuyện sau khi bạn đổi cấu hình hoặc đăng nhập lại máy chủ MCP.

## English

- In a direct chat, press Tab or click Use this draft to edit the bot's written response before sending it.
- Bots using Gemini (Antigravity) can resume the conversation after you change an MCP server’s settings or sign in again.

Limix Bot 0.3.133

## Tiếng Việt

- Dùng Cài trọn bộ trong Kho kỹ năng để tải tệp đã xác minh, nhập cấu hình MCP ở trạng thái tắt và cài các phụ thuộc được hỗ trợ.
- Cài Hypit CLI từ Công cụ cho kỹ năng. Phần xác nhận cài đặt hiển thị phía trên danh sách.
- Plugin hiển thị logo dịch vụ khi nhận diện được. Bạn có thể đổi biểu tượng trong Plugin Studio.

## English

- Use Install bundle in the Skill Catalog to download verified files, import MCP configurations as disabled and install supported dependencies.
- Install the Hypit CLI from Tools for skills. The installation confirmation appears above the list.
- Plugins show service logos when recognized. You can change the icon in Plugin Studio.

Limix Bot 0.3.131

## Tiếng Việt

- Mở Kho plugin, Kết nối ứng dụng và Máy chủ MCP từ mục **Plugin** trên thanh bên.
- Mở Hồ sơ bot → Thư viện → Plugin của bot để gắn phiên bản đã cài, tắt riêng cho bot hoặc dùng thiết lập của nhóm.

## English

- Open the plugin library, app connections and MCP servers from **Plugin** in the sidebar.
- Open a bot’s profile and go to Library → Bot plugins to attach an installed version, disable it for that bot or inherit the team setting.

Limix Bot 0.3.130

## Tiếng Việt

- Trong Kho Plugin, bạn có thể cài plugin cục bộ hoặc từ máy chủ MCP, rồi chọn phiên bản dùng cho từng bot hoặc nhóm.
- Bạn có thể tìm kỹ năng từ máy chủ MCP. Các thao tác cần xác nhận vẫn hiển thị yêu cầu duyệt ở chế độ Full Access.

## English

- Install local or MCP plugins from the Plugin library and choose the version for each bot or team.
- Find skills from MCP servers. Actions that require confirmation still ask for approval in Full Access mode.

Limix Bot 0.3.129

## Tiếng Việt

- Yêu cầu gửi Gmail đủ điều kiện có thể tiếp tục được duyệt trong cuộc trò chuyện sau khi máy chủ khởi động lại.
- Kho Plugin cho phép đồng bộ và chọn bot hoặc nhóm ngay trong ứng dụng.

## English

- Eligible Gmail sends can still be approved in the original conversation after a server restart.
- Sync the Plugin library and choose a bot or team directly in the app.

Limix Bot 0.3.128

## Tiếng Việt

- **Kho Plugin** có mục riêng trên thanh bên. Bạn có thể tải plugin, xem quyền và bật hoặc tắt cho từng bot hoặc nhóm bot.
- Biểu tượng riêng giúp nhận ra Kho Plugin trên thanh bên và các gói trong danh sách.

## English

- The **Plugin library** has its own sidebar entry. Download plugins, review permissions, and enable or disable them for each bot or team.
- The sidebar and catalog use distinct icons for the library and individual packages.

Limix Bot 0.3.127

## Tiếng Việt

- Mở **Kho Plugin** ngay từ thanh bên để tải plugin, xem quyền và bật hoặc tắt cho từng bot hoặc nhóm bot.

## English

- Open the **Plugin library** from the sidebar to download plugins, review permissions, and enable or disable them for each bot or team.

Limix Bot 0.3.126

## Tiếng Việt

- Mục Thanh toán giới thiệu gói Free dùng trên máy tính và gói Limix Cloud Beta dành cho tài khoản được cấp quyền.
- Các nhãn dài trong Cài đặt và menu nhóm bot hiển thị đầy đủ. Khi cài công cụ cho kỹ năng, ứng dụng đưa bạn đến bước xác nhận.

## English

- Billing shows the Free desktop plan and the internally granted Limix Cloud Beta plan.
- Long settings and team menu labels wrap, and installing skill tools brings the confirmation into view.

Limix Bot 0.3.125

## Tiếng Việt

- Menu nhóm bot tự điều chỉnh theo kích thước cửa sổ. Các tùy chọn có tên dài tự xuống dòng và bạn có thể cuộn để xem hết menu.

- Khi bấm Cài một gói của kỹ năng, ứng dụng đưa bạn đến bước chọn thư mục và xác nhận.

- Thanh bên Cài đặt hiển thị trọn tên các mục dài, kể cả Mức dùng và thanh toán.

## English

- Bot team menus fit within the window. Long labels wrap, and you can scroll through all actions in smaller windows.

- Selecting Install for a skill package brings its destination and confirmation into view.

- Long navigation labels remain readable in both settings views.

Limix Bot 0.3.124

## Tiếng Việt

- Khi bot thêm hoặc cập nhật kỹ năng, dòng thông báo có ánh vàng chuyển động qua lại. Phông chữ hỗ trợ đầy đủ dấu tiếng Việt. Nếu thiết bị bật chế độ giảm chuyển động, dòng chữ hiển thị tĩnh.

## English

- A gold highlight moves back and forth across skill creation and update messages. The typeface supports Vietnamese accents, and the text stays still when reduced motion is enabled.

Limix Bot 0.3.123

## Tiếng Việt

- Khi bot đang xử lý, bạn có thể chọn **Bổ sung vào yêu cầu hiện tại** hoặc **Gửi sau khi bot xử lý xong**. Hướng dẫn trong khung chat giải thích cách gửi từng tin nhắn.
- Các mục cài đặt, thông báo, phòng nhóm, kho kỹ năng và chuyển máy dùng cách diễn đạt tiếng Việt tự nhiên và nhất quán hơn.

## English

- Vietnamese chat controls now explain when a follow-up joins the current request and when it waits for the bot to finish.
- Updated Vietnamese wording across settings, notifications, group chats, skills and computer transfers.

Limix Bot 0.3.122

## Tiếng Việt

- Trong **Cài đặt → Quyết định và trích xuất**, bạn có thể chọn Cloudflare Workers AI để phân loại tin nhắn và chọn bot trả lời trong phòng tự động. Bạn có thể giữ cả hai khóa và chuyển lại TypeSafe Jev bất cứ lúc nào.

## English

- In **Settings → Decisions and extraction**, you can choose Cloudflare Workers AI to classify messages and select which bot replies in automatic rooms. Keep both credentials and switch back to TypeSafe Jev at any time.

Limix Bot 0.3.121

## Tiếng Việt

- Giảm yêu cầu xử lý trùng khi bot dùng Jev.

## English

- Reduce duplicate processing requests when bots use Jev.

Limix Bot 0.3.120

## Tiếng Việt

- Mở **Ứng dụng → Kho Plugin** để xem quyền và các kết nối cần có trước khi tải plugin.
- Bật plugin cho cả nhóm hoặc chọn riêng từng bot. Bạn có thể xem chỉ dẫn đã cài, cập nhật và gỡ plugin ngay trong kho.

## English

- Open **Apps → Plugin library** to review permissions and required connections before downloading a plugin.
- Enable plugins for a team or an individual bot. Inspect the installed instructions, update packages, or uninstall them from the library.

Limix Bot 0.3.119

## Tiếng Việt

- Limix Bot trên máy tính tự kết nối với dịch vụ Composio do Limix quản lý. Nếu đã liên kết ứng dụng qua dịch vụ được quản lý trước đây, hãy kết nối lại trong mục **Ứng dụng**.

## English

- Limix Bot on desktop automatically connects to the Composio service managed by Limix. If you linked apps through the previous managed service, reconnect them under **Apps**.

Limix Bot 0.3.118

## Tiếng Việt

- Khi tạo mã QR từ xa trên PC, Limix Bot có thể kết nối lại địa chỉ đã cấp trước khi tạo mã.
- My Cloud hiển thị mã ghép nối qua Internet. Team Cloud dùng quyền ghép nối của thành viên. Tùy chọn mạng nội bộ chỉ xuất hiện trên PC.

## English

- Remote phone pairing on PC can reconnect an existing address before creating a QR code.
- My Cloud offers internet pairing and Team Cloud uses the member’s pairing permissions. Local network pairing appears only on PC.

Limix Bot 0.3.117

## Tiếng Việt

- Khi bot tra cứu bằng trình duyệt, bấm **Xem** để theo dõi. Khi bạn yêu cầu mở một trang web, khung trình duyệt tự mở cạnh cuộc trò chuyện trên máy tính.
- Trình duyệt tích hợp trên Windows khởi chạy Chrome trực tiếp, giúp bạn tiếp tục nhắn tin mà không bị cửa sổ CMD che màn hình.
- Bản sao lưu bỏ qua môi trường Python ảo và bộ nhớ đệm Python. Mã nguồn dự án vẫn được sao lưu.

## English

- Use **Watch** to follow background browsing. Ask your bot to open a web page and the browser panel opens beside your desktop chat.
- On Windows, the built-in browser launches Chrome directly so a command window no longer covers your conversation.
- Workspace backups skip Python virtual environments and bytecode caches while keeping project source files.

Limix Bot 0.3.116

## Tiếng Việt

- Trưởng nhóm bot phân công rõ người phụ trách và tiêu chí nghiệm thu cho từng đầu việc. Các việc độc lập có thể chạy song song, còn việc phụ thuộc được giao sau khi có kết quả cần thiết.
- Khi cần kiểm tra độc lập, trưởng nhóm chuyển sản phẩm thực tế và tiêu chí nghiệm thu cho một bot khác, rồi tổng hợp kết quả trước khi bàn giao.

## English

- Bot team leaders assign each work item to an accountable teammate with clear acceptance criteria. Independent work can run in parallel, and dependent work starts once its prerequisites are ready.
- When an independent review is needed, the leader gives a different teammate the actual deliverable and its acceptance criteria, then consolidates the findings before handoff.

Limix Bot 0.3.115

## Tiếng Việt

- Mục Kỹ năng có bốn tab để mở nhanh kho kỹ năng, kỹ năng có sẵn, kỹ năng trên máy và công cụ.
- Trong kho kỹ năng, bạn có thể sắp xếp theo số sao hoặc ngày thêm và lọc theo chủ đề, số sao tối thiểu và khoảng ngày.
- Sửa lỗi cài đặt một số kỹ năng có tệp ảnh minh họa lớn.
- Limix Bot tự kiểm tra bản cập nhật mỗi giờ khi ứng dụng đang chạy.

## English

- The Skills page has four tabs for quick access to the catalog, built-in skills, local skills, and tools.
- Sort the skill catalog by stars or date added, and filter by topic, minimum stars, and date range.
- Fixed an installation issue affecting some skills with large preview images.
- Limix Bot checks for updates every hour while the app is running.

Limix Bot 0.3.114

## Tiếng Việt

- Khi bot dùng Gemini qua Antigravity, yêu cầu tạo ảnh từ kênh chat được chuyển đến model đã chọn. Kênh chat nhận tệp ảnh khi Antigravity trả dữ liệu ảnh, kể cả khi bot gửi thêm lời nhắn sau ảnh.

- Zalo hỗ trợ nhận và gửi ảnh, video MP4 và tệp thông thường. Giới hạn của Limix Bot là 10 MB cho ảnh và 32 MB cho video hoặc tệp.

## English

- Bots using Gemini through Antigravity send image requests from chat channels to the selected model. When Antigravity returns image data, the channel can deliver the attachment even if a text message follows it.

- Zalo supports sending and receiving images, MP4 videos, and regular files. Limix Bot allows up to 10 MB for images and 32 MB for videos and files.

Limix Bot 0.3.113

## Tiếng Việt

- Trên Linux, dùng lệnh `limixbot` để mở Limix Bot từ terminal.
- Trên macOS, trợ lý nhập liệu bằng giọng nói hiển thị tên Limix Bot Speech.

## English

- On Linux, use the `limixbot` command to open Limix Bot from the terminal.
- On macOS, the dictation helper appears as Limix Bot Speech.

Limix Bot 0.3.112

## Tiếng Việt

- Khi chủ bot đã liên kết nhắn “Tạo ảnh một con mèo” trên kênh chat, bot dùng dịch vụ tạo ảnh đã cấu hình và gửi ảnh trực tiếp vào cuộc trò chuyện. Nếu kênh gửi ảnh thất bại, bot báo lỗi.

## English

- When a linked owner requests an image in chat, the bot uses the configured image service and sends the image as an attachment. If delivery fails, the channel reports it.

Limix Bot 0.3.111

## Tiếng Việt

- Mẫu Dev, các mẫu bot chuyên lập trình và bốn thành viên của nhóm Kỹ thuật được trang bị Superpowers. Bot có thể chọn trong 15 quy trình để thiết kế tính năng, viết kiểm thử, tìm nguyên nhân lỗi và đánh giá mã trước khi bàn giao.

## English

- Dev, specialist coding templates and all four members of the Engineering team now include Superpowers. Bots can draw on 15 workflows to design features, write tests, diagnose defects and review changes before handoff.

Limix Bot 0.3.110

## Tiếng Việt

- Khách có thể nhắn “Tạo ảnh một con mèo” để nhận ảnh ngay trong cuộc trò chuyện khi bot đã bật và kết nối dịch vụ tạo ảnh.
- Khách có thể gửi “Tóm tắt” kèm liên kết đến một trang web công khai để hỏi bot về nội dung trang.
- Trên Zalo, Telegram và Discord, chủ bot đã liên kết có toàn quyền khi gọi bot trong nhóm. Cuộc trò chuyện của chủ bot trong nhóm được tách khỏi tin nhắn riêng và cuộc trò chuyện của khách.

## English

- Guests can ask for an image in chat when the bot has image generation enabled and an image provider connected.
- Guests can send “Summarize” followed by a public webpage link to ask about its contents.
- On Zalo, Telegram and Discord, linked owners have full access when addressing their bot in a group. Each group conversation stays separate from private messages and other members’ conversations.

Limix Bot 0.3.109

## Tiếng Việt

- Khi bạn đổi mô hình của bot, tin nhắn tiếp theo từ khách dùng mô hình mới và tiếp tục cuộc trò chuyện đang mở.
- Khách có thể trò chuyện bằng văn bản với các mô hình Gemini qua Antigravity CLI hỗ trợ quyền khách nghiêm ngặt.

## English

- Customer messages follow the bot’s selected model, including in existing conversations.
- Gemini models can answer customer text messages through Antigravity CLI with strict guest permissions.

Limix Bot 0.3.108

## Tiếng Việt

- Sao chép hoặc tải toàn bộ lịch sử của cuộc trò chuyện đang mở, kể cả các tin nhắn cũ chưa cuộn tới. Khi trò chuyện có nhiều nhánh, bản xuất giữ đúng nhánh bạn đang xem.
- Khi sao chép bảng dữ liệu sang bảng tính, nội dung nhiều dòng, dấu ngoặc kép và ký tự tab vẫn nằm trong đúng ô.

## English

- Copy or download the full conversation, including older messages you haven't scrolled to. Exports follow the branch you selected.
- Copy data into a spreadsheet while preserving multiline cells, quotation marks and tabs.

Limix Bot 0.3.107

## Tiếng Việt

- Bản bảo trì dành cho máy chủ Linux.

## English

- Maintenance release for Linux servers.

Limix Bot 0.3.106

## Tiếng Việt

- Bot ưu tiên xử lý tin nhắn sau khi chuyển mô hình xong. Khi mô hình không hỗ trợ tin nhắn khách, kênh chat báo lý do.

- Xem công cụ dựng phim, tạo giọng đọc và căn phụ đề trong **Công cụ cho kỹ năng → Yêu cầu của skills**. Chọn từng công cụ khi cần.
- Chọn **Limix AI Video Creator** trong mục Bản mẫu để lên kịch bản phân cảnh, soạn phụ đề và tạo dự án video Hypit có thể chỉnh sửa. Để xuất phim, hãy kết nối môi trường Hypit của bạn.
- Trong phần Kênh chat, bạn có thể mời nhiều quản trị viên qua tin nhắn riêng và gỡ quyền từng người. Trong nhóm chat, quản trị viên dùng quyền khách.

## English

- Connected channels can wait for a model change and give a clear message when the selected model cannot handle guest chats.

- Find optional rendering, narration and caption tools under **Tools for skills → Skill requirements**. Choose tools individually for your project.
- Choose **Limix AI Video Creator** in Templates to storyboard a short video, draft captions and create an editable Hypit project. Connect your Hypit runtime to render the video.
- Invite multiple administrators in Chat channels and remove them individually. Administrators have guest access in group chats.

Limix Bot 0.3.102

## Tiếng Việt

- Xem kỹ năng đi kèm trước khi dùng mẫu. Mỗi nhóm trong 10 ngành có kỹ năng nghiệp vụ riêng cùng kỹ năng chăm sóc khách hàng.
- Các bot phòng ban tạo riêng cũng được trang bị kỹ năng đúng ngành.

## English

- Preview the included skills. Each of the ten industry teams now includes its own operational guide alongside customer care.
- Department bots created individually also receive their industry skill.

Limix Bot 0.3.101

## Tiếng Việt

- Xem 30 mẫu bot phòng ban, 10 nhóm theo ngành và Siêu bot CSKH bằng ngôn ngữ của ứng dụng.
- Nhờ Trợ Lý Limix tạo bản nháp bot hoặc kỹ năng, kiểm tra quyền và đánh giá bản nháp trước khi sử dụng.

## English

- Browse 30 department bot templates, 10 industry teams and the customer care specialist in your app language.
- Ask the Limix assistant to draft bots and skills, check permissions and evaluate a draft before using it.

Limix Bot 0.3.100

## Tiếng Việt

- Chọn 30 mẫu bot phòng ban, 10 nhóm theo ngành hoặc Siêu bot CSKH ngay từ Trợ lý Limix.
- Dùng nhóm mẫu để giao yêu cầu cho bot chuyên môn trong phòng chat của nhóm.
- Kết nối kênh nhắn tin và thêm danh mục để Siêu bot CSKH phân loại yêu cầu, tra sản phẩm và chuẩn bị bàn giao.

## English

- Browse 30 departmental bots, 10 industry teams, or the customer support bot from the Limix assistant.
- Use a team template to hand off requests to the right specialist bot in the team chat.
- Connect messaging channels and add a catalog so the support bot can triage requests, look up products and prepare handoffs.

Limix Bot 0.3.99

## Tiếng Việt

- Có thể xem trước và nhập lại bản sao lưu bot hoặc mẫu nhóm từ các phiên bản trước.

## English

- Preview and import bot backups or team templates from earlier versions.

Limix Bot 0.3.98

## Tiếng Việt

- Trong My Cloud, chọn thư mục đã chia sẻ làm thư mục làm việc của bot, phòng chat hoặc nhóm bot. Trên máy chứa tệp, mở mục chia sẻ ngay từ phần thư mục làm việc.

## English

- In My Cloud, choose a shared folder as the workspace for a bot, room, or team. On the computer holding the files, open folder sharing directly from workspace settings.

Limix Bot 0.3.97

## Tiếng Việt

- Có thể kéo cạnh hoặc góc cửa sổ **Bản mẫu** để đổi kích thước. Ứng dụng ghi nhớ kích thước bạn chọn.
- Danh sách mẫu bot và nhóm tự đổi số cột theo chiều rộng cửa sổ. Tên, vai trò và mô tả dài tự xuống dòng để đọc đầy đủ.
- Thông báo khi nhà cung cấp AI yêu cầu giao thức Responses hoặc trả lỗi 503 hướng dẫn cách đổi kết nối trong ứng dụng.

## English

- Drag an edge or corner of the **Templates** window to resize it. The app remembers your preferred size.
- Bot and team templates adjust their column layout to fit the window. Long names, roles, and descriptions wrap so you can read them in full.
- Errors from AI providers that require Responses or return HTTP 503 explain how to change the connection in the app.

Limix Bot 0.3.96

## Tiếng Việt

- Khi bạn đăng xuất Limix Cloud, ứng dụng giữ trạng thái đăng xuất sau khi mở lại. Bạn có thể kết nối lại bằng nút đăng nhập Cloud.

## English

- Limix Cloud stays signed out after you restart the app. Use the Cloud sign-in button to reconnect.

Limix Bot 0.3.95

## Tiếng Việt

- Trong **Thư mục làm việc**, cấp quyền một lần cho desktop riêng của bot hoặc các bot trong nhóm để đọc, ghi và xóa tệp trực tiếp trong thư mục đã chọn qua Docker.
- Bạn có thể thu hồi quyền ngay trong mục này. Với desktop đã có, hãy tắt desktop trước khi đổi quyền và thay thế desktop để áp dụng cấu hình mới.

## English

- From **Working folder**, grant a bot or the bots in a room one-time permission to read, write, and delete files directly in the selected folder from their private Docker desktops.
- Revoke access from the same settings. Stop an existing desktop before changing access and replace it to apply the new configuration.

Limix Bot 0.3.94

## Tiếng Việt

- Thêm kỹ năng kiểm tra tệp phần mềm vào bộ kỹ năng có sẵn cho bot. Trên Windows, bạn có thể cài rea (MCP) trong **Công cụ cho kỹ năng** rồi cấp quyền cho từng bot.

## English

- Added a built-in skill for inspecting software files. On Windows, install rea (MCP) from **Skill tools** and grant access to individual bots.

Limix Bot 0.3.93

## Tiếng Việt

- Khách có thể hỏi bot về nhiệt độ và kiến thức phổ thông trên Telegram, Zalo, Discord, Facebook Page và Messenger. Bot tra nguồn công khai, dẫn nguồn và hỏi thêm trong cùng cuộc trò chuyện khi cần. Quyền khách vẫn được áp dụng.

## English

- Guests can ask about temperatures and general knowledge on Telegram, Zalo, Discord, Facebook Page, and Messenger. The bot uses public sources, includes links, and asks for missing details in the same chat. Guest permissions still apply.

Limix Bot 0.3.92

## Tiếng Việt

- Khi được nhắc tên trong nhóm Zalo, bot có thể tra nhiệt độ và kiến thức phổ thông từ nguồn công khai rồi trả lời kèm liên kết nguồn. Nếu thiếu địa điểm, bot hỏi lại ngay trong nhóm. Lượt chat vẫn dùng quyền khách.

## English

- When mentioned in a Zalo group, the bot can look up temperatures and general knowledge from public sources and include source links. It asks for the location in the group when needed. Guest permissions still apply.

Limix Bot 0.3.91

## Tiếng Việt

- Khi được nhắc tên trong nhóm Zalo, bot chào hoặc trả lời trực tiếp, bỏ câu xác nhận lặp lại nội dung tin nhắn. Nếu thiếu thông tin, bot hỏi thêm ngay trong nhóm với quyền khách.

## English

- When mentioned in a Zalo group, the bot greets or answers directly without echoing the incoming message as an acknowledgment. It asks for missing details in the same group with guest permissions.

Limix Bot 0.3.90

## Tiếng Việt

- **Về máy** tải lịch sử chat và các cuộc trò chuyện của bot từ My Cloud trước khi bật lại bot trên máy này. Lịch sử trên máy được giữ lại và tin nhắn đã có chỉ xuất hiện một lần.
- Có thể bấm chuyển về lại nếu mất kết nối giữa chừng. Những tin nhắn đã tải được giữ lại.

## English

- **Bring back** downloads the bot's chat history and conversations from My Cloud before bringing it back on this computer. It preserves local history and skips messages already on this computer.
- You can try again if the connection drops. Messages already downloaded are kept.

Limix Bot 0.3.89

## Tiếng Việt

- Khi My Cloud mất kết nối, chọn **Dùng máy tính này** để tiếp tục làm việc trong workspace local. Khi Cloud kết nối lại, cửa sổ vẫn ở workspace bạn đang dùng.
- Bật **Đồng bộ bot và lịch sử chat từ máy này** trong Cài đặt Limix Cloud để gửi bot local và tin nhắn mới lên My Cloud khi kết nối được. Bạn vẫn có thể dùng bản local.
- Các thư mục đã bật đồng bộ tiếp tục cập nhật khi kết nối trở lại.

## English

- When My Cloud is unreachable, select **Use this computer** to keep working in your local workspace. The window stays in that workspace when My Cloud reconnects.
- Enable **Sync local bots and chats** in Limix Cloud settings to send local bots and new messages to My Cloud when it is reachable. Your local copies remain available.
- Shared folders with sync enabled resume updating when the connection returns.

Limix Bot 0.3.88

## Tiếng Việt

- Limix Bot lưu tin nhắn đến từ Telegram, Zalo, Discord, Facebook Page và Messenger. Tin trong cùng cuộc trò chuyện được xử lý theo thứ tự. Các cuộc trò chuyện khác có thể chạy song song khi còn lượt trống. Bot tự gửi kết quả về đúng cuộc trò chuyện, kể cả khi xử lý lâu hơn 30 phút.
- Cài đặt Limix Cloud hiển thị liên kết riêng cho tài khoản. Liên kết dẫn đến máy Cloud hiện tại và giữ nguyên khi thay máy.
- Khung Màn hình giải thích khi nào bot mở desktop Linux trong My Cloud.
- Kho kỹ năng tự làm mới danh mục nếu tệp của một gói đã bị gỡ. Khi danh mục đổi, ứng dụng yêu cầu xem lại gói trước khi cài.

## English

- Limix Bot saves incoming messages from Telegram, Zalo, Discord, Facebook Pages and Messenger. Messages in each chat run in order, while different chats can run in parallel when capacity is available. Replies return to the originating chat, even when processing takes longer than 30 minutes.
- Limix Cloud settings show an account link that opens the current Cloud workspace and stays the same when the workspace is replaced.
- The Screen panel explains when a bot opens a Linux desktop in My Cloud.
- The Skill Hub refreshes its catalog when a package file is no longer available. If the catalog changes, review the package before installing it.

Limix Bot 0.3.87

## Tiếng Việt

- Trong **Cài đặt → AI**, bấm **Quản lý** trên từng kết nối Xingchi, Codex API hoặc Claude API để chỉnh sửa tên, mô hình và khóa API, hoặc xóa kết nối sau khi xác nhận.
- Có thể thêm API tùy chỉnh qua Codex CLI ngay trong phần cài đặt khóa API. Khi máy chủ từ chối đọc danh sách mô hình, ứng dụng hướng dẫn nhập ID mô hình để lưu kết nối.
- Bot có thể nhận và gửi ảnh, video, tài liệu và các tệp được nền tảng hỗ trợ qua Telegram, Discord, Zalo cá nhân, Facebook Page và Messenger cá nhân. Giới hạn là 10 MB mỗi tệp, riêng video MP4 qua Zalo tối đa 32 MB. Messenger cá nhân là tính năng thử nghiệm.
- Zalo cá nhân có tùy chọn trả lời khi được @nhắc tên trong nhóm. Mọi thành viên trong nhóm dùng bot với quyền khách.

## English

- In **Settings → AI**, open **Manage** on an individual Xingchi, Codex API or Claude API connection to edit its name, model and API key, or confirm its removal.
- Add a custom API connection through Codex CLI from API key settings. When a provider refuses to list its models, the app explains how to save the connection with a model ID.
- Bots can receive and send images, videos, documents and other supported files through Telegram, Discord, personal Zalo, Facebook Pages and personal Messenger. The limit is 10 MB per file, with up to 32 MB for Zalo MP4 videos. Personal Messenger support is experimental.
- Personal Zalo has an option to respond to @mentions in groups. All group members can use the bot with guest access.

Limix Bot 0.3.86

## Tiếng Việt

- Các bot trong cùng một My Cloud có thể dùng chung màn hình Linux để mở trang web, gõ chữ, bấm chuột và chụp màn hình khi máy chủ đã cập nhật.
- Kênh Zalo cá nhân hỗ trợ nhận và trả lời bằng ảnh JPG, PNG, WebP (tối đa 10 MB) và video MP4 (tối đa 32 MB).
- Khi dùng tài khoản API riêng, Limix Bot hiển thị lỗi truy cập của nhà cung cấp và tránh hiển thị hạn mức của gói ChatGPT đã đăng xuất.
- Khi chuyển giữa máy này và My Cloud, cửa sổ dùng màu nền của giao diện đã chọn ngay khi bắt đầu tải.

## English

- Bots in the same My Cloud can share a Linux desktop to open web pages, type, click and take screenshots once the host is updated.
- Personal Zalo chats support incoming and outgoing JPG, PNG and WebP images (up to 10 MB) and MP4 videos (up to 32 MB).
- When you use a separate API account, Limix Bot reports provider access errors and omits usage limits from a signed-out ChatGPT subscription.
- Switching between this computer and My Cloud now uses your selected theme's background as the window loads.

Limix Bot 0.3.85

## Tiếng Việt

- Bot đã lên My Cloud vẫn hiện trong danh sách bot của máy này như bot bình thường, có ảnh đại diện, kèm biểu tượng đám mây và dòng "Đang chạy trên My Cloud". Bấm vào để mở My Cloud; rê chuột vào sẽ thấy nút **Về máy**.
- Khung Màn hình báo "Màn hình hiện không khả dụng" thay cho mã lỗi trơn như "503".

## English

- Bots that moved to My Cloud still show in this computer's bot list like any bot, with their picture, a cloud mark and "Running on My Cloud". Click to open My Cloud; hover to see **Bring back**.
- The Screen panel says the screen is unavailable instead of a bare error code such as "503".

Limix Bot 0.3.84

## Tiếng Việt

- **Bot trên My Cloud, làm việc trên máy của bạn khi máy bật.** Với nơi làm việc **Tự động**, bot ở My Cloud ưu tiên dùng máy tính của bạn (file, ứng dụng, màn hình) khi máy đang bật và cho My Cloud mượn; máy tắt thì bot làm trên trình duyệt tích hợp hoặc máy tính đám mây, và nói rõ việc nào phải chờ máy bật. Ô **Nơi làm việc** trên My Cloud cho biết máy của bạn đang bật hay tắt.
- **Cài đặt tự đồng bộ lên My Cloud.** Khi app đang mở và My Cloud đang thức, khoá AI, máy chủ MCP (plugin), ứng dụng đã kết nối, hộp thư, mật khẩu đã lưu, khoá bí mật, hồ sơ và ngôn ngữ trên máy này tự được cập nhật lên My Cloud vài phút một lần khi có thay đổi. Bot không bị sao chép; đăng nhập tự gia hạn (như tài khoản Claude, ChatGPT) vẫn ở nơi bạn đăng nhập.

## English

- **Bots on My Cloud work on your computer while it is on.** With Works on set to **Auto**, a bot on My Cloud uses your computer (files, apps, screen) first while it is on and lent to My Cloud; while it is off the bot works in the built-in browser or its cloud computer and says which tasks wait for your computer. The Works on card on My Cloud shows whether your computer is on.
- **Settings follow to My Cloud by themselves.** While the app is open and My Cloud is awake, this computer's AI keys, MCP servers (plugins), connected apps, mailboxes, saved logins, secrets, profile and language reach My Cloud a few minutes after each change. Bots are not copied, and sign-ins that refresh themselves (such as Claude or ChatGPT accounts) stay where you signed in.

Limix Bot 0.3.83

## Tiếng Việt

- Trên My Cloud, **Kết nối điện thoại** tạo mã QR mở thẳng My Cloud: điện thoại ở đâu cũng vào được, kể cả khi máy tính tắt. Không còn hiện hướng dẫn điều khiển máy tính từ xa khi đang ở Cloud.
- Sửa lỗi: bot chọn chuyển lên Cloud bị báo "đã chuyển" nhưng không có trên My Cloud, khi bản sao trước đó của bot từng bị xoá trên Cloud. Giờ bot được chọn luôn được gửi lại đầy đủ.
- Sửa lỗi: bấm **Mở My Cloud** trong thông báo "… giờ ở trên My Cloud" không mở gì.
- Trang đăng nhập My Cloud trên trình duyệt hướng dẫn rõ chỗ lấy mã ghép nối và bỏ liên kết tới ứng dụng điện thoại không có thật.
- Mục **Limix Cloud** trong Cài đặt dùng chữ gọn hơn: "Gói … đang hoạt động", **Quản lý gói trên web**, **Mở trên điện thoại** (mở luôn mã QR); các chỗ nhắc "trang Gói của bạn" nay ghi rõ cloud.limixmedia.com.

## English

- On My Cloud, **Connect your phone** makes a QR code that opens My Cloud itself, from anywhere and with your computer off, instead of the remote-control steps for a computer.
- Fixed: a bot chosen to move to Cloud was reported moved but was missing on My Cloud when an earlier copy of it had been removed there. A chosen bot is now always sent again in full.
- Fixed: **Open My Cloud** in the "… is now on My Cloud" notice did nothing.
- The My Cloud sign-in page in a browser says where to get a pairing code and no longer links to a phone app that does not exist.
- In the **Limix Cloud** settings card, the phone button now goes straight to the QR code, and the Vietnamese wording is simpler.

Limix Bot 0.3.82

## Tiếng Việt

- Thẻ **Kênh chat** có thêm **Messenger** cho tài khoản Facebook cá nhân (thử nghiệm, chỉ trên máy tính): bấm **Mở cửa sổ đăng nhập Facebook**, đăng nhập (nhập cả mã PIN khôi phục tin nhắn nếu Facebook hỏi) rồi đóng cửa sổ. App giữ một cửa sổ Facebook ẩn, đọc tin nhắn mới và gõ câu trả lời của bot. Mọi người nhắn tới đều được trả lời ở chế độ an toàn; chỉ chạy khi app đang mở. Nên dùng tài khoản phụ vì Facebook không có cách chính thức cho tài khoản cá nhân. Nút **Mở cửa sổ Messenger của bot** cho bạn xem và xử lý khi Facebook hỏi thêm.

## English

- The **Chat channels** card adds **Messenger** for a personal Facebook account (beta, desktop only): press **Open the Facebook sign-in window**, sign in (enter the chat-restore PIN if Facebook asks), then close the window. The app keeps a hidden Facebook window that reads new messages and types the bot's replies. Everyone who writes is answered in safe mode, and it runs only while the app is open. Use a spare account, since Facebook has no official way for personal accounts. **Show the bot's Messenger window** lets you look in and answer anything Facebook asks.

Limix Bot 0.3.81

## Tiếng Việt

- Cài đặt của bot có thêm thẻ **Kênh chat**: cho bot trả lời trên **Telegram**, **Discord**, **Zalo** và **Facebook Page**. Telegram, Discord và Facebook Page dán token; Zalo đăng nhập bằng cách quét mã QR (nên dùng tài khoản Zalo phụ vì đây là cách đăng nhập không chính thức).
- Mỗi kênh có mã liên kết riêng: bạn gửi `/link MÃ` từ tài khoản của mình là được nhắn với bot như trong app, toàn quyền. Người khác và các nhóm chỉ được trả lời khi bạn bật **Trả lời cả người khác**, và luôn ở chế độ an toàn. Trong nhóm, bot chỉ trả lời khi được gọi tên.
- Tin trả lời dài tự chia đoạn, tin trùng không trả lời hai lần, gửi lỗi tạm thời thì tự thử lại; Zalo gửi giãn nhịp để giảm rủi ro bị khoá. Với Zalo và Facebook Page, khi chưa bật trả lời người khác thì bot im lặng với người lạ.

## English

- A bot's settings get a **Chat channels** card: the bot can answer on **Telegram**, **Discord**, **Zalo** and a **Facebook Page**. Telegram, Discord and Facebook Page take a pasted token; Zalo signs in by scanning a QR code (use a spare Zalo account, since this sign-in is unofficial).
- Each channel has its own link code: send `/link CODE` from your own account to talk to the bot as in the app, with full access. Other people and groups are answered only when you turn on **Answer other people too**, always in safe mode. In a group the bot answers only when called by name.
- Long replies are split, repeated messages are answered once, and temporary send failures are retried; Zalo sends are paced to lower the risk of a lock. On Zalo and a Facebook Page the bot stays silent to strangers until you let it answer other people.

Limix Bot 0.3.80

## Tiếng Việt

- Bot đang chuyển lên Cloud có thêm mục **Dừng chuyển lên Cloud** trong menu của bot. Bot ở lại máy này và chạy như trước; sau đó bạn tự chọn chuyển lại với mức mong muốn (chỉ bot, bot và tin nhắn, hoặc đầy đủ). Lượt chuyển đã tới bước bật bot trên Cloud thì không dừng được nữa và sẽ chạy cho xong.

## English

- A bot moving to Cloud gets **Stop moving to Cloud** in its menu. The bot stays on this computer and runs as before; you can then move it again with the level you choose (the bot only, the bot and its messages, or everything). A move already switching the bot on in Cloud cannot stop and finishes.

Limix Bot 0.3.79

## Tiếng Việt

- Chuyển bot từ Cloud về máy: trong danh sách "bot ở trên My Cloud" ở thanh bên, mỗi bot có nút **Về máy**. Bot chạy lại trên máy này với dữ liệu như lúc nó lên Cloud; bản trên My Cloud được tạm dừng (không xóa) để bot không chạy ở hai nơi. Cuộc trò chuyện và việc bot làm trên Cloud vẫn nằm trên My Cloud, chưa được chép về.
- Cạnh tên bot có thêm chữ cho biết trạng thái chuyển lên Cloud: "Đang chuyển", "Lỗi chuyển Cloud" hoặc "Trên Cloud", ngoài biểu tượng đám mây. Rê chuột vào để xem chi tiết lỗi và giờ tự thử lại.
- Bot đang chuyển lên Cloud nay luôn hiện các mục chuyển trong menu (thử lại, đổi dữ liệu chuyển), kể cả khi bot đã được đánh dấu là đang chuyển.

## English

- Bring a bot back from Cloud: in the sidebar's "bots on My Cloud" list each bot has **Bring back**. The bot runs on this computer again with its data from when it went to Cloud; its copy on My Cloud is paused (not deleted) so it never runs in both places. Conversations and work it did on Cloud stay on My Cloud and are not copied back.
- Beside a bot's name a word now says where its move to Cloud stands: "Moving", "Cloud move failed" or "On Cloud", next to the cloud icon. Hover for the error and the next retry.
- A bot moving to Cloud always offers its move items in its menu (retry, change what moves), even once it is marked as moving.

Limix Bot 0.3.78

## Tiếng Việt

- Bot trả lời trên Telegram chỉ với vài bước thiết lập trong cài đặt của bot (mục **Telegram**):
  1. Tạo bot với @BotFather (lệnh `/newbot`), dán token vào ô và bấm **Kết nối**.
  2. Bấm **Tạo mã liên kết**, rồi nhắn `/link MÃ` cho bot trên Telegram. Từ đó bạn nhắn với bot trên Telegram như nhắn trong app, toàn quyền, trong một cuộc trò chuyện riêng hiện trong app.
  3. Muốn bot trả lời cả người khác, bật **Trả lời cả người khác**. Người khác được trả lời ở chế độ an toàn: không dùng công cụ, không thấy cuộc trò chuyện của bạn.
- Không cần cài thêm chương trình hay mở cửa sổ riêng: app tự nhận tin từ Telegram khi đang mở (trên máy chủ Cloud thì chạy liên tục). Token được mã hóa trên máy. Lệnh `/new` trong Telegram bắt đầu cuộc trò chuyện mới.
- Mỗi bot Telegram chỉ nên kết nối ở một nơi; nếu nơi khác đang nhận tin của cùng bot, app báo rõ để bạn tắt bớt.

## English

- A bot answers on Telegram after a few steps in its settings (**Telegram** card):
  1. Make a bot with @BotFather (`/newbot`), paste its token and press **Connect**.
  2. Press **Make a link code** and send `/link CODE` to the bot on Telegram. From then on you write to the bot on Telegram as in the app, with full access, in a conversation of its own that shows in the app.
  3. To let it answer other people too, turn on **Answer other people too**. Others are answered in safe mode: no tools, none of your conversations.
- Nothing else to install and no extra window: the app reads Telegram itself while it is open (on a Cloud server, all the time). The token is encrypted on the machine. `/new` in Telegram starts a new conversation.
- Connect each Telegram bot in one place only; if another place already reads the same bot, the app says so.

Limix Bot 0.3.77

## Tiếng Việt

- Bot đang chuyển lên Cloud (kể cả lượt bắt đầu trước khi có tùy chọn) có thêm mục "Đổi dữ liệu chuyển lên Cloud…" trong menu của bot. Chọn lại một trong 3 mức (chỉ bot; bot và đoạn chat văn bản; đầy đủ) và lượt chuyển dùng mức mới ngay từ lần chép tiếp theo. Mức nhẹ hơn bỏ qua phần chưa chép, nên bot có thư mục làm việc rất lớn chuyển xong nhanh hơn nhiều.
- Lượt chuyển đã qua bước chép dữ liệu thì giữ nguyên mức cũ và báo rõ lý do.

## English

- A bot moving to Cloud (including a move that started before the choice existed) gets "Change what moves to Cloud…" in its menu. Pick one of the 3 levels again (the bot only; the bot and its text chats; everything) and the move uses it from its next copy. A lighter level skips what is not copied yet, so a bot with a very large working folder finishes much sooner.
- A move already past copying keeps its level and says why.

Limix Bot 0.3.76

## Tiếng Việt

- Để kết nối bot với Telegram, mở mục Ứng dụng. Lịch sử kênh cũ vẫn lưu trên máy và có thể xem mà không cần mở khóa.

## English

- Open Apps to connect a bot to Telegram. Earlier channel conversations remain on this computer and can be viewed without unlocking.

Limix Bot 0.3.75

## Tiếng Việt

- Sau khi nâng cấp, các kênh đang kết nối sẽ dừng nhận tin cho đến khi bạn thiết lập lại qua Messaging Gateway. Lịch sử vẫn được lưu và có thể xem sau khi mở khóa. Khi bot dùng công cụ, người nhận chỉ thấy câu trả lời dành cho họ.

## English

- After updating, connected channels stop receiving messages until you reconnect them through Messaging Gateway. Existing history remains available after unlocking. When a bot uses a tool, recipients see only the reply intended for them.

Limix Bot 0.3.74

## Tiếng Việt

- Chuyển bot lên Cloud có 3 mức để chọn:
  1. Chỉ bot: bộ nhớ, kỹ năng riêng, chỉ dẫn và cài đặt của bot. Nhanh nhất, là mức mặc định.
  2. Bot và đoạn chat văn bản: như mức 1, kèm toàn bộ nội dung trò chuyện, không kèm tệp đính kèm.
  3. Đầy đủ: bot, đoạn chat, tệp đính kèm và thư mục làm việc của bot. Tối đa 10 GB; nếu vượt, lượt chuyển dừng trước khi chép và gợi ý chọn mức nhẹ hơn.
- Trong menu của bot có thêm "Chọn nhiều bot để chuyển lên Cloud…": tìm theo tên, tick từng bot hoặc "Chọn tất cả", chọn mức rồi chuyển một lần.

## English

- Moving bots to Cloud offers three levels:
  1. The bot only: its memory, own skills, instructions and settings. Fastest, and the default.
  2. The bot and its text chats: as above, with every conversation's text, without attachments.
  3. Everything: the bot, its chats, their attachments and its working folders. Up to 10 GB; past that the move stops before copying and suggests a lighter level.
- A bot's menu adds "Choose bots to move to Cloud…": find bots by name, tick some or "Select all", pick a level and move them at once.

Limix Bot 0.3.73

## Tiếng Việt

- Trang quản lý Limix Cloud nay ở địa chỉ gọn cloud.limixmedia.com.

## English

- The Limix Cloud management page now lives at the short address cloud.limixmedia.com.

Limix Bot 0.3.72

## Tiếng Việt

- Có trang quản lý Limix Cloud cho khách trên trình duyệt. Trong Cài đặt → Limix Cloud, bấm "Quản lý trong trình duyệt của bạn" là vào thẳng, không cần đăng nhập lại. Trang cho xem gói dịch vụ, tình trạng máy Cloud (đang chạy, đang ngủ, đang chuẩn bị, lỗi), đánh thức Cloud, xin dùng thử, xem và đăng xuất các máy đã đăng nhập. Liên kết chỉ dùng một lần, phiên trên trình duyệt hết hạn sau 2 giờ.

## English

- Limix Cloud has a management page for customers in the browser. In Settings → Limix Cloud, "Manage in your browser" opens it already signed in. It shows the plan and the Cloud machine's state (running, asleep, getting ready, failed), and lets you wake the Cloud, ask for a trial, and see and sign out signed-in devices. The link works once; the browser session lasts 2 hours.

Limix Bot 0.3.71

## Tiếng Việt

- Nút "Quản lý trong trình duyệt của bạn" ở Cài đặt → Limix Cloud nay mở đúng trang quản lý tài khoản Limix, không còn ra trang báo lỗi "not_found".

## English

- "Manage in your browser" in Settings → Limix Cloud now opens the Limix account page instead of a "not_found" error page.

Limix Bot 0.3.70

## Tiếng Việt

- Đám mây cạnh bot đổi theo trạng thái chuyển lên My Cloud: dấu tích khi đã chuyển xong, mũi tên lên nhấp nháy khi đang chuyển, cảnh báo khi có lỗi, và đám mây gạch chéo mờ cho bot chưa chuyển (chỉ hiện khi đang có bot khác chuyển, để dễ so sánh). Rê chuột vào để xem chi tiết.

## English

- The cloud beside a bot now follows its move to My Cloud: a check when it has moved, a pulsing upload arrow while it moves, a warning when it failed, and a dim crossed cloud for a bot not moved yet (shown only while another bot is moving, so they are easy to compare). Hover for details.

Limix Bot 0.3.69

## Tiếng Việt

- Chuyển bot lên Cloud hiện rõ tiến độ: bot đang chuyển có đám mây nhấp nháy cạnh tên; bot chuyển lỗi có đám mây cảnh báo, rê chuột vào để xem lỗi, số lần đã thử và giờ tự thử lại. Trong menu của bot có "Thử chuyển lên Cloud lại ngay".
- Danh sách mô hình tự cập nhật theo tài khoản: Google Gemini (Antigravity) dùng CLI `agy` của bạn nay đọc đúng các mô hình của gói đang đăng nhập (ví dụ Ultra có Gemini 4). Với mọi nhà cung cấp tự liệt kê mô hình, danh sách được đọc lại khi đổi tài khoản và tối đa 15 phút một lần.

## English

- Moving bots to Cloud shows its progress: a pulsing cloud beside a bot on its way; a warning cloud when it failed, whose tooltip gives the error, tries and next retry. The bot's menu offers "Retry the move to Cloud now".
- Model lists follow the account: Google Gemini (Antigravity) with your own `agy` CLI now reads the models of the signed-in plan (Ultra lists Gemini 4). For every provider that lists its own models, the list is read again when the account changes and at most every 15 minutes.

Limix Bot 0.3.68

## Tiếng Việt

- Sửa lỗi chuyển bot lên Cloud luôn báo "My Cloud chưa sẵn sàng": app dùng nhầm địa chỉ Cloud của tài khoản đã đăng nhập trước đó trên máy. Nay luôn dùng Cloud của tài khoản đang đăng nhập; các bot đang chờ sẽ tự chuyển ở lần thử lại kế tiếp.

## English

- Fix moving bots to Cloud always failing with "My Cloud is not ready": the app used the Cloud of an account signed in earlier on this computer. It now uses the signed-in account's Cloud; waiting bots move at their next retry.

Limix Bot 0.3.67

## Tiếng Việt

- Bot đang chuyển lên Cloud có biểu tượng đám mây cạnh tên; bot đã lên My Cloud được liệt kê từng tên kèm đám mây ở thanh bên của máy tính.
- Bạn có thể chuyển bot lên My Cloud khi Cloud đã sẵn sàng.

## English

- Bots on their way to Cloud show a cloud beside their name; bots on My Cloud are listed by name with a cloud in this computer's sidebar.
- You can move bots to My Cloud when your Cloud is ready.

Limix Bot 0.3.66

## Tiếng Việt

- Chủ bot điều khiển từ xa qua Telegram/Zalo: cuộc trò chuyện của chủ luôn chạy ở chế độ toàn quyền, bất kể mức quyền đang đặt cho bot trong app. Bot chạy lệnh, đọc/sửa tệp mà không dừng chờ duyệt. Lệnh trong danh sách cấm vẫn luôn bị chặn; khách vẫn bị giới hạn như cũ.

## English

- The bot's owner controlling it remotely over Telegram/Zalo: the owner's conversation always runs at Full access, whatever level the bot has in the app. The bot runs commands and reads/edits files without stopping for approval. Never-list commands are still denied; guests stay confined.

Limix Bot 0.3.65

## Tiếng Việt

- Chủ bot nhắn qua Telegram/Zalo ở chế độ toàn quyền: bot không còn dừng chờ duyệt khi chạy lệnh mở ứng dụng hoặc lệnh phức tạp trên máy. Các lệnh nguy hiểm trong danh sách cấm (ví dụ xoá sạch ổ đĩa) vẫn luôn bị chặn.

## English

- The bot's owner on Telegram/Zalo at Full access: the bot no longer stops for approval on commands that open apps or are too complex to read. Commands on the never-list (such as wiping a drive) are still always denied.

Limix Bot 0.3.64

## Tiếng Việt

- Tin trả lời qua Telegram/Zalo chỉ gồm câu trả lời mới nhất của bot. Trước đây khi bot giao việc cho các bot khác và nhận báo cáo, mọi câu trả lời trong lúc đó bị gộp thành một tin dài.

## English

- A Telegram/Zalo reply carries only the bot's latest answer. Before, when the bot delegated and teammates reported back, every answer in between was stacked into one long message.

Limix Bot 0.3.63

## Tiếng Việt

- Sửa lỗi "Chuyển sang My Cloud" bị mờ với lý do "đang có đợt chuyển cả đội bot": một lần chuyển cả đội còn đang chép dở (chưa khoá máy) giờ nhường chỗ; khi bạn chọn chuyển từng bot, lần chuyển cả đội đó được huỷ trước khi bot nào rời máy.

## English

- Fix "Move to My Cloud" greyed out with "the whole team is moving": a whole-team move still copying (nothing frozen yet) now gives way; choosing bots to move cancels it before any bot leaves.

Limix Bot 0.3.62

## Tiếng Việt

- Bot mẫu và Bản mẫu Nhóm có nút "Xem thêm": xem đầy đủ bot làm gì, cách làm việc, câu hỏi mẫu, kỹ năng, ứng dụng, lịch định kỳ (nhóm: danh sách thành viên, phòng, kỹ năng) để so sánh trước khi chọn.
- "Chuyển sang My Cloud" khi bị mờ nay nói đúng lý do: chưa đăng nhập, chưa được duyệt Cloud, Cloud đang khởi tạo, Cloud lỗi, đã dừng, hoặc đang có đợt chuyển khác.
- Khi nhờ bot trả lời khách qua Telegram/Zalo, khách chỉ nhận câu trả lời cuối, không còn kèm các lời báo tiến độ.
- Tên bot ghim dạng vòng tròn hiện đủ chữ.

## English

- Bot templates and team templates have a "See more" button: everything a template brings (what it does, how it works, sample asks, skills, apps, routines; for teams: members, rooms, skills) to compare before choosing.
- A greyed-out "Move to My Cloud" now gives the exact reason: signed out, no approved Cloud, still setting up, failed, ended, or another move in progress.
- When the bot replies to a customer on Telegram/Zalo, only its final answer is sent, not its progress notes.
- Pinned circle bot names show in full.

# Limix Bot 0.3.61

## Tiếng Việt

- Hiển thị mục chuyển bot lên Cloud kèm lý do khi chưa thể chuyển, thay vì ẩn mục này.
- Làm mới trạng thái chuyển bot khi nhận thông báo từ ứng dụng.
- Phân biệt trạng thái đang gửi tin và đang chờ bot trả lời trong cuộc trò chuyện từ kênh kết nối; hiển thị thời gian chờ.
- Giữ nội dung đang soạn khi hết thời gian chờ xác nhận và hướng dẫn kiểm tra trước khi gửi lại để tránh trùng tin.

## English

- Keep the Cloud transfer menu visible with an explanation when a bot cannot be moved.
- Refresh bot transfer availability when the app sends a notification.
- Distinguish message delivery from waiting for a bot reply in connected-channel conversations, with elapsed time.
- Preserve the draft when confirmation times out and explain how to check delivery before retrying to avoid duplicates.
