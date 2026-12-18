# Đăng ký hộ theo CTĐT – kế hoạch làm

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Khách lấy CTĐT (máy chủ dự án đọc hộ, hoặc ảnh chụp + OCR), tích môn vào giỏ, xem thời khoá biểu dự kiến, tự nhập ngày đăng ký chính thức, quét QR trả tiền. Đúng 08:00 ngày đó, máy chạy IU Helper đăng ký hộ theo thứ tự ai đặt trước chạy trước. Mật khẩu nằm trong két mã hoá trên ổ D.

**Architecture:** Thêm các tệp nhỏ, mỗi tệp một việc:
- `app/regdate.js`: ngày đăng ký → giờ chạy.
- `app/cart.js`: giỏ hàng → giá, lịch dự kiến, kế hoạch IU Helper.
- `app/ket.js`: két mật khẩu, khoá bọc DPAPI.
- `app/iugen-parse.js`: bộ đọc dán bảng lớp kiểu IUGen.

Bộ điều phối có thêm hai loại việc không phải đơn: đọc CTĐT và lấy danh sách lớp. Cả hai đi qua cầu nối `__iuSlotBridge` của tiện ích, dùng lại cơ chế tự đăng nhập `generalLogin`, đọc CTĐT `passiveCapture` và chế độ `collect` có sẵn trong IU Helper. Web khách thay tab Đặt đăng ký bằng luồng 4 bước.

**Tech Stack:** Node 22 (không thêm gói npm), JS thuần trên web, tiện ích Chrome MV3 (IU Helper 3.4.2), Tesseract.js có sẵn trong `extension/schedule/vendor`, PowerShell (DPAPI) trên Windows.

**Spec:** `docs/superpowers/specs/2026-12-18-dang-ky-ho-theo-ctdt-design.md` (bản 4)

## Global Constraints

