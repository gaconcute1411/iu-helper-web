# App Đăng ký hộ học phần – IU Helper chạy 5 Chrome (bản 2.2)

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
- Trình duyệt khách **mã hoá** mật khẩu bằng khoá công khai RSA của app trước khi gửi. Gói mã hoá gắn với MSSV, quá 15 phút là hết hiệu lực.
- **Đơn đặt theo CTĐT (bản 2.2):** mật khẩu được cất trong **két** `data\ket\` trên ổ D, mã hoá AES-256-GCM, mỗi đơn một tệp. Khoá của két được Windows (DPAPI) khoá theo tài khoản Windows của bạn, nên chép thư mục `data` sang máy khác hay tài khoản khác cũng không mở được.
- Két tự xoá mật khẩu (ghi đè rồi xoá tệp) khi:
  - đơn Hoàn tất, Đã xử lý, Huỷ, Hoàn tiền, hoặc hết hạn thanh toán;
  - chậm nhất 3 ngày sau ngày đăng ký khách chọn;
  - khách chỉ Đọc CTĐT mà không mua: sau 24 giờ.
- Đơn kiểu cũ (dán danh sách môn) vẫn giữ mật khẩu mã hoá trong RAM như trước: xong/huỷ xoá ngay, lỗi giữ tối đa 2 giờ, mọi đơn tối đa 12 giờ.
- Sai mật khẩu: IU Helper dừng ngay, không thử lại. Khách vào **Tra cứu đơn** nhập lại mật khẩu là đơn chạy tiếp (đơn giỏ vẫn chạy đúng 08:00 ngày đã chọn).
- Két bị khoá (băng đỏ trên bảng điều khiển, ví dụ khi đổi tài khoản Windows): các đơn giỏ chuyển "cần nhập lại mật khẩu", máy không bao giờ chạy với mật khẩu rỗng.

## 4b. Đăng ký hộ theo CTĐT (bản 2.2)
**Khách làm gì trên web (tab Đặt đăng ký):**
1. ⭐ Đọc CTĐT tự động: nhập MSSV + mật khẩu 2 lần. Một slot rảnh đăng nhập Edusoft của khách, chỉ đọc trang Xem CTĐT rồi đăng xuất (tối đa 3 lần/ngày mỗi MSSV, 10 lần/giờ mỗi IP).
   - Hoặc 📷 **Gửi ảnh CTĐT**: khách chụp 1–6 ảnh trang Xem CTĐT; trình duyệt của khách tự quét chữ (ảnh không gửi lên máy chủ). Cách này luôn bật, kể cả khi tắt Đọc CTĐT tự động. Môn cải thiện qua đường ảnh được tính giá môn chính (máy chủ không xác minh được "đã học"). Lần đầu trình duyệt tải ~7 MB thư viện đọc chữ.
2. Bảng môn: tích môn chưa học vào giỏ; môn học cải thiện gõ mã vào ô riêng (chỉ nhận môn CTĐT ghi là đã học).
3. Giỏ hàng: số tiền, thời khoá biểu dự kiến, **ngày đăng ký chính thức** của khoá mình (máy chạy lúc 08:00 ngày đó) + ô xác nhận ngày.
4. Thanh toán VietQR, hạn 30 phút (máy chờ thêm 15 phút ân hạn rồi mới huỷ). Tiền về là hiện popup thành công.

**Bạn làm gì:**
- **Cài đặt** (lần đầu sau khi cập nhật, web **tạm đóng nhận đơn giỏ** cho tới khi bạn nhập đủ): Giá mỗi môn, Giá môn cải thiện (để 0 = tính bằng giá môn chính), Suất mỗi ngày (mặc định 25), Hạn thanh toán giỏ (30 phút), Bật Đọc CTĐT tự động, Kiểm tra mật khẩu lúc 20:00 hôm trước, và thông tin ngân hàng. Nên đặt **Thời gian tối đa mỗi đơn = 12 phút** (Edusoft mở trễ thì máy thử lại khoảng 5 phút trước khi báo Sai ngày).
- **Trước mỗi ngày đăng ký – lấy danh sách lớp:** tab Chạy → bấm **Giữ slot cho chủ** trên một slot, mở slot đó, tự đăng nhập Edusoft bằng tài khoản của bạn. Sang tab **Lớp** → **Điền các môn còn thiếu** → **Lấy danh sách lớp** (mỗi môn cách nhau ~5 giây). Slot đang giữ không nhận việc của khách; xong thì bỏ giữ.
  - Hoặc dán bảng lớp từ Edusoft vào ô ở tab Lớp: nhận cả kiểu dán thô lẫn kiểu dán của IUGen.
  - Băng đỏ "môn chưa có danh sách lớp" trên tab Chạy / bảng Các ngày có đơn nghĩa là có khách đã trả tiền cho môn chưa có lớp: lấy lớp cho các mã đó trước 08:00. Tới giờ vẫn không có lớp thì môn đó bị bỏ qua và đơn chuyển Cần xử lý để bạn hoàn tiền môn đó.
- **20:00 hôm trước:** máy tự đăng nhập thử từng đơn của ngày mai (cách nhau ≥ 5 giây, chỉ đăng nhập rồi thoát). Sai mật khẩu → đơn Cần xử lý, khách nhập lại trên trang Tra cứu.
- **08:00:** đơn chạy theo thứ tự ai đặt trước chạy trước; 5 slot đầu chạy ngay, còn lại nối tiếp.
- **Edusoft báo ngoài thời gian đăng ký:** đơn chuyển "Sai ngày – chọn lại ngày", mật khẩu vẫn giữ; khách đổi ngày ở trang Tra cứu, không trả tiền lại. Nếu hôm đó Edusoft chỉ mở trễ, bấm **Chạy lại các đơn Sai ngày hôm nay** trên bảng điều khiển.
- **Hoàn tiền** một đơn chưa chạy = huỷ đơn và xoá mật khẩu. Tiền về sau khi đơn đã huỷ vì hết hạn: nếu ngày còn suất máy tự giữ lại đơn (khách chỉ cần nhập lại mật khẩu), không thì đơn hiện trong danh sách Cần hoàn tiền.

## 5. Đưa web khách lên Internet + chống spam/hacker
1. **Tên miền riêng (đã làm):** `iuhelper.id.vn` (miễn phí 2 năm ở Tenten, đến 18/12/2028) đã chuyển nameserver sang Cloudflare. Trên Cloudflare có đường hầm **`iuhelper-web`** trỏ `iuhelper.id.vn` → `http://127.0.0.1:48300`.
2. **cloudflared:** file `D:\EdusoftTool\tools\cloudflared.exe` (bản chính thức, có chữ ký Cloudflare). Không cần winget, không cài dịch vụ Windows, không ghi vào ổ C.
3. **Token đường hầm (làm 1 lần):** trên Cloudflare vào Networking → Tunnels → `iuhelper-web`, bấm nút copy cạnh dòng `cloudflared.exe service install …`, rồi bấm đúp **`Luu-Token-Tunnel.cmd`**. Token được lưu vào `data\cloudflare-tunnel.token`: chỉ tài khoản Windows của bạn đọc được, không lên GitHub, không hiện trên màn hình, và bị xoá khỏi clipboard ngay sau khi lưu.
4. **Chạy:** mở `Mo-App-5-Chrome.cmd` là đường hầm tự chạy cùng app. Đóng cửa sổ app là đường hầm đóng. Bảng điều khiển có ô 🌐 báo trạng thái: Online / Đang nối / Lỗi. cloudflared sập thì app tự mở lại; token sai thì app dừng và báo cách sửa.
   - `Mo-Cloudflare-Tunnel.cmd` chỉ dùng khi muốn chạy đường hầm riêng. Khi chưa có token, file này tạo link tạm trycloudflare để thử.
   - Link tạm trycloudflare chỉ để thử: mỗi lần mở đổi link, nên webhook SePay sẽ hỏng; giới hạn 200 yêu cầu cùng lúc.
