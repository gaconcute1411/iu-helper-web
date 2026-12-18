'use strict';
// Hai cổng:
//  • :48200 Bảng điều khiển – CHỈ trên máy này (127.0.0.1), không bao giờ đưa ra Cloudflare.
//  • :48300 Web cho khách – cũng chỉ nghe 127.0.0.1; Cloudflare Tunnel trỏ vào cổng này để có link HTTPS công khai.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { InputError, TERMINAL } = require('./store');
const { parsePlanText, iuParseClassTable } = require('./parser');
const { vietQr, memoFor, BANKS } = require('./vietqr');
const { Guard } = require('./guard');
const { parseMssv, MAJORS } = require('./mssv');
const bankhook = require('./bankhook');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const LOOP = '127.0.0.1';
class HttpError extends Error { constructor(status, msg) { super(msg || ''); this.status = status; this.public = msg || ''; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };
const MSG = { 400: 'Dữ liệu không hợp lệ.', 403: 'Không được phép.', 404: 'Không tìm thấy.', 409: 'Trạng thái đơn không cho phép thao tác này.', 413: 'Dữ liệu quá lớn.', 415: 'Chỉ nhận JSON.', 429: 'Bạn thao tác quá nhanh, thử lại sau ít phút.', 503: 'Dịch vụ tạm thời chưa sẵn sàng.' };
const STATUS_VI = { awaiting_payment: 'Chờ thanh toán', queued: 'Đang chờ tới lượt', running: 'Đang chạy', awaiting_review: 'Chờ duyệt', done: 'Hoàn tất', needs_attention: 'Cần xử lý', resolved: 'Đã xử lý', cancelled: 'Đã huỷ' };

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': buf.length }); res.end(buf);
}
function readJson(req, limit = 64 * 1024) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || '')) fail(415);
  if (Number(req.headers['content-length']) > limit) fail(413);
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new HttpError(413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try { const v = n ? JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))) : {}; if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; resolve(v); }
      catch { reject(new HttpError(400)); }
    });
    req.on('error', () => reject(new HttpError(400)));
  });
}
const STATIC_TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
function serveFile(res, file) {
  const ext = path.extname(file);
  if (!STATIC_TYPES[ext]) fail(404);
  let st; try { st = fs.statSync(file); } catch { fail(404); }
  if (!st.isFile() || st.size > 4 * 1024 * 1024) fail(404);
  res.setHeader('Cache-Control', ext === '.woff2' ? 'public, max-age=604800' : 'no-cache');
  send(res, 200, fs.readFileSync(file), STATIC_TYPES[ext]);
}
// Tệp tĩnh: chỉ những tên cố định, không ghép đường dẫn từ URL
function staticFile(dir, url) {
  if (url === '/' || url === '/index.html') return path.join(dir, 'index.html');
  if (url === '/common.js') return path.join(EXT, 'common.js');
  const f = /^\/fonts\/([a-z0-9-]+\.(?:woff2|css))$/.exec(url); if (f) return path.join(EXT, 'fonts', f[1]);
  const m = /^\/([a-z0-9-]+\.(?:css|js|svg|png))$/.exec(url); if (m) return path.join(dir, m[1]);
  return null;
}
const TS = 'https://challenges.cloudflare.com';
function securityHeaders(res, csp) {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', csp);
}
const tokenOk = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{24,64}$/.test(t);

