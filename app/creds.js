'use strict';
// Mật khẩu Edusoft của khách – 2 lớp mã hoá, KHÔNG BAO GIỜ ghi ra đĩa, log, hộp đen hay API:
//  1) Trên đường truyền: trình duyệt khách mã hoá {MSSV, mật khẩu, thời điểm} bằng khoá công khai RSA-OAEP-2048 (WebCrypto)
//     → máy chủ giải mã bằng khoá bí mật chỉ nằm trong RAM (sinh mới mỗi lần mở app). Cloudflare/nhật ký mạng chỉ thấy chuỗi mã hoá.
//  2) Trong RAM: AES-256-GCM với khoá ngẫu nhiên của tiến trình; chỉ giải mã đúng lúc nạp vào slot Chrome.
// Xoá ngay khi đơn xong/huỷ, sau keepOnErrorMs nếu đơn lỗi (để chạy lại), tối đa 12 giờ; tắt app là mất hết.
const crypto = require('node:crypto');
const TTL_MS = 12 * 3600 * 1000;

class CredVault {
  #m = new Map(); #key = crypto.randomBytes(32); #timer; #rsa;
  constructor(ttl = TTL_MS) {
    this.ttl = ttl;
    this.#rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    this.publicKeySpki = this.#rsa.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    this.#timer = setInterval(() => this.sweep(), 30000); this.#timer.unref();
  }
  #enc(text) {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', this.#key, iv);
    const ct = Buffer.concat([c.update(text, 'utf8'), c.final()]);
    return { iv, ct, tag: c.getAuthTag() };
  }
  #dec(b) {
    const d = crypto.createDecipheriv('aes-256-gcm', this.#key, b.iv); d.setAuthTag(b.tag);
    return Buffer.concat([d.update(b.ct), d.final()]).toString('utf8');
  }
  // Gói mã hoá từ trình duyệt: base64( RSA-OAEP-SHA256( JSON {u, p, t} ) ). Sai MSSV hoặc quá 15 phút → từ chối (chống gửi lại gói cũ).
  openSealed(sealed, expectUser) {
    if (typeof sealed !== 'string' || sealed.length > 1024) return null;
    let o;
    try {
      const raw = crypto.privateDecrypt({ key: this.#rsa.privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(sealed, 'base64'));
      o = JSON.parse(raw.toString('utf8')); raw.fill(0);
    } catch { return null; }
    if (!o || typeof o.p !== 'string' || !o.p || o.p.length > 128 || typeof o.u !== 'string') return null;
    if (String(o.u).trim().toUpperCase() !== String(expectUser || '').trim().toUpperCase()) return null;
    if (!Number.isFinite(o.t) || Math.abs(Date.now() - o.t) > 15 * 60000) return null;
    return o.p;
  }
  set(orderId, user, pass) {
    if (typeof user !== 'string' || typeof pass !== 'string' || !user || !pass || pass.length > 128 || user.length > 32) throw new TypeError('cred');
    this.#m.set(orderId, { user, box: this.#enc(pass), until: Date.now() + this.ttl });
  }
  has(orderId) { const c = this.#m.get(orderId); return !!c && c.until > Date.now(); }
  // Giải mã để nạp vào Chrome – bản rõ chỉ tồn tại trong lời gọi này
  take(orderId) { const c = this.#m.get(orderId); if (!c || c.until <= Date.now()) return null; return { user: c.user, pass: this.#dec(c.box) }; }
  shorten(orderId, ms) { const c = this.#m.get(orderId); if (c) c.until = Math.min(c.until, Date.now() + ms); }
  // Thay mọi mật khẩu đang giữ xuất hiện trong chuỗi bằng [đã ẩn] (dùng cho hộp đen / nhật ký)
  scrub(text) {
    let t = String(text);
    for (const c of this.#m.values()) { if (!c.box) continue; const p = this.#dec(c.box); if (p.length >= 4 && t.includes(p)) t = t.split(p).join('[đã ẩn]'); }
    return t;
  }
  expiresAt(orderId) { const c = this.#m.get(orderId); return c ? c.until : 0; }
  wipe(orderId) { const c = this.#m.get(orderId); if (c) { c.box.ct.fill(0); c.box = null; c.user = ''; } this.#m.delete(orderId); }
  sweep() { const now = Date.now(); for (const [k, c] of this.#m) if (c.until <= now) this.wipe(k); }
  size() { return this.#m.size; }
  clear() { for (const k of [...this.#m.keys()]) this.wipe(k); clearInterval(this.#timer); }
}
module.exports = { CredVault };
