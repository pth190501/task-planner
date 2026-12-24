# Task Planner V9

Ứng dụng web tĩnh. Chọn **Dùng bộ mẫu** để tạo một dự án riêng. V9 đọc bản V6–V8 cũ và lưu theo ID dự án mới. Nên xuất JSON trước khi đổi trình duyệt.

## Sáu khu vực

1. Thêm nguồn và nhóm. Nhập mỗi dòng một người, ví dụ `An - Dev` và `Bình - QC`.
2. Duyệt yêu cầu và các đoạn chưa gán, xác nhận nhánh, điều kiện và lỗi. Kết quả cục bộ dựa trên mẫu câu.
3. Thêm từng file Figma. Để so chữ cần dữ liệu TEXT hoặc labels. Liên kết thêm màn ở từng dòng.
4. Xác nhận câu hỏi BA, duyệt các case và ghi từng lần chạy theo nền tảng.
5. Rà task, phụ thuộc và tiến độ. Lịch bắt đầu sau hôm nay, mỗi phụ thuộc bàn giao sang ngày tiếp theo. Dùng định dạng YYYY-MM-DD cho ngày nghỉ.
6. Xuất Markdown, Mermaid, Excel, ZIP hoặc JSON.

## Agent tùy chọn

Chọn nguồn, xem từng phần và sao chép prompt. Dán JSON đúng schema rồi chọn đề xuất. Chỉ hoàn tác lần áp dụng gần nhất khi chưa sửa thêm trong phiên.

API cần endpoint HTTPS. Local dùng HTTP hoặc HTTPS trên loopback. Dịch vụ do người dùng cấu hình phải hỗ trợ CORS cho origin của app, nhận POST JSON `{provider,model,effort,prompt}` và trả thẳng JSON theo schema trong prompt. Chưa kèm dịch vụ hoặc adapter riêng cho từng nhà cung cấp. Cấu hình thông tin xác thực phía dịch vụ. Không dán khóa vào URL, prompt hay nguồn tài liệu.

## Định dạng và giới hạn

Hỗ trợ PDF, DOCX, XLSX, XLS, CSV, PPTX, Markdown, TXT, JSON và HTML. File DOC/PPT cũ cần lưu lại thành DOCX/PPTX. PDF scan chưa có OCR; tool sẽ báo cần OCR và người dùng có thể dán nội dung đọc được.

Thư viện đọc file được tải từ cdnjs khi cần. Sau khi trình duyệt tải thư viện, service worker có thể dùng bản cache khi offline.

## Dữ liệu Figma

Có thể dùng một trong ba cách:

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
- src/styles/ui.css — giao diện sáng/tối và responsive.
- src/app.js, src/modules/sources/ingest.js — điều phối ứng dụng và đọc file.
- src/modules/requirements/reqparse.js, src/modules/figma/figma.js, src/modules/comparison/compare.js — tách yêu cầu, đọc Figma và đối chiếu.
- src/modules/planning/estimate.js, src/modules/export/export.js — chia task, estimate và xuất dữ liệu.
- sw.js — cache ứng dụng và thư viện đã tải.
- checks/ — kiểm tra các module thuần.
- samples/ — dữ liệu mẫu để thử nhanh.

## Quyền riêng tư

Dự án được lưu trong localStorage. Nút tải Figma gọi Figma API. Chế độ AI thủ công không tự gửi dữ liệu. Chế độ kết nối chỉ gửi phần đã chọn sau xác nhận. Nguồn đã chọn có thể chứa cả nội dung ngoài phạm vi task. Kiểm tra trước khi chia sẻ file xuất.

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
