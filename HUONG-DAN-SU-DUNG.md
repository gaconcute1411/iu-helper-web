# App Đăng ký hộ học phần – IU Helper chạy 5 Chrome (bản 2.0)

Bộ này gồm:
- Một app chạy trên máy bạn, có bảng điều khiển.
- Một web cho khách, đưa ra Internet qua Cloudflare.
- 5 cửa sổ Chrome riêng, mỗi cửa sổ cài sẵn tiện ích IU Helper 3.4.2. Các cửa sổ lần lượt nhận đơn.

Với mỗi đơn, slot làm theo thứ tự:
1. Dọn sạch cookie và dữ liệu trong slot.
2. Nạp mật khẩu của khách.
3. Để IU Helper đăng ký (hoặc làm khảo sát).
4. Chụp ảnh kết quả.
5. Xoá mật khẩu.
6. Dọn sạch lại, rồi nhận đơn kế tiếp.

## 1. Mở app
Bấm đúp **`Mo-App-5-Chrome.cmd`**. App mở:

| Địa chỉ | Dùng cho | Ai mở được |
|---|---|---|
| http://127.0.0.1:48200 | Bảng điều khiển (tự bật trong cửa sổ riêng) | Chỉ máy này |
| http://127.0.0.1:48300 | Web khách | Đưa ra Internet bằng Cloudflare Tunnel |

Trên bảng điều khiển, bấm **▶ Mở 5 slot Chrome**. Mỗi slot là một cửa sổ Chrome riêng: hồ sơ nằm trong `profiles\Profile_1..5`, đã tắt lưu mật khẩu.

Muốn tắt app: đóng cửa sổ đen (hoặc bấm Ctrl+C). Mật khẩu trong RAM mất theo. Đơn đăng ký chưa chạy sẽ chuyển sang "Cần xử lý – nhập lại mật khẩu".

## 2. Các tab trên bảng điều khiển
- **▶ Chạy**:
  - 5 slot và tiến độ từng slot.
  - Hàng đợi: Đang chờ / Chờ thanh toán / Cần xử lý / Hoàn tất.
  - Nút trên mỗi đơn: 💵 Đã nhận tiền, Miễn phí, ↩ Hoàn tiền, Chạy lại, Huỷ, Ảnh.
- **💰 Dòng tiền**:
  - Thu/chi hôm nay, tuần, tháng; lãi; công nợ (đơn chưa thu).
  - Biểu đồ 14 ngày và bảng 6 tháng.
  - Danh sách việc cần làm, ví dụ "đơn đã thu nhưng đang lỗi → hoàn tiền?".
  - Sổ thu chi: thêm khoản chi tay (tên miền, điện, cộng tác viên…), xuất CSV mở bằng Excel.
- **＋ Đơn tay**:
  - Nhập đơn cho khách nhắn riêng. Mật khẩu nhập 2 lần.
  - Có ô giá và ô "Đã thu tiền": tick vào thì ghi sổ luôn.
- **🎟 Mã đơn**:
  - Bán mã trả trước. Mã có giá; tick "đã trả tiền" thì tự ghi sổ thu.
  - Mỗi mã dùng được 1 lần.
- **🛡 Bảo vệ**: IP đang bị chặn (gỡ chặn, chặn tay), sự kiện đáng ngờ, các lớp bảo vệ đang bật.
- **🧰 Hộp đen**: mọi lỗi và sự kiện. Có nút **Xuất hộp đen** và **Chép tin nhắn cho Claude** (xem mục 6).
- **🗓 Lớp**:
  - Dán bảng lớp từ Edusoft (trang Đăng ký môn học → lọc môn → bôi đen → Ctrl+C) để web khách xếp lịch.
  - Làm mỗi kỳ một lần, có thể gộp nhiều môn.
- **⚙ Cài đặt**:
  - Giá đăng ký và giá khảo sát.
  - Ngân hàng + số tài khoản (để bật VietQR).
  - Turnstile, ngưỡng tự chặn IP.
  - Các mốc thời gian.

