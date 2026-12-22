# Local two-way calls (preview)

A normal Call click can use the browser microphone, a private PhoWhisper server and configured VieNeu Rust speech output. The existing bot and its permissions do not change. Audio does not go to OpenAI Live or Azure. Transcripts enter the active Limix chat as user messages, so the chosen bot model still receives text and can incur its usual fees.

Enable only on a trusted pilot server: set LIMIX_LOCAL_STT_PORT to the port of the loopback PhoWhisper adapter and configure the existing VieNeu Rust voice (model ID vieneu-rust-q8). The adapter must accept POST /v1/transcribe with raw signed little-endian 16 kHz mono PCM and return JSON with a text field. If the recognizer is on another machine, the operator must establish a dedicated private connector bound to loopback inside the Limix runtime. Do not expose the recognizer publicly, publish its port, bundle shared credentials, or change existing defaults.

Test in an isolated workspace with a harmless fake bot. Use a headset, then real speakers. Confirm that playback alone never sends a turn; a spoken interruption stops the audio but does not cancel the bot; a pending approval stays in chat; hang-up releases mic tracks and stops queued audio; stale results stay silent when switching conversations. This preview recognizes phrases after a short pause; it does not continuously stream partial text.

## Tiếng Việt

Thử nghiệm cuộc gọi hai chiều nội bộ: mic chuyển qua PhoWhisper, bot hiện tại nhận chữ, VieNeu Rust đọc phản hồi. Không dùng OpenAI Live hoặc Azure để nghe hay nói; mô hình bot vẫn nhận văn bản và tính phí theo cấu hình đang dùng. Quyền tác vụ không thay đổi, không chấp thuận bằng giọng nói.

Chỉ bật cho môi trường thử bằng cấu hình máy chủ, không mở cổng nhận dạng ra Internet. Kiểm tra với tai nghe rồi mic và loa thật: loa không được tạo lượt mới, chen lời phải dừng phát mà không hủy công việc, gác máy phải tắt mic và tiếng, đổi chat không được phát lại câu cũ. Bản thử nhận dạng sau khi anh ngừng nói một nhịp, chưa có phụ đề theo từng từ.

## Physical acceptance / Kiểm thử bằng mic và loa thật

Run on the isolated fake-bot preview, first with a headset as a baseline, then with the speakers used for normal calls. The speech detector can stop playback before the transcript filter runs, so “no new chat turn” is not enough.

| Scenario | Pass |
| --- | --- |
| Stay silent while Trúc Ly reads a full sentence | Playback runs to the end without cutting off, and no new user turn appears. |
| Say “Khoan, nói chậm lại” while Trúc Ly is speaking | Old audio stops and does not resume; one new turn retains the first word; no existing bot task is canceled. |
| Hang up during playback or recognition | Microphone and playback stop; no late turn or audio arrives. |

If the first word is missing, compare a prepared audio clip fed directly to the recognizer with the same clip through the browser capture path before changing model size. Measure mic-end to transcript and transcript to first audible playback separately. Do not store real call audio or transcripts as test artifacts.

Thử tai nghe làm mốc, sau đó thử loa thường dùng. Khi im lặng, giọng Trúc Ly phải đọc hết câu và không gửi tin nhắn. Khi nói chen, tiếng cũ phải dừng, giữ được chữ “Khoan”, chỉ gửi một lượt mới và không hủy việc đang chạy. Khi gác máy, mic và tiếng phải tắt, không được gửi tin muộn. Kiểm thử tự động không thay thế bước này.

## Local adapter / Bộ nối nội bộ

The reference adapter is deploy/local-voice/phowhisper.py. Install its requirements in an isolated Python 3.11 environment and run it as an unprivileged user with a local CTranslate2 conversion of vinai/PhoWhisper-base that you trust:

    python deploy/local-voice/phowhisper.py --model-dir /path/to/verified-base-ct2

PhoWhisper is not bundled. Use local model files only and verify the download against its publisher's checksum. The CT100 pilot used the community conversion quocphu/PhoWhisper-ct2-FasterWhisper at revision 259886b7eab5b9dceebac333eb1ddc080968cb0a. Its Base model.bin SHA-256 was 749e2389ff33ce4149f2edcdb5dbf9b7c6a3ada8ffc5fa071d04b8ec4f6352f8. The service accepts one inference at a time and rejects excess work. It does not save microphone audio or transcripts.

Bộ nối mẫu không đóng kèm mô hình, chỉ đọc mô hình đã tải về và đã kiểm tra mã SHA-256. Dịch vụ chỉ nghe trên địa chỉ nội bộ của máy và không lưu đoạn ghi âm hay bản chép lời.

## Account scope / Quyền theo tài khoản

The preview uses the normal session and send permissions on the workspace where it runs. A signed-in desktop window attached to that same Cloud workspace is the same client boundary; a standalone desktop workspace is separate. Do not enable standalone access to a Hosted workspace's speech services using an embedded Mini LT key. An account-managed release needs a server-owned audio relay, workspace membership checked for each session, short-lived device authorization that can be revoked, resource ceilings per account, and a private upstream. Do not forward the end user's account credential to the recognizer or log audio contents; external TTS-only API keys are a different feature.

Bản thử chỉ dùng quyền sẵn có của workspace nơi nó chạy. Bản desktop mở chính workspace Cloud và workspace desktop chạy độc lập là hai trường hợp khác nhau. Chưa tuyên bố cả hai dùng chung quyền thoại cho đến khi kiểm tra quyền đăng nhập, thu hồi quyền và hạn mức; không nhúng khóa máy Mini LT vào ứng dụng.