- Không thêm phụ thuộc npm. Kiểm thử chạy bằng `node tests/<tệp>.js`. Các bộ cũ phải vẫn đạt: `unit_app` 82, `unit_tunnel` 29, `unit_chiu_tai` 17.
- Mật khẩu khách không bao giờ ở dạng rõ trên đĩa, trong nhật ký, hộp đen, ảnh chụp, phản hồi API, GitHub.
- Không đụng môn khách đã lưu trên Edusoft (giữ nguyên hành vi IU Helper).
- Giờ chạy luôn **08:00 giờ Việt Nam (+07:00)** của ngày khách nhập.
- Ngày nhận được: chậm nhất **06:00** sáng chính ngày đó, và không quá **60 ngày** tới.
- Suất mỗi ngày mặc định **25** đơn đã trả tiền. Hạn thanh toán của luồng giỏ hàng mặc định **30 phút**.
- Két tự xoá khi đơn **Hoàn tất / Đã xử lý / Huỷ / Hoàn tiền / hết hạn thanh toán**, và chậm nhất **3 ngày sau ngày đăng ký đã chọn gần nhất**. Đọc CTĐT mà không mua thì két xoá sau **24 giờ**.
- Đọc CTĐT tự động: tối đa **3 lần/ngày/MSSV** và **10 lần/giờ/IP**. Sai mật khẩu thì báo ngay, không thử lại.
- Giữa hai lần lọc môn trên Edusoft khi lấy danh sách lớp phải cách **4–6 giây**.
- Mọi chữ hiển thị cho khách và chủ dự án viết bằng tiếng Việt. Không ghi tệp hay tệp tạm vào ổ C; trên Windows đặt `TEMP/TMP` sang `D:\EdusoftTool\gpt-3.3\_deploy21\tmp`.
- Không xoá cứng tệp của chủ dự án; bản cũ chuyển vào `D:\EdusoftTool\_cu-DKHP-2026-12-18\`. Ngoại lệ duy nhất: tệp két (ghi đè rồi xoá, theo spec).

## Review Focus

1. **Khách nhập ngày lúc 06:00–08:00 của chính hôm đó, hoặc ngày đã qua** → bị từ chối kèm lý do. Múi giờ máy không phải +07:00 cũng không làm lệch giờ. Kiểm thử ở Task 2.
2. **Hai khách đặt cùng lúc khi ngày đó chỉ còn 1 suất**, hoặc một MSSV mở hai tab đặt hai đơn → chỉ một đơn qua; phép đếm và tạo đơn chạy tuần tự. Kiểm thử ở Task 7.
3. **App khởi động lại, hoặc DPAPI không mở được khoá** (khác tài khoản Windows) giữa lúc trả tiền và 08:00 → đơn chuyển "cần nhập lại mật khẩu", bảng điều khiển cảnh báo đỏ, không chạy với mật khẩu rỗng. Kiểm thử ở Task 4 và Task 6.
4. **Edusoft trên slot không để font Unicode, hoặc trang CTĐT không tải được** → việc đọc CTĐT hết giờ (90 giây) và báo lỗi rõ cho khách, slot được giải phóng. Kiểm thử ở Task 5 (e2e).
5. **Môn trong giỏ không có trong danh sách lớp** → giỏ ghi "máy tự xếp lúc mở cổng". Lúc giao cho slot, kế hoạch được dựng lại từ danh sách lớp mới nhất; vẫn không có lớp thì môn đó ghi vào danh sách thiếu, không làm hỏng cả đơn. Kiểm thử ở Task 3 và Task 6.

---

### Task 1: Bộ đọc dán bảng lớp kiểu IUGen

**Files:**
- Create: `app/iugen-parse.js` (chép logic `parseClassInput` của Khoa-bit/IUGen2, giấy phép MIT, ghi nguồn ở đầu tệp)
- Modify: `app/parser.js` (xuất thêm `parseClassTableAny`)
- Test: `tests/unit_iugen.js`, mẫu ở `tests/mau-dan/` (đã có 2 mẫu thật) và `tests/mau-dan/iugen-tests.json` (5 mẫu chép từ `__tests__/lib/classInput.test.ts` của IUGen)

**Interfaces:**
- Produces: `parseClassTableAny(text: string) → { pool: { [code]: Class[] }, count: number, errors: string[], format: 'iugen-chromium'|'iugen-firefox'|'edusoft-raw'|'' }`
  - `Class = { code, name, group, tth, classCode, size, cl, room, lecturer, sessions: [[dayVi, start, len]], rooms: string[] }`, cùng dạng với `iuParseClassTable`, thêm `rooms` và `lecturer`.

- [ ] **Step 1: Viết kiểm thử hỏng** `tests/unit_iugen.js`:
  - `edusoft-chrome-IS103IU.txt`, dán thô: 4 lớp; nhóm 01 → `[['Sáu',1,3]]`, phòng `A2.402`.
  - Cùng tệp nhưng đổi xuống dòng thành dấu cách (như ô một dòng của IUGen): vẫn ra 4 lớp như trên.
  - `edusoft-chrome-IT069IU-co-lab.txt`: 4 lớp, khoá theo nhóm+tổ: `02-02 → [['Năm',1,3],['Ba',7,3]]`, `01-02 → [['Hai',7,3],['Ba',1,3]]`.
  - Đủ 5 mẫu IUGen đọc đúng, ví dụ `IT134IU 01-01 → [['Hai',7,4],['Bảy',4,3]]` (đổi Mon→Hai…), `BM093IU` có 3 buổi, `PE018IU` nhóm `10`.
  - `"Hello? :V"` → `count === 0`, `errors.length > 0`.
- [ ] **Step 2:** `node tests/unit_iugen.js` → HỎNG (chưa có tệp).
- [ ] **Step 3: Cài `parseClassTableAny`.** Thứ tự thử: IUGen kiểu Chromium (sau khi thay `\r?\n` bằng dấu cách), IUGen kiểu Firefox, rồi `iuParseClassTable` (thô). Nhận kết quả đầu tiên không lỗi và có `count > 0`. Đổi `Mon..Sun` sang `Hai..Nhật`.
- [ ] **Step 4:** chạy lại → ĐẠT; `node tests/unit_app.js` vẫn 82/82.
- [ ] **Step 5: Commit** `app/iugen-parse.js app/parser.js tests/unit_iugen.js tests/mau-dan/iugen-tests.json` – "Bộ đọc dán bảng lớp nhận mọi định dạng IUGen".

### Task 2: Ngày đăng ký, cấu hình và đơn kiểu giỏ hàng

**Files:**
- Create: `app/regdate.js`
- Modify: `app/store.js` (cấu hình mới, đơn kiểu giỏ, đếm suất)
- Test: `tests/unit_gio.js` (phần ngày + kho; Task 3 viết thêm phần giỏ vào tệp này)

**Interfaces:**
- Produces:
  - `parseRegDate(dateStr: 'YYYY-MM-DD', now: number) → { ok: true, scheduledAt: number, label: string } | { ok: false, error: string }`
    - `scheduledAt` = `Date.parse(dateStr + 'T08:00:00+07:00')`.
    - `label` có dạng `'Thứ Ba, 13/01/2027 lúc 08:00'`.
  - Cấu hình mới trong `defaults()`: `pricePerCourse: 0, pricePerImprove: 0, dailyCap: 25, cartPayExpireMin: 30, ctdtReadEnabled: true, precheckEnabled: true`.
  - Đơn `kind: 'register'` nhận thêm đầu vào `input.cart: [{ code, name, tc, kind: 'main'|'improve' }]` và `input.regDate`. Khi có `cart` thì `rawPlanText` không bắt buộc; `parsedPlan` do máy chủ đưa vào qua `input.parsedPlan` (đã kiểm từ Task 3).
  - Trường đơn mới: `regDate: string`, `cart: Item[]`, `wrongDate: boolean`, `ketUntil: number`.
  - `store.countPaidForDate(regDate: string) → number`: đếm đơn có `regDate` đó, `payStatus` là `paid`/`free`, và chưa `cancelled`.

- [ ] **Step 1: Viết kiểm thử hỏng** (`now` cố định là `2027-01-12T05:59:00+07:00`):
  - `'2027-01-12'` hợp lệ.
  - `'2027-01-12'` lúc `06:00:01` → lỗi chứa "trước 06:00".
  - `'2027-01-11'` → lỗi "đã qua".
  - `'2027-03-20'` → lỗi "60 ngày".
  - `'12/01/2027'` → lỗi định dạng.
  - `scheduledAt` không đổi khi `process.env.TZ='UTC'` và khi `TZ='America/New_York'` (chạy tiến trình con).
  - Kho: tạo 2 đơn giỏ cùng `regDate` (1 đã trả, 1 chưa) → `countPaidForDate === 1`.
  - Kho: `cart` có mã sai dạng → `InputError`.
- [ ] **Step 2:** `node tests/unit_gio.js` → HỎNG.
- [ ] **Step 3: Cài.** `regdate.js` không dùng múi giờ máy (`toLocale*` với `timeZone: 'Asia/Ho_Chi_Minh'`). Trong `normalizeOrder`, nhánh `cart`: giới hạn 15 môn, mã kiểm bằng `IU_CODE_RE` của `extension/common.js`, `tc` là số nguyên 0–15, `kind` thuộc `['main','improve']`.
- [ ] **Step 4:** chạy lại → ĐẠT; `unit_app` vẫn 82/82.
- [ ] **Step 5: Commit** – "Ngày đăng ký chính thức (08:00 +07), cấu hình giỏ hàng, đếm suất mỗi ngày".

### Task 3: Giỏ hàng: giá, thời khoá biểu dự kiến, kế hoạch cho IU Helper

**Files:**
- Create: `app/cart.js`
- Test: `tests/unit_gio.js` (viết thêm)

**Interfaces:**
- Consumes: `iuGenerate`, `iuScheduleToPlan` (từ `extension/common.js`); pool danh sách lớp dạng `{ [code]: Class[] }` (Task 1).
- Produces:
  - `quoteCart({ items, pool, cfg }) → { items: [{ code, name, tc, kind, hasClasses }], totalTc, amount, picks: { [code]: Class } | null, clash: boolean, auto: string[] }`
    - `amount = (số môn 'main' × cfg.pricePerCourse) + (số môn 'improve' × cfg.pricePerImprove)`.
    - `auto` = các mã không có lớp trong pool.
  - `buildPlan({ items, pool, preferred?: { [code]: { group, tth } } }) → Plan[]`
    - Môn có lớp thì nhóm chính = `preferred` (nếu còn trong pool) hoặc lịch đầu tiên của `iuGenerate`, kèm tối đa 2 nhóm dự phòng.
    - Môn không có lớp thì `{ code, name, options: [] }`.

- [ ] **Step 1: Viết kiểm thử hỏng.** Pool dựng từ 2 mẫu thật ở Task 1:
  - Giỏ `IS103IU` + `IT069IU` → `picks` không trùng tiết, `clash === false`.
  - Giá: `pricePerCourse=50000`, `pricePerImprove=30000`, 2 môn chính + 1 cải thiện → `amount === 130000`.
  - Giỏ có `IS999IU` (không có trong pool) → `auto` gồm `IS999IU`; trong `buildPlan` môn đó có `options.length === 0`.
  - Hai môn mà mọi lớp đều trùng giờ → `clash === true`, `picks === null`.
  - `preferred` trỏ tới nhóm không còn trong pool → lấy nhóm khác, không lỗi.
- [ ] **Step 2:** chạy → HỎNG.
- [ ] **Step 3: Cài.** Gọi `iuGenerate(pool, { codes, onlyOpen: false, prefer: 'few' })`, lấy phương án đầu tiên.
- [ ] **Step 4:** ĐẠT.
- [ ] **Step 5: Commit** – "Giỏ hàng: tính tiền, thời khoá biểu dự kiến, dựng kế hoạch IU Helper".

### Task 4: Két mật khẩu trên ổ D (khoá bọc DPAPI)

**Files:**
- Create: `app/ket.js`
- Modify: `app/start-chrome-app.js` (mở két khi khởi động; lỗi thì ghi hộp đen + cờ `ketError`)
- Test: `tests/unit_ket.js`

**Interfaces:**
- Produces:
  - `class Ket { static open(dir: string, protector: { protect(buf: Buffer): Buffer, unprotect(buf: Buffer): Buffer }) → Ket }`
  - Các hàm của `Ket`:
    - `put(orderId, user, pass, deleteAfter: number)`
    - `get(orderId) → { user, pass } | null`
    - `has(orderId) → boolean`
    - `extend(orderId, deleteAfter)`
    - `remove(orderId)`
    - `sweep(now) → string[]` (trả các id đã xoá)
    - `list() → [{ orderId, deleteAfter }]`
  - `dpapiProtector()`: chạy `powershell -NoProfile -Command` dùng `[Security.Cryptography.ProtectedData]` với phạm vi `CurrentUser`; dữ liệu truyền qua stdin dạng base64, không qua tham số dòng lệnh.
  - `testProtector(secret)`: chỉ dùng trong kiểm thử.
  - Tệp:
    - `<dir>/khoa.dpapi`: khoá AES-256 đã bọc.
    - `<dir>/<orderId>.ket`: JSON `{ v:1, iv, tag, ct, deleteAfter }`, AES-256-GCM, AAD = orderId, quyền `0o600`.

- [ ] **Step 1: Viết kiểm thử hỏng:**
  - `put` rồi `get` đúng.
  - Đọc thô mọi tệp trong thư mục: không chứa mật khẩu hay MSSV.
  - Mở két bằng protector khác → `get` ra `null`, `has` vẫn `true`, có cờ `ket.keyError`.
  - `remove` làm tệp biến mất. Trước khi xoá có ghi đè ngẫu nhiên: kiểm bằng cách chặn `fs.unlinkSync` rồi đọc nội dung.
  - `sweep(now)` xoá đúng các mục có `deleteAfter <= now`.
  - Đổi tên tệp `.ket` của đơn A thành của đơn B → `get('B')` ra `null` (AAD).
- [ ] **Step 2:** chạy → HỎNG.
- [ ] **Step 3: Cài.** Trong `start-chrome-app.js`: `Ket.open(path.join(dataDir,'ket'), process.platform === 'win32' ? dpapiProtector() : null)`. Trên máy không phải Windows thì két tắt và trả lỗi rõ ràng, trừ khi có biến `IUH_KET_TEST_SECRET` (dùng cho e2e).
- [ ] **Step 4:** ĐẠT. Thêm trên Windows: chạy một kịch bản nhỏ để thử bọc/mở thật, kết quả mở ra khớp với dữ liệu ban đầu.
- [ ] **Step 5: Commit** – "Két mật khẩu mã hoá trên ổ D, khoá bọc DPAPI".

### Task 5: Tiện ích trên slot: đọc CTĐT, lấy danh sách lớp, chế độ khách

**Files:**
- Modify: `extension/background.js`
  - thêm `slotReadCtdt({ cred })` và `slotCollect({ codes, gapMs })`;
  - `slotStatus` trả thêm `ctdt`, `login`, `pool`, `collect`.
- Modify: `extension/edusoft.js` (chế độ `collect` đọc `run.settings.collectGapMs`, mặc định 5000, giãn cách mỗi lần lọc)
- Modify: `app/cdp-slot.js`: thêm
  - `readCtdt(cred) → { ok }`
  - `pollCtdt() → { phase: 'working'|'done'|'error', rows?, sem?, error? }`
  - `collect(codes, gapMs) → { ok }`
  - `pollCollect() → { phase, pool?, done, total, error? }`
- Modify: `tests/mock/edusoft_multi.py` (trang `page=ctdtkhoisv` dựng từ dữ liệu 3 ảnh CTĐT không nhãn; tài khoản `font=vni` để thử lỗi font)
- Test: `tests/e2e_ctdt.js`

**Interfaces:**
- Consumes: `generalLogin`, `eds_goto`, `passiveCapture → eds_ctdt` có sẵn; `arm('collect', codes, true)` có sẵn.
- Produces: các hàm `CdpSlotDriver` ở trên. `rows` theo dạng `parseCtdt`: `{ code, name, tc, year, term, group, done, failed?, prereq? }`.

- [ ] **Step 1: Viết e2e hỏng** `tests/e2e_ctdt.js`, chạy cùng mock và Chrome như `e2e_slots.js`:
  - đúng mật khẩu → `phase 'done'`, ≥ 90 dòng, `IS103IU.done === true`, `BA005IU.done === false`, `IS113IU.group === '0101'`, `sem === '2026-2'`;
  - sai mật khẩu → `phase 'error'`, lỗi chứa "sai mật khẩu", Edusoft giả nhận đúng 1 lần đăng nhập;
  - tài khoản font VNI → sau 90 giây `phase 'error'`, lỗi chứa "font";
  - `collect(['IS103IU','IT069IU'], 4000)` → pool 2 môn; khoảng cách giữa hai yêu cầu lọc ≥ 4 giây (đọc từ nhật ký mock);
  - chế độ khách: `dispatchJob` với kế hoạch 1 môn → `status().settings.plan` chỉ có đúng môn đó; không còn mã nào từ `RM_SEED_CTDT` trong `eds_settings` hay `eds_run`.
- [ ] **Step 2:** chạy → HỎNG.
- [ ] **Step 3: Cài.**
  - `slotReadCtdt`: đặt `iu_cred` (session), `eds_goto = { url: CTĐT, until: now+5m }`, `eds_login = {}`, rồi mở trang đăng nhập.
  - `pollCtdt` ra `'done'` khi `eds_ctdt.at ≥ lúc bắt đầu`, ra `'error'` khi `eds_login.failed`.
  - Hết giờ 90 giây do bộ điều phối tính (Task 6).
- [ ] **Step 4:** e2e ĐẠT; `e2e_slots.js` vẫn 60/60, `e2e_gate.js` vẫn 5/5.
- [ ] **Step 5: Commit** – "Slot: đọc CTĐT, lấy danh sách lớp giãn cách, chế độ khách".

### Task 6: Bộ điều phối: việc đọc CTĐT, lấy lớp, két, dựng lại kế hoạch, sai ngày

**Files:**
- Modify: `app/chrome-orchestrator.js`
- Test: `tests/unit_dieu_phoi.js` (slot giả theo kiểu `FakeDriver` trong `unit_app.js`, có thêm `readCtdt/pollCtdt/collect/pollCollect`)

**Interfaces:**
- Consumes: `Ket` (Task 4), `buildPlan` (Task 3), `parseRegDate` (Task 2), hàm slot (Task 5).
- Produces:
  - `requestCtdt({ studentCode, user, pass, ip }) → { jobId }`: mật khẩu vào két với `deleteAfter = now + 24h`.
  - `ctdtStatus(jobId) → { state: 'queued'|'running'|'done'|'error', ahead: number, rows?, sem?, error? }`. Kết quả giữ trong RAM 30 phút.
  - `collectCatalog(codes: string[], slotId: number) → { jobId }`; `collectStatus() → { state, done, total, missing: string[] }`. Xong thì `store.setCatalog(label, merged)`.
  - `changeRegDate(orderId, regDate) → Order`
  - `deletePassword(orderId) → Order`: huỷ đơn chưa chạy và xoá két.
  - Hằng số: `CTDT_TIMEOUT_MS = 90000`.

- [ ] **Step 1: Viết kiểm thử hỏng:**
  - Có đơn đăng ký đã tới giờ và có việc đọc CTĐT cùng chờ một slot → đơn đăng ký được giao trước.
  - Đọc CTĐT hết 90 giây → `state 'error'`, slot rảnh trở lại.
  - Đơn giỏ đã trả tiền, RAM không có mật khẩu nhưng két có → vẫn giao cho slot. Két lỗi khoá → đơn `needs_attention`, `needPassword: true`, không gọi `dispatchJob`.
  - Lúc giao: pool có thêm lớp cho môn trước đó `options: []` → `dispatchJob` nhận kế hoạch có nhóm. Vẫn không có lớp → `missingCourses` ghi lý do "chưa có danh sách lớp".
  - Slot báo `outOfTimeExceeded` → đơn `needs_attention`, `wrongDate: true`, két còn.
  - `changeRegDate` → `queued`, `scheduledAt` mới, `wrongDate: false`.
  - Két bị xoá khi đơn sang `done`, `resolved`, `cancelled`, khi hoàn tiền, và qua `sweep` khi quá `ketUntil` (= 08:00 ngày chọn + 3 ngày).
  - Đơn giỏ chưa trả tiền quá `cartPayExpireMin` → tự huỷ và xoá két.
- [ ] **Step 2:** chạy → HỎNG.
- [ ] **Step 3: Cài.**
  - Hàng việc phụ (CTĐT, lấy lớp) nằm trong RAM. `_tick` giao đơn đăng ký trước, rồi mới tới việc phụ.
  - Việc phụ không giao vào slot nếu còn đơn đã trả tiền có `scheduledAt` trong vòng `preArmMs + 10 phút`.
  - Lấy lớp chỉ chạy trên slot do chủ dự án chọn (slot đó đã tự đăng nhập tài khoản chủ dự án).
- [ ] **Step 4:** ĐẠT; `unit_app` 82/82.
- [ ] **Step 5: Commit** – "Điều phối: đọc CTĐT, lấy lớp, két, dựng lại kế hoạch lúc giao, sai ngày".

### Task 7: API web khách: đọc CTĐT, báo giá, thanh toán, tra cứu

**Files:**
- Modify: `app/server.js`
- Test: `tests/unit_gio_api.js`

**Interfaces:**
- Consumes: Task 2, 3, 4, 6; `vietQr`, `memoFor` có sẵn.
- Produces (các tuyến công khai):
  - `POST /api/ctdt/read {studentCode, sealed, consent:true, turnstile}`
    - trả `202 {jobId, token}`
    - lỗi `429` khi quá giới hạn MSSV/IP
    - lỗi `503` khi `ctdtReadEnabled=false`
  - `POST /api/ctdt/status {jobId, token} → {state, ahead, rows?, sem?, studentCode, cohort, studyYear, error?}`
    - `rows` chỉ gồm `code, name, tc, group, done, failed, year, term`
  - `POST /api/cart/quote {items, regDate?} → quoteCart(...) + { regDate?: { ok, label|error }, capLeft? }`
  - `POST /api/checkout {studentCode, items, regDate, confirmDate:true, sealed?, ctdtJobId?, token?, contact, consent:true, turnstile}`
    - trả `201 {id, token, payment:{amount, memo, qr, bank, account, holder, expiresAt}, scheduledLabel}`
    - `sealed` không bắt buộc nếu `ctdtJobId`+`token` đúng (dùng mật khẩu đã có trong két)
  - `POST /api/lookup/date {id, token, regDate, confirmDate:true}`
  - `POST /api/lookup/delete {id, token}`
  - `publicView` thêm `regDate`, `regLabel`, `wrongDate`, `ahead` (thứ tự trong ngày), `cart`.

- [ ] **Step 1: Viết kiểm thử hỏng:**
  - Đọc CTĐT lần thứ 4 trong ngày cho cùng MSSV → `429`.
  - Lần thứ 11 trong giờ từ cùng IP → `429`, nhưng không bị chặn IP.
  - `checkout` thiếu `confirmDate` → `400` "xác nhận ngày", không tạo đơn.
  - `dailyCap=1`: hai `checkout` song song cùng ngày, cả hai đã trả (webhook giả) → đơn thứ hai nhận `409` "hết suất" ngay lúc `checkout`. Suất tính cả đơn đang chờ trả tiền chưa hết hạn.
  - Cùng MSSV hai `checkout` song song → một `201`, một `409`.
  - `checkout` đúng → `payment.qr` bắt đầu bằng `000201`, `amount` khớp `quoteCart`.
  - Webhook SePay đủ tiền → `/api/lookup` ra `status 'queued'`, `payStatus 'paid'`, `regLabel` đúng.
  - Không phản hồi nào chứa mật khẩu; không tệp nào trong `data` chứa mật khẩu.
  - Gọi các tuyến mới mà không qua Cloudflare khi `requireCloudflare` bật → `403`.
- [ ] **Step 2:** chạy → HỎNG.
- [ ] **Step 3: Cài.**
  - Kiểm tra suất và MSSV rồi tạo đơn nằm chung trong `orchestrator._serialize`.
  - `checkout` có `ctdtJobId` thì chuyển mục két từ `jobId` sang mã đơn (`get` → `put(orderId, …, ketUntil)` → `remove(jobId)`).
  - `cohort`/`studyYear` lấy từ `parseMssv` (`app/mssv.js`) và năm học hiện tại.
  - Giới hạn tốc độ dùng `guard.hit` (không dùng `guard.fail` cho quá tải, theo bản 2.1.3).
  - Sai mã tra cứu vẫn gọi `guard.fail`.
- [ ] **Step 4:** ĐẠT; `unit_app`, `unit_chiu_tai` vẫn đạt.
- [ ] **Step 5: Commit** – "API: đọc CTĐT, báo giá giỏ, thanh toán theo ngày, đổi ngày, xoá mật khẩu".

### Task 8: Web khách: luồng 4 bước và popup thành công

**Files:**
- Modify: `app/web/index.html`, `app/web/web.js`, `app/web/web.css` (thay `#pane-reg`; tăng `?v=` lên `2.2.0`)
- Test: `tests/ui_gio.js`. Chrome thật (headless, CDP như `e2e_slots.js`) mở web khách với các API giả lập.