## 3. Thu tiền
**Cách A – VietQR, khách tự đặt.**
1. Vào Cài đặt, chọn ngân hàng, nhập số tài khoản và chủ tài khoản (KHÔNG DẤU), nhập giá.
2. Khách gửi đơn trên web. Web hiện mã QR với số tiền và nội dung `IUH <mã đơn>` điền sẵn.
3. Đơn nằm ở **Chờ thanh toán**. Trong thời gian này, máy **không bao giờ** đăng nhập tài khoản khách.
4. Bạn thấy tiền về thì bấm **💵 Đã nhận tiền**. App tự ghi sổ và đơn vào hàng đợi.
5. Quá hạn (mặc định 6 giờ) mà chưa nhận tiền thì đơn tự huỷ và mật khẩu bị xoá.

**Tự xác nhận tiền về (không cần bấm "Đã nhận tiền").**
1. Tạo tài khoản ở SePay (sepay.vn) hoặc Casso (casso.vn), liên kết đúng tài khoản ngân hàng đã nhập ở Cài đặt.
2. Ở ⚙ Cài đặt, bấm **🎲 Tạo khoá mới** ở ô "Khoá webhook ngân hàng", rồi bấm Lưu.
3. Trong SePay/Casso, thêm webhook:
   - Địa chỉ: `https://<tên miền web khách>/api/pay/webhook`.
   - SePay: chọn kiểu xác thực **API Key**, dán khoá vừa tạo.
   - Casso: dán khoá vào **Secure Token**.
   - (Tuỳ chọn) Muốn SePay chỉ gửi giao dịch có mã đơn: vào cấu trúc mã thanh toán của SePay, đặt tiền tố `IUH`, phần sau gồm 12 ký tự chữ và số (nội dung mẫu: `IUH20261218AB12`), rồi bật "Chỉ gửi khi có mã thanh toán" ở webhook.
4. Khi tiền về, app tìm `IUH <mã đơn>` trong nội dung chuyển khoản. Ngân hàng có viết hoa hay bỏ dấu cách vẫn khớp được.
   - **Đủ tiền**: đơn tự vào hàng đợi và tự ghi sổ.
   - **Chuyển thiếu**: đơn giữ ở "Chờ thanh toán", ghi số đã nhận. Đơn này không bị tự huỷ khi quá hạn.
   - **Chuyển dư**: đơn vẫn chạy, ghi chú số tiền cần hoàn.
   - **Tiền về sau khi đơn đã huỷ**, hoặc **không có mã đơn**: tiền vẫn vào sổ, rồi hiện ở bảng "🏦 Tiền về qua ngân hàng" để bạn bấm **Gán vào đơn** hoặc **Đã xử lý**.
   - Một giao dịch báo trùng nhiều lần chỉ ghi 1 lần. Tiền vào tài khoản khác hoặc tiền ra thì bỏ qua.

**Cách B – mã đơn trả trước.**
1. Khách trả tiền.
2. Bạn tạo mã ở tab Mã đơn, gửi mã cho khách.
3. Khách nhập mã khi đặt. Đơn chạy ngay.

MSSV khách nhập trên web được đối chiếu với bảng tiền tố ngành (docs/ke-hoach/mssv-prefix-doi-chieu.md). Web hiện "🎓 Ngành · Khoá", và tên ngành cũng hiện trên từng đơn trong bảng điều khiển. Tiền tố chưa có trong bảng thì ghi "chưa xác minh", không đoán.

## 4. Mật khẩu khách
- Trên web, khách nhập mật khẩu **2 lần**: cả hai ô đều ẩn, ô thứ hai không cho dán. Giống ô Tự đăng nhập của IU Helper.
- Trình duyệt khách **mã hoá** mật khẩu bằng khoá công khai RSA của app trước khi gửi. Gói mã hoá gắn với MSSV, quá 15 phút là hết hiệu lực. Khoá sinh mới mỗi lần mở app.
- Trong app, mật khẩu được giữ **mã hoá AES** trong RAM, không bao giờ ghi ra ổ đĩa, nhật ký hay hộp đen.
- Thời điểm xoá:
  - Đơn xong hoặc huỷ: xoá ngay.
  - Đơn lỗi: giữ tối đa 2 giờ để bấm Chạy lại.
  - Mọi đơn: tối đa 12 giờ.
