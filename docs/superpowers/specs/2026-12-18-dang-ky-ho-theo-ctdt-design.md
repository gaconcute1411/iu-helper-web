# Đăng ký học phần hộ theo CTĐT – thiết kế

Ngày: 18/12/2026 · Chủ dự án: Sơn Quyền (sonquyen1) · Trạng thái: chờ duyệt (bản 4: khách tự nhập ngày đăng ký)

## 1. Mục đích và lý do

Khách hiện phải tự gõ hoặc dán từng môn kèm nhóm, thứ, tiết. Nhiều khách không biết mình còn thiếu môn nào, nên dễ bỏ đơn giữa chừng.

Luồng mới đi theo kiểu mua hàng, giống một trang thương mại điện tử:
1. App đọc CTĐT của khách và hiện bảng môn.
2. Khách tích môn vào giỏ.
3. Giỏ hàng hiện số tiền và thời khoá biểu dự kiến.
4. Khách quét QR thanh toán, thấy dấu tích thành công kiểu MoMo.
5. Đúng 08:00 ngày đăng ký chính thức mà khách đã nhập và xác nhận, máy chủ dự án chạy IU Helper đăng ký hộ theo thứ tự ai đặt trước chạy trước.

Đợt đăng ký thật gần nhất là tuần sau. Thứ tự làm (mục 9) ưu tiên phần cần cho đợt đó.

## 2. Mục tiêu, không làm, điều tuyệt đối tránh

**Mục tiêu**
- Hai cách lấy CTĐT:
  - **Tính năng độc quyền "Đọc CTĐT tự động"**: khách gửi MSSV + mật khẩu (mã hoá), máy chủ dự án đăng nhập Edusoft, đọc Xem CTĐT rồi trả bảng môn.
  - Hoặc khách **gửi ảnh chụp trang Xem CTĐT**. Ảnh được quét chữ (OCR) ngay trên máy khách, không cần mật khẩu cho tới lúc mua.
- Bảng môn có mã, tên, tín chỉ, trạng thái (đã học / rớt / chưa học). Mỗi môn chưa học có ô "Thêm vào giỏ". Có thêm ô gõ mã môn học cải thiện.
- Giỏ hàng: môn đã chọn, tổng tín chỉ, số tiền, thời khoá biểu dự kiến, nút Quay lại, nút Sang thanh toán.
- Thanh toán: QR VietQR đúng số tiền. Tiền về (qua webhook SePay đã có) thì hiện popup thành công.
- Khách tự nhập ngày đăng ký chính thức và xác nhận trước khi thanh toán. Đơn chạy đúng **08:00 ngày đó**; trong cùng một ngày, đơn nào đặt trước chạy trước.
- Mật khẩu khách lưu **mã hoá trên ổ D**, tự xoá khi đăng ký xong.
- IU Helper trên các slot chạy ở **chế độ khách**, không còn gì gắn riêng cho chủ dự án.

**Không làm (lần này)**
- Khách tự chọn từng nhóm. Thời khoá biểu chỉ là dự kiến; tới giờ máy có thể đổi nhóm nếu nhóm đầy (giống IU Helper). Muốn đổi môn thì bấm Quay lại.
- Gợi ý môn nên học. Chỉ hiện bảng để khách tự chọn.
- Chia sẻ IU Helper hay bất kỳ tiện ích nào cho khách. Mọi phần chạy Edusoft chỉ nằm trên máy chủ dự án.
- Dán chữ trang CTĐT, nút dấu trang, tiện ích đọc CTĐT: đã cân nhắc và bỏ theo quyết định của chủ dự án (mục 4).

**Tuyệt đối tránh**
- Đụng vào môn khách đã lưu trên Edusoft. Không bỏ chọn, không huỷ.
- Mật khẩu xuất hiện dạng rõ ở bất cứ đâu: ổ đĩa, nhật ký, hộp đen, GitHub, trạng thái web.
- Chạy trước giờ mở cổng, hoặc gửi yêu cầu dồn dập lên Edusoft.
- Khách đã trả tiền mà đơn không thể chạy, ví dụ ngày đăng ký không hợp lệ, chưa xác nhận ngày, hoặc ngày đó hết suất. Trường hợp này phải chặn **trước** khi hiện QR.

