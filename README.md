# IU Helper Web – Đăng ký hộ học phần HCMIU (5 Chrome)

Gồm 3 phần trong một app Node.js (không cần cài thư viện):
- **Web khách** (`app/web`, cổng 48300): xếp lịch, đặt đăng ký theo CTĐT (đọc CTĐT tự động → giỏ môn → ngày đăng ký → VietQR), khảo sát hộ, tra cứu đơn.
- **App quản lý** (`app/public`, cổng 48200, chỉ máy chạy): 5 slot Chrome, hàng đợi, dòng tiền, mã đơn, bảo vệ, hộp đen, cài đặt.
- **Tiện ích IU Helper 3.4.2** (`extension/`) chạy trong từng slot Chrome.

Chạy: `node app/start-chrome-app.js --open-ui` (Windows: `Mo-App-5-Chrome.cmd`). Hướng dẫn: [HUONG-DAN-SU-DUNG.md](HUONG-DAN-SU-DUNG.md). Ghi chú kỹ thuật: [HOP-DEN-CHO-CLAUDE.md](HOP-DEN-CHO-CLAUDE.md). Kiểm thử: `Chay-Kiem-Thu.cmd` (10 bộ, hơn 650 ca không cần Chrome) + `tests/ui_gio.js`, `tests/e2e_*.js` (Chrome thật); GitHub Actions tự chạy mỗi lần đẩy code. Cần Node.js 22.13 trở lên (dùng `node:sqlite` có sẵn; đơn, mã đơn, sổ thu chi lưu ở `data/iu-helper.db`, lần đầu chạy tự chuyển từ các file JSON cũ và giữ nguyên file cũ). Web công khai: `https://iuhelper.id.vn` qua Cloudflare Tunnel chạy cùng app (`app/tunnel.js`).

Bộ xếp lịch theo ý tưởng [IUGen](https://github.com/Khoa-bit/IUGen2) (MIT); bộ đọc dán bảng lớp `app/iugen-parse.js` chép từ IUGen2 (MIT, xem `app/iugen-parse.LICENSE.txt`). QR: qrcode-generator (MIT). Phông Be Vietnam Pro (OFL).
