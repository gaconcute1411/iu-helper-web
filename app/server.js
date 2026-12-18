'use strict';
// Hai cổng:
//  • :48200 Bảng điều khiển – CHỈ trên máy này (127.0.0.1), không bao giờ đưa ra Cloudflare.
//  • :48300 Web cho khách – cũng chỉ nghe 127.0.0.1; Cloudflare Tunnel trỏ vào cổng này để có link HTTPS công khai.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { Worker } = require('node:worker_threads');
const { InputError, TERMINAL, IU_CODE_RE, CART_MAX } = require('./store');
const { parsePlanText, parseClassTableAny } = require('./parser');
const { vietQr, memoFor, BANKS } = require('./vietqr');
const { Guard } = require('./guard');
const { parseMssv, MAJORS } = require('./mssv');
const { parseRegDate } = require('./regdate');
const { quoteCart, buildPlan } = require('./cart');
const { ketUntilFor, CART_PAY_GRACE_MS, CTDT_BUSY_MSG } = require('./chrome-orchestrator');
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
function serveFile(res, file, vendorType) {
  const ext = path.extname(file);
  if (!STATIC_TYPES[ext] && !vendorType) fail(404);
  let st; try { st = fs.statSync(file); } catch { fail(404); }
  if (!st.isFile() || st.size > 4 * 1024 * 1024) fail(404);
  // Tệp tĩnh (css/js/ảnh/phông) cho phép Cloudflare giữ bản sao 10 phút → giờ cao điểm phần lớn yêu cầu không chạm tới máy chạy app.
  // index.html luôn hỏi lại (no-cache); khi đổi bản thì tăng ?v= trong index.html. Bộ đọc ảnh (vendor) giữ 7 ngày.
  res.setHeader('Cache-Control', vendorType ? 'public, max-age=604800' : ext === '.woff2' ? 'public, max-age=604800, immutable' : ext === '.html' ? 'no-cache' : 'public, max-age=600');
  send(res, 200, fs.readFileSync(file), vendorType || STATIC_TYPES[ext]);
}
// Bộ đọc ảnh CTĐT trên máy khách (Tesseract.js trong extension/schedule/vendor): chỉ đúng các tệp này, không gì khác trong extension/
const VENDOR_OCR = { 'tesseract.min.js': 'application/javascript; charset=utf-8', 'worker.min.js': 'application/javascript; charset=utf-8', 'tesseract-core-lstm.js': 'application/javascript; charset=utf-8',
  'tesseract-core-lstm.wasm': 'application/wasm', 'eng.traineddata': 'application/octet-stream',
  'NOTICE.txt': 'text/plain; charset=utf-8', 'Tesseract.js.LICENSE.txt': 'text/plain; charset=utf-8', 'Tesseract-core.LICENSE.txt': 'text/plain; charset=utf-8', 'eng.LICENSE.txt': 'text/plain; charset=utf-8' };
const vendorOcr = (url) => { const m = /^\/vendor\/ocr\/([A-Za-z.-]+)$/.exec(url); return m && Object.hasOwn(VENDOR_OCR, m[1]) ? { file: path.join(EXT, 'schedule', 'vendor', m[1]), type: VENDOR_OCR[m[1]] } : null; };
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

// ---- Giỏ hàng (đăng ký theo CTĐT)
const CART_CLOSED_MSG = 'Chưa mở nhận đơn đăng ký – vui lòng quay lại sau.';
const CTDT_JOB_MS = 24 * 3600e3;                 // mã phiên đọc CTĐT dùng được 24 giờ (bằng hạn két của lần đọc)
const CTDT_JOB_RE = /^CTDT-[0-9a-f]{16}$/, CTDT_TOKEN_RE = /^[0-9a-f]{32}$/;
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest();
// Nhãn ngày đúng dạng parseRegDate ("Thứ Ba, 13/01/2027 lúc 08:00"), kể cả ngày đã qua: gọi với "bây giờ" = 00:00 giờ VN của chính ngày đó.
const regLabelOf = (d) => { if (!d) return ''; const r = parseRegDate(d, Date.parse(d + 'T00:00:00+07:00')); return r.ok ? r.label : ''; };
// Khoá + năm học hiện tại (chỉ để hiển thị "K25 · năm 2"). Năm học HCMIU tính từ tháng 8 (giờ VN).
function studyInfo(code, now = Date.now()) {
  const p = parseMssv(code); if (!p.ok) return { cohort: null, studyYear: null };
  const vn = new Date(now + 7 * 3600e3), start = vn.getUTCMonth() + 1 >= 8 ? vn.getUTCFullYear() : vn.getUTCFullYear() - 1;
  return { cohort: p.cohort, studyYear: Math.max(1, start - p.cohort + 1) };
}
const ytVal = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : String(v ?? '').slice(0, 20));
// Một dòng CTĐT trả cho khách: chỉ các trường trong hợp đồng (không điểm, không môn tiên quyết…)
const rowView = (x) => ({ code: String(x.code || '').slice(0, 12), name: String(x.name || '').slice(0, 200), tc: Number.isFinite(Number(x.tc)) ? Math.max(0, Math.round(Number(x.tc))) : 0,
  group: String(x.group || '').slice(0, 20), done: !!x.done, failed: !!x.failed, year: ytVal(x.year), term: ytVal(x.term) });
const pickView = (picks) => picks && Object.fromEntries(Object.entries(picks).map(([c, x]) => [c, { code: x.code || c, name: x.name || '', group: x.group || '', tth: x.tth || '',
  sessions: (x.sessions || []).map(([d, s, l]) => [d, s, l]), room: x.room || '', lecturer: x.lecturer || '' }]));