**Interfaces:**
- Consumes: các tuyến ở Task 7.
- Produces: các vùng giao diện
  - `#step-ctdt`
  - `#step-table`: lọc Chưa học/Tất cả, ô `#improve`, nút nổi `#toCart`
  - `#step-cart`: lưới tiết 1–16 × Thứ 2–7, ô `#regDate`, ô xác nhận `#confirmDate`, nút `#toPay`
  - `#step-pay`: QR, đếm ngược, hỏi trạng thái mỗi 3 giây
  - `#paidPopup`: vòng xanh, dấu tích vẽ dần bằng SVG/CSS, số tiền, mã đơn, giờ, "Lưu mã tra cứu", "Xem đơn"

- [ ] **Step 1: Viết kiểm thử hỏng** `tests/ui_gio.js`:
  - Chưa tích môn nào thì `#toCart` ẩn; tích 1 môn thì hiện "→ 1 môn · 3 TC".
  - Môn `done` không có ô tích.
  - Nút Quay lại giữ lựa chọn.
  - `#toPay` bị vô hiệu cho tới khi có ngày hợp lệ và đã tích `#confirmDate`; câu xác nhận chứa đúng `label` từ máy chủ.
  - Sau khi webhook giả báo đủ tiền, trong ≤ 4 giây `#paidPopup` hiện ra, có mã đơn.
  - Ở khung 375 px không có thanh cuộn ngang.
  - Giỏ có hai môn trùng giờ (`clash`) → có cảnh báo gợi ý bỏ bớt môn, vẫn cho thanh toán.
  - Webhook giả báo thiếu tiền → hiện "Đã nhận X, còn thiếu Y" và QR phần còn thiếu.
