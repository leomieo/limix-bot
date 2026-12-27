# Gợi ý tin nhắn tiếp theo trong Limix Bot

## Đối chiếu hành vi

OpenAI giới thiệu Suggested replies trong ChatGPT như một cách tiếp tục cuộc trò chuyện bằng một cú nhấp. Tài liệu Composer Predictions của Codex Desktop mô tả cụ thể thao tác trong ảnh. Khi trợ lý hoàn thành lượt trả lời, ứng dụng có thể gợi ý câu tiếp theo trong ô nhập. Người dùng nhấn Tab để lấy bản nháp, chỉnh sửa rồi gửi, hoặc gõ câu khác. Tính năng dùng ngữ cảnh đã có trong luồng hiện tại và có thể bỏ qua lượt thiếu tín hiệu. Các tài liệu này mô tả hành vi sản phẩm. Chúng không cung cấp bộ dữ liệu đánh giá để so sánh chất lượng trực tiếp với Limix Bot. [ChatGPT Release Notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes) · [Composer Predictions](https://learn.chatgpt.com/docs/features/composer-predictions)

## Cách Limix chọn câu gợi ý

Bản 0.3.137 dùng câu người dùng vừa gửi và câu bot vừa trả lời để khớp từ khóa. Cách này đôi khi chọn nhầm một công cụ được nhắc trong giải pháp tạm thời. Bản phát triển xét tối đa tám tin nhắn văn bản trên nhánh chat riêng đang mở. Mỗi tin dài được rút gọn, giữ phần đầu và phần cuối. Điểm bắt đầu cuộc trò chuyện mới chặn lịch sử cũ.

Ở chế độ tự động, Limix kiểm tra quyền đọc, trạng thái lượt và mô hình của luồng. Nếu bộ xử lý nhận ra cuộc trò chuyện đã kết thúc, một câu hỏi về sở thích còn bỏ ngỏ, một lựa chọn người dùng đã nêu rõ, hoặc một giải pháp tạm thời trái với yêu cầu trước đó, nó có thể quyết định ngay. Với các trường hợp khác, bộ xử lý yêu cầu mô hình đưa ra một câu từ góc nhìn người dùng. Lượt dự đoán chỉ tạo văn bản và có giới hạn thời gian 12 giây. Yêu cầu trùng được gộp và kết quả được giữ trong bộ nhớ tối đa năm phút. Một mô hình trả về null sẽ để trống ô nhập.

Nhóm chat và nhà cung cấp thiếu phương thức tạo văn bản tương thích dùng quy tắc cục bộ. Người dùng có thể chọn **Tự động**, **Chỉ dùng quy tắc cục bộ** hoặc **Tắt** trong phần cài đặt giao diện trên thiết bị. Khi gợi ý hiện, Tab chèn câu và Escape bỏ qua. Trên điện thoại, nhấn dấu cách khi ô nhập còn trống và đang có gợi ý, hoặc chạm nút gợi ý, để điền bản nháp; thao tác này không gửi tin nhắn. Phím dấu cách vẫn nhập bình thường nếu không có gợi ý.

## Kiểm tra chất lượng trên hội thoại giả lập

Bảng ghi kết quả quan sát trên chín hội thoại ngắn, dùng tiếng Việt và tiếng Anh. Cột mới chạy bộ xử lý thực tế với Qwen2.5-7B-Instruct Q4_K_M qua llama.cpp trên CPU, nhiệt độ 0. Cột cũ chạy hàm trích gợi ý ở bản 0.3.137 trên cùng dữ liệu. Các ví dụ được lựa chọn để tìm lỗi. Một số được dùng khi chỉnh lời nhắc, nên kết quả chỉ mô tả các tình huống này.

| Tình huống | 0.3.137 | Bản phát triển |
| --- | --- | --- |
| Muốn nhập một bot trong Bản mẫu, trợ lý đưa cách dùng Python | Để trống | Hỏi cách nhập đúng bot trong Bản mẫu và giữ điều kiện không dùng Python |
| Chỉ phân tích, trợ lý đề nghị sửa hoặc giải thích | Để trống | Nhắc lại yêu cầu chỉ phân tích nguyên nhân và giữ nguyên mã |
| Yêu cầu sửa và kiểm thử, cùng câu trả lời như trên | Để trống | Yêu cầu sửa cấu hình rồi kiểm thử lại |
| Người dùng kết thúc cuộc trao đổi về hóa đơn | Để trống | Để trống |
| Đã có ghi chú, người dùng còn cần viết cho quản lý | Để trống | Để trống, thiếu gợi ý viết bản cập nhật |
| Lập chương trình họp về hoàn tiền và trực cuối tuần | Để trống | Đề xuất đưa cả hai chủ đề vào chương trình họp, chưa nhắc lại giới hạn thời gian |
| Người dùng cảm ơn, bot nhắc Docker trong lời kết | Hỏi thêm ví dụ về Docker | Để trống |
| Đổi từ email gửi khách sang tin nhắn nội bộ | Đề nghị viết ngắn hơn | Đề nghị viết cho đội hỗ trợ về đợt chuyển đổi thứ Hai |
| Hai giờ họp đều trống, người dùng chưa nói thích giờ nào | Để trống | Để trống |

Trong lượt đo cuối, ba lần gọi mô hình trên CPU mất khoảng 4,6–10,4 giây mỗi lần. Sáu trường hợp được quyết định trước khi gọi mô hình. Hai giới hạn đáng chú ý là mô hình nhỏ đôi khi viết tiếp bằng giọng trợ lý và đôi khi tóm tắt lại câu trả lời thay vì soạn yêu cầu kế tiếp. Bộ lọc có thể bỏ những câu này, dẫn đến các ô trống trong bảng. Độ trễ và chất lượng còn phụ thuộc mô hình người dùng chọn.

Giao diện được thử riêng bằng Chrome và máy chủ cô lập. Mô hình giả lập trả về một câu đã định trước để xác minh dữ liệu hai lượt đi vào yêu cầu, đúng câu xuất hiện trong ô nhập, Tab cho phép chỉnh sửa, số tin nhắn gửi đi giữ nguyên, và chế độ Tắt ngừng các yêu cầu dự đoán tiếp theo. Phép thử này kiểm tra đường đi của dữ liệu. Bảng phía trên đo nội dung do mô hình địa phương thực sự tạo.
