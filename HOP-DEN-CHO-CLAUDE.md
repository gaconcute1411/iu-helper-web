# Ghi chú cho Claude – đọc trước khi sửa app Đăng ký hộ học phần

## Sơ đồ
- `app/start-chrome-app.js`: điểm vào. Nối store + BlackBox + CredVault + ChromeOrchestrator + server.
- `app/server.js`: 2 cổng.
  - `:48200` là bảng điều khiển (`app/public`). Kiểm tra Host/Origin/sec-fetch.
  - `app/tunnel.js`: chạy `cloudflared tunnel --no-autoupdate run --token-file data/cloudflare-tunnel.token` làm tiến trình con của app (không dịch vụ Windows, không ổ C). Đường dẫn công khai `iuhelper.id.vn → http://127.0.0.1:48300` đặt trên Cloudflare (tunnel `iuhelper-web`). Token không bao giờ nằm trên dòng lệnh, nhật ký hay GitHub; trạng thái hiện ở `/api/status.tunnel` (chỉ bảng điều khiển).
  - Giới hạn tốc độ (2.1.3): chỉ thao tác SAI (mã sai, bẫy bot, sai khoá webhook…) mới gọi `guard.fail` (tính vào ngưỡng tự chặn IP). Quá tải thuần tuý chỉ `guard.count` + 429, vì nhiều SV dùng chung IP. Tệp tĩnh `Cache-Control: public, max-age=600`, `index.html` no-cache, asset có `?v=` trong index.html (tăng khi đổi bản).
  - `:48300` là web khách (`app/web`), có Guard, Turnstile và sealed password.
- `app/guard.js`: giới hạn tốc độ, tự chặn IP (`data/security.json`), Turnstile, IP thật từ CF-Connecting-IP (chỉ tin khi kết nối đến từ loopback).
- `app/creds.js`: RSA-OAEP-2048 (khoá mỗi phiên) để mở gói từ trình duyệt `{u,p,t}`; AES-256-GCM trong RAM. Có `scrub()` để xoá mật khẩu khỏi chuỗi trước khi ghi hộp đen.
- `app/store.js`: `data/orders.json`, `invites.json`, `ledger.json`, `catalog.json`, `config.json`. Ghi nguyên tử. Trạng thái đơn:
  - `awaiting_payment → queued → running → (awaiting_review) → done | needs_attention → resolved | cancelled`
  - Thanh toán: `payStatus` = `unpaid | paid | free | refunded`.
- `app/chrome-orchestrator.js`:
  - Vòng `_tick`: housekeeping 15 s (huỷ đơn quá hạn thanh toán, tự mở lại slot sập), poll slot, giao đơn.
  - `_finish` chụp ảnh, lấy nhật ký IU Helper của đơn lỗi vào hộp đen, xoá hoặc rút ngắn hạn mật khẩu.
- `app/cdp-slot.js`: Chrome 159 không còn `--load-extension`, nên dùng CDP `Extensions.loadUnpacked` + `--enable-unsafe-extension-debugging`. Gọi `globalThis.__iuSlotBridge` (reset/dispatch/dispatchSurvey/status/approveSave) trong service worker.
- `extension/`: IU Helper 3.4.2 bản khách + cầu nối slot (cuối `background.js`).
  - `edusoft.js` ghi `run.alreadySavedCodes`, `lockedGroupMismatches`, `loginFailed`, `outOfTimeExceeded`.
  - Khoá môn đã lưu nằm ở `lockViolations` / `guardBeforeSave` / `isLocked`.
- `app/vietqr.js`: chuỗi EMVCo + CRC16.
- `app/bankhook.js`: chuẩn hoá webhook SePay (`Authorization: Apikey`) / Casso (`Secure-Token`) / dạng chung (`X-IUH-Secret`), tìm mã đơn trong nội dung CK.
  - `orchestrator.receiveBankPayment` ghi sổ, gắn đơn và đặt trạng thái giao dịch: matched / partial / over / late / unmatched. Chống trùng theo `txId`, lưu trong `data/bank-tx.json`.
  - `assignBankTx` gán tay một giao dịch vào đơn, không ghi sổ lần nữa.
- Bản 2.2 – đăng ký hộ theo CTĐT (spec `docs/superpowers/specs/2026-12-18-dang-ky-ho-theo-ctdt-design.md`, kế hoạch `docs/superpowers/plans/…`, quyết định `docs/superpowers/QUYET-DINH.md`):
  - `app/regdate.js`: ngày đăng ký → 08:00 +07:00, nhận tới 06:00 cùng ngày, ≤ 60 ngày.
  - `app/cart.js`: `quoteCart` / `buildPlan` (iuGenerate có `maxSteps`, hết bước thì xếp tham lam – không bao giờ làm đơ app lúc 08:00).
  - `app/ket.js`: két `data/ket` (AES-256-GCM, AAD = mã đơn, khoá bọc DPAPI qua PowerShell stdin). Lỗi mở khoá KHÔNG ghi đè `khoa.dpapi`.
  - `app/iugen-parse.js` (+ `parser.parseClassTableAny`): đọc dán bảng lớp kiểu IUGen (MIT) / Edusoft thô.
  - Điều phối: việc phụ (đọc CTĐT, lấy lớp, kiểm tra 20:00) chỉ chạy trên slot rảnh, không chiếm slot sát giờ chạy, không dùng slot "giữ cho chủ"; đơn giỏ dựng lại kế hoạch từ danh sách lớp mới nhất lúc giao.
  - Tuyến công khai mới: `/api/ctdt/read|status`, `/api/cart/quote`, `/api/checkout`, `/api/lookup/date|delete` (hợp đồng: mục 5 `docs/superpowers/prompts/gpt-viec-1-8.md`).
