'use strict';
// Kho đơn / mã đơn / danh sách lớp – ghi file JSON nguyên tử trong data\. KHÔNG BAO GIỜ lưu mật khẩu (mật khẩu ở creds.js, chỉ RAM).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { parsePlanText, hasCredentialAssignment } = require('./parser');
// Cùng mẫu với IU_CODE_RE trong extension/common.js (tệp đó không xuất biến này; tests/unit_gio.js đối chiếu hai bản).
const IU_CODE_RE = /^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/;
const validDay = (v) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const [y, m, d] = v.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
const CART_MAX = 15, CART_KINDS = ['main', 'improve'];

const STATES = ['awaiting_payment', 'queued', 'running', 'awaiting_review', 'done', 'needs_attention', 'resolved', 'cancelled'];
const PAY = ['unpaid', 'paid', 'free', 'refunded'];
const TERMINAL = new Set(['done', 'resolved', 'cancelled']);
const KINDS = ['register', 'survey'];
const SURVEY_KINDS = ['course', 'service', 'firstyear'];
const ID = /^ORD-\d{8}-[0-9A-F]{4}$/;

class InputError extends TypeError { constructor(msg) { super(msg || 'Dữ liệu không hợp lệ.'); this.public = msg || 'Dữ liệu không hợp lệ.'; } }
const bad = (msg) => { throw new InputError(msg); };
function str(v, max, { empty = true, name = 'Trường' } = {}) {
  if (v == null) v = '';
  if (typeof v !== 'string') bad(`${name} không hợp lệ.`);
  v = v.trim();
  if (!empty && !v) bad(`Thiếu ${name.toLowerCase()}.`);
  if (v.length > max || /[\u0000-\u001f\u007f]/u.test(v)) bad(`${name} quá dài hoặc có ký tự lạ.`);
  if (hasCredentialAssignment(v)) bad(`${name} không được chứa mật khẩu.`);
  return v;
}
function studentCode(v) {
  v = str(v, 20, { empty: false, name: 'MSSV' }).toUpperCase();
  if (!/^[A-Z]{4,8}\d{4,6}$/.test(v)) bad('MSSV chưa đúng dạng (vd ITITIU24001).');
  return v;
}

function defaults() {
  return {
    dashboardPort: 48200, publicPort: 48300, publicEnabled: true,
    staggerMs: 800, orderTimeoutMs: 8 * 60000, surveyTimeoutMs: 15 * 60000, holdSlotOnError: false, preArmMs: 3 * 60000,
    surveyYear: '', surveySem: '1', siteNote: '', maxOrdersPerHourPerIp: 40,
    // tiền (VND)
    priceRegister: 0, priceSurvey: 0, bankBin: '', bankAccount: '', bankHolder: '', bankLabel: '', payExpireMin: 360, keepPasswordOnErrorMin: 120,
    // bảo vệ
    turnstileSiteKey: '', turnstileSecret: '', requireCloudflare: false, payWebhookSecret: '', banAfterFails: 12, banMinutes: 60, autoRestartSlots: true,
    // giỏ hàng / đăng ký theo CTĐT
    pricePerCourse: 0, pricePerImprove: 0, dailyCap: 25, cartPayExpireMin: 30, ctdtReadEnabled: true, precheckEnabled: true
  };
}
const CONFIG_KEYS = Object.keys(defaults());
function validateConfig(c) {
  const d = defaults(), out = {};
  for (const k of CONFIG_KEYS) {
    const v = c[k] === undefined ? d[k] : c[k];
    if (typeof d[k] === 'number') { if (!Number.isSafeInteger(v) || v < 0) bad(`Cấu hình ${k} không hợp lệ.`); out[k] = v; }
    else if (typeof d[k] === 'boolean') { if (typeof v !== 'boolean') bad(`Cấu hình ${k} không hợp lệ.`); out[k] = v; }
    else out[k] = str(v, k === 'siteNote' ? 400 : /^turnstile|payWebhook/.test(k) ? 200 : /bankHolder|bankLabel/.test(k) ? 60 : 30, { name: k });
  }
  if (out.surveyYear && !/^\d{4}-\d{4}$/.test(out.surveyYear)) bad('Năm học khảo sát dạng 2026-2027.');
  if (!['1', '2', '3'].includes(out.surveySem)) bad('Học kỳ khảo sát là 1, 2 hoặc 3.');
  if (out.dashboardPort && out.dashboardPort === out.publicPort) bad('Hai cổng phải khác nhau.');
  if (out.bankBin && !/^\d{6}$/.test(out.bankBin)) bad('Mã BIN ngân hàng gồm 6 chữ số (vd 970436).');
  if (out.bankAccount && !/^[0-9A-Za-z]{4,19}$/.test(out.bankAccount)) bad('Số tài khoản chỉ gồm chữ và số (4–19 ký tự).');
  if (out.priceRegister > 50000000 || out.priceSurvey > 50000000) bad('Giá quá lớn.');
  if (out.pricePerCourse > 50000000 || out.pricePerImprove > 50000000) bad('Giá quá lớn.');
  if (out.dailyCap < 1 || out.dailyCap > 500) bad('Suất mỗi ngày từ 1 đến 500.');
  if (out.cartPayExpireMin < 5 || out.cartPayExpireMin > 240) bad('Hạn thanh toán giỏ hàng từ 5 đến 240 phút.');
  if (out.banAfterFails < 3) bad('Ngưỡng tự chặn tối thiểu 3 lần.');
  if (out.payWebhookSecret && out.payWebhookSecret.length < 16) bad('Khoá webhook ngân hàng cần ít nhất 16 ký tự.');
  return out;
}

