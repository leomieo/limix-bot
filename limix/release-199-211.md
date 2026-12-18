# Limix Bot — đối chiếu bản 0.1.199 đến 0.1.211

Ghi chép kỹ thuật về các thay đổi chọn lọc từ [OpenMausBot](https://github.com/milind-soni/OpenMausBot/releases). Các liên kết PR ghi nguồn mã và kiểm thử đã điều chỉnh.

| Bản | Điểm mới tiêu biểu | Xử lý trong Limix Bot | PR tham chiếu |
|---|---|---|---|
| [0.1.199](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.199) | Gửi lại khi chuyển mạng, kiểm tra địa chỉ mạng | Dùng lại mã gửi khi thử lại trong tối đa 224 giây. Chuẩn hóa đích CONNECT ở cổng mạng của bot. Chưa thay bộ kết nối văn phòng. | [#8800](https://github.com/milind-soni/OpenMausBot/pull/8800) [#8961](https://github.com/milind-soni/OpenMausBot/pull/8961) |
| [0.1.200](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.200) | Giao diện cài đặt bot và nhận diện máy chủ mô hình nội bộ | Kiểm tra địa chỉ IP trước khi phân loại dải mạng riêng. Giữ giao diện Limix Bot. | [#9039](https://github.com/milind-soni/OpenMausBot/pull/9039) |
| [0.1.201](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.201) | Lịch chạy tập lệnh, mức suy luận Hermes và kỹ năng qua MCP | Hoãn thay đổi định dạng lịch và quyền thực thi tập lệnh. | — |
| [0.1.202](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.202) | Lịch lặp dùng chung hội thoại, thẻ môi trường và hủy tác vụ MCP | Ngừng chờ danh sách công cụ MCP cho từng yêu cầu bị hủy. Giữ nguyên lịch đang dùng. | [#9361](https://github.com/milind-soni/OpenMausBot/pull/9361) |
| [0.1.203](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.203) | Sửa thao tác chọn môi trường trên thanh tiêu đề | Không chuyển giao diện thanh tiêu đề sang Limix Bot. | — |
| [0.1.204](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.204) | Giữ bản sao trên máy sau khi chuyển môi trường, xem lại plugin | Chưa thay quy trình chuyển dữ liệu My Cloud. | — |
| [0.1.205](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.205) | Thẻ kế hoạch, kế hoạch phòng và điều phối nhóm | Giữ quy trình nhóm hiện tại. Chưa chuyển định dạng lưu kế hoạch. | — |
| [0.1.206](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.206) | Giao diện tập trung, giọng nói và hẹn giờ gửi trong phòng | Chưa thay trình lập lịch hoặc cấu hình giọng nói. | — |
| [0.1.207](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.207) | Lịch iCloud và quyền ứng dụng kết nối | Giữ nguyên quyền và tài khoản đã cấu hình. | — |
| [0.1.208](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.208) | Đổi tên lệnh chạy song song | Thêm /swarm và giữ /burst. Dùng chung công cụ, bước duyệt và cách gộp kết quả hiện có. | — |
| [0.1.209](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.209) | Hộp thư nhóm, bàn giao, phê duyệt và gọi trực tiếp | Chưa thay cấu trúc hộp thư hoặc phân quyền nhóm. | — |
| [0.1.210](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.210) | Chrome cá nhân, chọn văn bản và tải trả lời | Đã có tải từng câu trả lời Markdown trong lớp chat-retry-211. Chưa cài tiện ích Chrome. | — |
| [0.1.211](https://github.com/milind-soni/OpenMausBot/releases/tag/v0.1.211) | Hạn mức, nhập liệu, công cụ AI, máy tính Cloud | Hiển thị phần đã dùng và còn lại cùng giờ đặt lại tại máy. Giảm ghi khi gõ. Bảo vệ Enter trong ô địa chỉ Ollama. Giữ ID công cụ tới 8.192 ký tự trong lượt gọi. Lớp trước đã chặn chuyển hướng khi đọc danh sách mô hình Codex. Chưa thay vòng đời máy tính Cloud. | [#10009](https://github.com/milind-soni/OpenMausBot/pull/10009) [#10014](https://github.com/milind-soni/OpenMausBot/pull/10014) [#9972](https://github.com/milind-soni/OpenMausBot/pull/9972) [#9974](https://github.com/milind-soni/OpenMausBot/pull/9974) [#10002](https://github.com/milind-soni/OpenMausBot/pull/10002) |

## Phạm vi kiểm chứng

Kiểm thử trên dữ liệu cô lập và máy chủ mô phỏng. Kiểm tra gửi lại sau 14 giây, nhận diện mã công cụ dài trong luồng và JSON, tránh thực thi lặp, hủy một bên chờ MCP, nhập liệu và hiển thị hạn mức. Lượt sau sử dụng bản ghi văn bản theo thiết kế của trình điều khiển hiện có. Các ca ổ cắm Linux cần môi trường Linux. Không dùng kết quả này để xác nhận phiên Cloud hay triển khai máy chủ thực tế.
