'use strict';
// Webhook báo tiền về từ dịch vụ đọc giao dịch ngân hàng → tự xác nhận đơn "Chờ thanh toán".
// Hỗ trợ: SePay (header "Authorization: Apikey <khoá>"), Casso bản cũ (header "Secure-Token: <khoá>"), hoặc header "X-IUH-Secret: <khoá>".
// Khớp đơn theo nội dung CK "IUH <YYYYMMDD><XXXX>" (ngân hàng hay bỏ dấu cách / viết hoa / thêm chữ phía trước).
const crypto = require('node:crypto');

function secretFromHeaders(h) {
  const a = String(h['authorization'] || '');
  const m = /^(?:Apikey|Bearer)\s+(\S+)$/i.exec(a.trim());
  if (m) return m[1];
  return String(h['secure-token'] || h['x-iuh-secret'] || '').trim();
}
function secretOk(given, want) {
  if (!want || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest(), b = crypto.createHash('sha256').update(want).digest();
  return crypto.timingSafeEqual(a, b);
}
// "IUH 20261218AB12" → "ORD-20261218-AB12"
function orderIdFromContent(content) {
  const m = /IUH[\s._-]*(\d{8})[\s._-]*([0-9A-F]{4})(?![0-9A-Z])/i.exec(String(content || ''));
  return m ? `ORD-${m[1]}-${m[2].toUpperCase()}` : null;
}
const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? Math.round(n) : 0; };
// Trả về danh sách giao dịch TIỀN VÀO đã chuẩn hoá: { txId, provider, amount, content, account, at }
function normalize(body) {
  const out = [];
  if (body && typeof body === 'object' && 'transferAmount' in body) {              // SePay
    if (String(body.transferType || 'in').toLowerCase() !== 'in') return out;
    out.push({ txId: 'sepay:' + (body.id ?? body.referenceCode), provider: 'SePay', amount: num(body.transferAmount),
      content: [body.code, body.content || body.description].filter(Boolean).join(' '), account: String(body.accountNumber || ''), at: Date.parse(body.transactionDate) || Date.now() });
    return out;
  }
  if (body && typeof body === 'object' && 'data' in body) {                       // Casso (data là 1 giao dịch hoặc mảng)
    const list = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    for (const d of list) {
      const amount = num(d.amount);
      if (amount <= 0) continue;                                                     // tiền ra
      out.push({ txId: 'casso:' + (d.id ?? d.tid ?? d.reference), provider: 'Casso', amount, content: String(d.description || ''),
        account: String(d.accountNumber || d.bank_sub_acc_id || d.subAccId || ''), at: Date.parse(d.transactionDateTime || d.when) || Date.now() });
    }
    return out;
  }
  if (body && typeof body === 'object' && 'amount' in body && 'txId' in body) {     // dạng chung (tự viết / thử)
    if (num(body.amount) > 0) out.push({ txId: 'iuh:' + body.txId, provider: 'Khác', amount: num(body.amount), content: String(body.content || ''), account: String(body.account || ''), at: Date.now() });
  }
  return out;
}
module.exports = { secretFromHeaders, secretOk, orderIdFromContent, normalize };
