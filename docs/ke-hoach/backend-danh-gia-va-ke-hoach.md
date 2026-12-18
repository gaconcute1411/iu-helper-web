# Backend iu-helper-web: đánh giá theo khung 19 mục và kế hoạch giao việc (18/12/2026)

Mốc đánh giá: commit 60a3805. Đã đọc app/server.js, store.js, guard.js, creds.js, blackbox.js, chrome-orchestrator.js và chạy `node tests/unit_app.js` (55/55 đạt).
Mức đánh giá: COMPLETED = có và đã kiểm thử; PARTIAL = có một phần; MISSING = chưa có.

## 1. Đánh giá hiện trạng

| # | Mục | Mức | Hiện có / còn thiếu |
|---|---|---|---|
| 1 | Xác thực & phân quyền | MISSING (khách) / PARTIAL (quản trị) | Khách chưa có tài khoản; tra cứu đơn bằng token 24 byte. Bảng điều khiển chỉ mở từ máy chạy (kiểm Host/Origin), chưa có đăng nhập, vai trò hay refresh token. |
| 2 | Quản lý người dùng | MISSING | Chưa có bảng người dùng, hồ sơ, vai trò, nhân viên hỗ trợ. |
| 3 | Quản lý dịch vụ | PARTIAL | 3 dịch vụ cố định (xếp lịch, đăng ký, khảo sát); giá nằm trong config. Chưa có CRUD, danh mục hay trạng thái dịch vụ. |
| 4 | Yêu cầu hỗ trợ / ticket | PARTIAL | Đơn có máy trạng thái riêng (awaiting_payment → queued → running → done/needs_attention → resolved/cancelled) và nhật ký. Chưa có ticket hỗ trợ chung, phân công, mức ưu tiên hay mở lại. |
| 5 | Nhắn tin | MISSING | Chỉ có SSE một chiều cho bảng điều khiển. |
| 6 | Thông báo | MISSING | Chưa có thông báo trong app hay email. |
| 7 | Tệp & media | PARTIAL | Có ảnh chụp kết quả đơn (evidence). Chưa có upload của người dùng. |
| 8 | Đánh giá | MISSING | |
| 9 | Dashboard & thống kê | PARTIAL | Dòng tiền, hàng đợi, số đơn theo trạng thái. Chưa có thời gian xử lý, tỷ lệ hoàn thành, hiệu suất nhân viên, mức hài lòng. |
| 10 | Quản trị | PARTIAL | Bảng điều khiển: đơn, mã đơn, sổ thu chi, bảo vệ, hộp đen, lớp, cài đặt. Chưa quản lý người dùng, nhân viên, vai trò. |
| 11 | Nhật ký & audit | PARTIAL | Hộp đen ghi lỗi và sự kiện, che MSSV và mật khẩu. Chưa có audit log bất biến theo người thực hiện. |
| 12 | Cấu hình hệ thống | PARTIAL | config.json có kiểm tra hợp lệ. Chưa có .env, cấu hình email hay thời gian phiên. |
| 13 | CSDL | PARTIAL | File JSON ghi nguyên tử. Chưa có schema quan hệ, khoá ngoại, migration, backup. |
| 14 | Kiến trúc API | PARTIAL | REST cơ bản, giới hạn kích thước body, thông báo lỗi chuẩn. Toàn bộ route nằm trong một file server.js; chưa có /api/v1, phân trang hay OpenAPI. |
| 15 | Bảo mật | PARTIAL, khá tốt | Có: rate limit, tự chặn IP, Turnstile, CSP, X-Frame-Options, nosniff, chặn Origin lạ và DNS rebinding, mật khẩu Edusoft mã hoá RSA+AES chỉ giữ trong RAM. Thiếu: băm mật khẩu tài khoản (vì chưa có tài khoản), phân quyền theo tài nguyên. |
| 16 | Lỗi & logging | PARTIAL | Có HttpError, thông báo lỗi chuẩn, không trả stack cho client. Lỗi 500 được ghi vào hộp đen. |
| 17 | Kiểm thử | PARTIAL | 55 ca unit/tích hợp; e2e cần Chrome và mock. Chưa có kiểm thử phân quyền hay đồng thời. |
| 18 | Hiệu năng | PARTIAL | Có hàng đợi đơn và 5 slot. Chưa có phân trang, cache hay job nền cho thông báo. |
| 19 | Triển khai & giám sát | PARTIAL | Có graceful shutdown (SIGINT/SIGTERM) và Cloudflare Tunnel. Chưa có health check, CI, Docker, sao lưu CSDL hay chiến lược rollback. |

