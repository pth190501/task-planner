# Task Planner V9

Ứng dụng web tĩnh. Chọn **Dùng bộ mẫu** để tạo một dự án riêng. V9 đọc bản V6–V8 cũ và lưu theo ID dự án mới. Nên xuất JSON trước khi đổi trình duyệt.

## Sáu khu vực

1. Thêm nguồn và nhóm. Nhập mỗi dòng một người, ví dụ `An - Dev` và `Bình - QC`.
2. Duyệt yêu cầu và các đoạn chưa gán, xác nhận nhánh, điều kiện và lỗi. Kết quả cục bộ dựa trên mẫu câu.
3. Thêm từng file Figma. Để so chữ cần dữ liệu TEXT hoặc labels. Liên kết thêm màn ở từng dòng.
4. Xác nhận câu hỏi BA, duyệt các case và ghi từng lần chạy theo nền tảng.
5. Rà task, phụ thuộc và tiến độ. Lịch bắt đầu sau hôm nay, mỗi phụ thuộc bàn giao sang ngày tiếp theo. Dùng định dạng YYYY-MM-DD cho ngày nghỉ.
6. Xuất Markdown, Mermaid, Excel, ZIP, CSV cho Jira hoặc JSON.

Bấm ⌘K (Ctrl+K) để tìm lệnh, mở dự án hoặc đổi giao diện. Xoá dự án nằm trong menu Xuất; xoá dự án, task và tài liệu đều hoàn tác được ngay sau đó.

## Ghép nối với Mac

1. Dùng Node.js 22 trở lên và đăng nhập các CLI cần dùng ở ~/.local/bin/claude, codex hoặc agy. Kiểm tra Codex đã kết nối Figma nếu muốn đọc thiết kế.
2. Mở **bridge/Start.command** trên Mac rồi chọn **Ghép nối và mở Task Planner**. Khi bridge đang chạy, có thể bấm **Kết nối Mac** trên web. Cho phép truy cập mạng cục bộ nếu trình duyệt hỏi.
3. Trong **AI Agent**, bấm **+ Claude**, **+ Codex** hoặc **+ Antigravity**. Chọn nguồn, nhập công việc và bấm **Chạy**. Để trống model và effort để dùng mặc định CLI. Duyệt các đề xuất trước khi áp dụng.
4. Trong **Figma**, dán link rồi bấm **Đọc qua Codex + Figma**. Với link không có node, chọn trang từ danh sách và bấm đọc lần nữa. Metadata gồm cây giao diện và tên lớp. Khi file lớn hãy chọn frame cụ thể. Tên lớp có thể khác chữ hiển thị.
5. Chọn **Ngắt kết nối** khi xong. Phiên chỉ giữ trong bộ nhớ tab, hết hạn sau 8 giờ hoặc khi tải lại. Bridge chạy trong phiên đăng nhập macOS hiện tại. Để dừng dịch vụ, dùng lệnh dưới đây.

    launchctl remove local.taskplanner.bridge

Bridge chỉ nghe tại 127.0.0.1:19431. Bản phát triển dùng node bridge/server.cjs --dev với web tại http://127.0.0.1:18937 và cổng bridge 19432. Không đưa khóa vào URL thiết kế, prompt hay cấu hình agent. Mã ghép nối dùng một lần, hết hạn sau hai phút. Không chia sẻ trang ghép nối. Agent dùng tài khoản CLI, có thể tiêu hao hạn mức và lưu lịch sử theo chính sách của từng dịch vụ. Bridge không chạy ứng dụng desktop hoặc tiếp tục hội thoại cũ.

Chế độ manual vẫn hỗ trợ nhập JSON. Hai chế độ api và local dành cho endpoint tùy chỉnh nhận POST JSON gồm provider, model, effort, prompt và trả thẳng JSON theo schema của prompt.

## Định dạng và giới hạn

Hỗ trợ PDF, DOCX, XLSX, XLS, CSV, PPTX, Markdown, TXT, JSON và HTML. File DOC/PPT cũ cần lưu lại thành DOCX/PPTX. PDF scan có nút Nhận dạng chữ (OCR) tiếng Việt và Anh, chạy trong trình duyệt ngay sau khi thêm file; hãy soát lại chữ. Sau khi tải lại trang cần thêm lại file mới chạy OCR được, hoặc dán nội dung đọc được.

Thư viện đọc file được tải từ cdnjs, cdn.sheetjs.com và jsDelivr khi cần, có kiểm tra mã toàn vẹn (SRI). Riêng worker, lõi và mô hình của OCR do thư viện OCR tự tải từ jsDelivr. Sau khi trình duyệt tải thư viện, service worker có thể dùng bản cache khi offline.

