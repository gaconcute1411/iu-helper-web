# Prompt kiểm tra cuối (một lần, toàn bộ nhánh)

> Dùng sau khi mọi việc đã gộp vào nhánh `ctdt-gio-hang`. Dán prompt này vào GPT hoặc giao cho một trợ lý Claude, kèm tệp `iu-helper-web-ctdt-kiem-tra.zip` (kho git đầy đủ).
>
> Người kiểm tra **chỉ đọc và chạy kiểm thử, không sửa code**. Sửa lỗi là việc của một lượt riêng sau đó.

## 1. Bối cảnh

IU Helper Web là dịch vụ trả phí đăng ký học phần hộ sinh viên HCMIU.
- Khách vào `https://iuhelper.id.vn` (sau Cloudflare), đọc CTĐT, chọn môn vào giỏ, nhập ngày đăng ký chính thức, quét VietQR trả tiền (SePay báo về qua webhook).
- Đúng 08:00 ngày đó, máy Windows của chủ dự án dùng 5 Chrome có tiện ích IU Helper để đăng nhập Edusoft và đăng ký hộ.
- Mật khẩu Edusoft của khách được mã hoá trong két trên ổ D cho tới khi xong.

Một sai sót ở đây nghĩa là: khách trả tiền mà đơn không chạy, lộ mật khẩu sinh viên, hoặc huỷ mất môn khách đã đăng ký. Hãy kiểm tra với tâm thế đó.

## 2. Tài liệu chuẩn

- Thiết kế đã duyệt: `docs/superpowers/specs/2026-12-18-dang-ky-ho-theo-ctdt-design.md`.
- Kế hoạch: `docs/superpowers/plans/2026-12-18-dang-ky-ho-theo-ctdt.md`, gồm Global Constraints, Review Focus và 12 việc.
- Hợp đồng API giữa web và máy chủ: mục 5 của `docs/superpowers/prompts/gpt-viec-1-8.md`.
- Nhật ký quyết định của người điều phối: `docs/superpowers/QUYET-DINH.md` (các dòng `Ruling:`). Mỗi quyết định ở đây có hợp lý không? Cái nào cần sửa trước khi chạy thật?

Phạm vi cần xem: `git diff 1e2aebd..ctdt-gio-hang`. Dùng `git log --oneline 1e2aebd..ctdt-gio-hang` để xem danh sách commit.

## 3. Chạy kiểm thử trước

Node 22, không cần cài gì. Chạy lần lượt và ghi kết quả dòng cuối của từng bộ:

```
node tests/unit_app.js        node tests/unit_tunnel.js     node tests/unit_chiu_tai.js
node tests/unit_gio.js        node tests/unit_cart.js       node tests/unit_ket.js
node tests/unit_iugen.js      node tests/unit_dieu_phoi.js  node tests/unit_gio_api.js
node tests/ui_gio.js          node tests/e2e_ctdt.js        node tests/e2e_slots.js   node tests/e2e_gate.js
```

Hai bộ `ui_gio`, `e2e_*` cần Google Chrome; `e2e_*` còn cần Python 3 và quyền mở cổng 443 trên 127.0.0.2. Không chạy được thì ghi "không chạy được: lý do", đừng bỏ qua im lặng.

## 4. Những điểm phải soi (theo thứ tự ưu tiên)