## 3. Ràng buộc

- **Một máy, 5 slot Chrome.** Mỗi đơn mất 1–3 phút lúc mở cổng, nên đơn thứ 30 cùng ngày có thể chạy sau 8:00 hơn 10 phút. Vì vậy có giới hạn số đơn mỗi ngày, xem mục 5.2.
- **Trình duyệt chặn** trang iuhelper.id.vn đọc trang Edusoft, nên CTĐT chỉ có thể tới web bằng máy chủ dự án đọc hộ, hoặc khách tự mang sang (ảnh chụp).
- **OCR ảnh** đọc chắc mã môn; tín chỉ và trạng thái đọc kém chắc hơn, nên khách luôn được sửa trước khi bỏ vào giỏ.
- **Danh sách lớp** của kỳ sắp tới đã xem được trên Edusoft trước giờ đăng ký (đã thấy HK2 2026–2027 hôm 18/12).
- **PR #5 (SQLite) của Đức** viết lại phần lưu đơn. Phần mới phải viết sao cho dễ ghép sau khi PR đó merge.
- Edusoft trả 403 cho công cụ không phải trình duyệt. Mọi việc với Edusoft đi qua Chrome thật (slot).

## 4. Các cách đã cân nhắc để lấy CTĐT

| Cách | Khách làm gì | Mật khẩu | Điện thoại | Quyết định |
|---|---|---|---|---|
| C. **"Đọc CTĐT tự động" (độc quyền)**: máy chủ dự án đăng nhập đọc hộ | Nhập MSSV + mật khẩu, chờ 20–40 giây | Ngay từ đầu | Tốt | **Chọn: cách chính** |
| F. **Gửi ảnh chụp Xem CTĐT**, quét OCR trên máy khách | Chụp 1–6 ảnh, tải lên | Chỉ khi mua | Tốt | **Chọn: cách thay thế** |
| A. Chép trang CTĐT rồi dán | Ctrl+A, Ctrl+C, dán | Chỉ khi mua | Hơi khó | Bỏ (chủ dự án chọn C + F) |
| B. Nút dấu trang | Kéo nút, bấm trên trang CTĐT | Chỉ khi mua | Không | Bỏ |
| E. Tiện ích chỉ đọc CTĐT | Cài tiện ích | Chỉ khi mua | Không | Bỏ |
| D. Chia sẻ IU Helper | — | — | — | Loại: không chia sẻ công cụ đăng ký |

C dùng **bộ đọc CTĐT của IU Helper** (`parseCtdt` trong `extension/edusoft.js`), chạy trên slot. F dùng **bộ đọc ảnh của IU Helper** (Tesseract chạy trong trình duyệt, `extension/schedule/ocr.js`), mở rộng để đọc thêm tín chỉ và trạng thái trên cùng dòng.

## 5. Thiết kế

### 5.1 Trang web khách: tab "📝 Đặt đăng ký" mới

**Bước 1 – Lấy CTĐT**
```
┌ 1. Lấy CTĐT của bạn ──────────────────────────────────────┐
│ ⭐ Đọc CTĐT tự động (độc quyền)                            │
│   MSSV [__________]  Mật khẩu [••••••] Nhập lại [••••••]  │
│   [ Đọc CTĐT cho tôi ]   🔐 mã hoá trên máy bạn trước khi gửi │
│ ───────────────────── hoặc ─────────────────────          │
│ 📷 Gửi ảnh chụp trang Xem CTĐT (1–6 ảnh, chụp rõ cột mã môn) │
│   [ Chọn ảnh ]  hoặc dán ảnh (Ctrl+V) / kéo thả vào đây     │
└──────────────────────────────────────────────────────────┘
```
- **Đọc tự động (C)**: như mục 5.7. Khách thấy tiến độ ("đang xếp hàng, còn 2 người", "đang đăng nhập", "đang đọc CTĐT") rồi vào thẳng Bước 2. MSSV và học kỳ lấy từ trang thật.
- **Ảnh (F)**:
  - Trang Xem CTĐT gốc có các cột: STT, Mã môn học, Tên môn học, Số TC, Số TCHP, Năm, Học kỳ, BB tự chọn, **Đã học**. Cột Đã học ghi "X" khi đã đạt, hoặc ghi mã môn tương đương (vd EN008IU). Ảnh của khách không có các nhãn IU Helper ("✓ đã học", "◆ HK1 2027–28"); mẫu thử phải chụp lúc IU Helper tắt.
  - OCR chạy trên trình duyệt khách. Ảnh không gửi lên máy chủ.
  - Mỗi dòng đọc ra mã môn (sửa lỗi nhận dạng bằng danh sách mã đã biết: danh sách lớp của kỳ cộng các CTĐT đã đọc trước đó), tín chỉ và trạng thái nếu đọc được.
  - Tín chỉ không đọc được thì lấy từ danh sách lớp của kỳ. Trạng thái không chắc thì để "chưa rõ" cho khách tự đánh dấu.
  - Khách phải nhập MSSV. Mã đọc chưa chắc thì hiện riêng để khách xác nhận hoặc sửa.