## 2. Nguyên tắc kiến trúc đề xuất
- **Giữ không phụ thuộc thư viện ngoài**, đúng ràng buộc của repo: `node:sqlite` cho CSDL, `node:test` cho kiểm thử, `crypto` cho băm mật khẩu và ký token. "Real-time" dùng SSE + POST (khung cho phép "giải pháp tương đương"). Email gửi qua HTTP API của nhà cung cấp bằng `fetch`. **Đây là điểm cần bạn duyệt** (xem cuối file).
- Cấu trúc thư mục: `app/core` (config, db, errors, validate, auth middleware), `app/modules/<module>/{routes,controller,service,repository}.js`. Giữ nguyên các route cũ; route mới đặt dưới `/api/v1/...`.
- "Ticket" của khung = yêu cầu hỗ trợ của khách, gắn được với đơn đăng ký/khảo sát. Không tạo thêm một hệ đơn trùng lặp.
- Vai trò: `student`, `supporter`, `admin`. Bảng điều khiển cũ vẫn chỉ mở từ máy chạy, và có thêm đăng nhập admin.

## 3. Chia việc

| Gói | Ai làm | Nội dung | Phụ thuộc |
|---|---|---|---|
| A | dot (đang làm) | Sửa OCR + khảo sát chỉ điền theo mức khách chọn | – |
| **B mở rộng = Nền tảng** | Gemini (đang làm) | Mục 1, 2, 11, 12, 13 và phần lõi của 14, 15, 16: CSDL + migration/seeder, tài khoản, phiên + refresh token + thu hồi, RBAC, trạng thái tài khoản, hồ sơ + câu hỏi lần đầu + suy mã MSSV, audit log, lớp lỗi/validate/response chuẩn, .env.example | – |
| C | dot | Mục 3 Dịch vụ + mục 4 Ticket (máy trạng thái 7 bước, lịch sử, phân công, ưu tiên, mở lại, quyền truy cập) + nối với đơn cũ | B |
| D | Gemini | Mục 5 Nhắn tin theo ticket (SSE) + mục 7 Tệp (kiểm tra loại, dung lượng, magic bytes, phân quyền) + mục 8 Đánh giá | B, C |
| E | dot | Mục 6 Thông báo (in-app + email qua outbox, job nền có retry) + mục 9 Dashboard/thống kê + mục 10 màn quản trị người dùng/nhân viên | C, D |
| F | Gemini | Mục 14 OpenAPI + /api/v1 hoàn chỉnh, mục 17 bổ sung kiểm thử phân quyền/đồng thời, mục 19 health check, GitHub Actions, Dockerfile, sao lưu CSDL, hướng dẫn triển khai | B–E |
| G | sau | Dữ liệu CTĐT K23–K26, gợi ý môn, luồng Gợi ý → Xếp lịch → Đặt đăng ký, tự xác nhận chuyển khoản | B |

Mỗi gói: mình duyệt code, chạy kiểm thử nhiều lần, tra cứu nguồn để kiểm dữ liệu, rồi mở một PR riêng. Gói nào chưa kiểm thử được chức năng thật thì không ghi COMPLETED.

## 4. Cần bạn quyết
- Giữ nguyên "không thư viện ngoài" (khuyên dùng) hay cho phép npm (Express/Fastify, ws, Swagger UI)?
- Nhà cung cấp email cho xác minh và thông báo (ví dụ Resend, Brevo): cần tài khoản và API key do bạn tạo. Xác minh số điện thoại cần dịch vụ SMS trả phí, nên để sau.
