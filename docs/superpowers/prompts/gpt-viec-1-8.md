# Prompt cho GPT: Việc 1 (bộ đọc bảng lớp IUGen) + Việc 8 (web khách 4 bước)

> Dán toàn bộ nội dung này vào GPT, kèm tệp `iu-helper-web-ctdt-goc.zip`.

## 1. Bạn là ai, đang làm gì

Bạn là lập trình viên trong dự án **IU Helper Web**: dịch vụ trả phí đăng ký học phần hộ sinh viên HCMIU.
- Máy của chủ dự án (Windows) chạy 5 Chrome có tiện ích IU Helper.
- Web khách chạy ở `https://iuhelper.id.vn`, phía sau Cloudflare.
- Mọi chữ hiển thị đều bằng **tiếng Việt**.

Dự án đang làm tính năng mới **"Đăng ký hộ theo CTĐT"**. Khách lấy chương trình đào tạo, tích môn vào giỏ, xem thời khoá biểu dự kiến, tự nhập ngày đăng ký chính thức rồi quét QR trả tiền. Đúng 08:00 ngày đó, máy đăng ký hộ.

Công việc được chia song song:
- **Bạn (GPT)** làm Việc 1 và Việc 8.
- Các trợ lý khác cùng lúc làm phần máy chủ: ngày đăng ký, giỏ hàng, két mật khẩu, Chrome đọc CTĐT, bộ điều phối, API.

Vì vậy **bạn chỉ được sửa những tệp ghi ở mục 4**. Phần máy chủ bạn chưa có; hãy làm đúng theo **hợp đồng API ở mục 5**, kể cả khi đoán được cách khác hay hơn.

## 2. Lấy code

