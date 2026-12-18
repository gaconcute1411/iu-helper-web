'use strict';
// KÉT MẬT KHẨU – giữ MSSV + mật khẩu Edusoft của khách đã mã hoá cho tới ngày đăng ký.
//  • <dir>/khoa.dpapi : khoá AES-256 (32 byte ngẫu nhiên) đã bọc bằng DPAPI (chỉ đúng tài khoản Windows mở được)
//  • <dir>/<orderId>.ket : JSON { v:1, iv, tag, ct, deleteAfter }, AES-256-GCM, AAD = orderId, quyền 0o600
// Không bao giờ ghi/ném lỗi có chứa MSSV hay mật khẩu. Không bao giờ ghi đè khoá cũ khi mở không được.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
// Lúc mở app: DPAPI/PowerShell có thể lỗi thoáng qua (máy vừa khởi động, phần mềm diệt virus) → thử 3 lần, cách nhau 2 giây
const KET_OPEN_RETRY = { tries: 3, gapMs: 2000 };
const sleepSync = (ms) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
const checkId = (id) => { if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('Mã đơn không hợp lệ cho két.'); return id; };

class Ket {
  constructor(dir) { this.dir = dir; this.key = null; this.keyError = null; }
  static open(dir, protector, { tries = 1, gapMs = 0 } = {}) {
    const k = new Ket(dir);
    fs.mkdirSync(dir, { recursive: true });
    if (!protector) { k.keyError = 'Két mật khẩu tắt: máy này không có DPAPI (chỉ Windows).'; return k; }
    const kf = path.join(dir, 'khoa.dpapi');
    if (!fs.existsSync(kf)) {
      // Mất tệp khoá mà còn mật khẩu đã cất → KHÔNG sinh khoá mới (các mục cũ sẽ không bao giờ mở được mà không ai biết)
      if (fs.readdirSync(dir).some((f) => f.endsWith('.ket') && !f.startsWith('.'))) {
        k.keyError = 'Mất tệp khoá két (khoa.dpapi) trong khi két còn mật khẩu đã cất – không tạo khoá mới. Chép lại tệp khoá cũ vào thư mục két rồi mở lại app, nếu không khách cần nhập lại mật khẩu.';
        return k;
      }
      try { const raw = crypto.randomBytes(32); k._atomicWrite(kf, protector.protect(raw)); k.key = raw; }
      catch (_) { k.key = null; k.keyError = 'Không tạo được khoá két (DPAPI lỗi). Khách cần nhập lại mật khẩu.'; }
      return k;
    }
    for (let i = 0; i < Math.max(1, tries); i++) {
      if (i) sleepSync(gapMs);
      try {
        const raw = Buffer.from(protector.unprotect(fs.readFileSync(kf)));
        if (raw.length !== 32) throw new Error('khoá sai độ dài');
        k.key = raw; k.keyError = null; return k;
      } catch (_) { k.key = null; }
    }
    k.keyError = 'Két không mở được khoá (khác tài khoản Windows hoặc tệp khoá hỏng). Khách cần nhập lại mật khẩu.';
    return k;
  }
  _atomicWrite(file, data) {
    const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomBytes(6).toString('hex')}.tmp`);
    const fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try { fs.renameSync(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }
  }
  _file(id) { return path.join(this.dir, checkId(id) + '.ket'); }
  _read(id) { try { return JSON.parse(fs.readFileSync(this._file(id), 'utf8')); } catch (_) { return null; } }

  put(orderId, user, pass, deleteAfter) {
    checkId(orderId);
    if (!this.key) throw new Error('Két đang khoá, không lưu được mật khẩu. ' + (this.keyError || ''));
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key, iv); c.setAAD(Buffer.from(orderId));
    const ct = Buffer.concat([c.update(JSON.stringify({ user: String(user), pass: String(pass) }), 'utf8'), c.final()]);
    const rec = { v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64'), deleteAfter: Number(deleteAfter) };
    this._atomicWrite(this._file(orderId), JSON.stringify(rec));
  }
  get(orderId) {
    if (!this.key) return null;
    const r = this._read(orderId); if (!r || r.v !== 1) return null;
    try {
      const iv = Buffer.from(r.iv, 'base64'), tag = Buffer.from(r.tag, 'base64');
      if (iv.length !== 12 || tag.length !== 16) return null;
      const d = crypto.createDecipheriv('aes-256-gcm', this.key, iv); d.setAAD(Buffer.from(orderId)); d.setAuthTag(tag);
      const o = JSON.parse(Buffer.concat([d.update(Buffer.from(r.ct, 'base64')), d.final()]).toString('utf8'));
      return typeof o.user === 'string' && typeof o.pass === 'string' ? { user: o.user, pass: o.pass } : null;
    } catch (_) { return null; }
  }
  has(orderId) { try { return fs.existsSync(this._file(orderId)); } catch (_) { return false; } }
  // Kéo dài hạn xoá (không bao giờ rút ngắn). Không cần giải mã; deleteAfter không nằm trong AAD.
  extend(orderId, deleteAfter) {
    const r = this._read(orderId); if (!r) return false;
    if (!(Number(deleteAfter) > r.deleteAfter)) return true;
    r.deleteAfter = Number(deleteAfter); this._atomicWrite(this._file(orderId), JSON.stringify(r)); return true;
  }
  remove(orderId) {
    const f = this._file(orderId);
    let fd;
    try {
      const n = fs.statSync(f).size;
      fd = fs.openSync(f, 'r+'); fs.writeSync(fd, crypto.randomBytes(n), 0, n, 0); fs.fsyncSync(fd);
    } catch (e) { if (e.code === 'ENOENT') return; /* không ghi đè được thì vẫn xoá */ }
    finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) {} }
    try { fs.unlinkSync(f); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  list() { // không giải mã gì cả
    const out = [];
    for (const f of fs.readdirSync(this.dir)) {
      if (!f.endsWith('.ket') || f.startsWith('.')) continue;
      const id = f.slice(0, -4); if (!ID_RE.test(id)) continue;
      const r = this._read(id); if (r && Number.isFinite(r.deleteAfter)) out.push({ orderId: id, deleteAfter: r.deleteAfter });
    }
    return out.sort((a, b) => a.orderId.localeCompare(b.orderId));
  }
  sweep(now) {
    const gone = [];
    for (const { orderId, deleteAfter } of this.list()) if (deleteAfter <= now) { this.remove(orderId); gone.push(orderId); }
    return gone;
  }
}

// DPAPI qua PowerShell: dữ liệu vào/ra bằng stdin/stdout dạng base64, không qua tham số dòng lệnh.
function dpapiProtector() {
  const run = (mode, buf) => {
    const script = "$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;" +
      "$b=[Convert]::FromBase64String(([Console]::In.ReadToEnd()).Trim());" +
      (mode === 'p'
        ? "$r=[System.Security.Cryptography.ProtectedData]::Protect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)"
        : "$r=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)") +
      ";[Console]::Out.Write([Convert]::ToBase64String($r))";
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { input: buf.toString('base64'), encoding: 'utf8', windowsHide: true, timeout: 30000 });
    if (r.error || r.status !== 0) throw new Error('DPAPI thất bại');
    return Buffer.from(String(r.stdout).trim(), 'base64');
  };
  return { protect: (b) => run('p', b), unprotect: (b) => run('u', b) };
}

// Chỉ dùng trong kiểm thử / e2e: "bọc" bằng AES-GCM từ một chuỗi bí mật.
function testProtector(secret) {
  const k = crypto.createHash('sha256').update('ket-test|' + String(secret)).digest();
  return {
    protect(b) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv); const ct = Buffer.concat([c.update(b), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]); },
    unprotect(b) { const d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); },
  };
}

module.exports = { Ket, dpapiProtector, testProtector, KET_OPEN_RETRY };