// Giỏ từ trình duyệt → danh sách môn đã kiểm (không tin giá hay bất cứ con số tiền nào từ trình duyệt)
function cleanItems(raw, { min = 0 } = {}) {
  if (!Array.isArray(raw)) fail(400, 'Giỏ hàng không hợp lệ.');
  if (raw.length > CART_MAX) fail(400, `Giỏ hàng tối đa ${CART_MAX} môn.`);
  if (raw.length < min) fail(400, 'Giỏ hàng trống – chọn ít nhất 1 môn.');
  const seen = new Set();
  return raw.map((it) => {
    if (!it || typeof it !== 'object' || Array.isArray(it)) fail(400, 'Môn trong giỏ không hợp lệ.');
    const code = typeof it.code === 'string' ? it.code.trim().toUpperCase() : '';
    if (!IU_CODE_RE.test(code)) fail(400, `Mã môn "${code.slice(0, 12)}" chưa đúng dạng (vd IS103IU).`);
    if (seen.has(code)) fail(400, `Môn ${code} bị trùng trong giỏ.`);
    seen.add(code);
    if (it.kind !== 'main' && it.kind !== 'improve') fail(400, `Loại môn của ${code} không hợp lệ.`);
    const tc = typeof it.tc === 'string' && /^\d{1,2}$/.test(it.tc) ? Number(it.tc) : it.tc;
    if (!Number.isInteger(tc) || tc < 0 || tc > 15) fail(400, `Số tín chỉ của ${code} không hợp lệ.`);
    const name = it.name == null ? '' : it.name;
    if (typeof name !== 'string' || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) fail(400, `Tên môn ${code} không hợp lệ.`);
    return { code, name: name.trim(), tc, kind: it.kind };
  });
}
// Bộ xếp lịch (iuGenerate) duyệt quay lui: giỏ nhiều môn có môn luôn trùng nhau có thể chạy hàng phút và làm treo cả app
// (kể cả lúc 08:00). Ước lượng số nút tối đa; giỏ nhỏ tính ngay (≤ ~40 ms trường hợp xấu nhất), giỏ lớn tính trong luồng phụ có giới hạn thời gian.
const CART_SAFE_NODES = 3e5, CART_HEAVY_MAX = 3;
function searchNodes(items, pool) {
  const n = items.map((i) => (Array.isArray(pool[i.code]) ? pool[i.code].length : 0)).filter(Boolean).sort((a, b) => a - b);
  let sum = 0, prod = 1;
  for (const x of n) { prod *= x; sum += prod; if (sum > CART_SAFE_NODES) return Infinity; }
  return sum;
}
const CART_JS = path.join(__dirname, 'cart.js');
const CART_WORKER = "const{parentPort:p,workerData:w}=require('node:worker_threads');const c=require(w.cart);" +
  "p.postMessage({quote:c.quoteCart({items:w.items,pool:w.pool,cfg:w.cfg}),plan:w.plan?c.buildPlan({items:w.items,pool:w.pool}):null});";
function inWorker(data, ms) {
  return new Promise((resolve) => {
    let w; try { w = new Worker(CART_WORKER, { eval: true, workerData: data, resourceLimits: { maxOldGenerationSizeMb: 256 } }); } catch (_) { return resolve(null); }
    let done = false;
    const end = (v) => { if (done) return; done = true; clearTimeout(timer); w.terminate().catch(() => {}); resolve(v); };
    const timer = setTimeout(() => end(null), ms);
    w.once('message', (v) => end(v)); w.once('error', () => end(null)); w.once('exit', () => end(null));
  });
}