- Dữ liệu CTĐT từ ảnh chỉ nằm trên trình duyệt khách (sessionStorage) cho tới lúc mua.

**Bước 2 – Bảng môn**
```
MSSV IELSIU25109 · K25 · Năm 2
┌────┬──────────┬───────────────────────────────┬────┬──────────┬──────────┐
│    │ Mã môn   │ Tên môn                       │ TC │ Trạng thái│ Thêm giỏ │
├────┼──────────┼───────────────────────────────┼────┼──────────┼──────────┤
│ ✓  │ IS103IU  │ Deterministic models in OR    │ 3  │ Đã học   │    —     │
│    │ IS057IU  │ Warehouse Engineering Mgmt    │ 3  │ Chưa học │   [ ]    │
│ ✗  │ MA001IU  │ Calculus 1                    │ 4  │ Rớt      │   [ ]    │
└────┴──────────┴───────────────────────────────┴────┴──────────┴──────────┘
Môn học cải thiện (không bắt buộc): [ IS026IU, ...                  ]
                                                  [ → 2 môn · 7 TC ] (hiện khi đã tích ≥ 1)
```
- Lọc nhanh: Chưa học / Tất cả / theo nhóm tự chọn. Môn đã học thì không có ô tích. Môn đang học kỳ này (nếu trang CTĐT có đánh dấu) hiện "Đang học" và không có ô tích. *(quyết định của Claude)*
- Môn 0 tín chỉ (giáo dục thể chất, quốc phòng) vẫn chọn được và vẫn tính tiền theo môn. *(quyết định của Claude)*
- Mỗi MSSV chỉ có một đơn đăng ký chưa xong. Muốn thêm môn thì huỷ đơn cũ (chưa chạy) rồi đặt lại. *(quyết định của Claude)*
- Ô cải thiện nhận cả mã môn ngoài CTĐT. Mã nào cũng phải đúng dạng mã môn HCMIU.
- Nút → nổi ở góc dưới, hiện số môn và tín chỉ. Bấm thì sang Bước 3.

**Bước 3 – Giỏ hàng**
- Ô **ngày đăng ký chính thức** (08:00 cố định), xem mục 5.2.
- Liệt kê môn: mã, tên, TC, loại (chính thức/cải thiện), nút xoá. Có tổng TC và **thành tiền** (số môn chính thức × giá/môn + số môn cải thiện × giá cải thiện).
- **Thời khoá biểu dự kiến:** lưới Thứ 2–7 × tiết 1–16, vẽ từ danh sách lớp của kỳ (mục 5.4) bằng bộ xếp lịch có sẵn (`iuGenerate`), chọn phương án không trùng lịch. Môn chưa có lớp trong danh sách thì ghi "máy tự xếp lúc mở cổng". Không xếp được phương án nào không trùng thì cảnh báo và gợi ý bỏ bớt môn.
- Nút **← Quay lại** (giữ lựa chọn). Cuối trang: **Sang thanh toán →**.

