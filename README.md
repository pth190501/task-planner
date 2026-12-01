# Task Planner V8

Công cụ chạy trong trình duyệt để biến tài liệu và Figma thành kế hoạch công việc, không cần backend.

Có thể chọn **Dùng bộ mẫu** ở bước Tài liệu để xem nhanh toàn bộ luồng. Dữ liệu dự án V6/V7 được chuyển sang V8 và giữ lại bản cũ làm dự phòng; token Figma vẫn ở khóa localStorage riêng hiện có.

## Luồng 3 bước

1. Tài liệu: thả hoặc chọn tài liệu, thêm danh sách màn Figma và thành viên.
2. Đối chiếu: xem yêu cầu khớp, cần xác nhận hoặc thiếu màn; sửa màn và ghi chú trực tiếp.
3. Task & Estimate: xem task theo màn/yêu cầu, chia người, chỉnh ngày công, đặt phụ thuộc và xem đường găng rồi xuất kết quả.

Đường găng tính trên ngày công ước tính và quan hệ phụ thuộc; chưa cân bằng lịch theo năng lực từng người.

Đường găng dùng ngày công ước tính và các quan hệ phụ thuộc; chưa cân bằng lịch theo năng lực từng người.

## Định dạng và giới hạn

Hỗ trợ PDF, DOCX, XLSX, XLS, CSV, PPTX, Markdown, TXT, JSON và HTML. File DOC/PPT cũ cần lưu lại thành DOCX/PPTX. PDF scan chưa có OCR; tool sẽ báo cần OCR và người dùng có thể dán nội dung đọc được.

Thư viện đọc file được tải từ cdnjs khi cần. Sau khi trình duyệt tải thư viện, service worker có thể dùng bản cache khi offline.

## Dữ liệu Figma

Có thể dùng một trong ba cách:

1. Dán JSON từ Figma REST.
2. Dán output metadata của Figma MCP hoặc danh sách tên màn, mỗi dòng một tên.
3. Dán link Figma và token Personal Access Token rồi chọn Tải danh sách màn.

Token chỉ lưu trong localStorage trên máy và không được đưa vào JSON, Markdown hoặc ZIP xuất ra.

## Chạy và kiểm tra

Trong thư mục dự án, chạy python3 -m http.server 8080 rồi mở http://localhost:8080.

Chạy các kiểm tra bằng:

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

- index.html — giao diện ba bước.
- ui.css — giao diện sáng/tối và responsive.
- app.js, ingest.js — điều phối ứng dụng và đọc file.
- reqparse.js, figma.js, compare.js — tách yêu cầu, đọc Figma và đối chiếu.
- estimate.js, export.js — chia task, estimate và xuất dữ liệu.
- sw.js — cache ứng dụng và thư viện đã tải.
- checks/ — kiểm tra các module thuần.
- samples/ — dữ liệu mẫu để thử nhanh.

## Quyền riêng tư

Tài liệu, Figma, token và kế hoạch được xử lý trong trình duyệt và lưu trên máy. Ứng dụng không gửi dữ liệu lên backend và không gọi API AI. Dữ liệu chỉ được gửi tới Figma khi người dùng chủ động bấm Tải danh sách màn.

Giao diện hiển thị dung lượng ước tính của project đang lưu. Nếu trình duyệt hết dung lượng, hãy xuất JSON và giảm bớt tài liệu đã thêm.

## Checklist kiểm tay

- [ ] Chọn **Dùng bộ mẫu**; URD và danh sách Figma được nạp, rồi bước Đối chiếu hiện 7 màn (5 màn gốc, 4 trạng thái).
- [ ] Thả samples/URD-mau.md và samples/tasklist-mau.csv; cả hai hiện Đã đọc.
- [ ] Thả một PDF và một DOCX thật; nội dung đọc được và nút Xem có phần xem trước.
- [ ] Dán samples/figma-danh-sach.txt; hiện Đã nhận 7 màn (5 màn gốc, 4 trạng thái).
- [ ] Ở bước 2, Đăng nhập bằng OTP khớp Login; Đổi gói cước thiếu Figma; Onboarding chưa có trong tài liệu; có câu hỏi tương ứng.
- [ ] Sửa tay một dòng đối chiếu, qua lại giữa các bước và xác nhận lựa chọn vẫn còn.
- [ ] Ở bước 3 có task màn, task API cho đổi gói, task chờ xác nhận Onboarding và task Ghép nối & kiểm thử; tổng ngày và verdict hiện đúng.
- [ ] Sửa ngày của một task rồi bấm Chia lại task; ngày đã sửa không bị ghi đè.
- [ ] Xuất Markdown, JSON và ZIP; mở JSON không thấy token, ZIP có PLAN.md, TASK-Tn.md và LOG.md.
- [ ] Tắt mạng, tải lại trang và xác nhận ứng dụng vẫn mở với file Markdown.
- [ ] Mở trên điện thoại hoặc cửa sổ hẹp; trang không tràn ngang và dark mode đọc được.