- [ ] **Step 2:** chạy → HỎNG.
- [ ] **Step 3: Cài.** Gần nút thanh toán ghi rõ: mật khẩu giữ (mã hoá) tới khi đăng ký xong, tối đa 3 ngày sau ngày đăng ký; nên đổi mật khẩu sau khi xong. CTĐT và giỏ giữ trong `sessionStorage` (khoá `iu_gio`). Mật khẩu mã hoá bằng `sealFor` như hiện nay. Không gửi CTĐT đầy đủ lên máy chủ, chỉ gửi `items`.
- [ ] **Step 4:** ĐẠT. Chụp ảnh 4 bước (máy tính và điện thoại) để chủ dự án xem.
- [ ] **Step 5: Commit** – "Web: đặt đăng ký theo CTĐT – bảng môn, giỏ, thanh toán, popup".

### Task 9: Bảng điều khiển của chủ dự án

**Files:**
- Modify: `app/server.js`. Tuyến bảng điều khiển:
  - `POST /api/catalog/collect {codes, slotId}`
  - `GET /api/catalog/collect`
  - `GET /api/catalog/missing`
  - `POST /api/catalog` dùng `parseClassTableAny`
- Modify: `app/public/index.html`, `app/public/app.js`, `app/public/styles.css`
- Test: thêm ca vào `tests/unit_gio_api.js`