**Bước 4 – Thanh toán**
- Trước khi tạo đơn, khách nhập: **mật khẩu Edusoft 2 lần** (mã hoá trong trình duyệt như hiện nay; bỏ qua nếu đã đưa ở cách C), liên hệ (không bắt buộc), tích đồng ý, Turnstile nếu đã bật.
- Máy chủ kiểm tra và **từ chối trước khi hiện QR** nếu: ngày đăng ký không hợp lệ hoặc chưa tích ô xác nhận ngày; ngày đó đã hết suất; MSSV đang có đơn chưa xong. Lời từ chối ghi rõ lý do và cách liên hệ.
- Tạo đơn `awaiting_payment` rồi hiện QR VietQR với nội dung `IUH<mã đơn>`, đồng hồ đếm ngược thời hạn thanh toán, nút "Đã chuyển tiền" (chỉ để hỏi lại ngay).
- Trang hỏi trạng thái mỗi 3 giây trong khi chờ (giới hạn hiện tại là 40 lần/phút cho một đơn).
- Webhook SePay báo đủ tiền thì hiện **popup thành công**: vòng tròn xanh, dấu tích vẽ dần, "Thanh toán thành công", số tiền, mã đơn, giờ, giờ máy sẽ chạy. Có nút "Lưu mã tra cứu" và "Xem đơn".
- Chuyển thiếu thì hiện "Đã nhận X, còn thiếu Y" kèm QR phần còn thiếu. Hết hạn thì đơn tự huỷ.

**Môn không vào được lúc 8:00** (lớp đầy hết, kể cả nhóm dự phòng): đơn chuyển "Cần xử lý", ghi rõ môn nào chưa vào. Chủ dự án tự quyết hoàn tiền từng trường hợp bằng nút Hoàn tiền có sẵn (ghi sổ chi). *(quyết định của Claude, chờ chủ dự án xác nhận)*

**Tra cứu đơn** (đã có): thêm vị trí trong hàng ("bạn là đơn thứ 7 của K25"), giờ chạy, nút **Xoá mật khẩu và huỷ đơn**, ô nhập lại mật khẩu khi kiểm tra trước thấy sai.

### 5.2 Ngày đăng ký, thứ tự chạy

- **Khách tự nhập ngày đăng ký chính thức** của mình (xem trong thông báo của trường). Mỗi khoá một ngày, đổi theo từng kỳ. Giờ luôn là **08:00**, khách không sửa được.
  - Ô ngày ở bước giỏ hàng. Chỉ nhận ngày trong tương lai: trước 06:00 của chính ngày đó, và không quá 60 ngày tới.
  - Ngay trên nút thanh toán có **ô xác nhận bắt buộc**: "Tôi xác nhận ngày đăng ký chính thức của tôi là **Thứ Ba, 13/01/2027 lúc 08:00**". Chưa tích thì không hiện QR.
- **Thứ tự: ai đặt trước chạy trước.** Bộ điều phối đã sắp theo `scheduledAt` rồi `createdAt`. Đúng 08:00 ngày đó, 5 đơn đầu chạy ngay, đơn sau vào khi có Chrome rảnh.
- **Suất mỗi ngày:** giới hạn số đơn đã trả tiền cho mỗi ngày (mặc định 25, đổi ở Cài đặt) để đơn cuối không chạy quá trễ. Hết suất ngày đó thì từ chối trước QR, ghi rõ lý do.
- Đơn chưa trả tiền không giữ chỗ: hết hạn thanh toán (mặc định **30 phút** cho luồng này) thì tự huỷ.
- **Lưới an toàn khi khách nhập sai ngày:** tới 08:00 mà Edusoft báo "ngoài thời gian đăng ký", IU Helper thử lại như hiện nay. Vẫn không được thì đơn chuyển **"Sai ngày – chọn lại ngày"**, mật khẩu vẫn trong két. Khách đổi ngày ở trang tra cứu, không phải trả tiền lại, và ngày mới vẫn tính suất. Két tự xoá chậm nhất 3 ngày sau ngày đã chọn gần nhất.
- Khoá và năm học của khách đọc từ MSSV, chỉ để hiển thị ("K25 · năm 2"), không dùng để hẹn giờ.
- Hôm trước ngày đăng ký, lúc **20:00**, máy **kiểm tra mật khẩu** từng đơn: đăng nhập rồi thoát, mỗi đơn cách nhau vài giây. Sai mật khẩu thì đơn chuyển "cần nhập lại mật khẩu", báo khách qua trang tra cứu và liên hệ nếu có. Bật/tắt được ở Cài đặt. *(quyết định của Claude)*