## Dữ liệu Figma

Ngoài kết nối Mac, có ba cách khác.

1. Dán JSON từ Figma REST.
2. Dán output metadata của Figma MCP hoặc danh sách tên màn, mỗi dòng một tên.
3. Dán link Figma và token Personal Access Token rồi chọn Tải danh sách màn.

V9 chỉ đọc token Figma từ ô nhập trong phiên. Khóa cũ V8 nếu có được giữ nguyên và không dùng lại.

## Chạy và kiểm tra

Trong thư mục dự án, chạy python3 -m http.server 8080 rồi mở http://localhost:8080.

Các kiểm tra trong checks/ bao gồm migration V9, giữ nội dung prompt, phân quyền theo vai trò và lịch phụ thuộc.

    for c in checks/*.cjs; do node "$c"; done

## Hệ số estimate mặc định

Các giá trị dưới đây là ngày công ban đầu và cần hiệu chỉnh theo team.

| Loại task | S | M | L |
|---|---:|---:|---:|
| Màn mới | 1 | 2 | 3,5 |
| Cập nhật màn | 0,5 | 1 | 2 |
| API | 0,5 | 1 | 2 |
| Logic | 0,5 | 1 | 2 |
| SDK | 2 | 3 | 5 |

Mỗi trạng thái Figma thêm 0,25 ngày. Buffer rủi ro: Low 10%, Medium 25%, High 50%. Task tích hợp bằng 15% tổng ngày các task khác, tối thiểu 1 ngày. Năng lực mặc định là 0,7 ngày công mỗi người trong một ngày làm việc. Có thể sửa và lưu hệ số trên máy.

## Cấu trúc chính

- index.html — giao diện sáu khu vực.
- src/styles/ui.css — bố cục và bảng màu của các theme.
- src/styles/fx.css — lớp hiệu ứng, chuyển động và giao diện điện thoại.
- src/theme.js — bảng chọn theme, cỡ chữ, bật tắt hiệu ứng.
- src/palette.js — bảng lệnh ⌘K.
- src/scenes.js, src/styles/scenes.css — hình vẽ và chuyển động của các theme có hình.
- src/core/store.js — lưu dự án (localStorage, tràn sang IndexedDB).
- src/app.js, src/modules/sources/ingest.js — điều phối ứng dụng và đọc file.
- src/modules/requirements/reqparse.js, src/modules/figma/figma.js, src/modules/comparison/compare.js — tách yêu cầu, đọc Figma và đối chiếu.
- src/modules/planning/estimate.js, src/modules/export/export.js — chia task, estimate và xuất dữ liệu.
- sw.js — cache ứng dụng và thư viện đã tải.
- checks/ — kiểm tra các module thuần.
- samples/ — dữ liệu mẫu để thử nhanh.

## Quyền riêng tư

Dự án được lưu trong localStorage; dự án vượt hạn mức của trình duyệt chuyển sang IndexedDB. Nút tải Figma gọi Figma API. Chế độ AI thủ công không tự gửi dữ liệu. Chế độ Mac phân tích lần lượt mọi phần của nguồn được chọn sau khi xác nhận. Endpoint tùy chỉnh chỉ nhận phần đang xem. Nguồn đã chọn có thể chứa cả nội dung ngoài phạm vi task. Kiểm tra trước khi chia sẻ file xuất.

Giao diện hiển thị dung lượng ước tính của project đang lưu. Nếu trình duyệt hết dung lượng, hãy xuất JSON và giảm bớt tài liệu đã thêm.

## Checklist kiểm tay

- [ ] Nạp bộ mẫu, xem nguồn và kiểm tra liên kết màn.
- [ ] Kiểm tra DOCX, PDF, bảng, đoạn sau bảng và cảnh báo thiếu OCR.
- [ ] Thêm hai file Figma có màn trùng tên và kiểm tra node theo nguồn.
- [ ] Sửa tay một dòng đối chiếu, qua lại giữa các bước và xác nhận lựa chọn vẫn còn.
- [ ] Kiểm tra bước 5 với ba task nối tiếp 5 ngày và 9 ngày làm việc còn lại. Kết luận phải là Không kịp.
- [ ] Sửa ngày của một task rồi bấm Chia lại task; ngày đã sửa không bị ghi đè.
- [ ] Xuất Markdown, JSON và ZIP; mở JSON không thấy token, ZIP có PLAN.md, TASK-Tn.md và LOG.md.
- [ ] Tắt mạng, tải lại trang và xác nhận ứng dụng vẫn mở với file Markdown.
- [ ] Mở trên điện thoại hoặc cửa sổ hẹp; trang không tràn ngang và dark mode đọc được.
