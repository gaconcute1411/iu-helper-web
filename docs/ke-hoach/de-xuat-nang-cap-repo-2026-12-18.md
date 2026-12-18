# Đề xuất nâng cấp iu-helper-web (18/12/2026)

Đã đọc repo gaconcute1411/iu-helper-web (commit 60a3805) và chạy `node tests/unit_app.js`: **55/55 đạt**. Chưa sửa gì trong repo.

## Hiện trạng: bản của bạn đã gần đúng thiết kế 8 ảnh
- Web khách (cổng 48300): 4 tab Xếp lịch / Đặt đăng ký / Khảo sát hộ / Tra cứu đơn, bảng giá, VietQR, FAQ.
- Bảng điều khiển (cổng 48200): 5 slot Chrome, hàng đợi, Dòng tiền, Đơn tay, Mã đơn, Bảo vệ, Hộp đen, Lớp, Cài đặt.
- Bảo mật làm tốt: mật khẩu mã hoá RSA từ trình duyệt và AES trong RAM, không ghi ra đĩa; tra cứu đơn cần token 24 byte; chặn Origin lạ và DNS rebinding; Turnstile; tự chặn IP.
- Extension IU Helper 3.4.2 có sẵn lộ trình theo CTĐT đọc từ Edusoft (`roadmap.js`).

Bản này tốt hơn hẳn các bản dot làm. Nên lấy repo này làm gốc, rồi đưa phần việc hay của dot (tài khoản, CTĐT K23–K26, danh mục ngành) vào.

## Lỗi và điểm lệch cần sửa trước
1. **OCR ảnh thời khoá biểu sẽ hỏng.** `eng.traineddata` đang nằm ở thư mục gốc, nhưng `extension/schedule/ocr.js` lại đọc từ `extension/schedule/vendor/`. Có lẽ file bị đặt sai chỗ lúc upload lên GitHub. Cách sửa: chuyển file vào đúng thư mục.
2. **Khảo sát hộ đang tự chấm điểm.** `survey/page_runner.js` tự chọn 4–5 điểm (có ngẫu nhiên) cho mọi câu đánh giá giảng viên hay môn học rồi nộp. Như vậy là trái với chính quy tắc "Không bịa thông tin khảo sát" trong HOP-DEN-CHO-CLAUDE.md. Đề xuất: trên web, khách tự chọn mức đánh giá cho từng môn hoặc giảng viên (hoặc ít nhất là một mức chung do họ chọn), tool chỉ điền đúng những gì khách đã chọn.
3. **Dữ liệu đang lưu bằng file JSON** (`orders.json`, `ledger.json`…), chưa có tài khoản người dùng như bạn đã yêu cầu dot.

## Đề xuất mở rộng (xếp theo mức đáng làm)
1. **Tài khoản và CSDL chuẩn hoá** (ý tưởng đăng nhập/đăng ký của bạn). Dùng `node:sqlite` có sẵn trong Node 22 nên không cần cài thêm gì. Gồm các bảng users, profiles (ngành, khoá, hệ, mã lớp ITITIU25…), programs, courses, curriculum_items, prerequisites, orders, payments, ledger_entries. Đạt 3NF, có khoá ngoại và chỉ mục. Chuyển dữ liệu JSON cũ sang mà không mất đơn. Mật khẩu tài khoản IU Helper băm bằng scrypt, tách hẳn khỏi mật khẩu Edusoft.
2. **Câu hỏi lần đầu + gợi ý môn theo CTĐT.** Người dùng chọn ngành, khoá, hệ; hệ thống suy ra mã lớp; hiện bảng CTĐT và gợi ý môn kỳ tới (dùng lại logic `roadmap.js` cùng dữ liệu K23–K26 dot đã gom). Ngành nào chưa có nguồn thì ghi rõ, không đoán.
3. **Nối 3 bước thành một luồng:** Gợi ý môn → Xếp lịch (chính + 2 dự phòng) → bấm "Đặt đăng ký" là kế hoạch tự điền sẵn. Đây là điểm khác biệt chính so với IUGen và là chỗ dễ bán dịch vụ trả phí nhất.
4. **Tự xác nhận chuyển khoản.** Hiện bạn phải tự bấm "Đã nhận tiền". Có thể nối webhook báo giao dịch ngân hàng (ví dụ SePay hoặc Casso), khớp theo nội dung `IUH <mã đơn>`, có xử lý chuyển thiếu và chuyển trùng.
5. **Tài khoản gắn với đơn.** Xem lịch sử đơn, nhập lại mật khẩu khi sai, nhận báo khi đơn xong (email).
6. **Sự kiện điểm rèn luyện.** Bước 1: trang sự kiện do bạn đăng trong bảng điều khiển. Bước 2 (nếu muốn): đọc mail Outlook mà sinh viên tự chuyển tiếp. Cần bạn chọn cách lấy dữ liệu.
7. **Hỏi đáp chọn môn.** Câu hỏi thường gặp theo ngành, kèm điều kiện tiên quyết lấy từ CTĐT.
8. **Vận hành.** Web khách đang chạy trên máy bạn qua Cloudflare Tunnel, máy tắt là web tắt. Nên có trang báo "đang bảo trì" khi máy offline, và GitHub Actions tự chạy `tests/unit_app.js` mỗi lần push.

## Một rủi ro nên biết
Dịch vụ giữ mật khẩu Edusoft của khách và đăng ký thay có thể trái quy định của trường. Khách có thể bị khoá tài khoản, và trách nhiệm sẽ đổ về bạn. Phần bảo mật hiện đã làm tốt; nên thêm điều khoản, để khách xác nhận đồng ý trước khi đặt.
