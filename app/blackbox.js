'use strict';
// HỘP ĐEN – ghi lại mọi sự kiện quan trọng để Claude đọc là biết lỗi ở đâu.
//  • data\hop-den\YYYY-MM-DD.jsonl : nhật ký theo ngày (giữ 30 ngày), mỗi dòng 1 sự kiện JSON
//  • data\hop-den\xuat\hop-den-*.json : bản xuất gửi Claude (bấm "Xuất hộp đen" trên bảng điều khiển)
// Mọi thứ đi qua redact(): bỏ mật khẩu/token/khoá, che bớt MSSV và liên hệ. Không bao giờ chứa mật khẩu khách.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

const SECRET_KEY = /pass|pwd|mật|token|secret|cred|cookie|sealed|lookupHash|turnstile|authorization/i;
const maskSid = (s) => String(s).replace(/\b([A-Z]{4,8}\d{2})(\d{2,4})\b/gi, (_, a, b) => a + '•'.repeat(b.length));
const SCRUBBERS = [];   // creds.scrub: thay mọi mật khẩu đang giữ trong RAM bằng [đã ẩn], phòng khi một trang lỗi lặp lại mật khẩu
const PW_PHRASE = /((?:mật\s*khẩu|mat\s*khau|password|passwd|pass|pwd|pw)\s*[:=]?\s*)(\S+)/gi;
function scrub(s) { s = String(s).replace(PW_PHRASE, '$1[đã ẩn]'); for (const f of SCRUBBERS) { try { s = f(s); } catch (_) {} } return s; }
function redact(v, depth = 0) {
  if (depth > 8) return '…';
  if (typeof v === 'string') return maskSid(scrub(v)).slice(0, 2000);
  if (Array.isArray(v)) return v.slice(0, 200).map((x) => redact(x, depth + 1));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (SECRET_KEY.test(k)) { out[k] = x ? '[đã ẩn]' : x; continue; }
      if (/^(contact|bankAccount|bankHolder)$/.test(k)) { out[k] = x ? '[đã ẩn]' : x; continue; }
      out[k] = redact(x, depth + 1);
    }
    return out;
  }
  return v;
}

class BlackBox {
  constructor(dataDir, { appVersion = '', keepDays = 30 } = {}) {
    this.dir = path.join(dataDir, 'hop-den'); this.outDir = path.join(this.dir, 'xuat');
    fs.mkdirSync(this.outDir, { recursive: true });
    this.ring = []; this.appVersion = appVersion; this.keepDays = keepDays; this.unseen = 0; this.listeners = new Set();
    this.startedAt = Date.now();
    this._prune();
  }
  _file(t = Date.now()) { const d = new Date(t); return path.join(this.dir, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.jsonl`); }
  _prune() {
    try {
      const cut = Date.now() - this.keepDays * 86400000;
      for (const f of fs.readdirSync(this.dir)) if (/^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f) && fs.statSync(path.join(this.dir, f)).mtimeMs < cut) fs.rmSync(path.join(this.dir, f));
      const ex = fs.readdirSync(this.outDir).filter((f) => f.endsWith('.json')).sort();
      for (const f of ex.slice(0, Math.max(0, ex.length - 20))) fs.rmSync(path.join(this.outDir, f));
    } catch (_) {}
  }
  // lvl: info | warn | error | security ; src: app | order | slot | http | pay | security | ext
  log(lvl, src, msg, data) {
    const e = { t: Date.now(), lvl, src, msg: redact(String(msg || '')).slice(0, 500) };
    if (data !== undefined) e.data = redact(data);
    this.ring.push(e); if (this.ring.length > 3000) this.ring.splice(0, this.ring.length - 3000);
    if (lvl === 'error') this.unseen++;
    try { fs.appendFileSync(this._file(e.t), JSON.stringify(e) + '\n', { mode: 0o600 }); } catch (_) {}
    for (const fn of this.listeners) { try { fn(e); } catch (_) {} }
    return e;
  }
  info(src, msg, data) { return this.log('info', src, msg, data); }
  warn(src, msg, data) { return this.log('warn', src, msg, data); }
  error(src, msg, data) { return this.log('error', src, msg, data); }
  security(msg, data) { return this.log('security', 'security', msg, data); }
  recent({ lvl, limit = 300 } = {}) { const list = lvl ? this.ring.filter((e) => e.lvl === lvl) : this.ring; return list.slice(-limit).reverse(); }
  markSeen() { this.unseen = 0; }
  // Gói gửi Claude: môi trường + cấu hình (không bí mật) + slot + đơn lỗi gần đây + 800 sự kiện cuối + tóm tắt tự chẩn đoán
  export({ store, orchestrator, creds, extra = {} } = {}) {
    const orders = store.listOrders();
    const bad = orders.filter((o) => o.status === 'needs_attention' || (o.errorReason && o.updatedAt > Date.now() - 7 * 86400000)).slice(-40);
    const events = this.ring.slice(-800);
    const errors = events.filter((e) => e.lvl === 'error');
    const byMsg = {}; for (const e of errors) { const k = e.msg.replace(/ORD-\d{8}-[0-9A-F]{4}/g, 'ORD-…').slice(0, 120); byMsg[k] = (byMsg[k] || 0) + 1; }
    const pack = {
      ghiChu: 'Hộp đen app Đăng ký hộ học phần (IU Helper slot). Đã che mật khẩu, token, liên hệ, số tài khoản và một phần MSSV.',
      taoLuc: new Date().toISOString(), phienBan: this.appVersion,
      moiTruong: { node: process.version, os: `${os.type()} ${os.release()} ${os.arch()}`, cpu: os.cpus().length, ramGB: +(os.totalmem() / 2 ** 30).toFixed(1), chayTu: new Date(this.startedAt).toISOString() },
      cauHinh: redact(store.getConfig()),
      slot: orchestrator ? orchestrator.getSlots() : [],
      hangDoi: Object.fromEntries(['awaiting_payment', 'queued', 'running', 'awaiting_review', 'needs_attention', 'done', 'cancelled', 'resolved'].map((s) => [s, orders.filter((o) => o.status === s).length])),
      matKhauDangGiu: creds ? creds.size() : null,
      tomTatLoi: Object.entries(byMsg).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([m, n]) => ({ lan: n, loi: m })),
      donLoi: bad.map((o) => redact({ id: o.id, kind: o.kind, studentCode: o.studentCode, status: o.status, attempt: o.attempt, errorReason: o.errorReason,
        plan: o.parsedPlan.map((c) => c.code + ':' + c.options.map((x) => x.group).join('/')), requireClass: o.requireClass, scheduledAt: o.scheduledAt,
        savedCourses: o.savedCourses, missingCourses: o.missingCourses, surveyKinds: o.surveyKinds, surveyResult: o.surveyResult, evidenceFile: o.evidenceFile, logs: o.logs.slice(-40) })),
      suKien: events,
      ...redact(extra)
    };
    const name = `hop-den-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.json`;
    const file = path.join(this.outDir, name);
    fs.writeFileSync(file, JSON.stringify(pack, null, 1), { mode: 0o600 });
    this._prune();
    return { file, name, pack };
  }
}
BlackBox.addScrubber = (fn) => SCRUBBERS.push(fn);
module.exports = { BlackBox, redact, maskSid };