function adminView(o, creds) {
  const { lookupHash, ...rest } = o;
  const p = parseMssv(o.studentCode);
  return { ...rest, statusVi: STATUS_VI[o.status], passwordHeld: creds.has(o.id), major: p.ok ? (p.major || 'Ngành chưa xác minh') + ' · K' + String(p.cohort).slice(2) : '' };
}
function publicView(o, orchestrator, store) {
  const slot = orchestrator.getSlots().find((s) => s.orderId === o.id);
  const ahead = o.status === 'queued' ? store.listOrders('queued').filter((x) => x.createdAt < o.createdAt && (x.scheduledAt || 0) <= (o.scheduledAt || 0)).length : 0;
  return {
    id: o.id, kind: o.kind, studentCode: o.studentCode, status: o.status, statusVi: STATUS_VI[o.status], attempt: o.attempt,
    createdAt: o.createdAt, finishedAt: o.finishedAt, scheduledAt: o.scheduledAt, queueAhead: ahead,
    plan: o.parsedPlan.map((c) => ({ code: c.code, name: c.name, groups: c.options.map((x) => x.group + (x.tth ? '-' + x.tth : '')) })),
    surveyKinds: o.surveyKinds, surveyYear: o.surveyYear, surveySem: o.surveySem,
    savedCourses: o.savedCourses, missingCourses: o.missingCourses, surveyResult: o.surveyResult,
    errorReason: o.errorReason, needPassword: !!o.needPassword && o.status === 'needs_attention',
    evidenceAvailable: !!o.evidenceFile, progress: slot ? slot.progress : null, lastLog: slot ? slot.lastLog : '',
    price: o.price, payStatus: o.payStatus, payment: o.status === 'awaiting_payment' ? payInfo(o, store.getConfig()) : null
  };
}
function payInfo(o, cfg) {
  const memo = memoFor(o.id);
  return { amount: o.price, memo, bank: (BANKS.find((b) => b[0] === cfg.bankBin) || [, cfg.bankLabel || ''])[1], bankLabel: cfg.bankLabel, account: cfg.bankAccount, holder: cfg.bankHolder,
    qr: vietQr({ bin: cfg.bankBin, account: cfg.bankAccount, amount: o.price, memo }), expiresAt: o.createdAt + cfg.payExpireMin * 60000 };
}
const bankReady = (cfg) => /^\d{6}$/.test(cfg.bankBin) && !!cfg.bankAccount;
const publicConfig = (c) => ({ ...c, turnstileSecret: '', turnstileSecretSet: !!c.turnstileSecret, payWebhookSecret: '', payWebhookSecretSet: !!c.payWebhookSecret });

