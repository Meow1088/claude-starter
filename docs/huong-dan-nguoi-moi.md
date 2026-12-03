# Hướng dẫn cho người mới: từ chưa có gì tới chạy được claude-starter

Dành cho bạn chưa từng dùng Claude Code trong terminal. Làm lần lượt từ bước 1, mỗi bước có lệnh để kiểm xem đã xong chưa. Mất khoảng 20–30 phút.

Bản Word của tài liệu này: [huong-dan-nguoi-moi.docx](huong-dan-nguoi-moi.docx). Bản tiếng Anh: [beginner-guide.md](beginner-guide.md). Video ngắn chạy toàn bộ quy trình: [nguoi-moi-demo.gif](nguoi-moi-demo.gif).

## Tổng quan

| Bước | Việc | Kiểm bằng |
|---|---|---|
| 0 | Kiểm tài khoản và máy | — |
| 1 | Mở terminal | thấy dấu nhắc lệnh |
| 2 | Cài Git (Windows: kèm Git Bash) | `git --version` |
| 3 | Cài Node.js 18 trở lên | `node --version` |
| 4 | Cài Claude Code | `claude --version` |
| 5 | Đăng nhập lần đầu | Claude trả lời được |
| 6 | Tải claude-starter và dán cấu hình | `node run-tests.js` in `all passed` |
| 7 | Bật auto mode (đỡ phải bấm đồng ý từng lệnh) | đáy màn hình hiện `auto mode on` |
| 8 | Mở lại Claude Code | thanh trạng thái 3 dòng ở đáy |

## Bước 0. Cần có trước

- **Tài khoản trả phí.** Claude Code cần tài khoản Pro, Max, Ultra, Team, Enterprise hoặc Console. Gói miễn phí của claude.ai không dùng được Claude Code. Hai phần chính của claude-starter (hạn mức theo model, ghi chú bàn giao) dành cho gói Pro và Max.
- **Máy:** Windows 10 bản 1809 trở lên, macOS 13 trở lên, hoặc Ubuntu 20.04 / Debian 10 trở lên. RAM từ 4 GB. Có Internet.
- Không cần quyền Administrator.

## Bước 1. Mở terminal

Terminal là cửa sổ gõ lệnh. Mọi lệnh trong tài liệu này gõ vào đó rồi bấm Enter. (Windows: từ bước 6 trở đi bạn chuyển sang Git Bash; bước 6 có hướng dẫn.)

- **Windows:** dùng **Windows Terminal**. Windows 11 có sẵn; Windows 10 thì cài từ Microsoft Store (tìm "Windows Terminal"). Đừng dùng cửa sổ cmd cũ: Claude Code hiện vỡ chữ có dấu và ký hiệu trên thanh trạng thái. Mở Windows Terminal, tab mặc định là **PowerShell**, dấu nhắc trông như `PS C:\Users\ten-ban>`.
- **macOS:** mở **Terminal** (Launchpad → Other → Terminal, hoặc Cmd+Space gõ "Terminal").
- **Linux:** mở ứng dụng Terminal của bản phân phối.

Mẹo: dán lệnh vào terminal bằng Ctrl+V (Windows Terminal), Cmd+V (macOS) hoặc Ctrl+Shift+V (Linux), hoặc bấm chuột phải.

## Bước 2. Cài Git

Git dùng để tải claude-starter về. Trên Windows, gói Git for Windows còn kèm **Git Bash**: Claude Code chạy các lệnh hook của claude-starter qua Git Bash, nên Windows **bắt buộc** cài gói này.

- **Windows:** tải ở https://git-scm.com/download/win, chạy file cài, cứ bấm Next giữ mặc định. Hoặc gõ trong PowerShell:

  ```powershell
  winget install Git.Git
  ```

- **macOS:** gõ `xcode-select --install` rồi bấm Install ở hộp thoại hiện ra (gói này có Git).
- **Ubuntu / Debian:** `sudo apt install git`

Cài xong, **đóng terminal và mở lại**, rồi kiểm:

```bash
git --version
```

Thấy dạng `git version 2.x.x` là được.

## Bước 3. Cài Node.js

claude-starter là các script Node.js, cần **Node.js 18 trở lên**.

- **Windows / macOS:** tải bản **LTS** ở https://nodejs.org, chạy file cài, giữ mặc định. Trên Windows có thể gõ `winget install OpenJS.NodeJS.LTS` thay cho tải tay.
- **Linux:** bản Node trong kho apt của Ubuntu cũ có thể thấp hơn 18. Cài theo hướng dẫn ở https://nodejs.org/en/download, rồi kiểm số phiên bản.

