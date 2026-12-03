# claude-starter

> **Bạn là người mới và chưa từng dùng Claude Code qua Terminal thì [bấm vào đây](#dành-cho-người-mới).**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) ![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen) ![Node 18+](https://img.shields.io/badge/node-18%2B-green) [![Tests](https://github.com/Meow1088/claude-starter/actions/workflows/test.yml/badge.svg)](https://github.com/Meow1088/claude-starter/actions/workflows/test.yml)

[English](README.md) · [Tiếng Việt](README.vi.md)

## Đừng mất việc khi Claude Code chạm hạn mức.

Đã có nhiều thanh trạng thái hiện mức dùng 5 giờ và tuần. Bộ này dành cho người dùng gói Pro và Max, và thêm hai thứ phần lớn chúng bỏ qua:

- **Hạn mức tuần theo từng model.** Gói còn giới hạn theo tuần cho một số model, và Claude Code không đưa con số đó cho thanh trạng thái. Ở đây nó nằm cùng dòng với hạn mức 5 giờ và hạn mức tuần, nên bạn thấy model nào sắp hết trước.
- **Ghi chú bàn giao trước khi bị cắt.** Khi hạn mức 5 giờ dùng tới 97%, hoặc hạn mức tuần hay hạn mức tuần theo model tới 99%, một hook bắt Claude ghi việc đã xong, việc còn dở và bước tiếp vào `session-data/handoff-<ngày>.md`, rồi dừng. Việc này xảy ra lúc Claude định dừng, model không bỏ qua được. Hook cũng nhắc trước sau mỗi lần gọi tool, nhưng model có lúc lờ lời nhắc đó; nếu Claude đã ghi ghi chú sau lời nhắc thì lúc dừng sẽ không bị chặn nữa.

Chạm hạn mức không làm mất gì: transcript vẫn nằm trên đĩa, `claude --resume` mở lại được. Thứ ghi chú mang lại là một bản tóm tắt ngắn, đúng lúc, để một phiên mới (rẻ hơn mở lại phiên dài) hoặc một model khác làm tiếp mà không phải đọc lại tất cả.

![Phiên Claude Code thật: sau lần gọi tool đầu, hook báo hạn mức 5 giờ đã 95%, Claude dừng tay, ghi ghi chú bàn giao và nói lý do](docs/handoff-demo.gif)

*Phiên Claude Code thật (Sonnet, Linux), quay bằng asciinema. Số hạn mức được chỉnh tay lên 95% để quay.*

Đi kèm: thanh trạng thái 3 dòng (context, chi phí, tỉ lệ trúng cache), hook cảnh báo khi phiên bắt đầu đắt, hook chặn hai lệnh từng làm hỏng máy thật, và công cụ kiểm (tuỳ chọn) báo những điều đã cũ trong file memory của Claude. Toàn bộ là Node.js thuần, không cần gói npm nào, và không có gì tự cài: bạn đọc đoạn cấu hình rồi tự dán vào.

![Thanh trạng thái: model, context, chi phí, tỉ lệ trúng cache, hạn mức 5 giờ, hạn mức tuần và hạn mức tuần theo model](docs/statusline.svg)

*Dữ liệu mẫu.*

## Mục lục

- [Yêu cầu](#yêu-cầu)
- [Bắt đầu nhanh](#bắt-đầu-nhanh)
- [Bộ này có gì](#bộ-này-có-gì)
- [Đọc thanh trạng thái](#đọc-thanh-trạng-thái)
- [Bảo mật và quyền riêng tư](#bảo-mật-và-quyền-riêng-tư)
- [Cấu hình](#cấu-hình)
- [Báo cáo mức dùng](#báo-cáo-mức-dùng)
- [Nâng cao (tuỳ chọn)](#nâng-cao-tuỳ-chọn)
- [Xử lý sự cố](#xử-lý-sự-cố)
- [Cập nhật và gỡ cài đặt](#cập-nhật-và-gỡ-cài-đặt)
- [Đóng góp](#đóng-góp)
- [Dành cho người mới](#dành-cho-người-mới)

## Yêu cầu

Cần có trước bước đầu tiên:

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

Claude Code gốc đã có auto-memory, thanh trạng thái nhận hạn mức 5 giờ và 7 ngày, `/usage`, plugin và hook. Bộ này thêm các phần sau:

**Cốt lõi** (đây là phần `node install.js --minimal` in ra):

| Phần | Sự kiện | Làm gì |
|---|---|---|
| `statusline/statusline.js` | thanh trạng thái | Hiện model và effort, % context, chi phí phiên, cache đọc và tỉ lệ trúng, các model đã chạy trong phiên (kể cả subagent), hạn mức 5h / 7d / tuần theo model. Hạn mức tuần theo model không có trong dữ liệu Claude Code đưa cho thanh trạng thái, nên script đọc nó từ endpoint nêu ở [Bảo mật và quyền riêng tư](#bảo-mật-và-quyền-riêng-tư). Mỗi lần các % này đổi, script ghi một dòng log. |
| `hooks/usage-limit-save.js` | Stop, PostToolUse | Khi hạn mức 5 giờ dùng tới 97%, hoặc 7 ngày hay hạn mức tuần theo model tới 99% (chỉnh được, xem [Cấu hình](#cấu-hình)), nhờ Claude viết `~/.claude/session-data/handoff-<ngày>.md` (đã xong, còn dở, bước tiếp) rồi dừng. Ở PostToolUse nó nhắc trước cùng chỉ dẫn đó, một lần; model có lúc lờ lời nhắc này, nên lần chặn ở Stop (cũng một lần) mới là thứ bảo đảm ghi chú được viết. Mỗi ghi chú mở đầu bằng một dòng ghi tên phiên; nếu ghi chú của chính phiên này đã được viết sau lời nhắc thì Stop im, kể cả khi phiên khác cũng ghi vào cùng file. Lệnh tool trong subagent được bỏ qua. Cần thanh trạng thái của bộ này, vì nó cung cấp số hạn mức. Hạn mức tuần theo model chỉ kích hoạt ở phiên đang chạy đúng model đó (thanh trạng thái ghi lại model của từng phiên); phiên chưa rõ model thì vẫn nhận. |

**Có thêm trong đoạn cấu hình đầy đủ** (`node install.js`):

| Phần | Sự kiện | Làm gì |
|---|---|---|
| `hooks/session-size-monitor.js` | PostToolUse, mọi tool | Cảnh báo khi đạt 45 tin nhắn người dùng hoặc 150K token context, cảnh báo mạnh hơn ở 70 tin nhắn hoặc 180K token. Nhắc lại khi lên mức; ở cùng mức thì nhắc lại sau 10 lần gọi tool, rồi 20, 40, cứ thế gấp đôi. Dưới ngưỡng thì im lặng. Trong đoạn cấu hình đầy đủ, hook này và hook handoff chạy chung một tiến trình, `hooks/post-tool-use.js`, nên mỗi tool call chỉ khởi động Node một lần thay vì hai. |
| `hooks/compact-save.js` | PostCompact | Lưu bản tóm tắt mỗi lần nén ngữ cảnh vào `~/.claude/session-data/compact/` và xoá các bản tóm tắt của chính nó cũ hơn `COMPACT_SAVE_KEEP_DAYS` ngày (mặc định 30, `0` là giữ mãi). Bản tóm tắt có thể chứa nội dung nhạy cảm từ phiên làm việc, nên hãy coi thư mục đó như transcript của bạn. |

**Công cụ**:

| Phần | Sự kiện | Làm gì |
|---|---|---|
| `tools/usage-report.js` | chạy tay | Đọc log của thanh trạng thái và cho biết mỗi phiên đã dùng bao nhiêu của từng hạn mức. |
| `node install.js --doctor` | chạy tay | Kiểm tra sức khoẻ, chỉ đọc: đường dẫn trong `settings.json` còn không, hook có tìm thấy node không, snapshot hạn mức còn mới và đúng dạng không. In các dòng `OK`/`WARN`/`FAIL`, thoát mã 1 khi có FAIL, không ghi file nào. |
| `install.js` | chạy tay | In đoạn cấu hình cho bản clone của bạn, đường dẫn đặt trong dấu nháy đơn nên `$` và dấu backtick trong đó không gây hại. Không ghi file nào. `--minimal` chỉ in thanh trạng thái và hook bàn giao khi sắp hết hạn mức (Stop và PostToolUse). `--json` chỉ in phần JSON. `--git-guard` in ra một git pre-commit hook cho thư mục cấu hình đang nằm trong git (xem phần Nâng cao). |
| `run-tests.js` | chạy tay | Chạy test của mọi phần. |

Vì sao chọn các ngưỡng này? Chi phí mỗi lượt tăng theo độ dài context, vì mỗi lượt phải đọc lại toàn bộ context đã cache. Trên các phiên của tác giả, mở phiên mới chỉ có lời khi còn hơn khoảng 12 lượt việc. Số liệu ở [docs/measurements.vi.md](docs/measurements.vi.md), đo trên phiên của một người dùng.

## Đọc thanh trạng thái

```text
Fable 5.2•medium 41%/1M $12.345
R412k CH98.5% [Fa Op Ha]
5h 62% ↻ 2h14m · 7d 35% ↻ 4d6h · Fa 78%
```

Từng dòng:

- **Dòng 1**: model và mức effort, context đã dùng trên cửa sổ context, chi phí phiên tính bằng USD.
- **Dòng 2**: `R412k` là lượng cache đọc ở lượt gần nhất, `CH98.5%` là tỉ lệ trúng cache, `[Fa Op Ha]` là các model đã chạy trong phiên (Fable, Opus, Sonnet, Haiku), kể cả subagent.
- **Dòng 3**: % đã dùng của hạn mức 5 giờ và 7 ngày, thời gian tới lúc reset (`↻`), rồi hạn mức tuần theo từng model (`Fa 78%` nghĩa là đã dùng 78% hạn mức tuần của Fable). Dòng này chỉ hiện với phiên dùng gói thuê bao.

Màu: xanh dưới 70%, vàng từ 70%, đỏ từ 90%. Trong mẫu trên mỗi dòng không quá 46 cột, vừa màn hình terminal điện thoại. Tên model dài hơn sẽ làm dòng 1 dài ra.

## Bảo mật và quyền riêng tư

Đọc mục này trước khi cài. Bộ này gọi mạng một chỗ, chạy lệnh shell lấy từ file memory khi bạn yêu cầu, và ghi vài file cục bộ.

- **Endpoint không có tài liệu**: hạn mức tuần theo model lấy từ `https://api.anthropic.com/api/oauth/usage`, chính endpoint mà `/usage` đọc. Anthropic không công bố tài liệu cho nó, nên nó có thể đổi hoặc mất. Khi lỗi, thanh trạng thái ẩn phần đó.
- **Token OAuth của bạn**: yêu cầu gửi token trong `<thư mục cấu hình>/.credentials.json` (trên macOS, lấy từ Keychain khi không có file đó) tới `api.anthropic.com` và chỉ tới đó. Script không ghi token ra đâu cả. Cache chỉ lưu kết quả và một mã băm 12 ký tự của token, để không bao giờ hiện số của tài khoản khác.
- **Thông tin đăng nhập trên macOS**: trên macOS, Claude Code lưu thông tin đăng nhập trong Keychain. Khi không có `<config dir>/.credentials.json`, statusline đọc mục Keychain mà Claude Code dùng (`Claude Code-credentials`) bằng `security find-generic-password`, thử tên người dùng macOS của bạn rồi đến `claude-code-user`, tối đa mỗi 5 phút một lần. macOS có thể hỏi bạn có cho phép không. Nếu mục đó không phải JSON thuần, hạn mức theo model sẽ bị ẩn. CI kiểm đường này bằng một mục Keychain thử; đăng nhập macOS thật thì chưa kiểm, hoan nghênh báo cáo.
- **Điều khoản sử dụng**: lời gọi này dùng lại OAuth token của gói thuê bao trên một endpoint Anthropic chưa công bố cho chương trình khác dùng. Bộ này không kết luận việc đó có hợp điều khoản gói của bạn hay không; hãy tự đọc điều khoản, chưa chắc thì tắt lời gọi (dòng dưới).
- **Bật sẵn**: đặt `STATUSLINE_MODEL_LIMITS=0` để tắt. Khi đó thanh trạng thái không gọi mạng và chỉ hiện 5h, 7d.
- **memcheck chạy lệnh**: `memory/memcheck.py` dùng bash chạy từng dòng `check:` trong file memory. Quy ước yêu cầu các lệnh này chỉ đọc, nhưng memcheck không ép được. Claude sửa được file memory, nên hãy đọc các dòng `check:` mới trước khi chạy memcheck.
- **File được ghi**: `~/.claude/session-data/usage-limits-<host>.jsonl` (log hạn mức), `~/.claude/session-data/compact/` (tóm tắt khi nén), ghi chú bàn giao `~/.claude/session-data/handoff-<ngày>.md`, và trong `~/.claude/session-data/state/` (tạo với quyền 0700 nơi hệ điều hành hỗ trợ; không ghi gì vào thư mục tạm dùng chung): `claude-usage-api.json`, `claude-rate-limits.json`, `session-size-<mã phiên>.json`, `usage-limit-save-<mã phiên>.json`, `session-model-<mã phiên>.json` (model của từng phiên) và `scan-monitor-*.json` / `scan-models-*.json` (vị trí đã đọc của transcript, để mỗi lần chạy chỉ đọc dòng mới). Tất cả nằm dưới `$CLAUDE_CONFIG_DIR` nếu biến này được đặt. File trạng thái của chính nó không được động tới 14 ngày sẽ tự bị xoá (kiểm tra tối đa một lần mỗi ngày); xoá thư mục `state/` lúc nào cũng được.

Phát hiện lỗi bảo mật? Báo riêng qua tab **Security** của repo (Report a vulnerability), đừng mở issue công khai.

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

Thanh trạng thái ghi log % hạn mức, script này biến log đó thành bảng theo từng phiên:

```bash
node tools/usage-report.js
```

Với mỗi phiên, bảng cho biết phiên đã dùng bao nhiêu điểm % của hạn mức 7 ngày, 5 giờ và từng hạn mức tuần theo model, kèm tổng theo tuần. Hạn mức thuộc về tài khoản, nên phần dùng trên claude.ai hoặc ở phiên không có thanh trạng thái này sẽ bị tính vào phiên ghi log kế tiếp. % là số nguyên, nên phiên ngắn có thể hiện 0.

## Nâng cao (tuỳ chọn)

Các phần này không cần cho việc theo dõi hạn mức. Đoạn cấu hình đầy đủ của `node install.js` có kèm mục PreToolUse của hook chặn lệnh; bỏ mục đó đi nếu bạn không muốn. `--minimal` không bao giờ có nó.

| Phần | Sự kiện | Làm gì |
|---|---|---|
| `hooks/guard-commands.js` | PreToolUse, `Bash\|PowerShell` | Chặn các dạng `git add` hàng loạt (`-A`, `--all`, `-u`, `.`, `*`, `:/`) và `git commit -a` khi thư mục đích là thư mục cấu hình Claude hoặc nằm trong đó (lấy từ `git -C`, nếu không có thì `cd` gần nhất, nếu không nữa thì thư mục của phiên; `cd` nằm trong `( … )` chỉ có hiệu lực tới dấu đóng ngoặc), vì chúng vô tình đưa file runtime và thông tin đăng nhập vào git. Chặn `pkill -f` và `pkill --full` ở mọi nơi, vì mẫu tìm khớp luôn cả shell đang chạy lệnh. Chuỗi trong ngoặc chỉ được soi như một lệnh khi có shell chạy nó (`bash -c '…'`, `ssh host '…'`), nên `grep "git add -A"` không bị chặn; thân heredoc không được soi. Hook này là lưới an toàn chống tai nạn thường gặp, không phải ranh giới bảo mật: một lệnh cố tình vẫn vượt qua được. |
| `hooks/git-pre-commit.js` | git pre-commit, cài bằng tay | Dành cho thư mục cấu hình Claude đang nằm trong git. Từ chối commit có chứa `.credentials.json`, `session-data/`, transcript phiên và kết quả tool (`projects/`, trừ `projects/<slug>/memory/`), `.claude.json`, `settings.local.json` hoặc file runtime của Claude Code, bất kể chúng được stage bằng lệnh nào. Guard ở trên đoán từ chữ của câu lệnh; hook này kiểm đúng những gì đã stage, nên hãy dùng nó khi các file đó quan trọng. `node install.js --git-guard` in ra file hook hai dòng để bạn lưu; `tools/config-dir.gitignore` là danh sách ignore tương ứng. Hook này đóng khi lỗi (không kiểm được thì từ chối commit); `git commit --no-verify` để bỏ qua. |
| `memory/memcheck.py` | chạy tay | Chạy các lệnh `check:` trong file memory và soát `MEMORY.md`: dưới 10 KB và không quá 200 dòng (Claude Code chỉ nạp 200 dòng đầu), không có link chết, không có file mồ côi. |
| `memory/templates/` | không | Mẫu ngắn `CLAUDE.md`, `STATUS.md` và `QUIRKS.md` cho một project. |

### Quy ước memory

[memory/MEMORY-PROTOCOL.vi.md](memory/MEMORY-PROTOCOL.vi.md) mô tả các file cho từng project (`CLAUDE.md`, `memory/STATUS.md`, `memory/QUIRKS.md`), cách chia 3 tầng để `MEMORY.md` luôn nhỏ, và dòng `check:` để một điều ghi trong memory tự chứng minh:

```markdown
- check: `test -f scripts/deploy.sh` - script deploy vẫn còn
```

Chạy công cụ kiểm bằng tay. Trước lần chạy thật đầu tiên, liệt kê các lệnh nó sẽ thực thi (không chạy gì):

```bash
python memory/memcheck.py --dry-run
```

Sau đó chạy thật. Nếu mọi điều vẫn đúng thì nó không in gì:

```bash
python memory/memcheck.py
```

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

Gỡ: xoá mục `statusLine` và các mục hook của bộ kit khỏi `settings.json`, khởi động lại Claude Code, rồi xoá thư mục clone. Muốn xoá cả dữ liệu thì xoá các file liệt kê ở [Bảo mật và quyền riêng tư](#bảo-mật-và-quyền-riêng-tư).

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