function moneySummary(store) {
  const L = store.listLedger(), now = new Date(), day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const week0 = day0 - ((now.getDay() + 6) % 7) * 86400000, month0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const sum = (from, type) => L.filter((e) => e.at >= from && e.type === type).reduce((a, e) => a + e.amount, 0);
  const orders = store.listOrders();
  const receivable = orders.filter((o) => o.payStatus === 'unpaid' && o.price > 0 && !['cancelled'].includes(o.status));
  const refundDue = orders.filter((o) => o.payStatus === 'paid' && o.status === 'needs_attention');
  const bankIssues = store.listBankTx().filter((t) => t.status !== 'matched' && !t.handledAt);
  const days = []; for (let i = 13; i >= 0; i--) { const a = day0 - i * 86400000, b = a + 86400000; days.push({ d: a, in: L.filter((e) => e.type === 'in' && e.at >= a && e.at < b).reduce((x, e) => x + e.amount, 0), out: L.filter((e) => e.type === 'out' && e.at >= a && e.at < b).reduce((x, e) => x + e.amount, 0) }); }
  const months = []; for (let i = 5; i >= 0; i--) { const a = new Date(now.getFullYear(), now.getMonth() - i, 1).getTime(), b = new Date(now.getFullYear(), now.getMonth() - i + 1, 1).getTime(); const inn = L.filter((e) => e.type === 'in' && e.at >= a && e.at < b).reduce((x, e) => x + e.amount, 0), out = L.filter((e) => e.type === 'out' && e.at >= a && e.at < b).reduce((x, e) => x + e.amount, 0); months.push({ m: a, in: inn, out, net: inn - out }); }
  const cats = {}; for (const e of L.filter((x) => x.at >= month0)) { const k = (e.type === 'in' ? '+ ' : '− ') + e.category; cats[k] = (cats[k] || 0) + e.amount; }
  return {
    today: { in: sum(day0, 'in'), out: sum(day0, 'out') }, week: { in: sum(week0, 'in'), out: sum(week0, 'out') }, month: { in: sum(month0, 'in'), out: sum(month0, 'out') },
    all: { in: sum(0, 'in'), out: sum(0, 'out') }, receivable: { n: receivable.length, amount: receivable.reduce((a, o) => a + o.price, 0), ids: receivable.slice(-20).map((o) => o.id) },
    refundDue: { n: refundDue.length, ids: refundDue.map((o) => o.id) }, bankIssues: { n: bankIssues.length, amount: bankIssues.reduce((x, t) => x + t.amount, 0) }, days, months, categories: cats,
    ordersDone: orders.filter((o) => o.status === 'done').length, avgTicket: (() => { const p = orders.filter((o) => o.payStatus === 'paid'); return p.length ? Math.round(p.reduce((a, o) => a + o.paidAmount, 0) / p.length) : 0; })()
  };
}
function createServers({ store, orchestrator, creds, bb, dashboardPort, publicPort } = {}) {
  const noop = () => {}; bb = bb || { info: noop, warn: noop, error: noop, security: noop, recent: () => [], unseen: 0, markSeen: noop };
  const guard = new Guard(store, bb);
  const cfg0 = store.getConfig();
  const dPort = dashboardPort ?? cfg0.dashboardPort, pPort = publicPort ?? cfg0.publicPort;
  const streams = new Set();
  let catalogCache = null;
  const snapshot = () => ({ paused: orchestrator.isPaused(), slots: orchestrator.getSlots(), passwordsHeld: creds.size(), bbUnseen: bb.unseen || 0, bans: guard.bans().length,
    counts: Object.fromEntries(['awaiting_payment', 'queued', 'running', 'awaiting_review', 'needs_attention', 'done'].map((s) => [s, store.listOrders(s).length])) });
  const broadcast = () => { const d = 'data: ' + JSON.stringify(snapshot()) + '\n\n'; for (const r of streams) r.write(d); };
  orchestrator.on('update', broadcast);
  const tr = async (fn) => { try { return await fn(); } catch (e) { if (e instanceof HttpError) throw e; if (e instanceof InputError) fail(400, e.public); fail(409, e.message); } };
  const evidence = (o) => { if (!o.evidenceFile) fail(404); try { return fs.readFileSync(store.evidencePath(o.id, o.attempt)); } catch { fail(404); } };

  // ------------------------------------------------ Bảng điều khiển (chỉ máy này)
  async function dashboard(req, res) {
    securityHeaders(res, "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const host = req.headers.host || '';
    if (!new RegExp(`^(?:127\\.0\\.0\\.1|localhost):${dash.address().port}$`).test(host)) fail(403);
    if (req.headers.origin && !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(req.headers.origin)) fail(403);
    if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) fail(403);
    const url = req.url.split('?')[0], m = req.method;
    if (m === 'GET' && !url.startsWith('/api/')) { const f = staticFile(path.join(__dirname, 'public'), url); if (!f) fail(404); return serveFile(res, f); }
    res.setHeader('Cache-Control', 'no-store');
    if (m === 'GET' && url === '/api/status') return send(res, 200, snapshot());
    if (m === 'GET' && url === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      streams.add(res); req.on('close', () => streams.delete(res)); res.write('data: ' + JSON.stringify(snapshot()) + '\n\n'); return;
    }
    if (m === 'GET' && url === '/api/orders') return send(res, 200, { orders: store.listOrders().map((o) => adminView(o, creds)).reverse() });
    if (m === 'GET' && url === '/api/config') return send(res, 200, { config: publicConfig(store.getConfig()), banks: BANKS });
    if (m === 'PATCH' && url === '/api/config') {
      const b = await readJson(req);
      if (b.turnstileSecret === '' || b.turnstileSecret === undefined) delete b.turnstileSecret;
      if (b.payWebhookSecret === '' || b.payWebhookSecret === undefined) delete b.payWebhookSecret;
      if (b.clearPayWebhookSecret === true) b.payWebhookSecret = ''; delete b.clearPayWebhookSecret; delete b.payWebhookSecretSet;
      if (b.clearTurnstileSecret === true) b.turnstileSecret = ''; delete b.clearTurnstileSecret; delete b.turnstileSecretSet;
      const c = await tr(() => store.updateConfig(b)); bb.info('app', 'Đổi cài đặt: ' + Object.keys(b).join(', ')); broadcast();
      return send(res, 200, { config: publicConfig(c) });
    }
    if (m === 'GET' && url === '/api/invites') return send(res, 200, { invites: store.listInvites().reverse() });
    if (m === 'POST' && url === '/api/invites') { const b = await readJson(req); return send(res, 200, { invites: await tr(() => store.createInvites(b.n, b.kind, b.note || '', { price: b.price, paid: b.paid === true, method: b.method || '' })) }); }
    if (m === 'POST' && url === '/api/invites/delete') { const b = await readJson(req); return send(res, 200, { ok: store.deleteInvite(String(b.code || '')) }); }
    if (m === 'GET' && url === '/api/catalog') { const c = store.getCatalog(); return send(res, 200, { catalog: c ? { label: c.label, updatedAt: c.updatedAt, courses: Object.keys(c.pool).length, classes: Object.values(c.pool).reduce((a, x) => a + x.length, 0) } : null }); }
    if (m === 'POST' && url === '/api/catalog') {
      const b = await readJson(req, 3 * 1024 * 1024);
      const { pool, count, errors } = iuParseClassTable(String(b.rawTable || ''));
      if (!count) fail(400, 'Không đọc được lớp nào – chép cả dòng tiêu đề và các dòng lớp trên trang Đăng ký môn học.');
      let merged = pool;
      if (b.merge && store.getCatalog()) merged = { ...store.getCatalog().pool, ...pool };
      await tr(() => store.setCatalog(String(b.label || 'Học kỳ'), merged)); catalogCache = null;
      return send(res, 200, { courses: Object.keys(merged).length, classes: count, errors: errors.slice(0, 20) });
    }
    if (m === 'POST' && url === '/api/parse-preview') { const b = await readJson(req); return send(res, 200, parsePlanText(String(b.rawPlanText || ''))); }
    if (m === 'POST' && url === '/api/orders') {
      const b = await readJson(req);
      const price = Number(b.price) || 0;
      const o = await tr(() => store.createOrder(b, { source: 'manual', pay: { price, payStatus: b.paid === true ? 'paid' : price ? 'unpaid' : 'free', paidAmount: b.paid === true ? price : 0, payMethod: b.paid === true ? (b.payMethod || 'Tiền mặt') : '', paidAt: b.paid === true ? Date.now() : null } }));
      if (b.paid === true && price) store.addLedger({ type: 'in', amount: price, category: o.kind === 'survey' ? 'Khảo sát hộ' : 'Đăng ký học phần', note: o.id + ' (đơn tay)', method: b.payMethod || 'Tiền mặt', ref: o.id });
      if (o.kind === 'register') {
        if (typeof b.password !== 'string' || !b.password) { store.updateOrder(o.id, { status: 'needs_attention', needPassword: true, errorReason: 'Chưa có mật khẩu – bấm Chạy lại và nhập mật khẩu.' }); }
        else creds.set(o.id, String(b.loginUser || o.studentCode).toLowerCase(), b.password);
      }
      broadcast(); return send(res, 201, { order: adminView(store.getOrder(o.id), creds) });
    }
    const om = /^\/api\/orders\/(ORD-\d{8}-[0-9A-F]{4})(?:\/(approve|cancel|retry|resolve|paid|free|refund|evidence\.png))?$/.exec(url);
    if (om) {
      const [, id, act] = om, o = store.getOrder(id); if (!o) fail(404);
      if (m === 'GET' && act === 'evidence.png') return send(res, 200, evidence(o), 'image/png');
      if (m === 'POST' && act) {
        const b = await readJson(req);
        const next = await tr(() => ({ approve: () => orchestrator.approveSave(id), cancel: () => orchestrator.cancelOrder(id), resolve: () => orchestrator.resolveOrder(id, b.note),
          paid: () => orchestrator.markPaid(id, { amount: b.amount, method: b.method, note: b.note }), free: () => orchestrator.markFree(id), refund: () => orchestrator.refund(id, { amount: b.amount, note: b.note, method: b.method }),
          retry: () => orchestrator.retryOrder(id, b.rawPlanText ? { rawPlanText: String(b.rawPlanText) } : {}, typeof b.password === 'string' && b.password ? b.password : null) }[act]()));
        return send(res, 200, { order: adminView(next, creds) });
      }
    }
    // ---- dòng tiền
    if (m === 'GET' && url === '/api/ledger') return send(res, 200, { ledger: store.listLedger().reverse(), summary: moneySummary(store) });
    if (m === 'POST' && url === '/api/ledger') { const b = await readJson(req); const e = await tr(() => store.addLedger(b)); bb.info('pay', `Sổ: ${e.type === 'in' ? 'thu' : 'chi'} ${e.amount}đ – ${e.category}`); return send(res, 201, { entry: e }); }
    if (m === 'POST' && url === '/api/ledger/delete') { const b = await readJson(req); return send(res, 200, { ok: store.deleteLedger(String(b.id || '')) }); }
    if (m === 'GET' && url === '/api/ledger.csv') {
      const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const rows = [['Ngày', 'Loại', 'Số tiền', 'Hạng mục', 'Ghi chú', 'Hình thức', 'Tham chiếu']].concat(store.listLedger().map((e) => [new Date(e.at).toLocaleString('vi-VN'), e.type === 'in' ? 'Thu' : 'Chi', e.amount, e.category, e.note, e.method, e.ref]));
      res.setHeader('Content-Disposition', 'attachment; filename="so-thu-chi.csv"');
      return send(res, 200, '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n'), 'text/csv; charset=utf-8');
    }
    // ---- giao dịch ngân hàng (webhook)
    if (m === 'GET' && url === '/api/banktx') return send(res, 200, { tx: store.listBankTx().reverse().slice(0, 300) });
    if (m === 'POST' && url === '/api/banktx/assign') { const b = await readJson(req); const r = await tr(() => orchestrator.assignBankTx(String(b.txId || ''), String(b.orderId || ''))); return send(res, 200, { status: r.status, note: r.note }); }
    if (m === 'POST' && url === '/api/banktx/handled') { const b = await readJson(req); const t = store.updateBankTx(String(b.txId || ''), { handledAt: Date.now(), note: String(b.note || '').slice(0, 200) || undefined }); if (!t) fail(404); return send(res, 200, { tx: t }); }
    // ---- bảo vệ
    if (m === 'GET' && url === '/api/security') return send(res, 200, { bans: guard.bans(), events: bb.recent({ lvl: 'security', limit: 200 }), stats: guard.stats() });
    if (m === 'POST' && url === '/api/security/unban') { const b = await readJson(req); guard.unban(String(b.ip || '')); broadcast(); return send(res, 200, { ok: true }); }
    if (m === 'POST' && url === '/api/security/ban') { const b = await readJson(req); await tr(() => guard.ban(String(b.ip || ''), Number(b.minutes) || 1440, 'Chặn tay')); broadcast(); return send(res, 200, { ok: true }); }
    // ---- hộp đen
    if (m === 'GET' && url === '/api/blackbox') return send(res, 200, { events: bb.recent({ limit: 400 }), unseen: bb.unseen || 0, dir: bb.dir || '' });
    if (m === 'POST' && url === '/api/blackbox/seen') { await readJson(req); bb.markSeen(); broadcast(); return send(res, 200, { ok: true }); }
    if (m === 'POST' && url === '/api/blackbox/export') {
      await readJson(req);
      const r = bb.export({ store, orchestrator, creds, extra: { baoVe: { bans: guard.bans(), stats: guard.stats() } } });
      bb.info('app', 'Đã xuất hộp đen ' + r.name);
      return send(res, 200, { name: r.name, file: r.file, json: JSON.stringify(r.pack, null, 1) });
    }
    if (m === 'POST' && (url === '/api/slots/start' || url === '/api/slots/stop')) {
      const b = await readJson(req); const ids = Array.isArray(b.ids) ? b.ids.map(Number) : undefined;
      return send(res, 200, { slots: await tr(() => url.endsWith('start') ? orchestrator.startSlots(ids) : orchestrator.stopSlots(ids)) });
    }
    const sm = /^\/api\/slots\/([1-9])\/(focus|release)$/.exec(url);
    if (m === 'POST' && sm) { await readJson(req); await tr(() => sm[2] === 'focus' ? orchestrator.focusSlot(Number(sm[1])) : orchestrator.releaseSlot(Number(sm[1]))); return send(res, 200, { ok: true }); }
    if (m === 'POST' && (url === '/api/queue/pause' || url === '/api/queue/resume')) { await readJson(req); return send(res, 200, { paused: await tr(() => orchestrator.setPaused(url.endsWith('pause'))) }); }
    fail(404);
  }

  // ------------------------------------------------ Web cho khách (qua Cloudflare Tunnel)
  // Mật khẩu: trình duyệt mã hoá bằng khoá công khai RSA của phiên app (creds.publicKeySpki) → ở đây mới mở ra, rồi cất mã hoá AES trong RAM.
  const sealedPassword = (b, sid) => {
    const pw = creds.openSealed(b.sealed, sid);
    if (!pw) fail(400, 'Không mở được mật khẩu đã mã hoá – tải lại trang rồi gửi lại.');
    return pw;
  };
  const stats = () => { const o = store.listOrders(); return { done: o.filter((x) => x.status === 'done').length, running: o.filter((x) => ['running', 'awaiting_review'].includes(x.status)).length, queued: o.filter((x) => x.status === 'queued').length, slots: orchestrator.getSlots().filter((x) => x.running).length }; };
  async function publicWeb(req, res) {
    const cfg = store.getConfig();
    const ts = cfg.turnstileSiteKey && cfg.turnstileSecret;
    securityHeaders(res, `default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'${ts ? ' ' + TS : ''}; frame-src ${ts ? TS : "'none'"}; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`);
    res.setHeader('Strict-Transport-Security', 'max-age=31536000'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const url = req.url.split('?')[0], m = req.method, ip = guard.ipOf(req);
    if (guard.banned(ip)) { guard.count('chặn IP'); fail(403, 'IP của bạn đang bị tạm chặn vì thao tác bất thường. Thử lại sau.'); }
    if (cfg.requireCloudflare && !guard.viaCloudflare(req)) { guard.count('không qua Cloudflare'); fail(403); }
    if (!['GET', 'POST', 'HEAD'].includes(m)) fail(404);
    if (!guard.hit('all:' + ip, 240, 60000)) { guard.fail(ip, 'Gửi quá nhiều yêu cầu'); fail(429); }
    if (m !== 'POST' && !url.startsWith('/api/')) { const f = staticFile(path.join(__dirname, 'web'), url); if (!f) fail(404); return serveFile(res, f); }
    res.setHeader('Cache-Control', 'no-store');
    if (m === 'POST' && req.headers.origin && req.headers.host && req.headers.origin.replace(/^https?:\/\//, '') !== req.headers.host) { guard.fail(ip, 'Origin lạ'); fail(403); }
    if (m === 'POST' && url === '/api/pay/webhook') {
      if (!cfg.payWebhookSecret) fail(404);
      if (!guard.hit('hook:' + ip, 120, 60000)) fail(429);
      if (!bankhook.secretOk(bankhook.secretFromHeaders(req.headers), cfg.payWebhookSecret)) { guard.fail(ip, 'Webhook ngân hàng sai khoá'); fail(401); }
      const b = await readJson(req, 64 * 1024);
      const results = [];
      for (const t of bankhook.normalize(b)) {
        if (!t.txId || t.amount <= 0) continue;
        const acc = t.account.replace(/\D/g, ''), mine = cfg.bankAccount.replace(/\D/g, '');
        if (acc && mine && !(acc.endsWith(mine) || mine.endsWith(acc))) { results.push({ txId: t.txId, status: 'ignored_account' }); continue; }   // tiền vào tài khoản khác
        const r = await tr(() => orchestrator.receiveBankPayment({ ...t, orderId: bankhook.orderIdFromContent(t.content) }));
        results.push({ txId: t.txId, status: r.status });
      }
      broadcast();
      return send(res, 200, { success: true, results });
    }
    if (m === 'GET' && url === '/api/info') {
      const c = store.getCatalog();
      return send(res, 200, { open: cfg.publicEnabled, note: cfg.siteNote, surveyYear: cfg.surveyYear, surveySem: cfg.surveySem,
        catalog: c ? { label: c.label, updatedAt: c.updatedAt, courses: Object.keys(c.pool).length } : null,
        prices: { register: cfg.priceRegister, survey: cfg.priceSurvey }, payQr: bankReady(cfg), turnstile: ts ? cfg.turnstileSiteKey : '',
        pubkey: creds.publicKeySpki, stats: stats(), majors: MAJORS });
    }
    if (m === 'GET' && url === '/api/catalog') {
      const c = store.getCatalog(); if (!c) fail(404);
      if (!catalogCache) catalogCache = Buffer.from(JSON.stringify({ label: c.label, updatedAt: c.updatedAt, pool: c.pool }));
      return send(res, 200, catalogCache);
    }
    if (m === 'POST' && url === '/api/orders') {
      if (!cfg.publicEnabled) fail(503, 'Đang tạm ngưng nhận đơn.');
      const b = await readJson(req, 48 * 1024);
      if (b.website) { guard.fail(ip, 'Dính bẫy bot (ô ẩn)'); fail(400); }
      if (!(Number(b.elapsed) >= 2500)) { guard.fail(ip, 'Gửi form quá nhanh (bot)'); fail(400, 'Bạn gửi nhanh quá – kiểm tra lại thông tin rồi gửi lại.'); }
      if (b.consent !== true) fail(400, 'Bạn cần đọc và đồng ý các lưu ý trước khi gửi đơn.');
      const kind = b.kind === 'survey' ? 'survey' : 'register';
      if (!guard.hit('ord:' + ip, cfg.maxOrdersPerHourPerIp, 3600000)) { guard.fail(ip, 'Quá số đơn/giờ'); fail(429); }
      if (!(await guard.turnstile(b.turnstile, ip))) { guard.fail(ip, 'Không qua xác minh Turnstile'); fail(400, 'Chưa qua bước xác minh người thật – thử lại.'); }
      const invite = String(b.invite || '').trim().toUpperCase();
      let pay, startStatus = 'queued';
      if (invite) {
        if (!store.checkInvite(invite, kind)) { guard.fail(ip, 'Sai mã đơn'); fail(400, 'Mã đơn không đúng, đã dùng, hoặc không dành cho loại đơn này.'); }
        const inv = store.getInvite(invite);
        pay = { price: inv.price || 0, payStatus: inv.paid ? 'paid' : inv.price ? 'unpaid' : 'free', paidAmount: inv.paid ? inv.price : 0, payMethod: inv.method || '', paidAt: inv.paid ? inv.createdAt : null };
      } else if (bankReady(cfg)) {
        const price = kind === 'survey' ? cfg.priceSurvey : cfg.priceRegister;
        pay = { price, payStatus: price ? 'unpaid' : 'free' }; if (price) startStatus = 'awaiting_payment';
      } else fail(400, 'Cần mã đơn – liên hệ để nhận mã sau khi thanh toán.');
      const code = String(b.studentCode || '').trim().toUpperCase();
      let pw = null;
      if (kind === 'register') pw = sealedPassword(b, code);
      if (store.activeFor(code, kind)) fail(409, 'MSSV này đang có một đơn cùng loại chưa xong.');
      const input = { kind, studentCode: b.studentCode, contact: b.contact, rawPlanText: b.rawPlanText, requireClass: b.requireClass, autoReplan: b.autoReplan !== false,
        scheduledAt: b.scheduledAt, surveyKinds: b.surveyKinds, surveyYear: b.surveyYear || cfg.surveyYear, surveySem: b.surveySem || cfg.surveySem, saveMode: 'auto' };
      const token = crypto.randomBytes(24).toString('base64url');
      const o = await tr(() => store.createOrder(input, { source: 'web', invite, lookupToken: token, pay, startStatus }));
      if (pw) { creds.set(o.id, code.toLowerCase(), pw); pw = null; }
      if (invite) store.useInvite(invite, o.id);
      bb.info('order', `Đơn web mới ${o.id} (${kind}${startStatus === 'awaiting_payment' ? ', chờ thanh toán' : ''})`, { ip });
      broadcast();
      return send(res, 201, { id: o.id, token, order: publicView(store.getOrder(o.id), orchestrator, store) });
    }
    const lm = /^\/api\/lookup(?:\/(evidence|password|cancel))?$/.exec(url);
    if (m === 'POST' && lm) {
      if (!guard.hit('look:' + ip, 60, 10 * 60000)) { guard.fail(ip, 'Tra cứu quá nhiều'); fail(429); }
      const b = await readJson(req, 4096);
      const o = typeof b.id === 'string' && tokenOk(b.token) ? store.checkLookup(b.id.trim().toUpperCase(), b.token) : null;
      if (!o) { guard.fail(ip, 'Sai mã tra cứu'); fail(404, 'Không tìm thấy đơn – kiểm tra mã đơn và mã tra cứu.'); }
      const act = lm[1];
      if (!act) return send(res, 200, { order: publicView(o, orchestrator, store) });
      if (act === 'evidence') return send(res, 200, evidence(o), 'image/png');
      if (act === 'password') {
        if (!guard.hit('pw:' + ip, 5, 15 * 60000)) { guard.fail(ip, 'Nhập lại mật khẩu quá nhiều'); fail(429); }
        if (o.kind !== 'register' || !o.needPassword || !['needs_attention', 'awaiting_payment'].includes(o.status)) fail(409, 'Đơn này không cần nhập lại mật khẩu.');
        const pw = sealedPassword(b, o.studentCode);
        if (o.status === 'awaiting_payment') { creds.set(o.id, o.studentCode.toLowerCase(), pw); store.updateOrder(o.id, { needPassword: false }); }
        else await tr(() => orchestrator.retryOrder(o.id, {}, pw));
        bb.info('order', `${o.id}: khách nhập lại mật khẩu`);
        return send(res, 200, { order: publicView(store.getOrder(o.id), orchestrator, store) });
      }
      if (act === 'cancel') {
        if (!['awaiting_payment', 'queued', 'needs_attention'].includes(o.status)) fail(409, 'Đơn đang chạy hoặc đã xong – không huỷ được trên web.');
        await tr(() => orchestrator.cancelOrder(o.id));
        bb.info('order', `${o.id}: khách huỷ đơn`);
        return send(res, 200, { order: publicView(store.getOrder(o.id), orchestrator, store) });
      }
    }
    fail(404);
  }

  const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
    if (res.headersSent) return res.destroy();
    const status = e instanceof HttpError ? e.status : 500;
    if (status >= 500 && status !== 503) bb.error('http', `${req.method} ${req.url.split('?')[0]} → ${status}: ${e && e.message}`, { stack: String(e && e.stack || '').split('\n').slice(0, 6) });
    send(res, status, { error: (e instanceof HttpError && e.public) || MSG[status] || 'Lỗi máy chủ.' });
  });
  const opts = { maxHeaderSize: 8192, requestTimeout: 15000, headersTimeout: 10000 };
  const dash = http.createServer(opts, wrap(dashboard));
  const pub = http.createServer(opts, wrap(publicWeb));
  const listen = (s, port) => new Promise((ok, no) => { s.once('error', no); s.listen(port, LOOP, () => { s.off('error', no); ok(); }); });
  const close = (s) => new Promise((ok) => { if (!s.listening) return ok(); s.close(() => ok()); s.closeAllConnections(); });
  return {
    get dashboardPort() { return dash.address() && dash.address().port; },
    get publicPort() { return pub.address() && pub.address().port; },
    async start() { await listen(dash, dPort); await listen(pub, pPort); await orchestrator.init(); },
    async close() { for (const r of streams) r.end(); streams.clear(); orchestrator.off('update', broadcast); try { await orchestrator.shutdown(); } finally { await Promise.all([close(dash), close(pub)]); } }
  };
}
module.exports = { createServers, STATUS_VI };
