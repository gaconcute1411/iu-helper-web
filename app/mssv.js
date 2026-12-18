'use strict';
// Tiền tố MSSV HCMIU → ngành. Dữ liệu từ docs/ke-hoach/mssv-prefix-doi-chieu.md (Đức đối chiếu 18/12/2026 với
// danh sách SV tốt nghiệp 2025–2026 đợt 1 trên Edusoft). Tiền tố không có trong bảng → "chưa xác minh", KHÔNG đoán.
// Dạng MSSV: <mã ngành 4 chữ><2 chữ hệ: IU = IU cấp bằng><2 số khoá><số thứ tự>, vd ITITIU25001.
const MAJORS = {
  BAACIU: 'Kế toán', BABAIU: 'Quản trị Kinh doanh', BAFNIU: 'Tài chính - Ngân hàng',
  FAFBIU: 'Tài chính - Ngân hàng (tiền tố khác, cần xác minh chương trình)',
  BEBEIU: 'Kỹ thuật Y sinh', BTBTIU: 'Công nghệ Sinh học', BTBCIU: 'Hóa học', BTFTIU: 'Công nghệ Thực phẩm', BTCEIU: 'Kỹ thuật Hóa học',
  CECEIU: 'Kỹ thuật Xây dựng', EEEEIU: 'Kỹ thuật Điện tử - Viễn thông', EEACIU: 'Kỹ thuật Điều khiển và Tự động hóa', ENENIU: 'Ngôn ngữ Anh',
  EVEVIU: 'Kỹ thuật Môi trường', IELSIU: 'Logistics và Quản lý chuỗi Cung ứng', IEIEIU: 'Kỹ thuật Hệ thống Công nghiệp',
  ITITIU: 'Công nghệ Thông tin', ITCSIU: 'Khoa học Máy tính', ITDSIU: 'Khoa học Dữ liệu', MAMAIU: 'Toán Ứng dụng', SESEIU: 'Kỹ thuật Không gian'
};
const RE = /^([A-Z]{4})([A-Z]{2})(\d{2})(\d{2,5})$/;
// → { ok, prefix, major, verified, iu, cohort } ; ok=false khi sai dạng
function parseMssv(code) {
  const s = String(code || '').trim().toUpperCase();
  const m = RE.exec(s);
  if (!m) return { ok: false };
  const prefix = m[1] + m[2], major = MAJORS[prefix] || '';
  return { ok: true, prefix, major, verified: !!major, iu: m[2] === 'IU', cohort: 2000 + Number(m[3]) };
}
module.exports = { MAJORS, parseMssv };