// passwordHeld: còn mật khẩu ở RAM HOẶC két (bộ điều phối tự lấy từ két khi chạy); passwordWhere 'ket' = chỉ còn trong két
function adminView(o, orchestrator, creds, extra = {}) {
  const { lookupHash, ...rest } = o;
  const p = parseMssv(o.studentCode), ram = creds.has(o.id);
  const held = ram || (typeof orchestrator.hasPassword === 'function' && orchestrator.hasPassword(o.id));
  return { ...rest, statusVi: STATUS_VI[o.status], passwordHeld: held, passwordWhere: ram ? 'ram' : held ? 'ket' : '', major: p.ok ? (p.major || 'Ngành chưa xác minh') + ' · K' + String(p.cohort).slice(2) : '',
    regLabel: regLabelOf(o.regDate), position: null, ketDeleteAfter: null, ...extra };
}
// Bảng điều khiển: thứ tự trong ngày (ai đặt trước chạy trước, chỉ đơn đã trả/miễn phí), hạn xoá két, và bảng "Các ngày có đơn"
// (kèm các môn của đơn đã trả tiền mà danh sách lớp chưa có lớp – lúc 08:00 máy không đăng ký được môn đó)
function dayBoard(store, ketList, now = Date.now()) {
  const cfg = store.getConfig(), orders = store.listOrders(), byDay = new Map(), pos = {}, have = store.classCodes();
  const ketAt = new Map(ketList.map((k) => [k.orderId, k.deleteAfter]));
  const vn = new Date(now + 7 * 3600e3), today = vn.toISOString().slice(0, 10), tomorrow = new Date(vn.getTime() + 864e5).toISOString().slice(0, 10);
  for (const o of orders) {
    if (!o.regDate || o.status === 'cancelled') continue;
    const d = byDay.get(o.regDate) || { regDate: o.regDate, paid: 0, waiting: 0, noClass: new Set(), today: o.regDate === today, tomorrow: o.regDate === tomorrow };
    if (['paid', 'free'].includes(o.payStatus) && !TERMINAL.has(o.status)) for (const c of o.cart || []) if (!have.has(c.code)) d.noClass.add(c.code);
    if (['paid', 'free'].includes(o.payStatus)) { d.paid++; pos[o.id] = d.paid; }
    else if (o.status === 'awaiting_payment' && now - o.createdAt < (o.cart && o.cart.length ? cfg.cartPayExpireMin * 60000 + CART_PAY_GRACE_MS : cfg.payExpireMin * 60000)) d.waiting++;
    byDay.set(o.regDate, d);
  }
  const days = [...byDay.values()].sort((a, b) => a.regDate.localeCompare(b.regDate)).map((d) => ({ ...d, noClass: [...d.noClass].sort(), capLeft: cfg.dailyCap - d.paid - d.waiting }));
  return { days, pos, ketAt };
}
function publicView(o, orchestrator, store) {
  const slot = orchestrator.getSlots().find((s) => s.orderId === o.id);
  const queueAhead = o.status === 'queued' ? store.listOrders('queued').filter((x) => x.createdAt < o.createdAt && (x.scheduledAt || 0) <= (o.scheduledAt || 0)).length : 0;
  // Thứ tự trong ngày đăng ký (ai đặt trước chạy trước): số đơn đã trả/miễn phí cùng ngày, tạo trước đơn này
  const sameDay = o.regDate ? store.listOrders({ regDate: o.regDate }) : [];
  const ahead = sameDay.slice(0, Math.max(0, sameDay.findIndex((x) => x.id === o.id))).filter((x) => ['paid', 'free'].includes(x.payStatus) && x.status !== 'cancelled').length;
  return {
    id: o.id, kind: o.kind, studentCode: o.studentCode, status: o.status, statusVi: STATUS_VI[o.status], attempt: o.attempt,
    createdAt: o.createdAt, finishedAt: o.finishedAt, scheduledAt: o.scheduledAt, queueAhead,
    plan: o.parsedPlan.map((c) => ({ code: c.code, name: c.name, groups: c.options.map((x) => x.group + (x.tth ? '-' + x.tth : '')) })),
    surveyKinds: o.surveyKinds, surveyYear: o.surveyYear, surveySem: o.surveySem,
    savedCourses: o.savedCourses, missingCourses: o.missingCourses, surveyResult: o.surveyResult,
    errorReason: o.errorReason, needPassword: !!o.needPassword && o.status === 'needs_attention',
    evidenceAvailable: !!o.evidenceFile, progress: slot ? slot.progress : null, lastLog: slot ? slot.lastLog : '',
    price: o.price, payStatus: o.payStatus, payment: o.status === 'awaiting_payment' ? payInfo(o, store.getConfig()) : null,
    regDate: o.regDate || null, regLabel: regLabelOf(o.regDate), wrongDate: !!o.wrongDate, ahead,
    cart: (o.cart || []).map((c) => ({ code: c.code, name: c.name, tc: c.tc, kind: c.kind })), paidAmount: o.paidAmount || 0,
    passwordHeld: typeof orchestrator.hasPassword === 'function' ? orchestrator.hasPassword(o.id) : false
  };
}
// amount = số còn phải trả (đã trừ phần nhận trước); QR mã hoá đúng số đó
function payInfo(o, cfg) {
  const memo = memoFor(o.id), received = o.paidAmount || 0, amount = Math.max(0, o.price - received);
  const lim = (o.cart && o.cart.length ? cfg.cartPayExpireMin : cfg.payExpireMin) * 60000;
  return { amount, total: o.price, received, memo, bank: (BANKS.find((b) => b[0] === cfg.bankBin) || [, cfg.bankLabel || ''])[1], bankLabel: cfg.bankLabel, account: cfg.bankAccount, holder: cfg.bankHolder,
    qr: vietQr({ bin: cfg.bankBin, account: cfg.bankAccount, amount, memo }), expiresAt: o.createdAt + lim };
}
const bankReady = (cfg) => /^\d{6}$/.test(cfg.bankBin) && !!cfg.bankAccount;
// Luồng giỏ công khai chỉ mở khi có giá mỗi môn và có tài khoản nhận tiền (không bao giờ tạo đơn 'free' từ web)
const cartOpen = (cfg) => cfg.pricePerCourse > 0 && bankReady(cfg);
function cartWarnOf(cfg) {
  if (cartOpen(cfg)) return '';
  const why = [cfg.pricePerCourse > 0 ? '' : 'giá mỗi môn đang là 0', bankReady(cfg) ? '' : 'thiếu ngân hàng / số tài khoản nhận tiền'].filter(Boolean).join(' và ');
  return `🛒 Web khách CHƯA nhận đơn đăng ký theo CTĐT: ${why} – vào Cài đặt để điền (khách sẽ thấy "${CART_CLOSED_MSG}").`;
}
const publicConfig = (c) => ({ ...c, turnstileSecret: '', turnstileSecretSet: !!c.turnstileSecret, payWebhookSecret: '', payWebhookSecretSet: !!c.payWebhookSecret });