- `app/mssv.js`: bảng tiền tố MSSV → ngành (nguồn `docs/ke-hoach/mssv-prefix-doi-chieu.md`). Không đoán tiền tố lạ.

## Đọc hộp đen
`data/hop-den/xuat/hop-den-*.json` gồm:

| Khoá | Nội dung |
|---|---|
| `tomTatLoi` | Lỗi gom theo nội dung, kèm số lần |
| `donLoi` | Đơn lỗi: kế hoạch môn, savedCourses/missingCourses, 40 dòng nhật ký |
| `suKien` | 800 sự kiện cuối. Mỗi sự kiện `{t, lvl, src, msg, data}`; lỗi đơn có `data.ext.runLog` (60 dòng nhật ký IU Helper của slot) |
| `slot`, `hangDoi`, `cauHinh`, `moiTruong` | Trạng thái slot, số đơn theo trạng thái, cấu hình, môi trường |

## Lỗi thường gặp → hướng sửa
| Dấu hiệu | Nguyên nhân hay gặp |
|---|---|
| "Không mở được slot … Google Chrome not found" | Chrome ở chỗ khác → đặt biến `IU_CHROME` |
| "Profile_N đang bị khoá" | Chrome của slot còn treo → tắt `chrome.exe` có `--user-data-dir=…Profile_N` |
| "Extension service worker unavailable" | Chrome mới đổi cơ chế nạp tiện ích → xem `Extensions.loadUnpacked` trong `cdp-slot.js` |
| Đơn đăng ký "Thiếu môn…" | So `runLog`: lớp đầy / trùng lịch / ngoài giờ / Edusoft đổi HTML (`edusoft.js` đọc bảng) |
| "Edusoft báo sai thông tin đăng nhập" | Mật khẩu sai → khách nhập lại ở Tra cứu |
| `qato` lỗi | `data.ext.survey.lastError`; `survey/survey.js` + `page_runner.js` |
| Nhiều sự kiện security | Bị dò mã / bot → bật Turnstile, WAF, "Chỉ qua Cloudflare" |

## Phân công trong nhóm (docs/ke-hoach)
- Việc A (OCR) nằm ở PR #1. Khảo sát giữ chọn ngẫu nhiên mức 4–5 theo quyết định của Đức.
- Việc B (CSDL SQLite + tài khoản) do Gemini làm (`app/db.js`). Khi sửa, đừng làm trùng phần này.
- Gói G (tự xác nhận chuyển khoản) đã làm trong `bankhook.js`. Phần dữ liệu CTĐT K23–K26 và gợi ý môn vẫn chưa làm.

## Kiểm thử
- `Chay-Kiem-Thu.cmd` / CI: 10 bộ không cần Chrome (unit_app, unit_tunnel, unit_chiu_tai, unit_gio, unit_cart, unit_ket, unit_iugen, unit_dieu_phoi, unit_gio_api, unit_bang_dieu_khien).
- `tests/ui_gio.js`: Chrome headless + máy chủ thật (web khách 4 bước).
- `tests/e2e_ctdt.js`: đọc CTĐT, lấy lớp, kiểm tra 20:00 với Edusoft giả (`tests/mock/edusoft_multi.py`).
- e2e (`tests/e2e_slots.js`, `tests/e2e_gate.js`) cần Chrome + mock HTTPS:
  - `mock/edusoft_multi.py`: nhiều tài khoản, `/__state`, `/__seed`.
  - qato: `qato.py` + `qato_ko.py` + `tls_proxy.py`.
  - Chrome dùng `--host-resolver-rules` để trỏ tên miền thật về mock.

## Ràng buộc của chủ máy (không được vi phạm)
- Không bao giờ đụng môn đã lưu.
- Không spam F5.
- Mật khẩu chỉ nằm trên đĩa trong két `data/ket` (mã hoá, tự xoá); không bao giờ ở dạng rõ trên đĩa, nhật ký, hộp đen, GitHub.
- Không bịa thông tin khảo sát.
- Không giả thao tác người.
- Không ghi gì vào ổ C.
- Không tự bấm đăng ký trên tài khoản thật khi chưa được chủ máy đồng ý trong chat.