function atomic(file, data) {
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx', 0o600); fs.writeFileSync(fd, JSON.stringify(data, null, 1) + '\n'); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
    fs.renameSync(tmp, file);
  } finally { if (fd !== undefined) fs.closeSync(fd); fs.rmSync(tmp, { force: true }); }
}
function read(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw new Error('Tệp dữ liệu hỏng: ' + path.basename(file)); }
}
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// Dữ liệu đơn từ người dùng → đơn chuẩn hoá (không có mật khẩu)
function normalizeOrder(input) {
  const kind = KINDS.includes(input.kind) ? input.kind : bad('Loại đơn không hợp lệ.');
  const base = { kind, studentCode: studentCode(input.studentCode), contact: str(input.contact, 80, { name: 'Liên hệ' }), note: str(input.note, 200, { name: 'Ghi chú' }) };
  if (kind === 'register') {
    let rawPlanText = '', courses, cart = [], regDate = '';
    if (input.regDate != null && input.regDate !== '') {
      regDate = typeof input.regDate === 'string' ? input.regDate : '';
      if (!validDay(regDate)) bad('Ngày đăng ký sai định dạng.');
    }
    if (input.cart !== undefined) {
      // Đơn kiểu giỏ hàng: kế hoạch đã được máy chủ dựng và kiểm (input.parsedPlan), không cần dán danh sách môn.
      if (!Array.isArray(input.cart) || !input.cart.length) bad('Giỏ hàng trống.');
      if (input.cart.length > CART_MAX) bad(`Giỏ hàng tối đa ${CART_MAX} môn.`);
      if (!regDate) bad('Thiếu ngày đăng ký.');
      const seen = new Set();
      cart = input.cart.map((it) => {
        if (!it || typeof it !== 'object') bad('Môn trong giỏ không hợp lệ.');
        const code = str(it.code, 12, { empty: false, name: 'Mã môn' }).toUpperCase();
        if (!IU_CODE_RE.test(code)) bad(`Mã môn "${code}" chưa đúng dạng (vd IS103IU).`);
        if (seen.has(code)) bad(`Môn ${code} bị trùng trong giỏ.`);
        seen.add(code);
        const tc = it.tc;
        if (!Number.isInteger(tc) || tc < 0 || tc > 15) bad(`Số tín chỉ của ${code} không hợp lệ.`);
        if (!CART_KINDS.includes(it.kind)) bad(`Loại môn của ${code} không hợp lệ.`);
        return { code, name: str(it.name, 120, { name: 'Tên môn' }), tc, kind: it.kind };
      });
      if (!Array.isArray(input.parsedPlan) || input.parsedPlan.length > 40) bad('Kế hoạch đăng ký không hợp lệ.');
      courses = input.parsedPlan.map((c) => {
        if (!c || typeof c !== 'object' || typeof c.code !== 'string' || !IU_CODE_RE.test(c.code)) bad('Kế hoạch đăng ký không hợp lệ.');
        return structuredClone(c);
      });
    } else {
      rawPlanText = typeof input.rawPlanText === 'string' ? input.rawPlanText.slice(0, 20000) : bad('Thiếu danh sách môn.');
      const parsed = parsePlanText(rawPlanText);
      if (parsed.errors.length) bad('Danh sách môn có dòng chưa đọc được: ' + parsed.errors.slice(0, 3).join(' · '));
      if (!parsed.courses.length) bad('Danh sách môn trống.');
      courses = parsed.courses;
    }
    const requireClass = str(input.requireClass, 20, { name: 'Lọc mã lớp' }).toUpperCase();
    if (requireClass && !/^[A-Z0-9]+$/.test(requireClass)) bad('Lọc mã lớp chỉ gồm chữ và số.');
    let scheduledAt = input.scheduledAt == null || input.scheduledAt === '' ? null : Number(input.scheduledAt);
    if (scheduledAt !== null && (!Number.isSafeInteger(scheduledAt) || scheduledAt < 0)) bad('Giờ mở cổng không hợp lệ.');
    return { ...base, rawPlanText, parsedPlan: courses, cart, regDate, requireClass, scheduledAt, saveMode: input.saveMode === 'review' ? 'review' : 'auto', autoReplan: input.autoReplan !== false,
      surveyKinds: [], surveyYear: '', surveySem: '' };
  }
  const surveyKinds = Array.isArray(input.surveyKinds) ? [...new Set(input.surveyKinds)].filter((k) => SURVEY_KINDS.includes(k)) : [];
  if (!surveyKinds.length) bad('Chọn ít nhất một loại phiếu khảo sát.');
  const order = SURVEY_KINDS.filter((k) => surveyKinds.includes(k));
  let surveyYear = str(input.surveyYear, 9, { name: 'Năm học' }), surveySem = String(input.surveySem || '1');
  if (order.includes('course')) {
    if (!/^\d{4}-\d{4}$/.test(surveyYear)) bad('Năm học dạng 2026-2027.');
    if (!['1', '2', '3'].includes(surveySem)) bad('Học kỳ là 1, 2 hoặc 3.');
  } else { surveyYear = ''; surveySem = ''; }
  return { ...base, rawPlanText: '', parsedPlan: [], cart: [], regDate: '', requireClass: '', scheduledAt: null, saveMode: 'auto', autoReplan: false, surveyKinds: order, surveyYear, surveySem };
}