function moneySummary(store) {
  const L = store.listLedger(), now = new Date(), day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const week0 = day0 - ((now.getDay() + 6) % 7) * 86400000, month0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const sum = (from, type) => L.filter((e) => e.at >= from && e.type === type).reduce((a, e) => a + e.amount, 0);
  const orders = store.listOrders();
  const receivable = orders.filter((o) => o.payStatus === 'unpaid' && o.price > 0 && !['cancelled'].includes(o.status));
  // Cần hoàn tiền: đã thu mà đơn đang lỗi, hoặc tiền đã về cho đơn đã huỷ (hết hạn, khách tự huỷ…) mà chưa hoàn
  const refundDue = orders.filter((o) => (o.payStatus === 'paid' && o.status === 'needs_attention') || (o.status === 'cancelled' && o.paidAmount > 0 && ['paid', 'unpaid'].includes(o.payStatus)));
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
function createServers({ store, orchestrator, creds, bb, tunnel = null, ket = null, dashboardPort, publicPort, cartWorkMs = 3000 } = {}) {
  const noop = () => {}; bb = bb || { info: noop, warn: noop, error: noop, security: noop, recent: () => [], unseen: 0, markSeen: noop };
  ket = ket || orchestrator.ket || null;
  const guard = new Guard(store, bb);
  const cfg0 = store.getConfig();
  const dPort = dashboardPort ?? cfg0.dashboardPort, pPort = publicPort ?? cfg0.publicPort;
  const streams = new Set();
  let catalogCache = null;
  const snapshot = () => ({ paused: orchestrator.isPaused(), slots: orchestrator.getSlots(), passwordsHeld: creds.size(), ketError: (ket && ket.keyError) || '', cartWarn: cartWarnOf(store.getConfig()), collect: orchestrator.collectStatus(), bbUnseen: bb.unseen || 0, bans: guard.bans().length, tunnel: tunnel ? tunnel.status() : null,
    counts: Object.fromEntries(['awaiting_payment', 'queued', 'running', 'awaiting_review', 'needs_attention', 'done'].map((s) => [s, store.listOrders(s).length])) });
  const broadcast = () => { const d = 'data: ' + JSON.stringify(snapshot()) + '\n\n'; for (const r of streams) r.write(d); };
  orchestrator.on('update', broadcast);
  if (tunnel) tunnel.on('update', broadcast);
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
    if (m === 'GET' && url === '/api/orders') {
      let kl = []; try { kl = ket ? ket.list() : []; } catch (_) { kl = []; }     // két khoá/hỏng → không có cột Két, vẫn xem được đơn
      const { days, pos, ketAt } = dayBoard(store, kl);
      return send(res, 200, { orders: store.listOrders().map((o) => adminView(o, orchestrator, creds, { position: pos[o.id] ?? null, ketDeleteAfter: ketAt.get(o.id) ?? null })).reverse(), days });
    }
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
      const { pool, count, errors } = parseClassTableAny(String(b.rawTable || ''));
      if (!count) fail(400, 'Không đọc được lớp nào – chép cả dòng tiêu đề và các dòng lớp trên trang Đăng ký môn học.');
      let merged = pool;
      if (b.merge && store.getCatalog()) merged = { ...store.getCatalog().pool, ...pool };
      await tr(() => store.setCatalog(String(b.label || 'Học kỳ'), merged));
      return send(res, 200, { courses: Object.keys(merged).length, classes: count, errors: errors.slice(0, 20) });
    }
    // ---- lấy danh sách lớp tự động trên slot giữ cho chủ dự án
    if (m === 'GET' && url === '/api/catalog/missing') {
      const have = (store.getCatalog() || { pool: {} }).pool, codes = new Set();
      for (const o of store.listOrders()) if (!['done', 'cancelled', 'resolved'].includes(o.status)) for (const c of o.cart || []) if (!(Array.isArray(have[c.code]) && have[c.code].length)) codes.add(c.code);
      return send(res, 200, { codes: [...codes].sort() });
    }
    if (m === 'GET' && url === '/api/catalog/collect') return send(res, 200, orchestrator.collectStatus());
    if (m === 'POST' && url === '/api/catalog/collect') {
      const b = await readJson(req);
      const r = await tr(() => orchestrator.collectCatalog(Array.isArray(b.codes) ? b.codes.map(String) : [], Number(b.slotId)));
      bb.info('catalog', `Chủ dự án bắt đầu lấy danh sách lớp (${r.jobId})`); return send(res, 202, r);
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
      broadcast(); return send(res, 201, { order: adminView(store.getOrder(o.id), orchestrator, creds) });
    }
    if (m === 'POST' && url === '/api/orders/rerun-wrong-date') { await readJson(req); const r = await tr(() => orchestrator.rerunWrongDateToday()); broadcast(); return send(res, 200, r); }
    const om = /^\/api\/orders\/(ORD-\d{8}-[0-9A-F]{4})(?:\/(approve|cancel|retry|resolve|paid|free|refund|evidence\.png))?$/.exec(url);
    if (om) {
      const [, id, act] = om, o = store.getOrder(id); if (!o) fail(404);
      if (m === 'GET' && act === 'evidence.png') return send(res, 200, evidence(o), 'image/png');
      if (m === 'POST' && act) {
        const b = await readJson(req);
        const next = await tr(() => ({ approve: () => orchestrator.approveSave(id), cancel: () => orchestrator.cancelOrder(id), resolve: () => orchestrator.resolveOrder(id, b.note),
          paid: () => orchestrator.markPaid(id, { amount: b.amount, method: b.method, note: b.note }), free: () => orchestrator.markFree(id), refund: () => orchestrator.refund(id, { amount: b.amount, note: b.note, method: b.method }),
          retry: () => orchestrator.retryOrder(id, b.rawPlanText ? { rawPlanText: String(b.rawPlanText) } : {}, typeof b.password === 'string' && b.password ? b.password : null) }[act]()));
        return send(res, 200, { order: adminView(next, orchestrator, creds) });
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
    const rm = /^\/api\/slots\/([1-9])\/reserve$/.exec(url);
    if (m === 'POST' && rm) {
      const b = await readJson(req), id = Number(rm[1]);
      if (id > orchestrator.getSlots().length) fail(404);
      return send(res, 200, { reserved: await tr(() => orchestrator.reserveSlot(id, b.on === true)) });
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
  // ---- giỏ hàng: dùng chung cho báo giá và thanh toán
  const formChecks = (b, ip) => {
    if (b.website) { guard.fail(ip, 'Dính bẫy bot (ô ẩn)'); fail(400); }
    if (!(Number(b.elapsed) >= 2500)) { guard.fail(ip, 'Gửi form quá nhanh (bot)'); fail(400, 'Bạn gửi nhanh quá – kiểm tra lại thông tin rồi gửi lại.'); }
    if (b.consent !== true) fail(400, 'Bạn cần đọc và đồng ý các lưu ý trước khi gửi.');
  };
  const turnstileOk = async (b, ip) => { if (!(await guard.turnstile(b.turnstile, ip))) { guard.fail(ip, 'Không qua xác minh Turnstile'); fail(400, 'Chưa qua bước xác minh người thật – thử lại.'); } };
  const mssvOf = (v) => { const s = typeof v === 'string' ? v.trim().toUpperCase() : ''; if (!/^[A-Z]{4,8}\d{4,6}$/.test(s)) fail(400, 'MSSV chưa đúng dạng (vd ITITIU24001).'); return s; };
  const given = (v) => v !== undefined && v !== null && v !== '';
  // Suất đã dùng của một ngày (một công thức chung trong kho: thanh toán, đổi ngày, báo giá, tiền về muộn).
  const usedFor = (regDate, exceptId = '') => store.slotsUsed(regDate, exceptId);
  // Mã phiên đọc CTĐT (128 bit ngẫu nhiên) – chỉ giữ băm SHA-256 trong RAM.
  const ctdtJobs = new Map();
  // Phiên hợp lệ (đúng mã, còn hạn) hay không – không tính đáng ngờ (dùng cho báo giá, gọi rất thường xuyên)
  const ctdtJobQuiet = (jobId, token) => {
    const j = typeof jobId === 'string' && CTDT_JOB_RE.test(jobId) ? ctdtJobs.get(jobId) : null;
    return j && Date.now() - j.at < CTDT_JOB_MS && typeof token === 'string' && CTDT_TOKEN_RE.test(token) && crypto.timingSafeEqual(j.hash, sha256(token)) ? j : null;
  };
  // Tập mã "đã học" do chính máy đọc từ CTĐT của phiên này (giữ cùng phiên, 24 giờ) – không tin cờ "đã học" do trình duyệt gửi
  const doneOf = (jobId, j) => {
    if (!j.done) {
      const s = orchestrator.ctdtStatus(jobId);
      if (s && s.state === 'done' && Array.isArray(s.rows)) j.done = new Set(s.rows.filter((r) => r && r.done).map((r) => String(r.code || '').trim().toUpperCase()));
    }
    return j.done || null;
  };
  // Môn cải thiện chỉ tính giá cải thiện khi mã đó "đã học" trong CTĐT máy đọc được; còn lại máy chủ tính (và lưu) như môn chính
  const verifyKinds = (items, done) => items.map((i) => (i.kind === 'improve' && !(done && done.has(i.code)) ? { ...i, kind: 'main' } : i));
  const ctdtJob = (jobId, token, ip) => {
    const j = typeof jobId === 'string' && CTDT_JOB_RE.test(jobId) ? ctdtJobs.get(jobId) : null;
    if (ctdtJobQuiet(jobId, token)) return j;
    // Mã sai cho phiên có thật (hoặc dữ liệu sai dạng) = dấu hiệu dò mã → tính như sai mã tra cứu. Phiên không còn (app vừa khởi động lại) thì không tính.
    if (j || !(typeof jobId === 'string' && CTDT_JOB_RE.test(jobId))) {
      if (!guard.hit('lookbad:' + ip, 30, 10 * 60000)) { guard.fail(ip, 'Dò mã đọc CTĐT'); fail(429); }
      guard.fail(ip, 'Sai mã đọc CTĐT');
    }
    return null;
  };
  // Tính báo giá (+ kế hoạch cho slot). Giỏ lớn chạy trong luồng phụ có giới hạn thời gian; quá giờ → coi như trùng giờ.
  let heavyRuns = 0; const cartCache = new Map();
  async function cartWork(items, cfg, withPlan, ip) {
    const cat = store.getCatalog(), full = (cat && cat.pool) || {};
    const pool = {}; for (const i of items) if (Array.isArray(full[i.code]) && full[i.code].length) pool[i.code] = full[i.code];
    const prices = { pricePerCourse: cfg.pricePerCourse, pricePerImprove: cfg.pricePerImprove };
    if (searchNodes(items, pool) <= CART_SAFE_NODES) return { quote: quoteCart({ items, pool, cfg: prices }), plan: withPlan ? buildPlan({ items, pool }) : null };
    const key = JSON.stringify([cat.updatedAt, withPlan, prices, items]);
    if (cartCache.has(key)) return cartCache.get(key);
    if (!guard.hit('heavy:' + ip, 30, 10 * 60000)) { guard.count('Xếp lịch giỏ lớn quá nhiều'); fail(429, 'Bạn đổi giỏ nhiều môn quá nhanh – chờ ít phút rồi thử lại.'); }
    if (heavyRuns >= CART_HEAVY_MAX) fail(503, 'Máy đang bận xếp thời khoá biểu cho khách khác – thử lại sau vài giây.');
    heavyRuns++;
    let r;
    try { r = await inWorker({ cart: CART_JS, items, pool, cfg: prices, plan: withPlan }, cartWorkMs); } finally { heavyRuns--; }
    if (!r || !r.quote) {
      // Vẫn tính tiền/môn bằng chính quoteCart (lớp giả không lịch → không cần xếp), bỏ phần thời khoá biểu
      const stub = Object.fromEntries(Object.entries(pool).map(([c, l]) => [c, [{ ...l[0], sessions: [] }]]));
      r = { quote: { ...quoteCart({ items, pool: stub, cfg: prices }), picks: null, clash: true }, plan: null, timeout: true };
      bb.warn('cart', `Giỏ ${items.length} môn: xếp thời khoá biểu quá ${cartWorkMs} ms – dừng, báo trùng giờ`);
    }
    cartCache.set(key, r); if (cartCache.size > 200) cartCache.delete(cartCache.keys().next().value);
    return r;
  }
  const stats = () => { const o = store.listOrders(); return { done: o.filter((x) => x.status === 'done').length, running: o.filter((x) => ['running', 'awaiting_review'].includes(x.status)).length, queued: o.filter((x) => x.status === 'queued').length, slots: orchestrator.getSlots().filter((x) => x.running).length }; };
  async function publicWeb(req, res) {
    const cfg = store.getConfig();
    const ts = cfg.turnstileSiteKey && cfg.turnstileSecret;
    // 'wasm-unsafe-eval' + worker-src 'self': chỉ để Tesseract (bộ đọc ảnh CTĐT) dịch WebAssembly trong worker cùng nguồn – không cho eval chuỗi JS
    securityHeaders(res, `default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'${ts ? ' ' + TS : ''}; worker-src 'self'; frame-src ${ts ? TS : "'none'"}; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`);
    res.setHeader('Strict-Transport-Security', 'max-age=31536000'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const url = req.url.split('?')[0], m = req.method, ip = guard.ipOf(req);
    if (guard.banned(ip)) { guard.count('chặn IP'); fail(403, 'IP của bạn đang bị tạm chặn vì thao tác bất thường. Thử lại sau.'); }
    if (cfg.requireCloudflare && !guard.viaCloudflare(req)) { guard.count('không qua Cloudflare'); fail(403); }
    if (!['GET', 'POST', 'HEAD'].includes(m)) fail(404);
    // Giới hạn theo IP chỉ tính yêu cầu API. Nhiều SV dùng chung một IP (Wi-Fi trường/KTX, 4G CGNAT) nên quá tải thuần tuý
    // chỉ trả 429, KHÔNG tính là đáng ngờ để tự chặn – chỉ thao tác sai (mã sai, bẫy bot…) mới dẫn tới chặn IP.
    if (m !== 'POST' && !url.startsWith('/api/')) {
      if (!guard.hit('static:' + ip, 3000, 60000)) { guard.count('quá tải tệp tĩnh'); fail(429); }
      const v = vendorOcr(url); if (v) return serveFile(res, v.file, v.type);
      const f = staticFile(path.join(__dirname, 'web'), url); if (!f) fail(404); return serveFile(res, f);
    }
    if (!guard.hit('all:' + ip, 600, 60000)) { guard.count('Gửi quá nhiều yêu cầu'); fail(429); }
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
        prices: { register: cfg.priceRegister, survey: cfg.priceSurvey, course: cfg.pricePerCourse, improve: cfg.pricePerImprove }, payQr: bankReady(cfg), turnstile: ts ? cfg.turnstileSiteKey : '',
        pubkey: creds.publicKeySpki, stats: stats(), majors: MAJORS,
        ctdtRead: cfg.ctdtReadEnabled && cfg.publicEnabled, cartPayMin: cfg.cartPayExpireMin, dailyCap: cfg.dailyCap,
        cartClosed: !(cfg.publicEnabled && cartOpen(cfg)) });      // true = web không cho sang bước thanh toán giỏ (chưa có giá hoặc tài khoản nhận tiền)
    }
    // ---- Đọc CTĐT tự động: mật khẩu (mã hoá RSA trên trình duyệt) → két 24 giờ → slot đọc trang Xem CTĐT
    if (m === 'POST' && url === '/api/ctdt/read') {
      if (!cfg.publicEnabled || !cfg.ctdtReadEnabled) fail(503, 'Đọc CTĐT tự động đang tạm tắt – vui lòng thử lại sau.');
      const b = await readJson(req, 8 * 1024);
      formChecks(b, ip);
      const code = mssvOf(b.studentCode);
      await turnstileOk(b, ip);
      if (typeof orchestrator.studentBusy === 'function' && orchestrator.studentBusy(code)) fail(409, CTDT_BUSY_MSG);   // trước khi mở mật khẩu, không tính lượt
      let pw = sealedPassword(b, code);
      // Chỉ trả 429, KHÔNG tính đáng ngờ (nhiều SV chung một IP). Chỉ đếm lần gửi hợp lệ (đã mở được mật khẩu).
      if (!guard.hit('ctdtip:' + ip, 10, 3600000)) { guard.count('Đọc CTĐT quá 10 lần/giờ (IP)'); fail(429, 'Mạng của bạn đã dùng Đọc CTĐT tự động 10 lần trong 1 giờ qua – vui lòng thử lại sau.'); }
      if (!guard.hit('ctdtsv:' + code, 3, 24 * 3600e3)) { guard.count('Đọc CTĐT quá 3 lần/ngày (MSSV)'); fail(429, 'MSSV này đã dùng Đọc CTĐT tự động 3 lần trong 24 giờ qua – vui lòng thử lại sau hoặc gửi ảnh chụp CTĐT.'); }
      let jobId;
      try { ({ jobId } = orchestrator.requestCtdt({ studentCode: code, user: code.toLowerCase(), pass: pw, ip })); }
      catch (e) { fail(e.code === 'busy' ? 409 : /sẵn sàng/.test(e.message) ? 503 : 400, e.message); }
      finally { pw = null; }
      const token = crypto.randomBytes(16).toString('hex'), now = Date.now();
      for (const [k, v] of ctdtJobs) { if (now - v.at < CTDT_JOB_MS && ctdtJobs.size < 20000) break; ctdtJobs.delete(k); }
      ctdtJobs.set(jobId, { hash: sha256(token), sid: code, at: now });
      bb.info('ctdt', `${jobId}: yêu cầu đọc CTĐT từ web`, { ip });
      return send(res, 202, { jobId, token });
    }
    if (m === 'POST' && url === '/api/ctdt/status') {
      if (!guard.hit('look:' + ip, 3000, 10 * 60000)) { guard.count('Tra cứu quá nhiều'); fail(429); }
      const b = await readJson(req, 4096);
      const job = ctdtJob(b.jobId, b.token, ip);
      if (!job) fail(404, 'Không tìm thấy lần đọc CTĐT này – vui lòng đọc lại.');
      if (!guard.hit('ctdtjob:' + b.jobId, 40, 60000)) { guard.count('Hỏi trạng thái đọc CTĐT quá nhanh'); fail(429); }
      const s = orchestrator.ctdtStatus(b.jobId);
      if (!s) fail(404, 'Kết quả đọc CTĐT đã hết hạn (quá 30 phút) – vui lòng đọc lại.');
      const out = { state: s.state, ahead: s.ahead || 0, studentCode: s.studentCode, ...studyInfo(s.studentCode) };
      if (s.state === 'done') { out.sem = String(s.sem || ''); out.rows = (Array.isArray(s.rows) ? s.rows : []).slice(0, 400).map(rowView); doneOf(b.jobId, job); }
      if (s.state === 'error') out.error = String(s.error || 'Không đọc được CTĐT.');
      return send(res, 200, out);
    }
    // ---- Báo giá giỏ: tiền, thời khoá biểu dự kiến, kiểm ngày đăng ký và số suất còn lại
    if (m === 'POST' && url === '/api/cart/quote') {
      if (!guard.hit('quote:' + ip, 240, 60000)) { guard.count('Báo giá quá nhiều'); fail(429); }
      const b = await readJson(req, 16 * 1024);
      // ctdtJobId + token (tuỳ chọn): chỉ để xác nhận môn cải thiện "đã học"; sai/hết hạn → tính như môn chính, không tính đáng ngờ
      const job = given(b.ctdtJobId) ? ctdtJobQuiet(b.ctdtJobId, b.token) : null;
      const items = verifyKinds(cleanItems(b.items), job ? doneOf(b.ctdtJobId, job) : null);
      const w = await cartWork(items, cfg, false, ip);
      const out = { ...w.quote, picks: pickView(w.quote.picks) };
      if (given(b.regDate)) {
        const reg = parseRegDate(b.regDate, Date.now());
        out.regDate = reg.ok ? { ok: true, label: reg.label, scheduledAt: reg.scheduledAt } : { ok: false, error: reg.error };
        if (reg.ok) out.capLeft = Math.max(0, cfg.dailyCap - usedFor(b.regDate));
      }
      return send(res, 200, out);
    }
    // ---- Thanh toán giỏ: kiểm MSSV + suất ngày + tạo đơn trong CÙNG một lượt tuần tự của bộ điều phối
    if (m === 'POST' && url === '/api/checkout') {
      if (!cfg.publicEnabled) fail(503, 'Đang tạm ngưng nhận đơn.');
      if (!cartOpen(cfg)) fail(503, CART_CLOSED_MSG);         // giá 0 hoặc chưa có tài khoản nhận tiền: không bao giờ tạo đơn miễn phí từ web
      const b = await readJson(req, 48 * 1024);
      formChecks(b, ip);
      if (b.confirmDate !== true) fail(400, 'Bạn cần tích ô xác nhận ngày đăng ký chính thức trước khi thanh toán.');
      const code = mssvOf(b.studentCode);
      const raw = cleanItems(b.items, { min: 1 });
      const reg = parseRegDate(b.regDate, Date.now());
      if (!reg.ok) fail(400, reg.error);
      if (!ket || ket.keyError) { bb.error('ket', 'Từ chối đơn giỏ: két mật khẩu không dùng được'); fail(503, 'Két mật khẩu trên máy chủ đang lỗi nên tạm ngưng nhận đơn – vui lòng thử lại sau hoặc liên hệ.'); }
      if (!guard.hit('ord:' + ip, cfg.maxOrdersPerHourPerIp, 3600000)) { guard.count('Quá số đơn/giờ'); fail(429, 'Mạng của bạn vừa gửi nhiều đơn – chờ ít phút rồi thử lại.'); }
      await turnstileOk(b, ip);
      // Mật khẩu: gói mã hoá mới (sealed), hoặc mật khẩu đang giữ trong két từ lần Đọc CTĐT (ctdtJobId + token)
      let cred = null, job = null;
      if (given(b.sealed)) cred = { user: code.toLowerCase(), pass: sealedPassword(b, code) };
      if (given(b.ctdtJobId)) {
        // Có gói mật khẩu mới thì phiên Đọc CTĐT chỉ dùng để dọn két (bỏ qua nếu hỏng); không có thì phiên phải đúng.
        job = ctdtJob(b.ctdtJobId, b.token, ip);
        if (job && job.sid !== code) { if (!cred) fail(400, 'MSSV không khớp với lần Đọc CTĐT – kiểm tra lại MSSV.'); job = null; }
        if (!job && !cred) fail(400, 'Lần Đọc CTĐT không hợp lệ hoặc đã hết hạn – vui lòng nhập mật khẩu Edusoft.');
        if (job && !cred) {
          const c = ket.get(b.ctdtJobId) || creds.take(b.ctdtJobId);
          if (!c || !c.user || !c.pass) fail(400, 'Mật khẩu từ lần Đọc CTĐT không còn được giữ – vui lòng nhập mật khẩu Edusoft.');
          cred = { user: c.user, pass: c.pass };
        }
      }
      if (!cred) fail(400, 'Cần nhập mật khẩu Edusoft để máy đăng ký hộ.');
      // Loại môn do máy chủ xác nhận: 'improve' chỉ khi phiên Đọc CTĐT hợp lệ của CÙNG MSSV ghi mã đó là "đã học" (giống hệt báo giá)
      const items = verifyKinds(raw, job ? doneOf(b.ctdtJobId, job) : null);
      const w = await cartWork(items, cfg, true, ip);
      if (w.timeout || !Array.isArray(w.plan)) { cred = null; fail(400, 'Giỏ có quá nhiều môn trùng giờ nên máy không xếp kịp thời khoá biểu – hãy bỏ bớt môn rồi đặt lại.'); }
      const amount = w.quote.amount;
      if (!(amount > 0)) { cred = null; fail(503, CART_CLOSED_MSG); }
      const ketUntil = ketUntilFor(reg.scheduledAt), token = crypto.randomBytes(24).toString('base64url');
      const input = { kind: 'register', studentCode: code, contact: b.contact, cart: items, regDate: b.regDate, parsedPlan: w.plan, scheduledAt: reg.scheduledAt, saveMode: 'auto', autoReplan: true };
      let o;
      try {
        // KHÔNG gọi hàm nào của bộ điều phối có _serialize/_live bên trong đoạn này (sẽ tự chờ chính mình).
        o = await tr(() => orchestrator._serialize(() => {
          if (req.socket.destroyed) fail(400, 'Kết nối đã đóng.');      // khách đã rời trang → không tạo đơn họ không nhận được mã
          if (store.listOrders({ studentCode: code, kind: 'register' }).some((x) => !TERMINAL.has(x.status))) fail(409, 'MSSV này đang có một đơn đăng ký chưa xong – huỷ đơn cũ ở mục Tra cứu (nếu chưa chạy) rồi đặt lại.');
          if (usedFor(b.regDate) >= store.getConfig().dailyCap) fail(409, `Ngày ${reg.label} đã hết suất – vui lòng chọn ngày khác hoặc liên hệ.`);
          const created = store.createOrder(input, { source: 'web', lookupToken: token, pay: { price: amount, payStatus: 'unpaid' }, startStatus: 'awaiting_payment' });
          try { ket.put(created.id, cred.user, cred.pass, ketUntil); }
          catch (_) {
            store.updateOrder(created.id, { status: 'cancelled', finishedAt: Date.now(), errorReason: 'Không cất được mật khẩu vào két – đơn tự huỷ.', logs: [...created.logs, 'Không cất được mật khẩu vào két – đơn tự huỷ.'] });
            bb.error('ket', `${created.id}: không cất được mật khẩu vào két – đơn tự huỷ`);
            fail(503, 'Máy chủ chưa cất được mật khẩu an toàn nên chưa tạo đơn – vui lòng thử lại sau.');
          }
          store.updateOrder(created.id, { ketUntil });
          try { creds.set(created.id, cred.user, cred.pass); } catch (_) {}          // bản RAM: bộ lọc hộp đen che được
          if (job) { try { ket.remove(b.ctdtJobId); } catch (_) { bb.error('ket', `${b.ctdtJobId}: không xoá được mục két sau khi chuyển sang đơn – dọn định kỳ sẽ xoá.`); } creds.wipe(b.ctdtJobId); ctdtJobs.delete(b.ctdtJobId); }
          return created;
        }));
      } finally { cred = null; }
      const down = raw.filter((i, k) => i.kind !== items[k].kind).map((i) => i.code);
      bb.info('order', `Đơn giỏ mới ${o.id} (${items.length} môn, ngày ${b.regDate}, chờ thanh toán${job ? ', dùng phiên Đọc CTĐT' : ''}${down.length ? `, ${down.join(', ')} không xác nhận được là môn đã học → tính giá môn chính` : ''})`, { ip });
      broadcast();
      const view = publicView(store.getOrder(o.id), orchestrator, store);
      return send(res, 201, { id: o.id, token, order: view, payment: view.payment, scheduledLabel: reg.label });
    }
    if (m === 'GET' && url === '/api/catalog') {
      const c = store.getCatalog(); if (!c) fail(404);
      // Bản đã tuần tự hoá theo updatedAt: mọi lần ghi danh sách lớp (dán tay, lấy lớp tự động) đều làm mới
      if (!catalogCache || catalogCache.at !== c.updatedAt || catalogCache.label !== c.label) catalogCache = { at: c.updatedAt, label: c.label, buf: Buffer.from(JSON.stringify({ label: c.label, updatedAt: c.updatedAt, pool: c.pool })) };
      return send(res, 200, catalogCache.buf);
    }
    if (m === 'POST' && url === '/api/orders') {
      if (!cfg.publicEnabled) fail(503, 'Đang tạm ngưng nhận đơn.');
      const b = await readJson(req, 48 * 1024);
      if (b.website) { guard.fail(ip, 'Dính bẫy bot (ô ẩn)'); fail(400); }
      if (!(Number(b.elapsed) >= 2500)) { guard.fail(ip, 'Gửi form quá nhanh (bot)'); fail(400, 'Bạn gửi nhanh quá – kiểm tra lại thông tin rồi gửi lại.'); }
      if (b.consent !== true) fail(400, 'Bạn cần đọc và đồng ý các lưu ý trước khi gửi đơn.');
      const kind = b.kind === 'survey' ? 'survey' : 'register';
      if (!guard.hit('ord:' + ip, cfg.maxOrdersPerHourPerIp, 3600000)) { guard.count('Quá số đơn/giờ'); fail(429, 'Mạng của bạn vừa gửi nhiều đơn – chờ ít phút rồi thử lại.'); }
      if (!(await guard.turnstile(b.turnstile, ip))) { guard.fail(ip, 'Không qua xác minh Turnstile'); fail(400, 'Chưa qua bước xác minh người thật – thử lại.'); }
      const invite = String(b.invite || '').trim().toUpperCase();
      let pay, startStatus = 'queued';
      if (invite) {
        if (!store.checkInvite(invite, kind)) { guard.fail(ip, 'Sai mã đơn'); fail(400, 'Mã đơn không đúng, đã dùng, hoặc không dành cho loại đơn này.'); }
        const inv = store.getInvite(invite);
        pay = { price: inv.price || 0, payStatus: inv.paid ? 'paid' : inv.price ? 'unpaid' : 'free', paidAmount: inv.paid ? inv.price : 0, payMethod: inv.method || '', paidAt: inv.paid ? inv.createdAt : null };
      } else if (bankReady(cfg) && (kind === 'survey' || cfg.priceRegister > 0)) {
        // Đơn đăng ký kiểu cũ không có mã đơn: chỉ nhận khi có giá (web mới không dùng luồng này → không bao giờ thành đơn miễn phí)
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
    const lm = /^\/api\/lookup(?:\/(evidence|password|cancel|date|delete))?$/.exec(url);
    if (m === 'POST' && lm) {
      // Trang tra cứu tự làm mới vài giây/lần khi đơn đang chờ/chạy: tra cứu ĐÚNG mã chỉ bị giới hạn theo từng đơn (không chặn IP).
      // Tra cứu SAI mã mới là dấu hiệu dò mã → giới hạn chặt + tính vào ngưỡng tự chặn.
      if (!guard.hit('look:' + ip, 3000, 10 * 60000)) { guard.count('Tra cứu quá nhiều'); fail(429); }
      const b = await readJson(req, 4096);
      const o = typeof b.id === 'string' && tokenOk(b.token) ? store.checkLookup(b.id.trim().toUpperCase(), b.token) : null;
      if (!o) {
        if (!guard.hit('lookbad:' + ip, 30, 10 * 60000)) { guard.fail(ip, 'Dò mã tra cứu'); fail(429); }
        guard.fail(ip, 'Sai mã tra cứu'); fail(404, 'Không tìm thấy đơn – kiểm tra mã đơn và mã tra cứu.');
      }
      if (!guard.hit('lookord:' + o.id, 40, 60000)) { guard.count('Làm mới đơn quá nhanh'); fail(429); }
      const act = lm[1];
      if (!act) return send(res, 200, { order: publicView(o, orchestrator, store) });
      if (act === 'evidence') return send(res, 200, evidence(o), 'image/png');
      if (act === 'password') {
        if (!guard.hit('pw:' + ip, 5, 15 * 60000)) { guard.fail(ip, 'Nhập lại mật khẩu quá nhiều'); fail(429); }
        if (o.payStatus === 'refunded' || o.status === 'cancelled') fail(409, 'Đơn đã huỷ hoặc đã hoàn tiền – không nhập lại mật khẩu được.');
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
      if (act === 'date') {
        // Đổi ngày đăng ký (cả khi Edusoft báo sai ngày). Suất của ngày mới kiểm trong cùng lượt tuần tự với việc đổi.
        if (!guard.hit('date:' + o.id, 10, 3600000)) { guard.count('Đổi ngày quá nhiều'); fail(429, 'Bạn đổi ngày quá nhiều lần – thử lại sau.'); }
        if (b.confirmDate !== true) fail(400, 'Bạn cần tích ô xác nhận ngày đăng ký chính thức.');
        if (!o.cart || !o.cart.length) fail(409, 'Đơn này không đặt theo ngày đăng ký.');
        const reg = parseRegDate(b.regDate, Date.now());
        if (!reg.ok) fail(400, reg.error);
        const check = (cur) => { if (cur.regDate !== b.regDate && usedFor(b.regDate, cur.id) >= store.getConfig().dailyCap) fail(409, `Ngày ${reg.label} đã hết suất – vui lòng chọn ngày khác.`); };
        const next = await tr(() => orchestrator.changeRegDate(o.id, b.regDate, { check }));
        bb.info('order', `${o.id}: khách đổi ngày đăng ký → ${b.regDate}`);
        broadcast();
        return send(res, 200, { order: publicView(next, orchestrator, store) });
      }
      if (act === 'delete') {
        const next = await tr(() => orchestrator.deletePassword(o.id));
        bb.info('order', `${o.id}: khách xoá mật khẩu và huỷ đơn`);
        if (o.paidAmount > 0 && o.payStatus !== 'refunded' && !TERMINAL.has(o.status)) bb.warn('pay', `${o.id}: khách tự huỷ đơn đã nhận ${o.paidAmount}đ – cần hoàn tiền`);
        broadcast();
        return send(res, 200, { order: publicView(next, orchestrator, store) });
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