**Interfaces:**
- Consumes: Task 1, 6.
- Produces:
  - Cài đặt mới: `pricePerCourse`, `pricePerImprove`, `dailyCap`, `cartPayExpireMin`, `ctdtReadEnabled`, `precheckEnabled`.
  - Bảng "Các ngày có đơn" `{ regDate, paid, waiting, capLeft }`.
  - Cột đơn: Ngày ĐK, Thứ tự, Két (🔑 + hạn xoá).
  - Cảnh báo đỏ khi `ketError`.

- [ ] **Step 1: Viết kiểm thử hỏng:**
  - `GET /api/catalog/missing` liệt kê mã có trong giỏ của đơn đang hoạt động mà danh sách lớp chưa có.
  - `POST /api/catalog` với mẫu IUGen kiểu Chromium → 2 môn.
  - Tuyến `collect` không truy cập được từ cổng web khách (`404`).
- [ ] **Step 2–4:** cài đặt, rồi kiểm thử ĐẠT.
- [ ] **Step 5: Commit** – "Bảng điều khiển: giá theo môn, suất mỗi ngày, lấy danh sách lớp, két".

### Task 10: Gửi ảnh CTĐT và quét chữ trên máy khách (đợt 2)

**Files:**
- Create: `app/web/ocr-ctdt.js`. Dùng Tesseract trong `extension/schedule/vendor`, phục vụ qua đường `/vendor/*` của web khách, `Cache-Control: public, max-age=604800`.
- Modify: `app/server.js` (`staticFile` cho phép đúng các tệp vendor đã liệt kê), `app/web/web.js`
- Test: `tests/unit_ocr_ctdt.js`. Kiểm hàm `ocrRowsFromText(text, knownCodes) → rows` bằng chữ mẫu lấy từ OCR thật của 3 ảnh CTĐT; chữ mẫu lưu ở `tests/mau-ctdt-ocr/*.txt`. Ảnh gốc chỉ để trên máy, có `.gitignore`.

