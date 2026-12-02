# Số đo

[English](measurements.md)

Lưu ý: mọi con số ở đây đo trên phiên của một người dùng (tác giả). Chúng cho thấy hình dạng của hiện tượng, không phải đảm bảo cho khối lượng việc của bạn. Hãy đo lại trước khi dựa vào.

## Chi phí mỗi lượt tăng theo context (2026-09-25)

Đo trên 4.695 lượt ngày 2026-09-25. $/lượt tăng đơn điệu theo kích thước context, vì cache read đọc lại toàn bộ context ở mỗi lượt:

| Kích thước context | $/lượt |
|---|---|
| 50-100K | $0,106 |
| 150-200K | $0,137 |
| 350-400K | $0,216 |

Quan sát khác từ cùng bộ dữ liệu:
- Cửa sổ 1M token đo được chạy ở 412K trong một phiên mà không lỗi, nên ngưỡng của session-size là phanh chi phí, không phải giới hạn cửa sổ context.
- Không có bằng chứng phiên dài làm model lặp lại: tool call trùng 0,0% trên 150K.

## Điểm hoà vốn khi mở phiên mới: khoảng 12 lượt

Mở phiên mới phải trả khoản làm nóng cache (cache_creation median $0,67) rồi tiết kiệm khoảng $0,056 mỗi lượt. Còn dưới khoảng 12 lượt việc thì chạy tiếp phiên hiện tại RẺ HƠN. Vì vậy `hooks/session-size-monitor.js` chỉ gợi ý đổi phiên khi đã xong việc, và không hiện số token cho model.

Ngưỡng mặc định suy ra từ đó: cảnh báo ở 45 tin nhắn hoặc 150K token context; nghiêm trọng ở 70 tin nhắn hoặc 180K token. Đều chỉnh được, xem README.

## Quét transcript: trước và sau khi có bộ nhớ offset (2026-12-02)

`hooks/session-size-monitor.js` và badge model trong `statusline/statusline.js` từng đọc lại toàn bộ transcript ở mỗi lần chạy. Giờ chúng giữ bộ nhớ offset và chỉ đọc phần mới nối thêm (dòng cuối chưa đủ thì chờ lần sau; file nhỏ đi hoặc bị thay thì quét lại từ đầu).

Đo ngày 2026-12-02 trên Windows, Node 24.18, với transcript 37,05 MB (file lớn nhất trên máy tác giả). Thời gian của cả một tiến trình `node`, gồm khoảng 49 ms khởi động Node, lấy trung vị của 10 lần chạy sau lần đầu:

| Script | Trước (quét hết mỗi lần) | Sau, lần đầu (cache trống) | Sau, các lần kế |
|---|---|---|---|
| `session-size-monitor.js` | 261 ms | 200 ms | 57 ms |
| `statusline.js` (badge model) | 222 ms | 167 ms | 61 ms |

Ghi chú cũ "78 ms trên transcript 18 MB" đo trên transcript và máy khác nên không so sánh được.