1. **Mật khẩu khách.** Không có ở dạng rõ trên đĩa, trong nhật ký, hộp đen, ảnh chụp bằng chứng, phản hồi API, `localStorage`/`sessionStorage`, URL hay console. Két dùng AES-256-GCM với IV riêng mỗi lần ghi và AAD = mã đơn. Khoá được bọc DPAPI. Lỗi mở khoá **không** ghi đè tệp khoá. Két bị xoá đúng các lúc: đơn xong / đã xử lý / huỷ / hoàn tiền / hết hạn thanh toán / quá 3 ngày sau ngày chọn / đọc CTĐT mà không mua sau 24 giờ.
2. **Tiền.** Đếm suất và chặn trùng MSSV phải chạy tuần tự cùng lúc tạo đơn (hai yêu cầu song song không lọt cả hai). Trả thiếu, trả thừa, trả hai lần, trả sau khi hết hạn. QR phần còn thiếu đúng số tiền. Số tiền giỏ khớp giữa báo giá và đơn. Máy chủ tự tính giá, không tin số tiền từ trình duyệt.
3. **Ngày giờ.** Chạy 08:00 giờ +07:00 dù máy để múi giờ nào. Từ chối sau 06:00 của chính ngày đó, ngày đã qua, quá 60 ngày. Đổi ngày khi Edusoft báo "ngoài thời gian đăng ký" thì không mất tiền, không mất két.
4. **Không đụng môn khách đã lưu trên Edusoft.** Không có đường nào bỏ tích, huỷ, đổi nhóm môn đã lưu. Không tải lại trang liên tục (mỗi lần lọc môn khi lấy danh sách lớp cách ≥ 4 giây; đọc CTĐT sai mật khẩu không thử lại).
5. **Thứ tự chạy.** Đơn đăng ký tới giờ luôn được ưu tiên hơn việc đọc CTĐT hay lấy lớp. Đến 08:00, ai trả tiền trước chạy trước. Việc phụ không chiếm slot sát giờ chạy. Đọc CTĐT treo thì sau 90 giây giải phóng slot.
6. **API công khai.** Mọi tuyến mới chỉ nhận qua Cloudflare khi `requireCloudflare` bật. Có giới hạn tốc độ: đọc CTĐT 3 lần/ngày/MSSV và 10 lần/giờ/IP. Quá tải trả 429 nhưng không chặn IP dùng chung; dò mã tra cứu thì bị chặn. Tuyến của bảng điều khiển (lấy danh sách lớp…) không truy cập được từ cổng web khách. Kiểm tra dữ liệu đầu vào (mã môn, số TC, số môn ≤ 15, ngày).
7. **Web khách.** Mọi chữ đưa vào HTML đều qua `esc()`. Popup chỉ hiện khi thật sự `paid`/`free`. Khung 375 px không cuộn ngang. Web gọi đúng tên trường của hợp đồng API, và máy chủ trả đúng những trường đó (đối chiếu hai bên).
8. **Khởi động lại app** giữa lúc trả tiền và 08:00: đơn vẫn chạy được nhờ két; két không mở được thì đơn chuyển "cần nhập lại mật khẩu" và bảng điều khiển cảnh báo đỏ, không chạy với mật khẩu rỗng.
9. **Chất lượng.** Code trùng lặp, hàm quá dài, tên sai nghĩa, kiểm thử chỉ kiểm hàm giả mà không kiểm hành vi thật, phần làm thừa ngoài spec.

## 5. Cách báo cáo

Trả về **một danh sách lỗi**, xếp từ nặng tới nhẹ. Mỗi lỗi gồm:

- **Mức:** Nghiêm trọng (mất tiền / lộ mật khẩu / huỷ môn / đơn không chạy) · Quan trọng (sai spec, sai hợp đồng API, lỗi ở tình huống thường gặp) · Nhỏ.
- **Vị trí:** `tệp:dòng`.
- **Tình huống gây lỗi:** dữ liệu vào cụ thể → kết quả sai cụ thể.
- **Cách sửa gợi ý:** 1–2 câu.

Sau danh sách:
- Bảng kết quả kiểm thử ở mục 3.
- Nhận xét về từng quyết định trong `QUYET-DINH.md` (giữ / nên đổi).
- Kết luận một dòng: **ĐỦ ĐIỀU KIỆN chạy thử thật** hoặc **CHƯA – phải sửa các lỗi Nghiêm trọng/Quan trọng trước**.

Không báo lỗi khi bạn chưa đọc tới chỗ code liên quan. Chỗ nào không kiểm được thì ghi rõ "chưa kiểm được: …".