- Sai mật khẩu: IU Helper dừng ngay, không thử lại. Khách vào **Tra cứu đơn** nhập lại mật khẩu là đơn chạy tiếp.

## 5. Đưa web khách lên Internet + chống spam/hacker
1. Cài cloudflared: `winget install Cloudflare.cloudflared`.
2. Có link ngay: bấm đúp **`Mo-Cloudflare-Tunnel.cmd`**. Muốn tên miền riêng thì tạo Named Tunnel trỏ vào `http://127.0.0.1:48300`.
3. **Chỉ** trỏ tunnel vào cổng 48300. Không bao giờ đưa cổng 48200 ra ngoài.
4. Bật thêm trên Cloudflare (miễn phí). Hướng dẫn chi tiết có ở Cài đặt:
   - **Turnstile** (ô "Tôi là người thật"): tạo widget, rồi dán Site key + Secret key vào Cài đặt.
   - **Bot Fight Mode**.
   - **WAF Rate limiting**: `/api/` 30 lần/phút/IP thì chặn 10 phút.
   - **Always Use HTTPS + HSTS**.
   - Khi đã chạy qua tunnel, tick "Chỉ nhận truy cập đi qua Cloudflare".
5. Lớp bảo vệ có sẵn trong app:
   - Giới hạn tốc độ theo IP.
   - Bẫy bot: ô ẩn, và từ chối form điền quá nhanh.
   - Tự chặn IP sau 12 lần đáng ngờ trong 15 phút (sai mã đơn, sai mã tra cứu, dính bẫy…).
   - Kiểm tra Origin; CSP chặn script lạ; không cho nhúng iframe.
   - Bảng điều khiển chống DNS-rebinding.

## 6. Hộp đen – báo lỗi cho Claude
App tự ghi vào `data\hop-den\YYYY-MM-DD.jsonl` (giữ 30 ngày): lỗi, đơn hỏng (kèm nhật ký IU Helper của slot), slot sập/tự mở lại, sự kiện bảo vệ, thanh toán. Mọi thứ đã che mật khẩu, token, liên hệ, số tài khoản và một phần MSSV.

Khi có lỗi:
1. Vào tab **🧰 Hộp đen**, bấm **📦 Xuất hộp đen**. File nằm ở `data\hop-den\xuat\hop-den-*.json`.
2. Bấm **💬 Chép tin nhắn cho Claude**, dán vào chat với Claude. Gửi kèm file, hoặc bảo Claude đọc thẳng thư mục `D:\EdusoftTool\Tool-Chay-Dang-Ky-Hoc-Phan\data\hop-den`.

Slot Chrome sập thì app tự mở lại (tối đa 3 lần / 10 phút). Quá mức đó thì app ghi lỗi đỏ vào hộp đen.

## 7. Những điều app KHÔNG làm
- Không đụng môn đã lưu (không bỏ tick, đổi nhóm, huỷ). Môn đã lưu ở nhóm khác yêu cầu thì dừng và báo.
- Không F5 liên tục: mở lại trang cách nhau ≥ 30 giây; tự đăng nhập lại tối đa 3 lần, cách nhau 45 giây.
- Không bịa thông tin cá nhân khi khảo sát (phiếu năm nhất: câu hỏi về bản thân để trống).
- Không giả thao tác người để né phát hiện.

## 8. Kiểm thử (dành cho Claude/nhà phát triển)
- `node tests\unit_app.js`: 82 kiểm tra (mã hoá, VietQR, webhook ngân hàng, MSSV → ngành, dòng tiền, chống spam, hộp đen, API), không cần Chrome. GitHub Actions (`.github/workflows/kiem-thu.yml`) tự chạy bộ này mỗi lần đẩy code hoặc mở PR.
- `tests\e2e_slots.js`, `tests\e2e_gate.js`: chạy với Chrome thật và Edusoft/qato giả (thư mục `mock` trong máy Claude), 60 + 5 kiểm tra.
