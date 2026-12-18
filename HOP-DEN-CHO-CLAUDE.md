# Ghi chú cho Claude – đọc trước khi sửa app Đăng ký hộ học phần

## Sơ đồ
- `app/start-chrome-app.js`: điểm vào. Nối store + BlackBox + CredVault + ChromeOrchestrator + server.
- `app/server.js`: 2 cổng.
  - `:48200` là bảng điều khiển (`app/public`). Kiểm tra Host/Origin/sec-fetch.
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
- `node tests/unit_app.js`: không cần Chrome.
- e2e (`tests/e2e_slots.js`, `tests/e2e_gate.js`) cần Chrome + mock HTTPS:
  - `mock/edusoft_multi.py`: nhiều tài khoản, `/__state`, `/__seed`.
  - qato: `qato.py` + `qato_ko.py` + `tls_proxy.py`.
  - Chrome dùng `--host-resolver-rules` để trỏ tên miền thật về mock.

## Ràng buộc của chủ máy (không được vi phạm)
- Không bao giờ đụng môn đã lưu.
- Không spam F5.
- Không lưu mật khẩu ra đĩa.
- Không bịa thông tin khảo sát.
- Không giả thao tác người.
- Không ghi gì vào ổ C.
- Không tự bấm đăng ký trên tài khoản thật khi chưa được chủ máy đồng ý trong chat.
