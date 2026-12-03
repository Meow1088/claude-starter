# claude-starter

> **Bạn là người mới và chưa từng dùng Claude Code qua Terminal thì [bấm vào đây](#dành-cho-người-mới).**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) ![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen) ![Node 18+](https://img.shields.io/badge/node-18%2B-green) [![Tests](https://github.com/Meow1088/claude-starter/actions/workflows/test.yml/badge.svg)](https://github.com/Meow1088/claude-starter/actions/workflows/test.yml)

[English](README.md) · [Tiếng Việt](README.vi.md)

## Đừng mất việc khi Claude Code chạm hạn mức.

Đã có nhiều thanh trạng thái hiện mức dùng 5 giờ và tuần. Bộ này dành cho người dùng gói Pro và Max và thêm hai thứ:

- **Hạn mức tuần theo từng model.** Gói còn giới hạn theo tuần cho một số model, và Claude Code không đưa con số đó cho thanh trạng thái. Ở đây nó nằm cùng dòng với hạn mức 5 giờ và hạn mức tuần, nên bạn thấy model nào sắp hết trước.
- **Ghi chú bàn giao trước khi bị cắt.** Khi hạn mức 5 giờ dùng tới 97%, hoặc hạn mức tuần hay hạn mức tuần theo model tới 99%, một hook bắt Claude ghi việc đã xong, việc còn dở và bước tiếp vào `session-data/handoff-<ngày>.md`, rồi dừng. Chi tiết: [docs/modules.vi.md](docs/modules.vi.md).

Chạm hạn mức không làm mất gì: transcript vẫn nằm trên đĩa, `claude --resume` mở lại được. Ghi chú là bản tóm tắt ngắn để một phiên mới (rẻ hơn mở lại phiên dài) hoặc một model khác làm tiếp. Không có gì tự cài: bạn đọc đoạn cấu hình rồi tự dán vào.

![Phiên Claude Code thật: sau lần gọi tool đầu, hook báo hạn mức 5 giờ đã 95%, Claude dừng tay, ghi ghi chú bàn giao và nói lý do](docs/handoff-demo.gif)

*Phiên Claude Code thật (Sonnet, Linux), quay bằng asciinema. Số hạn mức được chỉnh tay lên 95% để quay.*

![Thanh trạng thái: model, context, chi phí, tỉ lệ trúng cache, hạn mức 5 giờ, hạn mức tuần và hạn mức tuần theo model](docs/statusline.svg)

*Dữ liệu mẫu.*

## Mục lục

- [Yêu cầu](#yêu-cầu)
- [Bắt đầu nhanh](#bắt-đầu-nhanh)
- [Bộ này có gì](#bộ-này-có-gì)
- [Nâng cao (tuỳ chọn)](#nâng-cao-tuỳ-chọn)
- [Đọc thanh trạng thái](#đọc-thanh-trạng-thái)
- [Bảo mật và quyền riêng tư](#bảo-mật-và-quyền-riêng-tư)
- [Cấu hình](#cấu-hình)
- [Báo cáo mức dùng](#báo-cáo-mức-dùng)
- [Xử lý sự cố](#xử-lý-sự-cố)
- [Cập nhật và gỡ cài đặt](#cập-nhật-và-gỡ-cài-đặt)
- [Đóng góp](#đóng-góp)
- [Dành cho người mới](#dành-cho-người-mới)

## Yêu cầu

- **Claude Code**: đã thử ngày 2026-12-02 với bản 2.1.333 (Windows + Git Bash) và 2.1.332 (Linux), gồm cả một phiên thật trong đó hook chặn đúng lệnh.
- **Node.js 18 trở lên**: thanh trạng thái dùng `fetch` có sẵn. Đã thử trên Node 24.18 (Windows) và 22.23 (Linux).
- **Shell POSIX cho hook**: mọi lệnh hook viết cho `sh`/`bash`. Trên Windows, cài [Git for Windows](https://git-scm.com/download/win), gói này có sẵn Git Bash. Trên máy thử, Claude Code chạy lệnh hook qua Git Bash.
- **Python 3 (tuỳ chọn)**: chỉ `memory/memcheck.py` cần (gọi bằng `python` hoặc `python3`), và nó cũng cần bash.
- **Windows Terminal (chỉ Windows)**: trong cửa sổ console cũ (cmd, hoặc cửa sổ mặc định của Windows PowerShell), Claude Code hiện ký tự vỡ, ví dụ dấu tiếng Việt và các ký hiệu `↻`, `·` trên thanh trạng thái. Cài [Windows Terminal](https://aka.ms/terminal) từ Microsoft Store hoặc bằng `winget install Microsoft.WindowsTerminal`, rồi chạy Claude Code trong đó.

## Bắt đầu nhanh

Bộ này nằm yên trong thư mục bạn clone về, cấu hình của bạn trỏ thẳng vào thư mục đó. Nếu sau này dời thư mục, chạy lại `install.js`.

Chạy các lệnh dưới trong Git Bash (Windows) hoặc terminal (macOS, Linux), tại thư mục bạn muốn đặt bộ này.

1. Clone repo:

   ```bash
   git clone https://github.com/Meow1088/claude-starter.git
   cd claude-starter
   ```

2. In đoạn cấu hình cho bản clone của bạn. Lệnh này in đường dẫn tuyệt đối trên máy bạn và không sửa file nào. Nên bắt đầu với bản tối thiểu (thanh trạng thái + bàn giao khi chạm hạn mức):

   ```bash
   node install.js --minimal
   ```

   Muốn đủ bộ? `node install.js` in đoạn cấu hình đầy đủ.

3. Mở `~/.claude/settings.json` (trên Windows: `C:\Users\ten_user_cua_ban\.claude\settings.json`) và thêm đoạn cấu hình, xem [Gộp đoạn cấu hình](#gộp-đoạn-cấu-hình).
4. Khởi động lại Claude Code.
5. Kiểm tra: thanh trạng thái 3 dòng hiện ở đáy Claude Code. Sau đó chạy bộ test, đạt thì mỗi phần in `PASS` và dòng cuối là `all passed`:

   ```bash
   node run-tests.js
   ```

### Gộp đoạn cấu hình

Nếu chưa có `settings.json`, hoặc file chưa có khoá `statusLine` và `hooks`, dán cả đoạn làm nội dung file (giữ cặp `{ }` ngoài cùng).

Nếu file đã có khối `hooks`, thêm từng mục vào đúng mảng của sự kiện đó, đừng thay cả mảng. Ví dụ bạn đã có một hook `Stop`:

```json
"Stop": [
  { "hooks": [{ "type": "command", "command": "your_existing_stop_hook" }] },
  { "hooks": [{ "type": "command", "command": "command -v node >/dev/null 2>&1 || exit 0; node '/path/to/claude-starter/hooks/usage-limit-save.js'" }] }
]
```

Chép lệnh từ kết quả `install.js` của chính bạn: trong đó là đường dẫn thật tới bản clone, thay cho `/path/to/claude-starter`.

Claude Code chỉ nhận một `statusLine`. Nếu bạn đã có, thanh trạng thái của bộ này sẽ thay nó.

Chỉ muốn vài phần? Chỉ thêm các mục đó. Mỗi phần chạy độc lập, trừ hook bàn giao: nó đọc số hạn mức do thanh trạng thái của bộ này ghi ra, nên thiếu thanh trạng thái đó thì nó không bao giờ chạy.


## Bộ này có gì

| Phần | Sự kiện | Làm gì |
|---|---|---|
| `statusline/statusline.js` (cốt lõi) | thanh trạng thái | Context, chi phí, tỉ lệ trúng cache, hạn mức 5h, 7d và tuần theo model. |
| `hooks/usage-limit-save.js` (cốt lõi) | Stop, PostToolUse | Bắt Claude ghi ghi chú bàn giao rồi dừng khi hạn mức sắp hết. |
| `hooks/session-size-monitor.js` (bản đầy đủ) | PostToolUse | Cảnh báo khi phiên dài hoặc đắt. |
| `hooks/compact-save.js` (bản đầy đủ) | PostCompact | Lưu bản tóm tắt khi nén ngữ cảnh. |
| `tools/usage-report.js` | chạy tay | Cho biết mỗi phiên đã dùng bao nhiêu của từng hạn mức. |
| `install.js` (`--doctor`) | chạy tay | In đoạn cấu hình; `--doctor` kiểm tra sức khoẻ. |
| `run-tests.js` | chạy tay | Chạy test của mọi phần. |
| `hooks/guard-commands.js` (tuỳ chọn, bản đầy đủ) | PreToolUse | Chặn `git add` hàng loạt trong thư mục cấu hình và `pkill -f`. |
| `hooks/git-pre-commit.js` (tuỳ chọn) | git pre-commit | Từ chối commit có thông tin đăng nhập và dữ liệu phiên. |
| `memory/memcheck.py` (tuỳ chọn) | chạy tay | Kiểm tra các điều ghi trong memory còn đúng không. |
| `memory/templates/` (tuỳ chọn) | không | Mẫu file memory. |

Chi tiết: [docs/modules.vi.md](docs/modules.vi.md).

## Nâng cao (tuỳ chọn)

Không cần cho việc theo dõi hạn mức. Đoạn cấu hình đầy đủ có kèm mục PreToolUse của hook chặn lệnh; bỏ mục đó đi nếu không muốn. `--minimal` không bao giờ có nó. Hook chặn lệnh, git pre-commit hook, memcheck và quy ước memory: [docs/modules.vi.md](docs/modules.vi.md#nâng-cao-tuỳ-chọn).

## Đọc thanh trạng thái

```text
Fable 5.2•medium 41%/1M $12.345
R412k CH98.5% [Fa Op Ha]
5h 62% ↻ 2h14m · 7d 35% ↻ 4d6h · Fa 78%
```

- **Dòng 1**: model, effort, context, chi phí.
- **Dòng 2**: cache đọc và tỉ lệ trúng, các model đã chạy.
- **Dòng 3**: hạn mức 5h và 7d kèm thời gian reset, rồi hạn mức tuần theo model (chỉ với gói thuê bao).

Màu và chi tiết: [docs/modules.vi.md](docs/modules.vi.md#đọc-thanh-trạng-thái).

## Bảo mật và quyền riêng tư

- **Một lệnh gọi mạng**: tới endpoint không có tài liệu `https://api.anthropic.com/api/oauth/usage` (hạn mức tuần theo model).
- **Token OAuth của bạn**: lệnh gọi đó gửi token tới api.anthropic.com, không gửi đi đâu khác. Bộ này không ghi token ra file hay log nào.
- **Điều khoản sử dụng**: đọc điều khoản gói của bạn; chưa chắc thì tắt lời gọi.
- **Tắt**: `STATUSLINE_MODEL_LIMITS=0`.
- **memcheck chạy lệnh**: nó chạy lệnh shell lấy từ file memory của bạn; đọc các dòng `check:` mới trước.

Chi tiết đầy đủ và danh sách file được ghi: [docs/security.vi.md](docs/security.vi.md). Phát hiện lỗi bảo mật? Báo riêng qua tab **Security** của repo, đừng mở issue công khai.

## Cấu hình

Đặt trong khối `env` của `settings.json` hoặc trong shell:

| Biến | Mặc định | Tác dụng |
|---|---|---|
| `STATUSLINE_MODEL_LIMITS` | bật | `0` tắt hạn mức tuần theo model và lệnh gọi mạng của nó. |
| `USAGE_LIMIT_SAVE_5H` | 97 | Phần trăm hạn mức 5 giờ đã dùng mà tại đó hook bàn giao chạy (số nguyên 1 tới 100). |
| `USAGE_LIMIT_SAVE_7D` | 99 | Như trên cho hạn mức 7 ngày và mọi hạn mức tuần theo model. |
| `SESSION_SIZE_MONITOR` | bật | `0`, `false`, `no`, `off` hoặc `disabled` tắt cảnh báo độ dài phiên. |
| `SESSION_SIZE_MSG_WARN` | 45 | Số tin nhắn người dùng trước cảnh báo đầu. |
| `SESSION_SIZE_MSG_CRIT` | 70 | Số tin nhắn người dùng trước cảnh báo mạnh. |
| `SESSION_SIZE_TOKEN_WARN` | 150000 | Số token context trước cảnh báo đầu. |
| `SESSION_SIZE_TOKEN_CRIT` | 180000 | Số token context trước cảnh báo mạnh. |
| `COMPACT_SAVE_KEEP_DAYS` | 30 | Số ngày giữ bản tóm tắt trong `session-data/compact/`. `0` là giữ mãi. |
| `CLAUDE_CONFIG_DIR` | `~/.claude` | Nơi ghi log, bản tóm tắt và file trạng thái (`session-data/`), và nơi đọc file thông tin đăng nhập. |

Ví dụ tắt lệnh gọi mạng:

```json
"env": { "STATUSLINE_MODEL_LIMITS": "0" }
```


## Báo cáo mức dùng

Script này biến log hạn mức của thanh trạng thái thành bảng theo từng phiên:

```bash
node tools/usage-report.js
```

Lệnh in bảng số điểm % hạn mức đã dùng theo từng phiên, kèm tổng theo tuần. Chi tiết: [docs/modules.vi.md](docs/modules.vi.md#toolsusage-reportjs).

## Xử lý sự cố

- **Có gì đó không chạy**: chạy `node install.js --doctor` trước. Nó kiểm đường dẫn trong `settings.json`, shell của hook và snapshot hạn mức, rồi nêu rõ chỗ sai.
- **Không thấy thanh trạng thái**: chạy `node install.js --json`, so đường dẫn ở `statusLine.command` với `settings.json` của bạn, rồi khởi động lại Claude Code.
- **Ký tự bị vỡ**: dùng Windows Terminal, xem [Yêu cầu](#yêu-cầu).
- **Hook không chạy trên Windows**: kiểm tra đã cài Git for Windows và `bash -c "command -v node"` in ra một đường dẫn.
- **Dòng 3 trống**: bạn đang dùng API key (trả theo token), không phải gói Claude Pro hoặc Max, nên Claude Code không gửi hạn mức.
- **Dòng 3 thiếu hạn mức theo model (macOS)**: mục Keychain không phải JSON thuần, hoặc bạn đã từ chối hộp thoại Keychain. Để báo lỗi, chạy `security find-generic-password -s "Claude Code-credentials" -w | head -c 12` (thư mục cấu hình mặc định) rồi cho biết nó bắt đầu bằng gì. Đừng dán cả giá trị.
- **Dòng 3 thiếu hạn mức theo model**: endpoint lỗi, số liệu theo model lấy lần cuối đã cũ hơn 30 phút, hoặc đã đặt `STATUSLINE_MODEL_LIMITS=0`.

## Cập nhật và gỡ cài đặt

Cập nhật: chạy `git pull` trong thư mục clone rồi khởi động lại Claude Code. Nếu đã dời thư mục, chạy lại `node install.js` và sửa đường dẫn.


Gỡ: xoá mục `statusLine` và các mục hook của bộ kit khỏi `settings.json`, khởi động lại Claude Code, rồi xoá thư mục clone. Muốn xoá cả dữ liệu thì xoá các file liệt kê ở [Các file được ghi](docs/security.vi.md#các-file-được-ghi).

## Đóng góp

Hoan nghênh issue và pull request, nhất là báo cáo từ máy macOS đăng nhập thật (CI chạy test trên macOS, nhưng không có đăng nhập Claude Code thật). Chạy `node run-tests.js` trước khi mở pull request. Hướng dẫn đồng bộ nhiều máy (git cho cấu hình, Syncthing cho lịch sử hội thoại) sẽ có sau.

## Dành cho người mới

Chưa từng dùng Claude Code trong terminal? Hướng dẫn từng bước đi từ máy trống tới lúc claude-starter chạy được:

1. Cài Git (Windows: kèm Git Bash) và Node.js 18 trở lên.
2. Cài Claude Code bằng trình cài chính thức, đăng nhập lần đầu.
3. Tải claude-starter, ghi cấu hình (lệnh chỉ ghi khi bạn chưa có `settings.json`), chạy bộ test.
4. Bật auto mode để đỡ phải bấm đồng ý từng lệnh.

Mỗi bước có lệnh kiểm để biết đã xong chưa, cuối bài có bảng lỗi thường gặp.

- Đọc trên web: [docs/huong-dan-nguoi-moi.md](docs/huong-dan-nguoi-moi.md)
- Bản Word để tải về hoặc in: [docs/huong-dan-nguoi-moi.docx](docs/huong-dan-nguoi-moi.docx)

![Video ngắn: cài Claude Code, tải claude-starter, ghi cấu hình, chạy test, mở Claude Code thấy thanh trạng thái](docs/nguoi-moi-demo.gif)

*Quay trên Linux bằng asciinema. Bước đăng nhập qua trình duyệt không có trong video.*

## Giấy phép

MIT, xem [LICENSE](LICENSE).
