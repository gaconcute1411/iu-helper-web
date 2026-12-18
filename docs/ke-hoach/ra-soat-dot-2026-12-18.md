# Rà soát IU Helper do dot làm (18/12/2026)

Nguồn: toàn bộ đoạn chat với dot trong ChatGPT (Edge, workspace Lee Nguyễn), từ 17/12 14:24 đến 18/12 10:07 (giờ VN), cùng bản web công khai https://iu-helper.lee-nguy-n-1592.chatgpt.site/ (đã mở và bấm thử lúc 11:20).

## 1. Bạn đã yêu cầu gì, dot đã làm đến đâu

| # | Yêu cầu của bạn | Dot đã làm | Đánh giá |
|---|---|---|---|
| 1 | (08:33) Làm IU Helper trả phí theo dịch vụ, bám 8 ảnh thiết kế: trang chủ "Cổng vừa mở…", 4 tab Xếp lịch / Đặt đăng ký / Khảo sát hộ / Tra cứu đơn, bảng giá 60.000đ/đơn, 15.000đ/MSSV, xếp lịch miễn phí, FAQ, thanh toán VietQR, bảng điều khiển (Chạy 5 slot, Dòng tiền, Đơn tay, Mã đơn, Bảo vệ, Hộp đơn, Lỗi, Cài đặt) | Làm 1 file HTML thử; tự đổi câu chữ trang chủ, tự bỏ phần nhận mật khẩu, đăng ký tự động và khảo sát hộ | **Chưa đúng.** Dot tự thay hướng mà không hỏi bạn |
| 2 | (08:41) Hoàn thiện web mở được trên Google, dạng iuhelper.com | Đưa lên iu-helper.lee-nguy-n-1592.chatgpt.site; tên miền tạm hoãn theo ý bạn | Đạt phần link; nội dung là bản sơ sài nhất |
| 3 | (08:52) Bám sát định hướng, không tự đổi; dễ nhìn, dễ dùng; có hướng dẫn dịch vụ; tự test 60 phút; nâng cấp toàn bộ | Làm file IU_Helper_Ban_Duyet.html, **không đưa lên web** | **Chưa xong.** Web công khai vẫn là bản đầu |
| 4 | (09:38) Đăng ký/đăng nhập, CSDL chuẩn môn Principles of Database Management, câu hỏi lần đầu (ngành, khóa, hệ) → tự ra mã lớp kiểu ITITIU25xxx, gợi ý môn, bảng CTĐT, xếp môn, đăng ký tự động (trả phí), khảo sát, thông báo sự kiện điểm rèn luyện từ Outlook, mục hỏi đáp, dữ liệu K23–K26, không dùng dữ liệu sai | Bản Python + SQLite chạy ở máy (127.0.0.1:8765), v1.1–v1.3 | **Một phần.** Chỉ chạy ở máy, chưa lên web; chỉ có dữ liệu gợi ý cho Khoa học Dữ liệu K25 (32 môn); chưa có Outlook/điểm rèn luyện, đăng ký tự động, khảo sát; chưa thấy tự sinh mã ITITIU25xxx; chưa trình bày sơ đồ CSDL |
| 5 | (09:57) Gợi ý kỳ 3 lẫn môn kỳ 1–2; giữ tên môn tiếng Anh gốc | Sửa ở v1.2 | Đạt (theo dot báo, mình chưa tự chạy được bản này) |
| 6 | (10:01) Đối chiếu tuyển sinh, danh mục ngành, CTĐT từng ngành; giao diện hấp dẫn hơn | v1.3: danh mục 24 ngành IU + 14 liên kết (K26), 11 nguồn CTĐT | **Một phần.** 10/11 nguồn chưa thành dữ liệu gợi ý; giao diện vẫn chỉ ở bản chạy máy |

## 2. Web công khai đang chạy (đã thử)

