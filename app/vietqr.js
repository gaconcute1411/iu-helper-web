'use strict';
// Chuỗi VietQR (chuẩn EMVCo – NAPAS) để khách quét bằng app ngân hàng: số tiền + nội dung chuyển khoản điền sẵn.
const tlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
function crc16(s) {
  let crc = 0xffff;
  for (const b of Buffer.from(s, 'utf8')) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
// Nội dung CK chỉ chữ + số, không dấu cách (ngân hàng hay bỏ dấu cách/gạch; khớp "Cấu trúc mã thanh toán" của SePay:
// tiền tố IUH + 12 ký tự chữ/số) → "IUH20261218AB12"
const memoFor = (orderId) => 'IUH' + String(orderId).replace(/^ORD-/, '').replace(/-/g, '');
function vietQr({ bin, account, amount, memo }) {
  if (!/^\d{6}$/.test(bin || '') || !/^[0-9A-Za-z]{4,19}$/.test(account || '')) return '';
  const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', bin) + tlv('01', account)) + tlv('02', 'QRIBFTTA');
  let s = tlv('00', '01') + tlv('01', amount ? '12' : '11') + tlv('38', merchant) + tlv('53', '704');
  if (amount) s += tlv('54', String(Math.round(amount)));
  s += tlv('58', 'VN');
  if (memo) s += tlv('62', tlv('08', memo.replace(/[^0-9A-Za-z ]/g, '').slice(0, 25)));
  s += '6304';
  return s + crc16(s);
}
// Ngân hàng hay dùng (mã BIN NAPAS) – hiển thị trong Cài đặt
const BANKS = [
  ['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970418', 'BIDV'], ['970405', 'Agribank'], ['970422', 'MB Bank'], ['970407', 'Techcombank'],
  ['970416', 'ACB'], ['970432', 'VPBank'], ['970423', 'TPBank'], ['970403', 'Sacombank'], ['970437', 'HDBank'], ['970441', 'VIB'], ['970443', 'SHB'],
  ['970426', 'MSB'], ['970448', 'OCB'], ['970454', 'Bản Việt (BVBank/Timo)'], ['546034', 'CAKE by VPBank'], ['970431', 'Eximbank'], ['970440', 'SeABank']
];
module.exports = { vietQr, memoFor, crc16, BANKS };