Đóng terminal, mở lại, kiểm:

```bash
node --version
```

Thấy `v18` trở lên (ví dụ `v22.11.0`) là được.

## Bước 4. Cài Claude Code

Dùng trình cài chính thức của Anthropic. Bản này tự cập nhật.

- **Windows (PowerShell trong Windows Terminal):**

  ```powershell
  irm https://claude.ai/install.ps1 | iex
  ```

- **macOS / Linux:**

  ```bash
  curl -fsSL https://claude.ai/install.sh | bash
  ```

Đóng terminal, mở lại, kiểm:

```bash
claude --version
```

Thấy một số phiên bản kèm chữ `(Claude Code)` là được. Nếu báo không tìm thấy lệnh `claude`, đọc lại mấy dòng cuối trình cài in ra (thường là hướng dẫn thêm thư mục vào PATH), làm theo, rồi mở lại terminal. Lệnh `claude doctor` in tình trạng cài đặt và gợi ý cách sửa.

Có cách cài khác (Homebrew, WinGet, npm) nhưng chúng không tự cập nhật hoặc cần thêm bước. Người mới nên dùng lệnh ở trên.

## Bước 5. Đăng nhập lần đầu

1. Vào một thư mục làm việc bất kỳ, ví dụ thư mục nhà, rồi gõ:

   ```bash
   claude
   ```

2. Lần đầu, Claude Code hỏi vài câu: chọn giao diện sáng/tối, chọn cách đăng nhập. Chọn đăng nhập bằng tài khoản Claude (gói trả phí).
3. Trình duyệt tự mở trang đăng nhập. Đăng nhập, bấm cho phép, rồi quay lại terminal.
4. Claude Code hỏi có tin thư mục hiện tại không: chọn đồng ý.
5. Gõ thử một câu, ví dụ `Xin chào, bạn là ai?`, bấm Enter. Claude trả lời là xong.
6. Thoát: gõ `/exit` rồi Enter.

Muốn đổi tài khoản sau này: trong Claude Code gõ `/login`.

## Bước 6. Cài claude-starter

Từ bước này, **Windows dùng Git Bash** (menu Start → gõ "Git Bash"), không dùng PowerShell, vì các lệnh có cú pháp bash. macOS và Linux dùng terminal như cũ.

1. Về thư mục nhà, tải claude-starter:

   ```bash
   cd ~
   git clone https://github.com/Meow1088/claude-starter.git
   cd claude-starter
   ```