5. **Chỉ** trỏ tunnel vào cổng 48300. Không bao giờ đưa cổng 48200 ra ngoài.
6. Bật thêm trên Cloudflare (miễn phí). Hướng dẫn chi tiết có ở Cài đặt:
   - **Turnstile** (ô "Tôi là người thật"): tạo widget, rồi dán Site key + Secret key vào Cài đặt.
   - **Bot Fight Mode**.
   - **WAF Rate limiting**: `/api/` 30 lần/phút/IP thì chặn 10 phút.
   - **Always Use HTTPS + HSTS**.
   - Khi đã chạy qua tunnel, tick "Chỉ nhận truy cập đi qua Cloudflare".
7. Lớp bảo vệ có sẵn trong app:
   - Giới hạn tốc độ theo IP, có tính tới việc nhiều SV dùng chung một IP (Wi-Fi trường/KTX, 4G):
     - Tệp tĩnh không bị giới hạn chặt. Cloudflare giữ bản sao 10 phút, nên giờ cao điểm phần lớn yêu cầu không chạm tới máy chạy app.
     - API: 600 yêu cầu/phút/IP. Vượt thì trả 429, **không** chặn IP.
     - Trang tra cứu tự làm mới: tra đúng mã chỉ giới hạn 40 lần/phút cho mỗi đơn. Còn xa giờ mở cổng thì trang tự làm mới 30 giây/lần; tab ẩn thì ngừng.
     - Số đơn mỗi giờ mỗi IP mặc định 40. Vượt thì trả 429 kèm lời nhắn, không chặn.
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
- Bấm **Chay-Kiem-Thu.cmd** (tệp tạm để trên ổ D): chạy 10 bộ không cần Chrome. GitHub Actions (`.github/workflows/kiem-thu.yml`) cũng tự chạy các bộ này mỗi lần đẩy code hoặc mở PR.
  - `unit_app` 82 (mã hoá, VietQR, webhook ngân hàng, MSSV → ngành, dòng tiền, chống spam, hộp đen, API) · `unit_tunnel` 29 · `unit_chiu_tai` 17
  - `unit_gio` 53 (ngày đăng ký, cấu hình giỏ) · `unit_cart` 32 (giá, TKB dự kiến, kế hoạch, giới hạn bước) · `unit_ket` 16 (két mật khẩu) · `unit_iugen` 54 (dán bảng lớp)
  - `unit_dieu_phoi` 177 (điều phối, két, đọc CTĐT, lấy lớp, sai ngày, kiểm tra 20:00) · `unit_gio_api` 117 (API web khách) · `unit_bang_dieu_khien` 70
- Cần Chrome thật: `ui_gio` 123 (web khách với máy chủ thật), `e2e_ctdt` 60, `e2e_slots` 60, `e2e_gate` 5 (Edusoft/qato giả, thư mục `mock` trong máy Claude).
