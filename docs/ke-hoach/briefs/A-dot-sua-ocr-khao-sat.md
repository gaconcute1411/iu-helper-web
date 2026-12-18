[IU HELPER] Việc A: 2 chỗ sửa trong repo iu-helper-web

Bạn viết code, mình duyệt rồi tự đưa vào repo.

Repo (công khai): https://github.com/gaconcute1411/iu-helper-web, nhánh main, commit 60a3805. Đọc HOP-DEN-CHO-CLAUDE.md (ghi chú kỹ thuật của dự án) trước, nhất là phần "Ràng buộc của chủ máy".

A1. OCR không tìm thấy dữ liệu ngôn ngữ
- Hiện trạng: eng.traineddata nằm ở thư mục gốc, nhưng extension/schedule/ocr.js (dòng 40 và 135) đọc langPath từ extension/schedule/vendor/.
- Việc cần làm: chuyển file vào extension/schedule/vendor/eng.traineddata, xoá bản ở thư mục gốc. Kiểm tra thêm manifest.json (web_accessible_resources nếu cần) và mọi chỗ khác nhắc tới đường dẫn này.

A2. Khảo sát hộ không được tự chấm điểm
- Hiện trạng: extension/survey/page_runner.js, hàm fillSingle, dùng pickVal() và rand() để tự chọn 4–5 điểm cho mọi câu đánh giá, còn likertPick() tự chọn mức đồng ý. Như vậy trái với ràng buộc "Không bịa thông tin khảo sát".
- Yêu cầu:
  1. Web khách (app/web/index.html + web.js, tab Khảo sát hộ): thêm lựa chọn BẮT BUỘC "Mức đánh giá của bạn" (1–5) cho câu chấm điểm và "Mức đồng ý của bạn" cho câu Likert. Thêm ô tuỳ chọn để ghi mức riêng cho từng môn (mã môn → mức). Thêm ô tick bắt buộc: "Tôi xác nhận đây là đánh giá của chính tôi."
  2. Truyền các lựa chọn này qua app/server.js (POST /api/orders), app/store.js (kiểm tra hợp lệ: số nguyên 1–5, tối đa 30 mã môn), chrome-orchestrator → cdp-slot → background.js dispatchSurvey → page_runner cfg. Đơn tay trong bảng điều khiển (app/public) cũng phải có các ô này.
  3. page_runner.js: bỏ hẳn mọi lựa chọn ngẫu nhiên. Câu chấm điểm dùng mức riêng của môn nếu có, không có thì dùng mức chung. Câu Likert dùng mức đồng ý khách chọn. Đơn thiếu lựa chọn thì không điền, báo lỗi "Thiếu mức đánh giá của khách".
  4. Đơn cũ đã lưu không có trường mới: khi chạy lại phải chuyển sang "Cần xử lý" để khách bổ sung, không tự chấm.
- Không đổi: luồng câu thông tin (factQs, FY preset), giá, thanh toán, bảo mật mật khẩu.

Kiểm thử
- Thêm ca vào tests/unit_app.js: đơn khảo sát thiếu mức → bị từ chối; mức 0 hoặc 6 → bị từ chối; đơn hợp lệ giữ đúng mức sau khi lưu.
- Chạy `node tests/unit_app.js`, dán kết quả thật. Không chạy được thì ghi rõ "CHƯA CHẠY", không ghi đạt.

Cách trả kết quả
- Một bản diff (git unified diff) so với commit 60a3805, hoặc nội dung đầy đủ của từng file đã sửa, kèm đường dẫn.
- Danh sách file đã đổi, mỗi file một câu nói vì sao đổi.
- Không push, không tạo repo mới, không đụng tài khoản Edusoft thật.