### 5.3 Két mật khẩu trên ổ D

- Thư mục `data\ket\` trong thư mục app (ổ D). Mỗi đơn có một tệp mã hoá AES-256-GCM, chỉ chứa `{mssv, mật khẩu}`.
- Khoá chính 256-bit sinh lần đầu, **bọc bằng Windows DPAPI** (theo tài khoản Windows của chủ dự án trên máy này) rồi lưu `data\ket\khoa.dpapi`. Mở app thì gọi PowerShell `ProtectedData.Unprotect` để lấy khoá vào RAM. Chép thư mục `data` sang máy khác hoặc tài khoản khác thì không mở được. *(quyết định của Claude)*
- Luồng: trình duyệt mã hoá RSA-OAEP (như hiện nay) → máy chủ mở ra → ghi vào két → giữ trong RAM khi đơn sắp chạy.
- **Xoá khi:**
  - đơn hoàn tất (trạng thái "Hoàn tất" hoặc chủ dự án bấm "Đã xử lý"), xoá ngay. Đơn "Cần xử lý" (vd còn môn chưa vào được) thì giữ để bấm Chạy lại; *(quyết định của Claude)*
  - khách huỷ, hoặc chủ dự án huỷ/hoàn tiền;
  - đơn chưa trả tiền hết hạn;
  - chậm nhất **3 ngày sau giờ mở cổng**, bất kể kết quả. *(quyết định của Claude)*

  Xoá là ghi đè rồi xoá tệp (ngoại lệ có chủ đích với quy tắc "không xoá cứng", vì đây là bí mật của khách).
- Không bao giờ ghi mật khẩu vào nhật ký, hộp đen hay ảnh chụp. Bộ lọc của `CredVault` vẫn áp dụng.
- Bảng điều khiển chỉ hiện "🔑 có mật khẩu (két)" và hạn tự xoá.

### 5.4 Danh sách lớp của kỳ (để vẽ thời khoá biểu dự kiến)

- Nút trong bảng điều khiển: **"Lấy danh sách lớp kỳ này"**. Một slot dùng **tài khoản của chủ dự án** (chủ dự án tự đăng nhập trong cửa sổ slot đó) để lọc lần lượt từng mã môn trên trang Đăng ký môn học, mỗi mã cách 4–6 giây. Kết quả lưu vào danh sách lớp sẵn có của app (`/api/catalog`), giữ phòng và giảng viên.
- Danh sách mã cần lấy gồm: mã chủ dự án dán vào, cộng các mã khách từng chọn mà danh sách chưa có (app tự gom, hiện trong bảng điều khiển). Chạy lại được bất cứ lúc nào trong tuần.
- Vẫn giữ cách cũ: dán bảng lớp Edusoft vào bảng điều khiển. Bộ đọc dán phải nhận đúng **mọi định dạng IUGen nhận**: chép bộ đọc IUGen (MIT), tự nhận dạng Chrome/Firefox, dùng bộ đọc hiện tại làm dự phòng. Mẫu thật nằm ở `tests/mau-dan/`.

### 5.5 IU Helper ở chế độ khách (trên slot)

Rà và gỡ mọi thứ đang gắn riêng cho chủ dự án:
- `allowedExtra: "MP001IU"` (trong `extension/common.js`, `extension/background.js`, `app/cdp-slot.js`);
- các chỗ bỏ qua MP001IU cứng trong `edusoft.js` và `edusoft-fun.js`;
- dữ liệu lộ trình mẫu `RM_SEED_CTDT` trong `roadmap.js`.

Chế độ khách nhận kế hoạch = các môn trong giỏ, nhóm chính lấy từ thời khoá biểu dự kiến, `autoReplan: true` để tự chọn nhóm khác khi đầy. Môn đã lưu sẵn của khách không bị đụng tới, giữ nguyên hành vi hiện tại. Có kiểm thử chứng minh chế độ khách không chứa mã môn nào của chủ dự án.

### 5.6 Bảng điều khiển (chủ dự án)

- Cài đặt mới: giá/môn, giá/môn cải thiện, hạn thanh toán, **số đơn tối đa mỗi ngày** (mặc định 25), bật/tắt kiểm tra mật khẩu hôm trước, bật/tắt "Đọc CTĐT tự động" và gửi ảnh CTĐT (tạm tắt khi máy quá tải).
- Lịch các ngày có đơn: mỗi ngày bao nhiêu đơn, đã trả bao nhiêu, còn bao nhiêu suất.
- Danh sách đơn: thêm cột ngày đăng ký, vị trí trong hàng của ngày đó, trạng thái két.
- Ô "Lấy danh sách lớp kỳ này" kèm tiến độ, và danh sách mã còn thiếu lớp.

### 5.7 "Đọc CTĐT tự động" (cách C, độc quyền)

- Là cách chính, ghi rõ trên web là tính năng độc quyền chạy trên máy chủ dự án. Khách nhập MSSV + mật khẩu (mã hoá), tích đồng ý.
- Giới hạn: mỗi MSSV tối đa 3 lần đọc mỗi ngày; mỗi IP tối đa 10 lần mỗi giờ (chống dùng web để dò mật khẩu Edusoft). Sai mật khẩu thì báo ngay, không thử lại. *(quyết định của Claude)*
- Một slot đăng nhập, đọc CTĐT bằng `iu-ctdt.js`, thoát, rồi trả bảng môn về trang web khách (khách chờ, có tiến độ và vị trí hàng đợi).
- Mật khẩu vào két ngay, giữ cho tới khi khách mua. Không mua trong 24 giờ thì tự xoá.

## 6. Dữ liệu và bảo mật

- CTĐT của khách chỉ lưu trên máy chủ dưới dạng tối thiểu: mã môn đã chọn và tín chỉ, trong đơn. Không lưu điểm, không lưu cả bảng CTĐT.
- Thêm vào trang lưu ý: mật khẩu được giữ (mã hoá) tới khi đăng ký xong, tối đa 3 ngày sau giờ mở cổng; nên đổi mật khẩu sau khi xong.
- Kiểm thử bắt buộc:
  - không tệp nào trong `data` chứa mật khẩu dạng rõ;
  - két không mở được khi thiếu khoá DPAPI;
  - các trường hợp xoá két đều chạy;
  - QR không hiện khi ngày không hợp lệ, chưa tích xác nhận ngày, hoặc ngày đó hết suất.

## 7. Phần đã có, dùng lại

VietQR + `memoFor` (`IUH<mã>`), webhook SePay, `CredVault` (RSA-OAEP), bộ điều phối 5 slot, `iuGenerate` (xếp lịch), `iuParseClassTable`, trang tra cứu, giới hạn tốc độ bản 2.1.3, hộp đen.

## 8. Phần để người làm tự quyết

Cách nén CTĐT trong dấu trang; tên tệp/biến; bố cục chi tiết và hiệu ứng popup (miễn là giống tinh thần trang kết quả MoMo: rõ, xanh, dấu tích động); cách bố trí cột trên điện thoại; số giây giãn cách khi lọc lớp (trong khoảng 4–6 giây).

## 9. Thứ tự làm

1. **Cho đợt tuần sau:**
   - "Đọc CTĐT tự động" (C) bằng bộ đọc CTĐT dùng chung trên slot;
   - bảng môn, giỏ hàng, thanh toán, popup;
   - ô ngày đăng ký, ô xác nhận ngày, suất mỗi ngày;
   - két trên ổ D;
   - IU Helper chế độ khách;
   - lấy danh sách lớp kỳ này;
   - bộ đọc dán kiểu IUGen (cho bảng điều khiển).
2. Gửi ảnh CTĐT (F) kèm OCR mở rộng; kiểm tra mật khẩu hôm trước.

Mỗi bước có kiểm thử tự động và chạy thử trên trang thật. Chủ dự án đăng nhập Edusoft của mình để thử đọc CTĐT và lấy lớp, và gửi vài ảnh chụp trang Xem CTĐT thật để làm mẫu OCR; không chạy đăng ký thật nếu chưa được đồng ý trong chat.