**Interfaces:**
- Produces: `ocrRowsFromText(text: string, known: Set<string>) → [{ code, tc: number|null, done: boolean|null, group: string, sure: boolean }]`

- [ ] **Step 1: Viết kiểm thử hỏng:**
  - Đọc ra ≥ 90 mã.
  - `IS103IU.done === true` (cột cuối "X"), `EN008IU.done === true` (cột cuối là mã), `BA005IU.done === false`.
  - `IS071IU.tc === 10`.
  - Mã đọc nhầm `IS1O3IU` được sửa thành `IS103IU` nhờ `known`.
- [ ] **Step 2–4:** cài đặt, rồi kiểm thử ĐẠT. Thử tay trong Chrome với 3 ảnh thật: ≥ 95% mã đúng.
- [ ] **Step 5: Commit** – "Gửi ảnh CTĐT, quét chữ trên máy khách".

### Task 11: Kiểm tra mật khẩu lúc 20:00 hôm trước (đợt 2)

**Files:**
- Modify: `app/chrome-orchestrator.js`, `extension/background.js` (`slotCheckLogin({ cred })`: chỉ đăng nhập rồi thoát), `app/cdp-slot.js` (`checkLogin`, `pollLogin`)
- Test: thêm ca vào `tests/unit_dieu_phoi.js`; thêm ca e2e vào `tests/e2e_ctdt.js`

