[IU HELPER] Việc B: Tài khoản người dùng + CSDL chuẩn hoá cho iu-helper-web

Bạn thiết kế và viết code, mình duyệt rồi tự đưa vào repo.

Repo (công khai): https://github.com/gaconcute1411/iu-helper-web, nhánh main, commit 60a3805. Node.js 22, KHÔNG dùng thư viện ngoài (README ghi "không cần cài thư viện"). Đọc HOP-DEN-CHO-CLAUDE.md (ghi chú kỹ thuật của dự án) và app/store.js trước.

Mục tiêu (theo ý tưởng của mình)
Sinh viên HCMIU tạo tài khoản IU Helper. Lần đăng nhập đầu, sinh viên trả lời vài câu: ngành, khoá (K23–K26), hệ (trong nước / liên kết). Hệ thống tự suy ra mã lớp, ví dụ CNTT K25 trong nước → ITITIU25. Sau đó hệ thống lưu hồ sơ để các bước sau (gợi ý môn theo CTĐT, xếp lịch, đặt đơn) dùng lại. CSDL phải thiết kế theo kiến thức môn Principles of Database Management.

Phần 1: Thiết kế (gửi trước khi viết code)
1. Sơ đồ quan hệ: các bảng users, sessions, student_profiles, programs (ngành × khoá × hệ, kèm mã lớp và nguồn tài liệu), courses, curriculum_items (program × course × kỳ đề nghị × bắt buộc/tự chọn × nhóm tự chọn), prerequisites, orders, payments, ledger_entries. Ghi khoá chính, khoá ngoại, ràng buộc UNIQUE/CHECK, chỉ mục.
2. Giải thích ngắn vì sao đạt 3NF; những chỗ cố ý không chuẩn hoá thì nêu lý do.
3. Cách chuyển dữ liệu: data/orders.json, ledger.json, invites.json → SQLite mà không mất đơn. Chạy lại lần hai không bị nhân đôi.
4. Quy tắc suy ra mã lớp: bảng ánh xạ ngành → tiền tố mã (ITIT, ...), kèm nguồn. Ngành chưa có nguồn thì để trống và đánh dấu "chưa xác minh". KHÔNG đoán.

Phần 2: Code
- Dùng `node:sqlite` (DatabaseSync) có sẵn trong Node 22. File CSDL nằm trong data/ (đã có trong .gitignore).
- app/db.js: mở CSDL, tạo schema bằng migration có số phiên bản, và các hàm truy vấn.
- Tài khoản: đăng ký bằng email + mật khẩu riêng của IU Helper, băm bằng crypto.scrypt với salt riêng, so sánh bằng timingSafeEqual. Phiên đăng nhập: cookie HttpOnly, SameSite=Lax, Secure khi chạy sau HTTPS; token ngẫu nhiên, chỉ lưu bản băm. Giới hạn số lần đăng nhập sai (dùng lại app/guard.js). TUYỆT ĐỐI không lưu mật khẩu Edusoft vào bảng nào.
- API trên web khách (cổng 48300, trong app/server.js): POST /api/account/register, /login, /logout; GET /api/account/me; PUT /api/account/profile. Giữ đúng các kiểm tra Origin/Turnstile đang có.
- Giao diện web khách: nút Đăng nhập/Đăng ký, form câu hỏi lần đầu, trang hồ sơ hiện mã lớp đã suy ra. Ngành, khoá, hệ chưa có dữ liệu thì ghi rõ "chưa có dữ liệu", không gợi ý bừa.
- Đơn mới đặt khi đã đăng nhập thì gắn user_id. Khách không đăng nhập vẫn đặt đơn được như hiện nay.
- store.js chuyển sang đọc/ghi qua db.js nhưng giữ nguyên giao diện hàm, để chrome-orchestrator và server không phải viết lại.

Kiểm thử
- Thêm ca vào tests/unit_app.js: đăng ký, đăng nhập đúng/sai, tách dữ liệu giữa 2 tài khoản, suy mã lớp, migration chạy 2 lần, CSDL không chứa mật khẩu dạng rõ, 55 ca cũ vẫn đạt.
- Chạy `node tests/unit_app.js`, dán kết quả thật. Không chạy được thì ghi "CHƯA CHẠY".

Cách trả kết quả
- Gửi Phần 1 trước. Có thể làm tiếp Phần 2 ngay, không cần chờ.
- Code: git unified diff so với 60a3805, hoặc nội dung đầy đủ của từng file, kèm đường dẫn.
- Không push, không tạo repo mới.
