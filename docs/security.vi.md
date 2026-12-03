# Bảo mật và quyền riêng tư

[English](security.md) · [Tiếng Việt](security.vi.md)

Đọc mục này trước khi cài. Bộ này gọi mạng một chỗ, chạy lệnh shell lấy từ file memory khi bạn yêu cầu, và ghi vài file cục bộ.

- **Endpoint không có tài liệu**: hạn mức tuần theo model lấy từ `https://api.anthropic.com/api/oauth/usage`, chính endpoint mà `/usage` đọc. Anthropic không công bố tài liệu cho nó, nên nó có thể đổi hoặc mất. Khi lỗi, thanh trạng thái ẩn phần đó.
- **Token OAuth của bạn**: yêu cầu gửi token trong `<thư mục cấu hình>/.credentials.json` (trên macOS, lấy từ Keychain khi không có file đó) tới `api.anthropic.com` và chỉ tới đó. Script không ghi token ra đâu cả. Cache chỉ lưu kết quả và một mã băm 12 ký tự của token, để không bao giờ hiện số của tài khoản khác.
- **Thông tin đăng nhập trên macOS**: trên macOS, Claude Code lưu thông tin đăng nhập trong Keychain. Khi không có `<config dir>/.credentials.json`, statusline đọc mục Keychain mà Claude Code dùng (`Claude Code-credentials`) bằng `security find-generic-password`, thử tên người dùng macOS của bạn rồi đến `claude-code-user`, tối đa mỗi 5 phút một lần. macOS có thể hỏi bạn có cho phép không. Nếu mục đó không phải JSON thuần, hạn mức theo model sẽ bị ẩn. CI kiểm đường này bằng một mục Keychain thử; đăng nhập macOS thật thì chưa kiểm, hoan nghênh báo cáo.
- **Điều khoản sử dụng**: lời gọi này dùng lại OAuth token của gói thuê bao trên một endpoint Anthropic chưa công bố cho chương trình khác dùng. Bộ này không kết luận việc đó có hợp điều khoản gói của bạn hay không; hãy tự đọc điều khoản, chưa chắc thì tắt lời gọi (dòng dưới).
- **Bật sẵn**: đặt `STATUSLINE_MODEL_LIMITS=0` để tắt. Khi đó thanh trạng thái không gọi mạng và chỉ hiện 5h, 7d.
- **memcheck chạy lệnh**: `memory/memcheck.py` dùng bash chạy từng dòng `check:` trong file memory. Quy ước yêu cầu các lệnh này chỉ đọc, nhưng memcheck không ép được. Claude sửa được file memory, nên hãy đọc các dòng `check:` mới trước khi chạy memcheck.

## Các file được ghi

- **File được ghi**: `~/.claude/session-data/usage-limits-<host>.jsonl` (log hạn mức), `~/.claude/session-data/compact/` (tóm tắt khi nén), ghi chú bàn giao `~/.claude/session-data/handoff-<ngày>.md`, và trong `~/.claude/session-data/state/` (tạo với quyền 0700 nơi hệ điều hành hỗ trợ; không ghi gì vào thư mục tạm dùng chung): `claude-usage-api.json`, `claude-rate-limits.json`, `session-size-<mã phiên>.json`, `usage-limit-save-<mã phiên>.json`, `session-model-<mã phiên>.json` (model của từng phiên) và `scan-monitor-*.json` / `scan-models-*.json` (vị trí đã đọc của transcript, để mỗi lần chạy chỉ đọc dòng mới). Tất cả nằm dưới `$CLAUDE_CONFIG_DIR` nếu biến này được đặt. File trạng thái của chính nó không được động tới 14 ngày sẽ tự bị xoá (kiểm tra tối đa một lần mỗi ngày); xoá thư mục `state/` lúc nào cũng được.

Phát hiện lỗi bảo mật? Báo riêng qua tab **Security** của repo (Report a vulnerability), đừng mở issue công khai.