- [ ] **Step 1: Viết kiểm thử hỏng:**
  - Lúc 20:00 (giờ +07) hôm trước `regDate`, mỗi đơn đã trả tiền được thử đúng một lần, giữa hai lần cách ≥ 5 giây.
  - Sai mật khẩu → `needs_attention` + `needPassword`, giờ chạy giữ nguyên.
  - `precheckEnabled=false` → không thử đơn nào.
- [ ] **Step 2–4:** cài đặt, rồi kiểm thử ĐẠT.
- [ ] **Step 5: Commit** – "Kiểm tra mật khẩu tối hôm trước".

### Task 12: Đưa lên máy, kiểm thử toàn bộ, chạy thử thật

- [ ] Thêm các tệp kiểm thử mới vào `.github/workflows/kiem-thu.yml` và `Chay-Kiem-Thu.cmd`. Chạy toàn bộ trên máy này và trên Windows; tất cả phải ĐẠT.
- [ ] Sao lưu tệp sẽ thay vào `D:\EdusoftTool\_cu-DKHP-2026-12-18\2.1.3-truoc-gio-hang\`, rồi chép bản mới vào thư mục app. Nhờ chủ dự án đóng app và mở lại.
- [ ] Cập nhật `HUONG-DAN-SU-DUNG.md` (luồng mới, giá, suất, két, lấy lớp) và `HOP-DEN-CHO-CLAUDE.md`.
- [ ] Chạy thử thật, có chủ dự án theo dõi:
  1. Chủ dự án tự đăng nhập Edusoft trên một slot, bấm "Lấy danh sách lớp" cho vài môn.
  2. Đọc CTĐT tự động bằng tài khoản của chủ dự án qua `https://iuhelper.id.vn`.
  3. Bỏ 1 môn vào giỏ, đặt giá 2.000đ, chọn ngày giả trong tương lai.
  4. Chuyển khoản thật 2.000đ → popup thành công hiện ra.
  5. Đổi ngày ở trang tra cứu, rồi xoá mật khẩu và huỷ đơn. Không chạy đăng ký thật trên Edusoft.
- [ ] Mở PR cho các bản 2.1.2, 2.1.3 và tính năng này lên `gaconcute1411/iu-helper-web`, ghi chú phần sẽ đụng PR #5 (SQLite).