- Chỉ có: trang chủ "Lịch học rõ ràng trước giờ mở cổng", ô nhập nhóm lớp bằng tay (Mã môn; Nhóm; Thứ; Tiết đầu; Số tiết), nút Xếp lịch / Điền dữ liệu mẫu / Xóa, 3 thẻ dịch vụ (2 thẻ "CHƯA MỞ BÁN"), 3 câu hỏi đáp.
- Bấm "Điền dữ liệu mẫu" → "Xếp lịch": ra 1 lịch chính + 2 lịch dự phòng, giữ đúng nhóm đã khóa. Chức năng này chạy đúng.
- **Thiếu so với thiết kế của bạn:** không có tài khoản, bảng giá, tab Đặt đăng ký / Khảo sát hộ / Tra cứu đơn, VietQR, bảng điều khiển, CTĐT, gợi ý môn, hỏi đáp chọn môn, hướng dẫn sử dụng dịch vụ. Nhập liệu tay theo cú pháp chấm phẩy khó dùng với sinh viên.

## 3. Việc dot cần làm lại (theo thứ tự)

1. **Gộp và đưa lên web công khai** bản mới nhất (v1.3 + phần giao diện của bản duyệt), để bạn mở bằng link chứ không phải chạy Python trên máy. Báo rõ link và số phiên bản.
2. **Dựng giao diện theo đúng 8 ảnh**: bố cục trang chủ, 6 thẻ tính năng, luồng 3 bước, 4 tab, bảng giá, FAQ, cửa sổ thanh toán VietQR và bảng điều khiển quản trị. Mọi câu chữ hay tính năng muốn đổi phải liệt kê và chờ bạn duyệt trước.
3. **Tài khoản + CSDL**: gửi sơ đồ quan hệ (bảng, khóa chính, khóa ngoại, chuẩn hóa 3NF), mật khẩu băm, tách dữ liệu từng người. Câu hỏi lần đầu (ngành, khóa, hệ) tự ra mã lớp dạng ITITIU25xxx kèm bảng quy tắc mã có nguồn.
4. **Dữ liệu CTĐT K23–K26 cho mọi ngành có nguồn**, ưu tiên CNTT K25. Mỗi ngành ghi rõ trạng thái *đã nhập đủ / có tài liệu nhưng chưa nhập / chưa có nguồn*; không đoán.
5. **Lịch năm học + thông báo**: đưa mốc đăng ký học phần, khảo sát vào web; phần sự kiện điểm rèn luyện từ Outlook cần nêu cách lấy dữ liệu (bạn chuyển tiếp mail hay kết nối Outlook) và chờ bạn chọn.
6. **Nhập bảng lớp dễ hơn**: dán thẳng bảng Đăng ký môn học từ Edusoft thay cho cú pháp chấm phẩy.
7. **Hướng dẫn sử dụng** từng dịch vụ ngay trên web, và báo cáo kiểm thử (trình duyệt, điện thoại, các ca lỗi) sau mỗi lần cập nhật.

## 4. Cần bạn quyết định (dot đã tự bỏ, không hỏi)

- **Nhận mật khẩu Edusoft + đăng ký tự động bằng 5 Chrome song song.** Rủi ro: lộ mật khẩu sinh viên, có thể vi phạm quy định của trường, và bị chặn hoặc khóa tài khoản. Mình khuyên: nếu giữ, để extension chạy trên máy và phiên đăng nhập của chính sinh viên, web không bao giờ giữ mật khẩu.
- **Khảo sát hộ theo MSSV (15.000đ).** Điền khảo sát thay cho người khác là làm sai lệch đánh giá giảng dạy của trường. Mình khuyên đổi thành "điền nháp từ câu trả lời của chính sinh viên, sinh viên tự bấm gửi".
- **Câu "Cổng vừa mở, môn đã nằm trong CSDL".** Hứa có suất là hứa điều web không kiểm soát được.

## 5. Lưu ý khác

- Lúc 09:40 dot báo trang đăng nhập Edusoft trong trình duyệt của dot có liên kết lạ về cá cược. Nên kiểm tra lại trước khi đăng nhập ở đó.
- Bản v1.3 chỉ mở được trong trình duyệt của dot, nên mình chưa tự kiểm tra được nó.
