# Live calls with a configured local voice (preview)

The Live provider still receives microphone audio and handles the Live conversation under its existing billing and consent rules. The selected bot still receives delegated requests, including work that needs approval. In the experimental browser/desktop option, the renderer does not play the provider's audio track. It uses Live output captions as text input for the authenticated /api/tts/speak route and the configured Chatterbox-compatible voice server. It does not send additional commands on the Live data channel.

In a separate Limix fixture: configure a private Chatterbox-compatible server; give the test bot a supported voice; start Live with local voice in the call menu. Use a headset first. Ask a test question, speak across playback, and hang up while speech is queued. Check that the microphone stops on hang-up, that no old clips play later, and that speaking over audio does not cancel a tool run or answer an approval. Re-test regular Live and verify the remote audio still plays. Then verify with speakers at normal volume before use on devices where echo cancellation varies.

## Tiếng Việt

Trong một bản Limix thử nghiệm, cấu hình máy đọc giọng nội bộ tương thích Chatterbox, chọn giọng cho bot rồi chọn Gọi Live bằng giọng nội bộ trong menu gọi. Dùng tai nghe trước; thử ngắt khi giọng đang phát và tắt cuộc gọi khi còn câu chờ. Kiểm tra chương trình ngừng cả ghi âm lẫn phát, không phát lại câu cũ, không tự hủy tác vụ và không tự duyệt quyền. OpenAI hoặc Azure vẫn xử lý mic và có thể tính phí cuộc gọi. Không mở cổng đọc giọng ra Internet.