function payFields(p) {
  const out = {};
  if (p.price !== undefined) { const v = Number(p.price); if (!Number.isSafeInteger(v) || v < 0 || v > 50000000) bad('Số tiền không hợp lệ.'); out.price = v; }
  if (p.payStatus !== undefined) { if (!PAY.includes(p.payStatus)) bad('Trạng thái thanh toán không hợp lệ.'); out.payStatus = p.payStatus; }
  if (p.paidAmount !== undefined) { const v = Number(p.paidAmount); if (!Number.isSafeInteger(v) || v < 0 || v > 50000000) bad('Số tiền không hợp lệ.'); out.paidAmount = v; }
  if (p.payMethod !== undefined) out.payMethod = str(p.payMethod, 30, { name: 'Hình thức' });
  if (p.payNote !== undefined) out.payNote = str(p.payNote, 120, { name: 'Ghi chú' });
  if (p.paidAt !== undefined) out.paidAt = p.paidAt;
  return out;
}
const dbMod = require('./db');
const LEDGER_TYPES = ['in', 'out'];

class OrderStore {
  #db = null; #config; #catalog; #recovered = [];
  constructor(dataDir) { this.dataDir = path.resolve(dataDir); }
  #f(n) { return path.join(this.dataDir, n); }
  load() {
    fs.mkdirSync(path.join(this.dataDir, 'evidence'), { recursive: true });
    this.#config = validateConfig(read(this.#f('config.json'), {}));
    atomic(this.#f('config.json'), this.#config);
    this.#catalog = read(this.#f('catalog.json'), null);

    if (this.#db) {
      try { this.#db.close(); } catch (_) {}
      this.#db = null;
    }
    this.#db = dbMod.openDb(this.dataDir);
    this.#recovered = [];

    const orderCount = this.#db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
    const hasOrdersJson = fs.existsSync(this.#f('orders.json'));
    const hasInvitesJson = fs.existsSync(this.#f('invites.json'));
    const hasLedgerJson = fs.existsSync(this.#f('ledger.json'));
    const hasBankTxJson = fs.existsSync(this.#f('bank-tx.json'));

    if (orderCount === 0 && (hasOrdersJson || hasInvitesJson || hasLedgerJson || hasBankTxJson)) {
      if (hasOrdersJson) {
        const legacyOrders = read(this.#f('orders.json'), []);
        if (!Array.isArray(legacyOrders)) throw new Error('orders.json hỏng.');
        for (const o of legacyOrders) {
          if (!o || !ID.test(o.id) || !STATES.includes(o.status)) throw new Error('orders.json hỏng.');
        }
      }
      if (hasLedgerJson) {
        const legacyLedger = read(this.#f('ledger.json'), []);
        if (!Array.isArray(legacyLedger)) throw new Error('ledger.json hỏng.');
      }
      if (hasBankTxJson) {
        const legacyBankTx = read(this.#f('bank-tx.json'), []);
        if (!Array.isArray(legacyBankTx)) throw new Error('bank-tx.json hỏng.');
      }
      dbMod.migrateFromJson(this.#db, this.dataDir);
    }

    const orders = dbMod.listOrders(this.#db);
    for (const o of orders) {
      if (o.payStatus === undefined) Object.assign(o, { price: 0, payStatus: 'unpaid', paidAmount: 0, payMethod: '', paidAt: null, payNote: '' });
      if (o.cart === undefined) Object.assign(o, { cart: [], regDate: '', wrongDate: false, ketUntil: 0 });
      if (!ID.test(o.id) || !STATES.includes(o.status)) throw new Error('orders.json hỏng.');
    }

    dbMod.runInTransaction(this.#db, () => {
      for (const o of orders) {
        // Khởi động lại: mật khẩu trong RAM đã mất. Đơn đăng ký đang chờ/chạy → cần nhập lại mật khẩu; đơn khảo sát (không cần mật khẩu) chạy lại.
        if (['queued', 'running', 'awaiting_review'].includes(o.status)) {
          const t = Date.now();
          if (o.kind === 'survey') {
            dbMod.updateOrder(this.#db, o.id, {
              status: 'queued',
              slotId: null,
              updatedAt: t,
              logs: [...(o.logs || []), 'App khởi động lại – đơn khảo sát được xếp chạy lại.'].slice(-100),
            });
          } else {
            dbMod.updateOrder(this.#db, o.id, {
              status: 'needs_attention',
              needPassword: true,
              errorReason: 'App vừa khởi động lại nên mật khẩu (chỉ giữ trong RAM) đã mất – cần nhập lại mật khẩu.',
              slotId: null,
              updatedAt: t,
              finishedAt: t,
            });
            this.#recovered.push(o.id);
          }
        }
      }
    });

    return this;
  }
  close() {
    if (this.#db) {
      try { this.#db.close(); } catch (_) {}
      this.#db = null;
    }
  }
  consumeRecovered() { const r = this.#recovered.map((id) => this.getOrder(id)).filter(Boolean); this.#recovered = []; return r; }
  // ---- cấu hình
  getConfig() { return structuredClone(this.#config); }
  updateConfig(patch) { this.#config = validateConfig({ ...this.#config, ...patch }); atomic(this.#f('config.json'), this.#config); return this.getConfig(); }
  // ---- đơn
  createOrder(input, { source = 'manual', invite = '', lookupToken = '', pay = null, startStatus = 'queued' } = {}) {
    const base = normalizeOrder(input), now = Date.now();
    const d = new Date(now), date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    let id; do { id = `ORD-${date}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`; } while (dbMod.getOrder(this.#db, id));
    const order = {
      id, ...base, source: source === 'web' ? 'web' : 'manual', invite, lookupHash: lookupToken ? sha(lookupToken) : '',
      attempt: 1, status: 'queued', slotId: null, needPassword: false, savedCourses: [], missingCourses: [], surveyResult: [], errorReason: '', resolveNote: '',
      evidenceFile: '', logs: [`Tạo đơn (${source === 'web' ? 'web' : 'bảng điều khiển'}).`], createdAt: now, updatedAt: now, finishedAt: null,
      price: 0, payStatus: 'unpaid', paidAmount: 0, payMethod: '', paidAt: null, payNote: '', wrongDate: false, ketUntil: 0,
    };
    if (pay) Object.assign(order, payFields(pay));
    if (startStatus === 'awaiting_payment') order.status = 'awaiting_payment';
    return structuredClone(dbMod.insertOrder(this.#db, order));
  }
  getOrder(id) { return structuredClone(dbMod.getOrder(this.#db, id)); }
  checkLookup(id, token) {
    const o = dbMod.getOrder(this.#db, id);
    if (!o || !o.lookupHash || typeof token !== 'string' || token.length < 20) return null;
    const a = Buffer.from(o.lookupHash, 'hex'), b = Buffer.from(sha(token), 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? structuredClone(o) : null;
  }
  listOrders(filter = {}) {
    if (typeof filter === 'string') filter = { status: filter };
    return structuredClone(dbMod.listOrders(this.#db, filter));
  }
  activeFor(studentCode, kind) {
    return dbMod.listOrders(this.#db, { studentCode, kind })
      .some((o) => !TERMINAL.has(o.status) && o.status !== 'needs_attention');
  }
  updateOrder(id, patch) {
    const existing = dbMod.getOrder(this.#db, id);
    if (!existing) throw new Error('Không tìm thấy đơn.');
    const o = { ...existing, ...patch, ...payFields(patch), updatedAt: Date.now() };
    if (patch.logs) o.logs = patch.logs.map((l) => String(l).slice(0, 400)).slice(-100);
    if (!STATES.includes(o.status)) throw new Error('Trạng thái không hợp lệ.');
    if (patch.rawPlanText !== undefined || patch.studentCode !== undefined || patch.requireClass !== undefined) {
      Object.assign(o, normalizeOrder({ ...o, ...patch }));
    }
    return structuredClone(dbMod.updateOrder(this.#db, id, o));
  }
  // Suất đã dùng của một ngày: đơn đã trả/miễn phí (chưa huỷ) + đơn đang chờ trả tiền (bộ điều phối huỷ đơn quá hạn;
  // đơn đã nhận một phần tiền không tự huỷ nên vẫn giữ suất). Dùng chung cho thanh toán, đổi ngày, báo giá và tiền về muộn.
  slotsUsed(regDate, exceptId = '') {
    return dbMod.listOrders(this.#db).filter((o) => o.regDate === regDate && o.id !== exceptId && o.status !== 'cancelled' && (o.payStatus === 'paid' || o.payStatus === 'free' || o.status === 'awaiting_payment')).length;
  }
  // Số đơn đã trả tiền (hoặc miễn phí) còn hiệu lực cho một ngày đăng ký – dùng giữ suất mỗi ngày.
  countPaidForDate(regDate) { return dbMod.listOrders(this.#db).filter((o) => o.regDate === regDate && (o.payStatus === 'paid' || o.payStatus === 'free') && o.status !== 'cancelled').length; }
  evidencePath(id, attempt) { if (!ID.test(id)) bad(); return path.join(this.dataDir, 'evidence', `${id}-${attempt}.png`); }
  // ---- mã đơn
  listInvites() { return structuredClone(dbMod.listInvites(this.#db)); }
  createInvites(n, kind, note, { price = 0, paid = false, method = '' } = {}) {
    n = Math.min(50, Math.max(1, Number(n) || 1)); kind = ['register', 'survey', 'any'].includes(kind) ? kind : 'any'; note = str(note, 80, { name: 'Ghi chú' });
    price = Number(price) || 0; if (!Number.isSafeInteger(price) || price < 0 || price > 50000000) bad('Số tiền không hợp lệ.'); method = str(method, 30, { name: 'Hình thức' });
    const out = [];
    dbMod.runInTransaction(this.#db, () => {
      for (let i = 0; i < n; i++) {
        const code = 'IU-' + crypto.randomBytes(5).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6).padEnd(6, 'X') + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
        const inv = { code, kind, note, price, paid: !!paid, method, createdAt: Date.now(), usedAt: null, orderId: null };
        const [saved] = dbMod.insertInvites(this.#db, inv);
        out.push(saved);
        if (paid && price) this.addLedger({ type: 'in', amount: price, category: 'Bán mã đơn', note: `Mã ${code}${note ? ' · ' + note : ''}`, method, ref: code });
      }
    });
    return structuredClone(out);
  }
  getInvite(code) { return structuredClone(dbMod.getInvite(this.#db, String(code || '').trim().toUpperCase())); }
  checkInvite(code, kind) {
    const inv = dbMod.getInvite(this.#db, String(code || '').trim().toUpperCase());
    return !!inv && !inv.usedAt && (inv.kind === 'any' || inv.kind === kind);
  }
  useInvite(code, orderId) {
    const norm = String(code || '').trim().toUpperCase();
    return Boolean(dbMod.markInviteUsed(this.#db, norm, orderId, Date.now()));
  }
  deleteInvite(code) {
    const inv = dbMod.getInvite(this.#db, code);
    if (!inv || inv.usedAt) return false;
    return dbMod.deleteInvite(this.#db, code);
  }
  // ---- sổ thu chi (VND)
  listLedger() { return structuredClone(dbMod.listLedger(this.#db)); }
  addLedger(e) {
    if (!LEDGER_TYPES.includes(e.type)) bad('Loại thu/chi không hợp lệ.');
    const amount = Number(e.amount); if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 500000000) bad('Số tiền không hợp lệ.');
    const at = e.at == null ? Date.now() : Number(e.at); if (!Number.isSafeInteger(at) || at < 0) bad('Ngày không hợp lệ.');
    const entry = {
      id: 'L' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase(), at, type: e.type, amount,
      category: str(e.category || (e.type === 'in' ? 'Thu khác' : 'Chi khác'), 40, { name: 'Hạng mục' }), note: str(e.note, 160, { name: 'Ghi chú' }),
      method: str(e.method, 30, { name: 'Hình thức' }), ref: str(e.ref, 30, { name: 'Tham chiếu' }), createdAt: Date.now(),
    };
    return structuredClone(dbMod.insertLedger(this.#db, entry));
  }
  deleteLedger(id) { return dbMod.deleteLedger(this.#db, id); }
  // ---- giao dịch ngân hàng nhận qua webhook (SePay/Casso). Mỗi giao dịch ghi 1 lần theo mã giao dịch (chống gửi trùng).
  hasBankTx(txId) { return dbMod.hasBankTx(this.#db, txId); }
  addBankTx(t) {
    const tx = {
      txId: str(t.txId, 80, { name: 'Mã GD' }),
      provider: str(t.provider, 20, { name: 'Nguồn' }),
      at: Number(t.at) || Date.now(),
      amount: Number(t.amount) || 0,
      content: str(t.content, 300, { name: 'Nội dung' }),
      orderId: t.orderId || null,
      status: t.status,
      note: str(t.note, 200, { name: 'Ghi chú' }),
      createdAt: Date.now(),
      handledAt: null,
    };
    return structuredClone(dbMod.insertBankTx(this.#db, tx));
  }
  updateBankTx(txId, patch = {}) {
    const nextPatch = {
      status: patch.status,
      orderId: patch.orderId,
      handledAt: patch.handledAt,
      note: patch.note !== undefined ? str(patch.note, 200, { name: 'Ghi chú' }) : undefined,
    };
    return structuredClone(dbMod.updateBankTx(this.#db, txId, nextPatch));
  }
  listBankTx() { return structuredClone(dbMod.listBankTx(this.#db)); }
  // ---- danh sách lớp
  getCatalog() { return structuredClone(this.#catalog); }
  // Các mã môn đã có ít nhất một lớp trong danh sách lớp (không sao chép cả danh sách)
  classCodes() { const p = (this.#catalog && this.#catalog.pool) || {}; return new Set(Object.keys(p).filter((c) => Array.isArray(p[c]) && p[c].length > 0)); }
  setCatalog(label, pool) { this.#catalog = { label: str(label, 60, { name: 'Tên học kỳ' }), updatedAt: Date.now(), pool }; atomic(this.#f('catalog.json'), this.#catalog); return this.getCatalog(); }
}
module.exports = { OrderStore, InputError, TERMINAL, SURVEY_KINDS, STATES, PAY, sha, IU_CODE_RE, CART_MAX };
