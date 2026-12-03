## Hướng dẫn tiếng Việt

Khi người dùng yêu cầu sơ đồ Obsidian, tạo tệp `.canvas` bằng JSON. Ví dụ tối thiểu sau tạo một thẻ văn bản.

```json
{"nodes":[{"id":"3fd9a361bc58217e","type":"text","x":0,"y":0,"width":280,"height":100,"text":"Chốt lịch bàn giao"}],"edges":[]}
```

Khi thêm thẻ vào sơ đồ sẵn có, đọc sơ đồ trước để giữ nguyên ID, nội dung và vị trí các thẻ hiện tại. Tạo ID riêng cho thẻ và đường nối mới. Kiểm tra JSON đọc được và hai đầu `fromNode`, `toNode` của từng đường nối đều trỏ tới thẻ có thật. Nếu dùng thẻ tệp, ghi đường dẫn tương đối từ gốc vault.