1. Giải nén `iu-helper-web-ctdt-goc.zip`. Đây là kho git, nhánh `ctdt-gio-hang`.
   - Nếu bạn chạy trên máy Windows của chủ dự án: giải nén vào `D:\EdusoftTool\gpt-ctdt\`.
   - **Tuyệt đối không** làm trong `D:\EdusoftTool\Tool-Chay-Dang-Ky-Hoc-Phan\`: đó là app đang chạy thật cho khách.
   - Không ghi gì vào ổ C. Đặt `TEMP` và `TMP` = `D:\EdusoftTool\gpt-3.3\_deploy21\tmp`.
2. Tạo nhánh mới: `git switch -c gpt-viec-1-8`.
3. Yêu cầu Node 22, **không thêm gói npm nào**. Kiểm thử chạy bằng `node tests/<tệp>.js`.

## 3. Đọc trước khi viết code

- `docs/superpowers/plans/2026-12-18-dang-ky-ho-theo-ctdt.md`:
  - phần đầu (Global Constraints, Review Focus);
  - **Task 1**;
  - **Task 8**;
  - Task 7 (chỉ để hiểu API; hợp đồng chốt là mục 5 bên dưới).
- `docs/superpowers/specs/2026-12-18-dang-ky-ho-theo-ctdt-design.md`: bản thiết kế đã duyệt.
- `app/web/index.html`, `app/web/web.js`, `app/web/web.css`: web khách hiện tại. Giữ nguyên phong cách, hàm `seal()` (mã hoá RSA ngay trên trình duyệt), `pwPair()` (nhập mật khẩu 2 lần), Turnstile (`tsToken`), ô bẫy `website` và `elapsed`.
- `extension/common.js`: `iuParseClassTable`, `iuGenerate`, `iuScheduleToPlan`, `IU_CODE_RE`. Web tải tệp này qua `/common.js`.
- `app/parser.js`: cách app nạp `common.js` trong Node.
- `tests/e2e_slots.js`: cách mở Chrome headless qua CDP. Dùng lại cho `tests/ui_gio.js`.
- `tests/mau-dan/*.txt`: 2 mẫu thật chép từ trang Đăng ký môn học của Edusoft trên Chrome.

## 4. Phạm vi: chỉ sửa các tệp này

| Việc | Tệp |
|---|---|
| 1 | `app/iugen-parse.js` (mới), `app/parser.js` (chỉ thêm export `parseClassTableAny`), `tests/unit_iugen.js` (mới), `tests/mau-dan/iugen-tests.json` (mới) |
| 8 | `app/web/index.html`, `app/web/web.js`, `app/web/web.css`, `tests/ui_gio.js` (mới), thêm tệp mới trong `app/web/` nếu cần |

- Không sửa `app/server.js`, `app/store.js`, `app/chrome-orchestrator.js`, `extension/*`, CI, tài liệu hay tệp `.cmd`.
- Cần thay đổi ngoài phạm vi thì **không tự sửa**; ghi vào báo cáo (mục 8).

### Việc 1: `parseClassTableAny(text)`

Làm đúng Task 1 trong kế hoạch. Tóm tắt:
- Chép logic `parseClassInput` của IUGen (https://github.com/Khoa-bit/IUGen2, giấy phép MIT). Ghi nguồn và giấy phép ở đầu `app/iugen-parse.js`.
- Lấy 5 mẫu trong `__tests__/lib/classInput.test.ts` của IUGen, lưu vào `tests/mau-dan/iugen-tests.json`.
- Nếu không truy cập được GitHub: tự viết bộ đọc theo đúng hai định dạng mô tả bên dưới, ghi rõ điều này trong báo cáo, và bỏ ca kiểm thử của 5 mẫu IUGen.

Hai định dạng phải nhận:
- **Chromium**: ô một dòng của IUGen biến mọi xuống dòng thành dấu cách; cụm buổi học lồng nhau bị tách bằng dấu cách. Thường 11 cột.
- **Firefox**: 17 cột, ngăn bằng tab.
- Ngoài ra vẫn nhận **bản dán thô** từ Edusoft (để `iuParseClassTable` cũ xử lý).

Kết quả: `{ pool: { [code]: Class[] }, count, errors, format }`, với `format` là `'iugen-chromium' | 'iugen-firefox' | 'edusoft-raw' | ''`. `Class` có dạng giống `iuParseClassTable` và thêm `room`, `rooms`, `lecturer`. Ngày đổi sang tiếng Việt `Hai..Bảy`, `Nhật`.

Kiểm thử bắt buộc (`tests/unit_iugen.js`):
- IS103IU dán thô → 4 lớp; nhóm 01 = `[['Sáu',1,3]]`, phòng `A2.402`.
- Cùng tệp, xuống dòng đổi thành dấu cách → vẫn 4 lớp như trên.
- IT069IU (có lab) → 4 lớp; `02-02 → [['Năm',1,3],['Ba',7,3]]`, `01-02 → [['Hai',7,3],['Ba',1,3]]`.
- 5 mẫu IUGen đọc đúng; ví dụ `IT134IU 01-01 → [['Hai',7,4],['Bảy',4,3]]`.
- `"Hello? :V"` → `count === 0`, `errors.length > 0`.
- `node tests/unit_app.js` vẫn 82/82.

### Việc 8: web khách đặt đăng ký theo CTĐT

Thay **toàn bộ nội dung** tab `#pane-reg` (form dán danh sách môn cũ) bằng luồng 4 bước.
- Giữ tab 🗓 Xếp lịch (`#pane-gen`), tab Khảo sát (`#pane-svy`) và các phần khác của trang.
- Tăng `?v=2.1.3` thành `?v=2.2.0` trên mọi tệp tài nguyên trong `index.html`.

**Bước 1 – Lấy CTĐT (`#step-ctdt`)**
- Thẻ nổi bật **"⭐ Đọc CTĐT tự động – tính năng độc quyền"**. Giải thích ngắn: máy chủ dự án đăng nhập Edusoft của bạn, chỉ đọc trang Xem CTĐT, không đăng ký gì.
- Các ô: MSSV, mật khẩu, nhập lại mật khẩu (dùng `pwPair`, nút 👁 như form cũ), ô tích đồng ý, Turnstile, nút "Đọc CTĐT".
- Ẩn cả thẻ khi `/api/info` trả `ctdtRead === false`.
- Khi đang đọc: hiện "Đang xếp hàng (còn N người trước bạn)…", rồi "Đang đọc CTĐT…". Hỏi `/api/ctdt/status` mỗi 3 giây, dừng khi tab bị ẩn (`document.hidden`).
- Lỗi thì hiện đúng `error` máy chủ trả về.
- Viết hàm `renderCtdt(rows, meta)` dùng chung, để sau này đường "gửi ảnh CTĐT + OCR" (Việc 10, chưa làm) chỉ cần gọi hàm này. Hiện tại chỉ để một dòng chữ xám "📷 Gửi ảnh CTĐT – sắp có".

**Bước 2 – Bảng môn (`#step-table`)**
- Cột: Mã môn, Tên môn, TC, Trạng thái, Thêm vào giỏ.
  - Trạng thái: ✅ Đã học (`done`), ❌ Rớt (`failed`), ⬜ Chưa học.
  - Môn đã học không có ô tích.
- Bộ lọc "Chưa học / Tất cả" (mặc định Chưa học). Nhóm theo Năm/Học kỳ của CTĐT.
- Ô **"Môn học cải thiện"** (không bắt buộc): khách gõ mã môn cách nhau bằng dấu phẩy. Mã phải khớp `IU_CODE_RE`; mã đó phải là môn đã học trong CTĐT, nếu không thì báo lỗi ngay dưới ô.
- Nút nổi `#toCart` chỉ hiện khi đã chọn ≥ 1 môn, chữ dạng **"→ 3 môn · 9 TC"** (môn cải thiện cũng tính).
- Tối đa 15 môn.

**Bước 3 – Giỏ hàng (`#step-cart`)**
- Gọi `POST /api/cart/quote` mỗi khi giỏ hoặc ngày thay đổi (chờ 300 ms sau thao tác cuối).
- Danh sách môn (chính / cải thiện), tổng TC, **số tiền**.
- **Thời khoá biểu dự kiến** từ `picks`: lưới Thứ 2–7 × tiết 1–16, dùng lại kiểu lưới `timetable()` đang có. Có chú thích "Dự kiến – máy chọn nhóm không trùng lịch lúc mở cổng".
  - Môn trong `auto`: dòng "chưa có danh sách lớp, máy tự xếp lúc mở cổng".
  - `clash === true`: hộp vàng "Các môn bị trùng giờ ở mọi nhóm – nên bỏ bớt 1 môn". Vẫn cho đi tiếp.
- Nút **"← Quay lại"** giữ nguyên lựa chọn.
- Ô **ngày đăng ký chính thức** `#regDate` (`<input type="date">`). Chú thích: "Xem ngày của khoá bạn trong thông báo đăng ký học phần trên Edusoft. Máy chạy lúc 08:00 sáng ngày đó."
  - Máy chủ trả `regDate.ok === false` → hiện `regDate.error` dưới ô.
  - `capLeft` ≤ 5 → hiện "Ngày này còn N suất".
- Ô tích bắt buộc `#confirmDate`, chữ đúng dạng **"Tôi xác nhận ngày đăng ký chính thức của tôi là {label}"**, với `{label}` lấy nguyên từ `regDate.label` (vd "Thứ Ba, 13/01/2027 lúc 08:00"). Đổi ngày thì tự bỏ tích.
- Nút `#toPay` **"Sang thanh toán →"** bị vô hiệu cho tới khi có ngày hợp lệ và đã tích `#confirmDate`.

**Bước 4 – Thanh toán (`#step-pay`)**
- Nếu khách đã đọc CTĐT tự động (có `ctdtJobId`): không hỏi lại mật khẩu, ghi "🔐 Dùng mật khẩu bạn đã nhập ở bước 1 (đang giữ mã hoá)".
- Ô liên hệ (Zalo/SĐT, không bắt buộc).
- Hộp cảnh báo thay cho hộp cũ. Sửa câu sai "không ghi ra ổ đĩa" thành: **"Mật khẩu được mã hoá ngay trên máy bạn, lưu mã hoá trên máy chạy tới khi đăng ký xong và tự xoá chậm nhất 3 ngày sau ngày đăng ký. Hãy đổi mật khẩu Edusoft sau khi xong."** Giữ các ý còn lại của hộp cũ và ô đồng ý.
- Bấm "Thanh toán" gọi `POST /api/checkout`.
  - Lỗi `400/409/429` → hiện `error`, không chuyển bước.
  - Thành công: lưu `{id, token}` vào `localStorage` theo cách hàm `saved()` đang làm. Hiện QR (dùng `qrcode.js` có sẵn, vẽ từ chuỗi `payment.qr`), số tiền, ngân hàng, STK, chủ TK, nội dung CK `payment.memo` có nút sao chép, đồng hồ đếm ngược tới `payment.expiresAt`.
  - Hỏi `POST /api/lookup` mỗi **3 giây** trong lúc chờ.
- Nhận một phần tiền (`order.paidAmount > 0` và vẫn `awaiting_payment`): hiện "Đã nhận X, còn thiếu Y". QR vẽ từ `payment.qr` mới (máy chủ đã tính phần còn thiếu).
- Hết hạn (`status === 'cancelled'`): báo "Đơn đã hết hạn thanh toán", nút "Đặt lại" quay về bước 3 với giỏ cũ.

**Popup thanh toán thành công (`#paidPopup`)**, kiểu MoMo:
- Mở khi `order.payStatus` thành `paid` hoặc `free`.
- Nền mờ; vòng tròn xanh lá; dấu tích vẽ dần bằng SVG `stroke-dashoffset` (khoảng 0,6 giây).
- Chữ "Thanh toán thành công", số tiền lớn, mã đơn, thời gian, "Máy sẽ đăng ký lúc **{regLabel}**".
- Hai nút: "📋 Lưu mã tra cứu" (sao chép mã đơn + mã tra cứu) và "Xem đơn" (sang tab Tra cứu).
- Tôn trọng `prefers-reduced-motion`.

**Tra cứu (`#pane-look`), thêm cho đơn có `regDate`:**
- Ngày đăng ký (`regLabel`) và thứ tự trong ngày ("Bạn đứng thứ {ahead+1} trong ngày").
- `wrongDate === true`: hộp đỏ "Edusoft báo ngoài thời gian đăng ký – hãy chọn lại ngày", ô ngày + ô xác nhận, gọi `POST /api/lookup/date`. Không phải trả tiền lại.
- Đơn chưa chạy: nút "Đổi ngày" (cùng ô trên, gọi `/api/lookup/date`) và nút **"Xoá mật khẩu và huỷ đơn"** (hỏi `confirm`, gọi `/api/lookup/delete`).
- Danh sách môn trong `cart`.

**Bắt buộc về bảo mật và trải nghiệm**
- Mật khẩu (rõ hay đã mã hoá) **không bao giờ** nằm trong `localStorage`, `sessionStorage`, URL hay nhật ký console. Mã hoá bằng `seal(studentCode, pw)` ngay trước khi gửi, rồi xoá giá trị trong ô.
- CTĐT và giỏ giữ trong `sessionStorage` khoá `iu_gio` (chỉ rows, giỏ, ngày, `ctdtJobId`, `token`), để F5 không mất. Không gửi CTĐT đầy đủ lên máy chủ: chỉ gửi `items`.
- Mọi chữ từ máy chủ hay CTĐT đưa vào HTML phải qua `esc()`.
- Khung 375 px: không có thanh cuộn ngang. Bảng môn cuộn dọc trong khung; lưới TKB cuộn ngang bên trong khung của nó.
- Không tải thư viện hay phông từ CDN ngoài.

## 5. Hợp đồng API (chốt, máy chủ sẽ làm đúng như vậy)

Mọi lỗi trả `{ error: "câu tiếng Việt" }` với mã 4xx/5xx. Mọi `POST` gửi JSON.

```
GET  /api/info  → như hiện tại, thêm:
     prices: { register, survey, course, improve }   // giá mỗi môn chính / môn cải thiện
     ctdtRead: boolean, cartPayMin: number, dailyCap: number

POST /api/ctdt/read   { studentCode, sealed, consent: true, turnstile, website, elapsed }
  202 → { jobId, token }
  400 sai dữ liệu · 429 quá lượt (3 lần/ngày/MSSV, 10 lần/giờ/IP) · 503 tính năng đang tắt

POST /api/ctdt/status { jobId, token }
  200 → { state: 'queued'|'running'|'done'|'error', ahead: number,
          studentCode, cohort, studyYear, sem?,
          rows?: [{ code, name, tc, group, done, failed, year, term }],
          error? }
  404 → job không tồn tại hoặc đã quá 30 phút

POST /api/cart/quote  { items: [{ code, name, tc, kind: 'main'|'improve' }], regDate? }
  200 → { items: [{ code, name, tc, kind, hasClasses }], totalTc, amount,
          picks: { [code]: { code, name, group, tth, sessions: [[day,start,len]], room, lecturer } } | null,
          clash: boolean, auto: string[],
          regDate?: { ok: true, label, scheduledAt } | { ok: false, error },
          capLeft?: number }

POST /api/checkout {
    studentCode, items, regDate, confirmDate: true,
    sealed?,                // bắt buộc nếu KHÔNG có ctdtJobId
    ctdtJobId?, token?,     // khi đã đọc CTĐT tự động: dùng mật khẩu đang giữ trong két
    contact, consent: true, turnstile, website, elapsed }
  201 → { id, token, order, payment, scheduledLabel }
  400 (thiếu xác nhận ngày, ngày sai, giỏ sai…) · 409 (ngày đã hết suất / MSSV đã có đơn chưa xong) · 429

POST /api/lookup       { id, token } → { order }        // đã có
POST /api/lookup/date  { id, token, regDate, confirmDate: true } → { order }
POST /api/lookup/delete{ id, token } → { order }        // huỷ đơn chưa chạy + xoá mật khẩu
```

`order` (publicView) có các trường cũ (`id, status, statusVi, payStatus, price, payment, queueAhead, savedCourses, missingCourses, errorReason, needPassword, …`) và thêm:

```
regDate: 'YYYY-MM-DD' | null, regLabel: string, wrongDate: boolean,
ahead: number,               // số đơn đã trả tiền đứng trước trong cùng ngày
cart: [{ code, name, tc, kind }], paidAmount: number, passwordHeld: boolean
payment (chỉ khi awaiting_payment): { amount /* = còn phải trả */, total, received, memo, qr, bank, bankLabel, account, holder, expiresAt }
```

`status` có thể là: `awaiting_payment, queued, running, awaiting_review, done, needs_attention, resolved, cancelled`.

## 6. Kiểm thử Việc 8 (`tests/ui_gio.js`)

- Tự dựng một máy chủ giả trong tệp kiểm thử: phục vụ `app/web/*` và `/common.js` (từ `extension/common.js`), và trả lời đúng hợp đồng mục 5 bằng dữ liệu giả.
- CTĐT giả khoảng 20 môn; có môn đã học, môn rớt, nhiều năm/kỳ. **Không** dùng dữ liệu sinh viên thật.
- Mở Chrome headless qua CDP như `tests/e2e_slots.js`, kiểm:
  1. Chưa chọn môn thì `#toCart` ẩn; chọn 1 môn 3 TC thì hiện "→ 1 môn · 3 TC".
  2. Môn `done` không có ô tích; mã cải thiện không có trong CTĐT → báo lỗi.
  3. "← Quay lại" giữ lựa chọn.
  4. `#toPay` bị vô hiệu tới khi ngày hợp lệ và đã tích `#confirmDate`; câu xác nhận chứa đúng `label` máy chủ trả về; đổi ngày thì tự bỏ tích.
  5. Giỏ `clash` → có hộp cảnh báo, vẫn sang thanh toán được.
  6. Máy chủ giả trả nhận một phần → hiện "còn thiếu"; chuyển sang `paid` → `#paidPopup` hiện trong ≤ 4 giây, có mã đơn.
  7. Sau khi gửi, không có chuỗi mật khẩu thử trong `localStorage`, `sessionStorage` hay thân các yêu cầu (chỉ có `sealed`).
  8. Ở 375 px: `document.documentElement.scrollWidth <= 375`.
- Không có Chrome thì vẫn viết đủ kiểm thử, ghi "chưa chạy được" trong báo cáo.
- Có Chrome: chụp ảnh 4 bước + popup ở 1280 px và 375 px, để trong `bao-cao-gpt/anh/`.

## 7. Cách làm

- Kiểm thử trước, code sau. Ghi lại kết quả lần chạy hỏng và lần chạy đạt.
- Commit nhỏ, thông điệp tiếng Việt. Ví dụ: "Bộ đọc dán bảng lớp nhận mọi định dạng IUGen", "Web: đặt đăng ký theo CTĐT – bảng môn, giỏ, thanh toán, popup".
- Trước khi bàn giao chạy: `node tests/unit_iugen.js`, `node tests/ui_gio.js`, `node tests/unit_app.js` (82/82), `node tests/unit_chiu_tai.js` (17/17).
- Không hỏi lại giữa chừng: chỗ nào chưa rõ thì chọn cách hợp lý nhất theo spec, ghi "Giả định:" vào báo cáo, rồi làm tiếp.

## 8. Bàn giao

Trả về một tệp zip `gpt-viec-1-8-ket-qua.zip` gồm:
1. `gpt-viec-1-8.patch`, tạo bằng `git format-patch ctdt-gio-hang..gpt-viec-1-8 --stdout > gpt-viec-1-8.patch`.
2. `BAO-CAO-GPT.md`:
   - đã làm gì;
   - kết quả từng lệnh kiểm thử (dán phần cuối đầu ra);
   - các "Giả định:";
   - các thay đổi cần ở tệp ngoài phạm vi (nếu có);
   - việc chưa xong.
3. Thư mục `anh/` (ảnh chụp, nếu có).
