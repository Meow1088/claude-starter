# Các phần của bộ

[English](modules.md) · [Tiếng Việt](modules.vi.md)

Claude Code gốc đã có auto-memory, thanh trạng thái nhận hạn mức 5 giờ và 7 ngày, `/usage`, plugin và hook. Bộ này thêm các phần sau:

Đi kèm: thanh trạng thái 3 dòng (context, chi phí, tỉ lệ trúng cache), hook cảnh báo khi phiên bắt đầu đắt, hook chặn hai lệnh từng làm hỏng máy thật, và công cụ kiểm (tuỳ chọn) báo những điều đã cũ trong file memory của Claude. Toàn bộ là Node.js thuần, không cần gói npm nào, và không có gì tự cài: bạn đọc đoạn cấu hình rồi tự dán vào.

## Cốt lõi (phần `node install.js --minimal` in ra)

### `statusline/statusline.js`

Sự kiện: thanh trạng thái.

Hiện model và effort, % context, chi phí phiên, cache đọc và tỉ lệ trúng, các model đã chạy trong phiên (kể cả subagent), hạn mức 5h / 7d / tuần theo model. Hạn mức tuần theo model không có trong dữ liệu Claude Code đưa cho thanh trạng thái, nên script đọc nó từ endpoint nêu ở [Bảo mật và quyền riêng tư](security.vi.md). Mỗi lần các % này đổi, script ghi một dòng log.

### `hooks/usage-limit-save.js`

Sự kiện: Stop, PostToolUse.