2. Ghi cấu hình. Lệnh dưới **chỉ ghi khi bạn chưa có** file `settings.json`, có rồi thì nó báo và không đụng tới:

   ```bash
   mkdir -p ~/.claude
   if [ -s ~/.claude/settings.json ]; then echo "Da co settings.json: gop tay theo README"; else node install.js --minimal --json > ~/.claude/settings.json.new && mv ~/.claude/settings.json.new ~/.claude/settings.json && echo "Da ghi ~/.claude/settings.json"; fi
   ```

   - Thấy `Da ghi ~/.claude/settings.json`: xong, làm tiếp mục 3 ngay dưới.
   - Thấy `Da co settings.json`: bạn (hoặc công cụ khác) đã có cấu hình. Chạy `node install.js --minimal` để in đoạn cấu hình, rồi gộp tay theo mục [Gộp đoạn cấu hình](../README.vi.md#gộp-đoạn-cấu-hình) trong README. Đừng ghi đè file cũ.

   Bản `--minimal` gồm thanh trạng thái và hook ghi chú bàn giao. Muốn đủ bộ (thêm hook chặn lệnh nguy hiểm, cảnh báo phiên đắt, lưu khi compact) thì xem README.

3. Chạy bộ test:

   ```bash
   node run-tests.js
   ```

   Mỗi phần in `PASS`, dòng cuối `all passed` là được.

Lưu ý: cấu hình trỏ thẳng vào thư mục `claude-starter` vừa tải. Đừng xoá hay dời thư mục đó; nếu dời, chạy lại `node install.js --minimal` và sửa đường dẫn trong `settings.json`.

## Bước 7. Bật auto mode

Ở chế độ thường (manual), Claude hỏi bạn trước gần như mọi lệnh và mọi lần sửa file. Lúc mới làm quen, bấm đồng ý liên tục rất mất thời gian. **Auto mode** cho Claude tự làm các việc thông thường. Một model kiểm duyệt riêng xét từng thao tác trước khi chạy, và chặn những thao tác nó cho là rủi ro.

Theo tài liệu của Anthropic, khi bật auto mode:

- **Tự làm, không hỏi:** đọc file, sửa file trong thư mục đang làm, cài thư viện có sẵn trong file khai báo của dự án, gọi web chỉ để đọc.
- **Bị chặn mặc định:** tải rồi chạy code từ mạng (kiểu `curl | bash`), force push, deploy lên production, xoá hàng loạt trên cloud, cấp quyền truy cập.
- Khi một thao tác bị chặn, Claude được báo lý do để tìm cách khác. Bị chặn 3 lần liên tiếp hoặc 20 lần tổng, auto mode tự tạm dừng và Claude quay về hỏi bạn.
- Auto mode **không bảo đảm an toàn tuyệt đối**. Hãy dùng khi bạn tin hướng đi chung của việc đang làm. Việc nhạy cảm (tiền, dữ liệu thật, server thật) thì tự xem lại.

Từ Claude Code 2.1.283, phiên mới mặc định đã mở ở auto mode. Lệnh dưới ghi hẳn vào `settings.json` để luôn bật, các mục khác trong file giữ nguyên (chạy trong Git Bash hoặc terminal, như bước 6):

```bash
node -e "const fs=require('fs'),f=require('os').homedir()+'/.claude/settings.json';const s=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):{};s.permissions={...s.permissions,defaultMode:'auto'};fs.writeFileSync(f,JSON.stringify(s,null,2)+'\n');console.log('Da bat auto mode')"
```

Lệnh này thêm dòng `"permissions": { "defaultMode": "auto" }` vào `~/.claude/settings.json`. Chỉ có tác dụng khi ghi ở file này; ghi vào `.claude/settings.json` trong thư mục dự án thì không ăn.

Đổi chế độ trong lúc đang chạy: bấm **Shift+Tab**, đáy màn hình hiện tên chế độ (ví dụ `auto mode on`, `manual mode on`). Muốn quay về hỏi từng lệnh: đổi `"auto"` thành `"default"` trong file trên.

## Bước 8. Mở lại Claude Code

Mở terminal (Windows: Windows Terminal), vào thư mục dự án của bạn, gõ `claude`. Ở đáy màn hình có thanh trạng thái 3 dòng:

1. Model, mức context đã dùng, chi phí phiên.
2. Tỉ lệ trúng cache.
3. Hạn mức 5 giờ, hạn mức tuần, và hạn mức tuần theo từng model.

Dòng 3 cần vài giây và một lượt trả lời đầu tiên mới có số. Khi hạn mức 5 giờ tới 97% (hoặc tuần tới 99%), hook sẽ bắt Claude ghi ghi chú bàn giao vào `~/.claude/session-data/handoff-<ngày>.md` trước khi dừng, để phiên sau làm tiếp. Muốn dùng, mở phiên mới và nhờ Claude đọc `~/.claude/session-data/handoff-<ngày>.md` rồi làm tiếp từ đó.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `claude: command not found` / `not recognized` | Mở lại terminal. Vẫn lỗi: làm theo hướng dẫn PATH mà trình cài in ra, rồi chạy `claude doctor`. |
| `node: command not found` | Cài lại Node.js (bước 3), mở lại terminal. Windows: mở lại cả Git Bash. |
| Chữ có dấu, ký hiệu bị vỡ | Bạn đang ở cmd hoặc cửa sổ PowerShell cũ. Dùng Windows Terminal. |
| Không thấy thanh trạng thái | Khởi động lại Claude Code. Vẫn không có: chạy `node install.js --json` trong thư mục `claude-starter`, so đường dẫn ở `statusLine.command` với `~/.claude/settings.json`. |
| Hook không chạy trên Windows | Kiểm đã cài Git for Windows và lệnh `command -v node` (gõ trong Git Bash) in ra một đường dẫn. |
| Dòng 3 trống | Bạn đang dùng API key (Console, trả theo token), không phải gói Pro/Max, nên Claude Code không gửi số hạn mức. |
| Lệnh `if [ -s ...` báo lỗi cú pháp | Bạn đang ở PowerShell. Mở Git Bash rồi chạy lại. |

## Gỡ

- Gỡ claude-starter: xoá các mục `statusLine` và `hooks` của bộ này trong `~/.claude/settings.json` (nếu file chỉ có đoạn đó thì xoá cả file), khởi động lại Claude Code, rồi xoá thư mục `claude-starter`.
- Gỡ Claude Code: xem hướng dẫn chính thức ở https://code.claude.com/docs/en/setup.

## Nguồn

- Yêu cầu hệ thống, lệnh cài và đăng nhập: https://code.claude.com/docs/en/setup và https://code.claude.com/docs/en/quickstart (đọc ngày 2026-12-03).
- Chi tiết claude-starter: [README tiếng Việt](../README.vi.md).
