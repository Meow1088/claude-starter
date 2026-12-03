# Quy tắc memory

[English](MEMORY-PROTOCOL.md)

Mỗi phiên Claude là một instance mới, không nhớ gì từ phiên trước. File trong project là nguồn sự thật về trạng thái: đọc trước khi làm.

## 1. Cấu trúc mỗi project

```
<project-root>/
  CLAUDE.md        bắt buộc. Quick start + 3-5 luật riêng project + quirk CRITICAL
  memory/
    STATUS.md      bắt buộc. Đang ở đâu, entry points, file chính
    QUIRKS.md      bắt buộc. Điều không trực quan; đọc trước khi sửa code (để trống cũng được)
    CHANGELOG.md   khi có thay đổi đáng kể
    ROADMAP.md     khi có kế hoạch nhiều bước
```

Mẫu nằm ở [templates/](templates/). Project đã có tên file khác thì giữ nguyên, chỉ cần `CLAUDE.md` của project chỉ đúng tên.

## 2. Quy trình mỗi phiên

Đầu phiên:
1. Đọc `CLAUDE.md` của project, rồi `memory/STATUS.md`.
2. Sắp sửa code thì đọc `memory/QUIRKS.md`.
3. Memory có thể cũ: kiểm lại thực tế (`git log`, file chính) trước khi dựa vào.

Cuối phiên: chỉ cập nhật cái đã thực sự đổi.

| Xảy ra trong phiên | Cập nhật |
|---|---|
| Đổi trạng thái / version / entry point / file chính | `STATUS.md` |
| Phát hiện hành vi không trực quan | `QUIRKS.md` |
| Sửa bug hoặc đổi logic đáng kể | `CHANGELOG.md` |
| Đổi kế hoạch / xong một bước lớn | `ROADMAP.md` |
| Chỉ đọc, hỏi đáp, thử nghiệm bỏ đi | không cập nhật gì |

Doc sai còn nguy hơn doc thiếu. Không chắc thì ghi "chưa kiểm chứng".

## 3. Quy tắc viết

| Quy tắc | Tốt | Xấu |
|---|---|---|
| Nêu file và dòng | `scorer.py: MIN_SCORE hardcode = 0.80` | "ngưỡng điểm bị hardcode" |
| Ghi lý do | "Dùng heapq vì insert O(log n)" | "Dùng heapq" |
| Root cause | "Stop-loss kích -15% nhưng khớp -68% do thanh khoản cạn trước khi tx lên" | "có bug slippage" |
| Kèm bằng chứng khi ghi "hỏng / không có" | "... (đo bằng `pdftotext -v`)" | "file scan, không đọc được" |
| Ngắn | 2-3 dòng mỗi mục | tiểu thuyết |

Không lưu vào memory: code pattern (đọc từ code), lịch sử git (`git log`), thông tin tạm của phiên, danh sách file dài, thứ đã có trong `CLAUDE.md` của project.

## 4. Kim tự tháp 3 tầng (auto-memory)

`MEMORY.md` được nạp vào MỌI phiên và bị cắt khi quá lớn, nên phải giữ nhỏ.

| Tầng | Chỗ | Chứa | Trần |
|---|---|---|---|
| T1 | `MEMORY.md` | luật + con trỏ, 1 dòng mỗi mục, không số liệu | < 10 KB và ≤ 200 dòng (Claude Code chỉ nạp 200 dòng đầu) |
| T2 | `memory/<file>.md` | trạng thái hiện tại, quirk, quyết định đã chốt, 1 dòng trỏ T3 | ~6 KB mỗi file |
| T3 | một thư mục lưu trữ chỉ-thêm tuỳ bạn chọn | nhật ký, số đo, diễn biến | không trần |

Khi file T2 vượt trần: chép NGUYÊN VĂN sang T3 trước, rồi mới rút T2. Dòng index nào dài hơn một câu thì chuyển chi tiết xuống file con trước khi cắt. Không để secret ở T3.

## 5. Memory tự kiểm chứng (dòng check)

Một "sự thật" trong file memory có thể kèm lệnh chứng minh nó:

```
- check: `test -f src/main.py` - main.py vẫn là entry point
```

`memory/memcheck.py` chạy mọi dòng như vậy (bash, giới hạn 20 giây; hãy viết lệnh chỉ đọc, memcheck không ép được): mã thoát 0 = còn đúng, 77 = không kiểm được lúc này, khác = SAI (FAIL). Nó còn soát cấu trúc: `MEMORY.md` dưới 10 KB và không quá 200 dòng, con trỏ trong index trỏ tới file còn sống, mọi file memory đều có dòng trong index. Im lặng khi mọi thứ ổn. Bộ này không cài nó làm hook: chạy bằng tay, và chạy `--dry-run` trước lần chạy thật đầu tiên để đọc mọi lệnh nó sẽ thực thi, rồi chạy lại mỗi khi có dòng `check:` mới.

```
python memory/memcheck.py              # chỉ in dòng FAIL; mã thoát 1 nếu có
python memory/memcheck.py -v           # in hết + độ phủ
python memory/memcheck.py <memory-dir> # thư mục khác
python memory/memcheck.py --dry-run    # liệt kê mọi lệnh check, không chạy gì
```

File memory có front matter `type: feedback` hoặc `type: user` là luật/sở thích, không cần check.