Khi hạn mức 5 giờ dùng tới 97%, hoặc 7 ngày hay hạn mức tuần theo model tới 99% (chỉnh được, xem [Cấu hình](../README.vi.md#cấu-hình)), nhờ Claude viết `~/.claude/session-data/handoff-<ngày>.md` (đã xong, còn dở, bước tiếp) rồi dừng. Ở PostToolUse nó nhắc trước cùng chỉ dẫn đó, một lần; model có lúc lờ lời nhắc này, nên lần chặn ở Stop (cũng một lần) mới là thứ bảo đảm ghi chú được viết. Mỗi ghi chú mở đầu bằng một dòng ghi tên phiên; nếu ghi chú của chính phiên này đã được viết sau lời nhắc thì Stop im, kể cả khi phiên khác cũng ghi vào cùng file. Lệnh tool trong subagent được bỏ qua. Cần thanh trạng thái của bộ này, vì nó cung cấp số hạn mức. Hạn mức tuần theo model chỉ kích hoạt ở phiên đang chạy đúng model đó (thanh trạng thái ghi lại model của từng phiên); phiên chưa rõ model thì vẫn nhận.

Việc này xảy ra lúc Claude định dừng, model không bỏ qua được. Hook cũng nhắc trước sau mỗi lần gọi tool, nhưng model có lúc lờ lời nhắc đó; nếu Claude đã ghi ghi chú sau lời nhắc thì lúc dừng sẽ không bị chặn nữa. Chạm hạn mức không làm mất gì: transcript vẫn nằm trên đĩa, `claude --resume` mở lại được. Thứ ghi chú mang lại là một bản tóm tắt ngắn, đúng lúc, để một phiên mới (rẻ hơn mở lại phiên dài) hoặc một model khác làm tiếp mà không phải đọc lại tất cả.

## Có thêm trong đoạn cấu hình đầy đủ (`node install.js`)

### `hooks/session-size-monitor.js`

Sự kiện: PostToolUse, mọi tool.

Cảnh báo khi đạt 45 tin nhắn người dùng hoặc 150K token context, cảnh báo mạnh hơn ở 70 tin nhắn hoặc 180K token. Nhắc lại khi lên mức; ở cùng mức thì nhắc lại sau 10 lần gọi tool, rồi 20, 40, cứ thế gấp đôi. Dưới ngưỡng thì im lặng. Trong đoạn cấu hình đầy đủ, hook này và hook handoff chạy chung một tiến trình, `hooks/post-tool-use.js`, nên mỗi tool call chỉ khởi động Node một lần thay vì hai.

### `hooks/compact-save.js`

Sự kiện: PostCompact.

Lưu bản tóm tắt mỗi lần nén ngữ cảnh vào `~/.claude/session-data/compact/` và xoá các bản tóm tắt của chính nó cũ hơn `COMPACT_SAVE_KEEP_DAYS` ngày (mặc định 30, `0` là giữ mãi). Bản tóm tắt có thể chứa nội dung nhạy cảm từ phiên làm việc, nên hãy coi thư mục đó như transcript của bạn.

## Công cụ (chạy tay)

### `tools/usage-report.js`

Sự kiện: chạy tay.

Đọc log của thanh trạng thái và cho biết mỗi phiên đã dùng bao nhiêu của từng hạn mức.

Thanh trạng thái ghi log % hạn mức, script này biến log đó thành bảng theo từng phiên:

```bash
node tools/usage-report.js
```

Với mỗi phiên, bảng cho biết phiên đã dùng bao nhiêu điểm % của hạn mức 7 ngày, 5 giờ và từng hạn mức tuần theo model, kèm tổng theo tuần. Hạn mức thuộc về tài khoản, nên phần dùng trên claude.ai hoặc ở phiên không có thanh trạng thái này sẽ bị tính vào phiên ghi log kế tiếp. % là số nguyên, nên phiên ngắn có thể hiện 0.

### `node install.js --doctor`

Sự kiện: chạy tay.

Kiểm tra sức khoẻ, chỉ đọc: đường dẫn trong `settings.json` còn không, hook có tìm thấy node không, snapshot hạn mức còn mới và đúng dạng không. In các dòng `OK`/`WARN`/`FAIL`, thoát mã 1 khi có FAIL, không ghi file nào.

### `install.js`

Sự kiện: chạy tay.

In đoạn cấu hình cho bản clone của bạn, đường dẫn đặt trong dấu nháy đơn nên `$` và dấu backtick trong đó không gây hại. Không ghi file nào. `--minimal` chỉ in thanh trạng thái và hook bàn giao khi sắp hết hạn mức (Stop và PostToolUse). `--json` chỉ in phần JSON. `--git-guard` in ra một git pre-commit hook cho thư mục cấu hình đang nằm trong git (xem [Nâng cao](#nâng-cao-tuỳ-chọn) bên dưới).

### `run-tests.js`

Sự kiện: chạy tay.

Chạy test của mọi phần.

Vì sao chọn các ngưỡng này? Chi phí mỗi lượt tăng theo độ dài context, vì mỗi lượt phải đọc lại toàn bộ context đã cache. Trên các phiên của tác giả, mở phiên mới chỉ có lời khi còn hơn khoảng 12 lượt việc. Số liệu ở [measurements.vi.md](measurements.vi.md), đo trên phiên của một người dùng.

## Nâng cao (tuỳ chọn)

Các phần này không cần cho việc theo dõi hạn mức. Đoạn cấu hình đầy đủ của `node install.js` có kèm mục PreToolUse của hook chặn lệnh; bỏ mục đó đi nếu bạn không muốn. `--minimal` không bao giờ có nó.

### `hooks/guard-commands.js`

Sự kiện: PreToolUse, `Bash|PowerShell`.

Chặn các dạng `git add` hàng loạt (`-A`, `--all`, `-u`, `.`, `*`, `:/`) và `git commit -a` khi thư mục đích là thư mục cấu hình Claude hoặc nằm trong đó (lấy từ `git -C`, nếu không có thì `cd` gần nhất, nếu không nữa thì thư mục của phiên; `cd` nằm trong `( … )` chỉ có hiệu lực tới dấu đóng ngoặc), vì chúng vô tình đưa file runtime và thông tin đăng nhập vào git. Chặn `pkill -f` và `pkill --full` ở mọi nơi, vì mẫu tìm khớp luôn cả shell đang chạy lệnh. Chuỗi trong ngoặc chỉ được soi như một lệnh khi có shell chạy nó (`bash -c '…'`, `ssh host '…'`), nên `grep "git add -A"` không bị chặn; thân heredoc không được soi. Hook này là lưới an toàn chống tai nạn thường gặp, không phải ranh giới bảo mật: một lệnh cố tình vẫn vượt qua được.

### `hooks/git-pre-commit.js`

Sự kiện: git pre-commit, cài bằng tay.

Dành cho thư mục cấu hình Claude đang nằm trong git. Từ chối commit có chứa `.credentials.json`, `session-data/`, transcript phiên và kết quả tool (`projects/`, trừ `projects/<slug>/memory/`), `.claude.json`, `settings.local.json` hoặc file runtime của Claude Code, bất kể chúng được stage bằng lệnh nào. Guard ở trên đoán từ chữ của câu lệnh; hook này kiểm đúng những gì đã stage, nên hãy dùng nó khi các file đó quan trọng. `node install.js --git-guard` in ra file hook hai dòng để bạn lưu; `tools/config-dir.gitignore` là danh sách ignore tương ứng. Hook này đóng khi lỗi (không kiểm được thì từ chối commit); `git commit --no-verify` để bỏ qua.

### `memory/memcheck.py`

Sự kiện: chạy tay.

Chạy các lệnh `check:` trong file memory và soát `MEMORY.md`: dưới 10 KB và không quá 200 dòng (Claude Code chỉ nạp 200 dòng đầu), không có link chết, không có file mồ côi.

### `memory/templates/`

Sự kiện: không.

Mẫu ngắn `CLAUDE.md`, `STATUS.md` và `QUIRKS.md` cho một project.

### Quy ước memory

[memory/MEMORY-PROTOCOL.vi.md](../memory/MEMORY-PROTOCOL.vi.md) mô tả các file cho từng project (`CLAUDE.md`, `memory/STATUS.md`, `memory/QUIRKS.md`), cách chia 3 tầng để `MEMORY.md` luôn nhỏ, và dòng `check:` để một điều ghi trong memory tự chứng minh:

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
