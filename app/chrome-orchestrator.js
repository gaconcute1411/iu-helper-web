'use strict';
// Điều phối 5 slot Chrome: mỗi slot lấy lần lượt từng đơn trong hàng đợi → dọn sạch → nạp đơn → theo dõi → chụp bằng chứng
// → xoá mật khẩu khỏi RAM → dọn sạch (xoá cookie Edusoft/qato + toàn bộ dữ liệu tiện ích) → đơn kế tiếp.
// Ngoài đơn còn 2 loại "việc phụ" chỉ nằm trong RAM: đọc CTĐT cho khách và lấy danh sách lớp (slot chủ dự án chọn).
// Đơn đăng ký luôn được giao trước việc phụ. Mật khẩu: RAM (CredVault) trước, sau đó két mã hoá trên ổ D (app/ket.js).
const { EventEmitter } = require('node:events');
const path = require('node:path');
const crypto = require('node:crypto');
const { CdpSlotDriver } = require('./cdp-slot');
const { TERMINAL, IU_CODE_RE } = require('./store');       // một mẫu mã môn cho cả app (khớp extension/common.js)
const { buildPlan } = require('./cart');
const { parseRegDate } = require('./regdate');
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KIND_NAME = { course: 'Đánh giá môn học', service: 'Chất lượng dịch vụ', firstyear: 'Sinh viên năm nhất' };
const CTDT_TIMEOUT_MS = 90000;           // đọc CTĐT quá 90 giây → báo lỗi, giải phóng slot
const CTDT_KEEP_MS = 30 * 60000;         // kết quả đọc CTĐT giữ trong RAM 30 phút
const CTDT_QUEUE_MAX_MS = 10 * 60000;    // chờ slot quá 10 phút (giờ cao điểm) → báo bận, xoá mật khẩu
const CTDT_KET_MS = 24 * 3600e3;         // đọc CTĐT mà không mua → két tự xoá sau 24 giờ
const KET_GRACE_MS = 3 * 864e5;          // két giữ tối đa 3 ngày sau 08:00 ngày đăng ký đã chọn gần nhất
const CART_PAY_GRACE_MS = 15 * 60000;    // đơn giỏ chưa trả: khách thấy hạn cartPayExpireMin, máy chỉ huỷ sau thêm 15 phút (tiền về trễ vài phút)
const PAY_EXPIRED_REASON = 'Quá hạn thanh toán – đơn tự huỷ.';
const LATE_PAID_REASON = 'Đã nhận tiền sau khi hết hạn – hãy nhập lại mật khẩu Edusoft ở trang Tra cứu để giữ chỗ';
const SIDE_GUARD_MS = 10 * 60000;        // không bắt đầu việc phụ khi còn đơn hẹn giờ trong preArmMs + 10 phút
const COLLECT_BASE_MS = 60000, COLLECT_PER_CODE_MS = 300000;   // ngân sách lấy lớp: 60 s + 300 s/mã (mã không có lớp mất ~270 s: 90 s × 3 lần thử)
const COLLECT_GAP_MS = 5000;             // giãn cách giữa hai lần lọc môn khi lấy danh sách lớp (4–6 giây)
const PRECHECK_START_MIN = 20 * 60, PRECHECK_STOP_MIN = 23 * 60 + 30;   // 20:00 – 23:30 (+07:00) của ngày hôm trước ngày đăng ký
const PRECHECK_GAP_MS = 5000;            // hai lần đăng nhập kiểm tra cách nhau ≥ 5 giây (trên mọi slot)
const PRECHECK_TIMEOUT_MS = 90000;       // Edusoft không đáp quá 90 giây → 'error' (được thử lại 1 lần)
const PRECHECK_RETRY_MS = 10 * 60000;    // thử lại lần 2 (chỉ khi lần 1 kết thúc 'error') sau ít nhất 10 phút
const CART_OUT_OF_TIME_RETRIES = 10;     // đơn giỏ: Edusoft báo "ngoài thời gian đăng ký" → thử lại 10 lần (≈ 5 phút, cách nhau ≥ 30 giây)
const PRECHECK_RESET = { precheck: '', precheckAt: 0, precheckTries: 0 };   // đổi ngày / nhập lại mật khẩu → tối hôm trước kiểm tra lại
const PRECHECK_WRONG_REASON = 'Sai mật khẩu Edusoft (kiểm tra tối hôm trước) – khách cần nhập lại mật khẩu trên trang tra cứu';
const PRECHECK_NOPASS_REASON = 'Chưa có mật khẩu (kiểm tra tối hôm trước: két không mở được hoặc mật khẩu đã hết hạn) – khách cần nhập lại mật khẩu trên trang tra cứu';
const vnClock = (t) => { const d = new Date(t + 7 * 3600e3); return { day: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes(), tomorrow: new Date(t + 7 * 3600e3 + 864e5).toISOString().slice(0, 10) }; };
const NO_CLASS = 'chưa có danh sách lớp';
const WRONG_DATE_REASON = 'Edusoft báo ngoài thời gian đăng ký – khách cần chọn lại ngày';
const CTDT_BUSY_MSG = 'MSSV này đang được máy đăng ký trên Edusoft – vui lòng đợi đơn chạy xong rồi đọc lại CTĐT.';
const CTDT_TIMEOUT_MSG = 'Quá 90 giây mà chưa đọc được CTĐT: Edusoft đang chậm/lỗi hoặc trang hiển thị sai font chữ (không phải Unicode). Vui lòng thử lại sau ít phút hoặc gửi ảnh chụp CTĐT.';
const ketUntilFor = (scheduledAt) => scheduledAt + KET_GRACE_MS;
const dispatchLine = (slotId, attempt) => `Slot ${slotId} bắt đầu xử lý (lần ${attempt}).`;

class ChromeOrchestrator extends EventEmitter {
  constructor({ store, creds, bb = null, ket = null, slotFactory, slotCount = 5, headless = false, openEdusoftOnDispatch = true, pollIntervalMs = 1500, tickIntervalMs = 500 } = {}) {
    super();
    this.store = store; this.creds = creds; this.ket = ket;
    const noop = () => {}; this.bb = bb || { info: noop, warn: noop, error: noop, security: noop };
    this.lastHouse = 0;
    this.pollIntervalMs = pollIntervalMs; this.tickIntervalMs = tickIntervalMs;
    this.life = 'new'; this.paused = false; this.tail = Promise.resolve(); this.timer = null;
    this.lastTick = 0; this.lastPoll = 0; this.nextStart = 0; this.cursor = 0;
    this.side = new Map(); this.lastCollectId = null; this.lastPrecheck = 0;     // việc phụ (RAM), theo thứ tự yêu cầu
    const factory = slotFactory || ((id) => new CdpSlotDriver(id, { headless, openEdusoftOnDispatch }));
    this.slots = Array.from({ length: slotCount }, (_, i) => ({ driver: factory(i + 1), order: null, side: null, noClass: [], started: 0, held: false, reserved: false, armedUntil: 0, progress: { done: 0, total: 0 }, lastLog: '', wanted: false, restarts: [], restartAt: 0 }));
  }
  _serialize(fn) { const p = this.tail.then(fn); this.tail = p.catch(() => {}); return p; }
  _live(fn) { return this._serialize(async () => { if (this.life !== 'live') throw new Error('App chưa sẵn sàng.'); return fn(); }); }
  _change() { this.emit('update'); }
  isPaused() { return this.paused; }
  getSlots() {
    return this.slots.map((s) => ({
      slotId: s.driver.slotId, running: s.driver.isRunning(), orderId: s.order ? s.order.id : null, kind: s.order ? s.order.kind : null,
      studentCode: s.order ? s.order.studentCode : null, status: s.order ? s.order.status : (s.driver.isRunning() ? 'idle' : 'stopped'),
      held: s.held, reserved: s.reserved, progress: { ...s.progress }, lastLog: s.lastLog, wanted: s.wanted, restarts: s.restarts.length, side: s.side ? s.side.type : null
    }));
  }
  init() {
    return this._serialize(async () => {
      if (this.life === 'live') return;
      for (const o of this.store.listOrders()) if (o.slotId !== null && !['queued'].includes(o.status)) this.store.updateOrder(o.id, { slotId: null });
      for (const o of this.store.consumeRecovered()) {
        // Đơn giỏ chưa giao cho slot ở lần chạy này và két còn mật khẩu → giữ nguyên hàng đợi (kho vừa đánh dấu "cần nhập lại")
        if (this._canRestore(o)) {
          this.store.updateOrder(o.id, { status: 'queued', needPassword: false, errorReason: '', finishedAt: null, logs: [...o.logs, 'App khởi động lại – mật khẩu còn trong két mã hoá, đơn giữ chỗ trong hàng đợi.'] });
          this.bb.info('order', `${o.id}: app khởi động lại – mật khẩu còn trong két, giữ hàng đợi`);
        } else this.bb[o.cart && o.cart.length ? 'error' : 'warn']('order', `${o.id}: app khởi động lại – không còn mật khẩu (RAM đã mất${this.ket && this.ket.keyError ? ', két khoá' : ''}), cần nhập lại`);
      }
      this.life = 'live'; this._arm();
    });
  }
  _canRestore(o) {
    if (o.kind !== 'register' || !o.cart || !o.cart.length || !this._ketOk()) return false;
    if (o.logs.some((l) => String(l).endsWith(`bắt đầu xử lý (lần ${o.attempt}).`))) return false;   // đã giao cho slot: để chủ dự án xem
    const c = this.ket.get(o.id);
    return !!(c && c.user && c.pass);
  }
  _arm() {
    if (this.life !== 'live') return;
    this.timer = setTimeout(() => { this._live(() => this._tick()).catch(() => {}).finally(() => this._arm()); }, Math.min(this.pollIntervalMs, this.tickIntervalMs));
    this.timer.unref();
  }
  shutdown() {
    return this._serialize(async () => {
      if (this.life === 'closed') return;
      clearTimeout(this.timer); this.life = 'closing';
      try { await Promise.all(this.slots.map((s) => this._stopSlot(s))); } finally { this.life = 'closed'; }
    });
  }
  _one(id) { if (!Number.isInteger(id) || id < 1 || id > this.slots.length) throw new TypeError('Slot không hợp lệ.'); return this.slots[id - 1]; }
  _group(ids) { return ids === undefined ? this.slots : [...new Set(ids.map((i) => this._one(i)))]; }
  startSlots(ids) {
    return this._live(async () => {
      const group = this._group(ids);
      const res = await Promise.allSettled(group.map((s, i) => sleep(i * 300).then(() => { s.wanted = true; return s.driver.start(); })));
      this._change();
      const failed = res.filter((r) => r.status === 'rejected');
      res.forEach((r, i) => r.status === 'rejected' ? this.bb.error('slot', `Không mở được slot ${group[i].driver.slotId}: ${r.reason && r.reason.message}`) : this.bb.info('slot', `Mở slot ${group[i].driver.slotId}`));
      if (failed.length && failed.length === res.length) throw new Error(failed[0].reason && failed[0].reason.message || 'Không mở được Chrome.');
      return this.getSlots();
    });
  }
  stopSlots(ids) { return this._live(async () => { await Promise.all(this._group(ids).map((s) => { s.wanted = false; return this._stopSlot(s); })); this.bb.info('slot', 'Tắt slot ' + (ids ? ids.join(',') : 'tất cả')); this._change(); return this.getSlots(); }); }
  // Giữ slot cho chủ dự án: slot này không nhận việc nào của khách (đơn lẫn đọc CTĐT) và không bị việc của khách dọn phiên
  reserveSlot(id, on) {
    return this._live(async () => {
      const s = this._one(id), want = !!on;
      if (!want && [...this.side.values()].some((j) => j.type === 'collect' && j.slotId === id && ['queued', 'running'].includes(j.state))) throw new Error('Slot đang lấy danh sách lớp – chờ xong rồi bỏ giữ.');
      s.reserved = want; this.bb.info('slot', `Slot ${id}: ${want ? 'giữ cho chủ dự án' : 'bỏ giữ'}`); this._change(); return want;
    });
  }
  focusSlot(id) { return this._live(() => this._one(id).driver.focus()); }
  setPaused(v) { return this._live(() => { this.paused = !!v; this._change(); return this.paused; }); }
  releaseSlot(id) {
    return this._live(async () => {
      const s = this._one(id);
      if (s.side) await this._endSide(s, 'error', 'Slot được giải phóng thủ công.');
      if (!s.order) { if (s.driver.isRunning()) await s.driver.resetSlot(); this._change(); return; }
      if (s.held) await this._unhold(s);
      else await this._finish(s, 'needs_attention', 'Slot được giải phóng thủ công.', null, true);
      this._change();
    });
  }
  async _stopSlot(s) {
    if (s.side) await this._endSide(s, 'error', 'Slot Chrome đã tắt.');
    if (s.order && !s.held) await this._finish(s, 'needs_attention', 'Slot Chrome đã tắt.', null, true);
    else if (s.held) await this._unhold(s);
    await s.driver.stop();
  }
  async _unhold(s) { this.store.updateOrder(s.order.id, { slotId: null }); await this._clear(s); }
  async _clear(s) {
    try { if (s.driver.isRunning()) await s.driver.resetSlot(); } catch (_) {}
    s.order = null; s.noClass = []; s.started = 0; s.held = false; s.armedUntil = 0; s.progress = { done: 0, total: 0 }; s.lastLog = '';
  }
  _save(o, patch) {
    const next = this.store.updateOrder(o.id, patch);
    if (TERMINAL.has(next.status)) this._dropSecret(next.id);      // xong / huỷ / đã xử lý → xoá mật khẩu khỏi RAM và két ngay
    return next;
  }
  // ---- mật khẩu: RAM (CredVault) trước, két sau. Không bao giờ ghi bản rõ ra đơn, nhật ký, hộp đen.
  _ketOk() { return !!(this.ket && !this.ket.keyError); }
  hasPassword(id) { return this.creds.has(id) || (this._ketOk() && this.ket.has(id)); }
  // MSSV đang được đăng ký trên một slot (đang chạy / chờ duyệt / slot giữ lại khi lỗi) → không đăng nhập thêm phiên khác cùng tài khoản
  studentBusy(sid) {
    return this.slots.some((s) => s.order && s.order.studentCode === sid) || this.store.listOrders({ studentCode: sid }).some((o) => ['running', 'awaiting_review'].includes(o.status));
  }
  _dropSecret(id) {
    this.creds.wipe(id);
    if (!this.ket) return;
    try { this.ket.remove(id); } catch (_) { this.bb.error('ket', `Không xoá được mục két ${id} – sẽ thử lại khi dọn định kỳ.`); }
  }
  // hydrate: đưa mật khẩu lấy từ két vào RAM để bộ lọc hộp đen che được và luồng chạy lại dùng chung
  _secret(id, hydrate) {
    let c = this.creds.take(id);
    if (!c && this._ketOk()) {
      c = this.ket.get(id);
      if (c && hydrate) { try { this.creds.set(id, c.user, c.pass); } catch (_) { c = null; } }
    }
    return c && typeof c.user === 'string' && c.user && typeof c.pass === 'string' && c.pass ? c : null;
  }
  // Đơn giỏ: dựng lại kế hoạch từ danh sách lớp mới nhất, giữ nhóm khách đã thấy trong TKB dự kiến.
  _rebuildPlan(order) {
    const orig = new Map((order.parsedPlan || []).map((p) => [p.code, p]));
    const preferred = {};
    for (const p of orig.values()) { const o0 = p && Array.isArray(p.options) && p.options[0]; if (o0 && o0.group) preferred[p.code] = { group: o0.group, tth: o0.tth || '' }; }
    let built;
    try {
      const cat = this.store.getCatalog();
      built = buildPlan({ items: order.cart, pool: (cat && cat.pool) || {}, preferred });
    } catch (e) {
      this.bb.warn('order', `${order.id}: không dựng lại được kế hoạch (${e.message}) – dùng kế hoạch lúc đặt`);
      built = order.cart.map((i) => orig.get(i.code) || { code: i.code, name: i.name || '', options: [] });
    }
    // Danh sách lớp mới thiếu môn mà kế hoạch lúc đặt đã có nhóm → giữ nhóm cũ (slot vẫn đối chiếu với trang Edusoft thật)
    const plan = built.map((p) => (p.options && p.options.length) || !(orig.get(p.code) && orig.get(p.code).options && orig.get(p.code).options.length) ? p : structuredClone(orig.get(p.code)));
    return { plan, noClass: plan.filter((p) => !(p.options && p.options.length)).map((p) => p.code) };
  }
  async _finish(s, status, reason, snap = null, forceRelease = false, extra = null) {
    const o = this.store.getOrder(s.order.id);
    let evidenceFile = '', extBox = null;
    if (s.driver.isRunning()) { try { evidenceFile = path.basename(await s.driver.captureArtifact(this.store.evidencePath(o.id, o.attempt))); } catch (_) {} }
    if (status === 'needs_attention' && s.driver.isRunning()) { try { const st = await s.driver.callExtension('status', {}); extBox = { blackbox: st && st.blackbox, runLog: st && st.run && (st.run.log || []).slice(-60), phase: st && st.run && st.run.phase, survey: st && st.survey && { lastError: st.survey.lastError, log: (st.survey.log || []).slice(-20) } }; } catch (_) {} }
    const hold = status === 'needs_attention' && !forceRelease && this.store.getConfig().holdSlotOnError;
    const patch = { status, slotId: hold ? s.driver.slotId : null, finishedAt: Date.now(), errorReason: reason || '', evidenceFile,
      logs: [...o.logs, ...(snap && snap.logs ? snap.logs.slice(-15) : []), `Slot ${s.driver.slotId}: ${status === 'done' ? 'xong' : status === 'cancelled' ? 'đã huỷ' : 'cần xử lý – ' + (reason || '')}`] };
    if (o.kind === 'register') {
      const noClass = s.noClass || [];
      Object.assign(patch, { savedCourses: snap ? snap.chosen || [] : [], missingCourses: [...(snap ? snap.missing || [] : []).filter((c) => !noClass.includes(c)), ...noClass.map((c) => `${c} (${NO_CLASS})`)] });
    } else Object.assign(patch, { surveyResult: snap ? snap.results || [] : [] });
    if (extra) Object.assign(patch, extra);
    // Đơn đăng ký lỗi đăng nhập: mật khẩu sai → xoá luôn (RAM + két), khách nhập lại qua trang tra cứu
    if (o.kind === 'register' && snap && /đăng nhập/.test(snap.errorReason || '')) { this._dropSecret(o.id); patch.needPassword = true; }
    s.order = this._save(o, patch);
    if (status === 'needs_attention' && o.kind === 'register' && this.creds.has(o.id)) this.creds.shorten(o.id, this.store.getConfig().keepPasswordOnErrorMin * 60000);
    if (status === 'done') this.bb.info('order', `${o.id} xong (slot ${s.driver.slotId}, lần ${o.attempt})`, { saved: patch.savedCourses, survey: patch.surveyResult });
    else if (status === 'needs_attention') this.bb.error('order', `${o.id} cần xử lý: ${reason || ''}`, { slot: s.driver.slotId, kind: o.kind, attempt: o.attempt, missing: patch.missingCourses, ext: extBox });
    else this.bb.info('order', `${o.id} → ${status}`);
    if (hold) { s.held = true; s.lastLog = reason || status; } else await this._clear(s);
    this._change();
    return this.store.getOrder(o.id);
  }
  async _inspect(s, now) {
    if (!s.order || s.held) return;
    if (!s.driver.isRunning()) return this._finish(s, 'needs_attention', 'Cửa sổ Chrome đã đóng đột ngột.');
    if (s.order.status === 'awaiting_review') return;
    const cfg = this.store.getConfig();
    const limit = s.order.kind === 'survey' ? cfg.surveyTimeoutMs : cfg.orderTimeoutMs;
    const from = Math.max(s.started, s.armedUntil || 0);
    if (now - from >= limit) return this._finish(s, 'needs_attention', 'Hết thời gian chờ xử lý đơn.');
    let snap;
    try { snap = s.order.kind === 'survey' ? await s.driver.pollSurvey() : await s.driver.pollStatus(); }
    catch { return this._finish(s, 'needs_attention', 'Mất kết nối với Chrome slot.'); }
    return s.order.kind === 'survey' ? this._consumeSurvey(s, snap) : this._consume(s, snap);
  }
  async _consumeSurvey(s, snap) {
    s.lastLog = (snap.logs || []).at(-1) || s.lastLog;
    s.progress = { done: snap.results.length, total: s.order.surveyKinds.length };
    if (snap.phase === 'error') return this._finish(s, 'needs_attention', snap.errorReason || 'qato báo lỗi.', snap);
    if (snap.phase === 'done') {
      const lines = snap.results.map((r) => `${KIND_NAME[r.kind] || r.kind}: ${r.n ? (r.kind === 'course' ? r.n + ' phiếu' : 'đã nộp') : r.note || 'không có phiếu'}`);
      return this._finish(s, 'done', '', { ...snap, logs: lines });
    }
    this._change();
  }
  async _consume(s, snap) {
    s.progress = { ...snap.progress };
    s.lastLog = snap.logs.at(-1) || s.lastLog;
    if (snap.phase === 'armed') { this._change(); return; }
    if (snap.phase === 'error') {
      // Đơn giỏ: hết số lần thử "ngoài thời gian đăng ký" → khách chọn lại ngày (két giữ nguyên, slot giải phóng ngay cho đơn khác)
      if (s.order.cart && s.order.cart.length && this._outOfTime(snap)) return this._finish(s, 'needs_attention', WRONG_DATE_REASON, snap, true, { wrongDate: true });
      return this._finish(s, 'needs_attention', snap.errorReason || 'Lỗi khi chạy trên Chrome.', snap);
    }
    if (snap.phase === 'review') {
      if (s.order.saveMode === 'review') {
        if (s.order.status !== 'awaiting_review') s.order = this._save(s.order, { status: 'awaiting_review', logs: [...s.order.logs, 'Chờ bạn duyệt & Lưu trên bảng điều khiển.'] });
        this._change(); return;
      }
      if (snap.problems.length || snap.lockedGroupMismatches.length) return this._finish(s, 'needs_attention', snap.problems.concat(snap.lockedGroupMismatches.map((c) => c + ' đã lưu sẵn ở nhóm khác')).join('; '), snap);
      const ok = await s.driver.approveReview();
      if (!ok || !ok.ok) return this._finish(s, 'needs_attention', 'Không bấm được Lưu.', snap);
      return;
    }
    if (snap.phase === 'done') {
      const complete = !snap.missing.length && !snap.lockedGroupMismatches.length && snap.chosen.length >= s.order.parsedPlan.length;
      const other = snap.missing.length || snap.lockedGroupMismatches.length || snap.chosen.length < s.order.parsedPlan.length - s.noClass.length;
      const reason = complete ? '' : [s.noClass.length ? `Chưa đăng ký được ${s.noClass.join(', ')} (${NO_CLASS}).` : '', other ? 'Thiếu môn hoặc có môn đã lưu sẵn ở nhóm khác.' : ''].filter(Boolean).join(' ');
      return this._finish(s, complete ? 'done' : 'needs_attention', reason, snap);
    }
    this._change();
  }
  _outOfTime(snap) { return snap.outOfTimeExceeded === true || /ngoài thời gian đăng ký/i.test(snap.errorReason || ''); }
  async _tick() {
    const now = Date.now(), cfg = this.store.getConfig();
    if (now - this.lastHouse >= 15000) { this.lastHouse = now; await this._housekeeping(now, cfg); }
    if (now - this.lastPoll >= this.pollIntervalMs) { this.lastPoll = now; for (const s of this.slots) { await this._inspect(s, now); await this._inspectSide(s, now); } }
    if (this.paused || now - this.lastTick < this.tickIntervalMs) return;
    this.lastTick = now;
    const busy = new Set(this.slots.filter((s) => s.order).map((s) => s.order.studentCode));
    // Đơn có giờ mở cổng được giao cho slot sớm preArmMs để slot tự hẹn giờ theo đồng hồ máy chủ Edusoft
    const queue = this.store.listOrders('queued')
      .filter((o) => o.payStatus !== 'refunded' && (o.scheduledAt === null || o.scheduledAt - cfg.preArmMs <= now))
      .sort((a, b) => (a.scheduledAt ?? Infinity) - (b.scheduledAt ?? Infinity) || a.createdAt - b.createdAt);
    while (queue.length && Date.now() >= this.nextStart) {
      let slot = null;
      for (let i = 0; i < this.slots.length; i++) { const c = this.slots[(this.cursor + i) % this.slots.length]; if (c.driver.isRunning() && !c.reserved && !c.order && !c.side) { slot = c; break; } }
      const idx = queue.findIndex((o) => !busy.has(o.studentCode));
      if (!slot || idx < 0) break;
      const [order] = queue.splice(idx, 1);
      const isCart = order.kind === 'register' && Array.isArray(order.cart) && order.cart.length > 0;
      let plan = order.parsedPlan, noClass = [];
      if (isCart) {
        ({ plan, noClass } = this._rebuildPlan(order));
        if (!plan.some((p) => p.options && p.options.length)) {     // không môn nào có lớp → không giao kế hoạch rỗng
          this._save(order, { status: 'needs_attention', parsedPlan: plan, missingCourses: noClass.map((c) => `${c} (${NO_CLASS})`), finishedAt: Date.now(),
            errorReason: `Chưa có danh sách lớp cho môn nào trong giỏ (${noClass.join(', ')}) nên chưa đăng ký được – chủ dự án cần lấy danh sách lớp rồi bấm Chạy lại.`,
            logs: [...order.logs, `Không giao cho slot: ${NO_CLASS} cho mọi môn trong giỏ.`] });
          this.bb.error('order', `${order.id} cần xử lý: ${NO_CLASS} cho mọi môn trong giỏ`, { missing: noClass });
          this._change(); continue;
        }
      }
      const cred = order.kind === 'register' ? this._secret(order.id, true) : null;
      if (order.kind === 'register' && !cred) {     // không bao giờ chạy với mật khẩu rỗng
        const locked = isCart && !!(this.ket && this.ket.keyError);
        this._save(order, { status: 'needs_attention', needPassword: true, finishedAt: Date.now(),
          errorReason: locked ? 'Chưa có mật khẩu: két mật khẩu không mở được khoá (khác tài khoản Windows hoặc tệp khoá hỏng) – cần nhập lại mật khẩu.' : 'Chưa có mật khẩu (app khởi động lại hoặc mật khẩu đã hết hạn 12 giờ) – cần nhập lại.',
          logs: [...order.logs, 'Không giao cho slot: chưa có mật khẩu – cần nhập lại.'] });
        this.bb.error('order', `${order.id} cần nhập lại mật khẩu trước khi chạy`, { ketError: locked ? this.ket.keyError : '' });
        this._change(); continue;
      }
      const sendPlan = isCart ? plan.filter((p) => p.options && p.options.length) : order.parsedPlan;
      await slot.driver.resetSlot();
      slot.order = this._save(order, { status: 'running', slotId: slot.driver.slotId, ...(isCart ? { parsedPlan: plan, missingCourses: noClass.map((c) => `${c} (${NO_CLASS})`) } : {}),
        logs: [...order.logs, dispatchLine(slot.driver.slotId, order.attempt)] });
      slot.noClass = noClass;
      slot.started = Date.now(); slot.armedUntil = order.scheduledAt || 0;
      slot.progress = { done: 0, total: order.kind === 'survey' ? order.surveyKinds.length : sendPlan.length };
      slot.lastLog = order.kind === 'survey' ? 'Đang mở qato…' : 'Đang nạp danh sách môn…';
      busy.add(order.studentCode); this.cursor = slot.driver.slotId % this.slots.length;
      let res;
      if (order.kind === 'survey') {
        res = await slot.driver.dispatchSurvey({ orderId: order.id, sid: order.studentCode, kinds: order.surveyKinds, year: order.surveyYear, sem: order.surveySem, par: 2 });
      } else {
        res = await slot.driver.dispatchJob({ orderId: order.id, studentCode: order.studentCode, parsedPlan: sendPlan, requireClass: order.requireClass,
          autoReplan: order.autoReplan, saveMode: order.saveMode, scheduledAt: order.scheduledAt && order.scheduledAt > Date.now() ? order.scheduledAt : null, cred,
          outOfTimeRetries: isCart ? CART_OUT_OF_TIME_RETRIES : 3 });
      }
      this.nextStart = Date.now() + cfg.staggerMs;
      this.bb.info('order', `${order.id} → slot ${slot.driver.slotId} (${order.kind}, lần ${order.attempt})${res.armed ? ' – đã hẹn giờ mở cổng' : ''}${noClass.length ? ` – ${noClass.length} môn ${NO_CLASS}` : ''}`);
      if (!res.ok) await this._finish(slot, 'needs_attention', res.error || 'Không nạp được đơn vào slot.');
      else this._change();
    }
    this._planPrechecks(Date.now(), cfg);
    if (Date.now() >= this.nextStart) await this._startSide(cfg);
  }
  // 20:00 (cùng nhịp kiểm tra mật khẩu) hôm trước ngày đăng ký: đơn đã trả tiền còn môn chưa có danh sách lớp → cảnh báo hộp đen (mỗi ngày 1 lần)
  _warnNoClass(now) {
    const c = vnClock(now);
    if (c.min < PRECHECK_START_MIN || c.min >= PRECHECK_STOP_MIN || this.noClassWarned === c.tomorrow) return;
    this.noClassWarned = c.tomorrow;
    const have = this.store.classCodes(), miss = new Set(), ids = [];
    for (const o of this.store.listOrders({ regDate: c.tomorrow })) {
      if (o.kind !== 'register' || !['paid', 'free'].includes(o.payStatus) || TERMINAL.has(o.status) || !Array.isArray(o.cart)) continue;
      const m = o.cart.map((i) => i.code).filter((code) => !have.has(code));
      if (m.length) { ids.push(o.id); m.forEach((x) => miss.add(x)); }
    }
    if (miss.size) this.bb.warn('catalog', `Ngày mai ${c.tomorrow}: ${miss.size} môn của ${ids.length} đơn đã trả tiền CHƯA có danh sách lớp (${[...miss].sort().join(', ')}) – lấy danh sách lớp trước 08:00, nếu không máy không đăng ký được các môn này và phải hoàn tiền.`, { orders: ids });
  }
  // ---- kiểm tra mật khẩu 20:00 hôm trước (việc phụ, chỉ trong RAM; dấu vết trên đơn: precheck/precheckAt/precheckTries)
  _precheckInWindow(o, now, cfg) {
    if (cfg.precheckEnabled === false || o.kind !== 'register' || !Array.isArray(o.cart) || !o.cart.length) return false;
    if (o.status !== 'queued' || !['paid', 'free'].includes(o.payStatus)) return false;
    const c = vnClock(now);
    return o.regDate === c.tomorrow && c.min >= PRECHECK_START_MIN && c.min < PRECHECK_STOP_MIN;
  }
  _precheckDue(o, now, cfg) {
    if (!this._precheckInWindow(o, now, cfg)) return false;
    const tries = o.precheckTries || 0;
    if (tries === 0) return true;
    return tries === 1 && o.precheck === 'error' && now - (o.precheckAt || 0) >= PRECHECK_RETRY_MS;   // sai mật khẩu / đã xong: không bao giờ thử lại
  }
  _planPrechecks(now, cfg) {
    if (cfg.precheckEnabled === false) return;
    const have = new Set([...this.side.values()].filter((j) => j.type === 'precheck' && ['queued', 'running'].includes(j.state)).map((j) => j.orderId));
    for (const o of this.store.listOrders('queued')) {
      if (have.has(o.id) || !this._precheckDue(o, now, cfg)) continue;
      const id = `CHK-${o.id}-${(o.precheckTries || 0) + 1}`;
      this.side.set(id, { id, type: 'precheck', orderId: o.id, tries: o.precheckTries || 0, state: 'queued', studentCode: o.studentCode, createdAt: now, startedAt: 0, finishedAt: 0, slotId: null, error: '' });
    }
  }
  // ---- việc phụ: đọc CTĐT, lấy danh sách lớp (chỉ sau khi đã giao hết đơn tới giờ)
  _sideBlocked(now, cfg) {
    const lim = now + cfg.preArmMs + SIDE_GUARD_MS;
    return this.store.listOrders('queued').some((o) => o.scheduledAt !== null && o.scheduledAt <= lim);
  }
  async _startSide(cfg) {
    const queued = [...this.side.values()].filter((j) => j.state === 'queued');
    if (!queued.length || this._sideBlocked(Date.now(), cfg)) return;
    for (const j of queued) {
      if (Date.now() < this.nextStart) break;
      let s;
      if (j.type === 'precheck') {
        const o = this.store.getOrder(j.orderId), now = Date.now();
        if (!o || (o.precheckTries || 0) !== j.tries || !this._precheckInWindow(o, now, cfg)) { j.state = 'dropped'; j.finishedAt = now; continue; }   // đã kiểm tra / đổi trạng thái / hết giờ (23:30) / tắt tính năng
        if (now - this.lastPrecheck < PRECHECK_GAP_MS) continue;
        if (this.slots.some((c) => c.order && c.order.studentCode === o.studentCode)) continue;
        s = this.slots.find((c) => c.driver.isRunning() && !c.reserved && !c.order && !c.side);
        if (!s) break;
      } else if (j.type === 'collect') {
        s = this.slots[j.slotId - 1];
        if (!s.reserved) { this._endJob(j, 'error', `Slot ${j.slotId} không còn được giữ cho chủ dự án – giữ slot, đăng nhập Edusoft rồi chạy lại.`); continue; }
        if (!s.driver.isRunning()) { this._endJob(j, 'error', `Slot ${j.slotId} đã tắt – mở slot, đăng nhập Edusoft tài khoản của bạn rồi chạy lại.`); continue; }
        if (s.order || s.side) continue;            // chờ slot chủ dự án chọn rảnh
      } else {
        if (this.slots.some((c) => c.order && c.order.studentCode === j.studentCode)) continue;   // MSSV đang đăng ký trên slot khác → chờ xong
        s = this.slots.find((c) => c.driver.isRunning() && !c.reserved && !c.order && !c.side);
        if (!s) break;
      }
      await this._runSide(s, j);
      this.nextStart = Date.now() + cfg.staggerMs;
    }
  }
  async _runSide(s, j) {
    if (j.type === 'precheck') {
      const o = this.store.getOrder(j.orderId), cred = this._secret(j.orderId, false);
      if (!cred) return this._endJob(j, 'nopass');
      s.side = j; j.state = 'running'; j.slotId = s.driver.slotId; j.startedAt = this.lastPrecheck = Date.now(); s.lastLog = 'Đang kiểm tra mật khẩu cho khách…';
      this.store.updateOrder(o.id, { precheckAt: j.startedAt, precheckTries: (o.precheckTries || 0) + 1, precheck: 'working' });   // ghi trước: app khởi động lại cũng không kiểm tra lại
      let res = null;
      try { res = await s.driver.checkLogin(cred); } catch (_) { res = null; }      // checkLogin tự dọn slot trước khi đăng nhập
      this.bb.info('precheck', `${o.id} → slot ${s.driver.slotId}`);
      if (!res || !res.ok) return this._endSide(s, 'error', 'Chưa mở được Edusoft để kiểm tra mật khẩu.');
    } else if (j.type === 'ctdt') {
      const cred = this._secret(j.id, false);
      if (!cred) return this._endJob(j, 'error', 'Mật khẩu đọc CTĐT đã bị xoá – vui lòng nhập lại.');
      try { await s.driver.resetSlot(); }         // dọn phiên cũ trước khi đăng nhập tài khoản khách
      catch (_) { return this._endJob(j, 'error', 'Máy chủ chưa mở được Edusoft để đọc CTĐT – vui lòng thử lại sau ít phút.'); }
      s.side = j; j.state = 'running'; j.slotId = s.driver.slotId; j.startedAt = Date.now(); s.lastLog = 'Đang đọc CTĐT cho khách…';
      let res = null;
      try { res = await s.driver.readCtdt(cred); } catch (_) { res = null; }
      this.bb.info('ctdt', `${j.id} → slot ${s.driver.slotId}`);
      if (!res || !res.ok) return this._endSide(s, 'error', 'Máy chủ chưa mở được Edusoft để đọc CTĐT – vui lòng thử lại sau ít phút.');
    } else {
      // Slot chủ dự án tự đăng nhập: không dọn slot, không truyền mật khẩu
      s.side = j; j.state = 'running'; j.startedAt = Date.now(); s.lastLog = `Đang lấy danh sách lớp ${j.codes.length} môn…`;
      let res = null;
      try { res = await s.driver.collect(j.codes, COLLECT_GAP_MS); } catch (_) { res = null; }
      this.bb.info('catalog', `${j.id} → slot ${s.driver.slotId} (${j.codes.length} môn)`);
      if (!res || !res.ok) return this._endSide(s, 'error', (res && res.error) || 'Không bắt đầu lấy danh sách lớp được trên slot.');
    }
    this._change();
  }
  async _inspectSide(s, now) {
    const j = s.side; if (!j) return;
    if (!s.driver.isRunning()) return this._endSide(s, 'error', j.type === 'ctdt' ? 'Máy chủ gặp sự cố khi đọc CTĐT – vui lòng thử lại sau.' : 'Cửa sổ Chrome đã đóng đột ngột.');
    if (j.type === 'precheck') {
      if (now - j.startedAt >= PRECHECK_TIMEOUT_MS) return this._endSide(s, 'error', 'Edusoft không trả lời sau 90 giây.');
      let r;
      try { r = await s.driver.pollLogin(); } catch (_) { return this._endSide(s, 'error', 'Mất kết nối với Chrome slot.'); }
      if (r && r.phase === 'ok') return this._endSide(s, 'done');
      if (r && r.phase === 'failed') return this._endSide(s, 'wrong');     // sai mật khẩu: không thử lại (tránh khoá tài khoản)
      if (r && r.phase === 'error') return this._endSide(s, 'error', r.error || 'Không kiểm tra được mật khẩu.');
      return;
    }
    if (j.type === 'ctdt') {
      if (now - j.startedAt >= CTDT_TIMEOUT_MS) return this._endSide(s, 'error', CTDT_TIMEOUT_MSG);
      let r;
      try { r = await s.driver.pollCtdt(); } catch (_) { return this._endSide(s, 'error', 'Máy chủ gặp sự cố khi đọc CTĐT – vui lòng thử lại sau.'); }
      if (r && r.phase === 'done') {
        if (!Array.isArray(r.rows) || !r.rows.length) return this._endSide(s, 'error', 'Không đọc được môn nào từ CTĐT – vui lòng thử lại hoặc gửi ảnh chụp CTĐT.');
        j.rows = r.rows; j.sem = r.sem || '';
        return this._endSide(s, 'done');
      }
      if (r && r.phase === 'error') return this._endSide(s, 'error', r.error || 'Không đọc được CTĐT.');   // sai mật khẩu: dừng ngay, không thử lại
      return;
    }
    // Đồng hồ hết giờ tạm dừng trong lúc chủ dự án còn đang đăng nhập Edusoft (waitingLogin)
    if (j.waitingLogin && j.lastInspect) j.pausedMs = (j.pausedMs || 0) + (now - j.lastInspect);
    j.lastInspect = now;
    if (now - j.startedAt - (j.pausedMs || 0) >= COLLECT_BASE_MS + j.codes.length * COLLECT_PER_CODE_MS) return this._endSide(s, 'error', 'Lấy danh sách lớp quá lâu – đã dừng, kiểm tra slot rồi chạy lại.');
    let r;
    try { r = await s.driver.pollCollect(); } catch (_) { return this._endSide(s, 'error', 'Mất kết nối với Chrome slot.'); }
    if (!r) return;
    const wl = r.phase === 'working' && r.waitingLogin === true;
    if (wl !== !!j.waitingLogin) { j.waitingLogin = wl; s.lastLog = wl ? `Chờ chủ dự án đăng nhập Edusoft trên slot ${s.driver.slotId}` : `Đang lấy danh sách lớp ${j.codes.length} môn…`; this._change(); }
    j.done = Number(r.done) || 0; j.total = Number(r.total) || j.total;
    s.progress = { done: j.done, total: j.total };
    if (r.phase === 'done') {
      try { this._mergeCatalog(j, r.pool); } catch (e) { return this._endSide(s, 'error', 'Không lưu được danh sách lớp: ' + e.message); }
      return this._endSide(s, 'done');
    }
    if (r.phase === 'error') return this._endSide(s, 'error', r.error || 'Lỗi khi lấy danh sách lớp.');
    this._change();
  }
  // Gộp vào danh sách lớp hiện có: dữ liệu mới thắng theo mã môn; môn không lấy được lớp không ghi đè dữ liệu cũ.
  _mergeCatalog(j, pool) {
    const got = {};
    for (const [c, list] of Object.entries(pool && typeof pool === 'object' ? pool : {})) if (Array.isArray(list) && list.length) got[c] = list;
    j.missing = j.codes.filter((c) => !got[c]);
    if (!Object.keys(got).length) return;
    const cat = this.store.getCatalog();
    this.store.setCatalog((cat && cat.label) || 'Lấy tự động từ Edusoft', Object.assign({}, cat && cat.pool, got));
  }
  async _endSide(s, state, error = '') {
    const j = s.side; if (!j) return;
    if (j.type === 'ctdt' || j.type === 'precheck') { try { if (s.driver.isRunning()) await s.driver.resetSlot(); } catch (_) {} }   // đăng xuất, xoá phiên của khách
    s.side = null; s.progress = { done: 0, total: 0 };
    s.lastLog = j.type === 'precheck' ? (state === 'wrong' ? 'Kiểm tra mật khẩu: sai.' : state === 'done' ? 'Kiểm tra mật khẩu: đúng.' : 'Kiểm tra mật khẩu lỗi.') : j.type === 'ctdt' ? (state === 'done' ? 'Đọc CTĐT xong.' : 'Đọc CTĐT lỗi.') : (state === 'done' ? 'Lấy danh sách lớp xong.' : 'Lấy danh sách lớp lỗi.');
    this._endJob(j, state, error);
  }
  _endPrecheck(j, state, error) {
    const o = this.store.getOrder(j.orderId);
    if (!o) return;
    const mark = { done: 'ok', wrong: 'wrong', error: 'error', nopass: 'nopass' }[state];
    const patch = { precheck: mark };
    if (state === 'done') patch.logs = [...o.logs, 'Kiểm tra mật khẩu tối hôm trước: đăng nhập Edusoft được.'];
    if (state === 'error') patch.logs = [...o.logs, `Kiểm tra mật khẩu tối hôm trước chưa làm được (${error}).`];
    if ((state === 'wrong' || state === 'nopass') && o.status === 'queued') {
      Object.assign(patch, { status: 'needs_attention', needPassword: true, errorReason: state === 'wrong' ? PRECHECK_WRONG_REASON : PRECHECK_NOPASS_REASON, finishedAt: Date.now(), slotId: null,
        logs: [...o.logs, state === 'wrong' ? 'Kiểm tra mật khẩu tối hôm trước: Edusoft báo sai mật khẩu – đã xoá mật khẩu đã lưu, chờ khách nhập lại.' : 'Kiểm tra mật khẩu tối hôm trước: chưa có mật khẩu – chờ khách nhập lại.'] });
      if (state === 'wrong') this._dropSecret(o.id);      // mật khẩu đã lưu là sai → xoá cả RAM lẫn két
    }
    this._save(o, patch);
    this.bb[state === 'done' ? 'info' : 'warn']('precheck', `${o.id}: ${state === 'done' ? 'mật khẩu đúng' : state === 'wrong' ? 'SAI mật khẩu – đơn chuyển cần xử lý, chờ khách nhập lại' : state === 'nopass' ? 'không có mật khẩu – chờ khách nhập lại' : 'lỗi – ' + error}`);
  }
  _endJob(j, state, error = '') {
    if (j.type === 'precheck') { j.state = state; j.finishedAt = Date.now(); if (error) j.error = error; this._endPrecheck(j, state, error); this._change(); return; }
    j.state = state; j.finishedAt = Date.now(); if (error) j.error = error;
    if (j.type === 'ctdt' && state === 'error') this._dropSecret(j.id);    // lỗi (kể cả sai mật khẩu) → xoá mật khẩu ngay
    this.bb[state === 'done' ? 'info' : 'warn'](j.type === 'ctdt' ? 'ctdt' : 'catalog', `${j.id}: ${state === 'done' ? 'xong' : 'lỗi – ' + error}`);
    this._change();
  }
  async _housekeeping(now, cfg) {
    this._warnNoClass(now);
    // Đơn chờ thanh toán quá hạn → huỷ, xoá mật khẩu (đơn giỏ hàng dùng hạn riêng cartPayExpireMin)
    for (const o of this.store.listOrders('awaiting_payment')) {
      if (o.paidAmount > 0) continue;   // đã nhận một phần tiền – để chủ máy xử lý, không tự huỷ
      const lim = o.cart && o.cart.length ? cfg.cartPayExpireMin * 60000 + CART_PAY_GRACE_MS : cfg.payExpireMin * 60000;
      if (now - o.createdAt >= lim) { this._save(o, { status: 'cancelled', payExpired: true, finishedAt: now, errorReason: PAY_EXPIRED_REASON, logs: [...o.logs, 'Quá hạn thanh toán – tự huỷ, đã xoá mật khẩu.'] }); this.bb.info('pay', `${o.id} quá hạn thanh toán – tự huỷ`); this._change(); }
    }
    // Két: quá hạn tệp, quá ketUntil của đơn (08:00 ngày chọn gần nhất + 3 ngày), hoặc đơn đã kết thúc → xoá (cả bản RAM)
    if (this.ket) {
      try {
        for (const id of this.ket.sweep(now)) this.creds.wipe(id);
        for (const { orderId } of this.ket.list()) {
          const o = orderId.startsWith('ORD-') ? this.store.getOrder(orderId) : null;
          if (o && ((o.ketUntil > 0 && o.ketUntil <= now) || TERMINAL.has(o.status))) this._dropSecret(orderId);
        }
      } catch (e) { this.bb.error('ket', 'Dọn két lỗi: ' + e.message); }
    }
    // Việc phụ: chờ quá lâu → báo bận; kết quả cũ hơn 30 phút → bỏ khỏi RAM (giữ việc lấy lớp gần nhất để xem)
    for (const [id, j] of this.side) {
      if (j.state === 'queued' && j.type === 'ctdt' && now - j.createdAt >= CTDT_QUEUE_MAX_MS) this._endJob(j, 'error', 'Máy đang bận chạy đăng ký cho khách khác – vui lòng thử lại sau ít phút hoặc gửi ảnh chụp CTĐT.');
      else if (j.finishedAt && now - j.finishedAt >= CTDT_KEEP_MS && id !== this.lastCollectId) this.side.delete(id);
    }
    // Slot Chrome bị đóng/đứng bất ngờ → tự mở lại (tối đa 3 lần / 10 phút)
    if (!cfg.autoRestartSlots) return;
    for (const s of this.slots) {
      if (!s.wanted || s.driver.isRunning() || s.order || s.side) continue;
      s.restarts = s.restarts.filter((t) => now - t < 600000);
      if (s.restarts.length >= 3) { if (s.wanted) { s.wanted = false; this.bb.error('slot', `Slot ${s.driver.slotId} sập 3 lần trong 10 phút – ngừng tự mở lại, cần kiểm tra Chrome.`); this._change(); } continue; }
      if (now < s.restartAt) continue;
      s.restarts.push(now); s.restartAt = now + 20000;
      this.bb.warn('slot', `Slot ${s.driver.slotId} không chạy – tự mở lại (lần ${s.restarts.length}).`);
      try { await s.driver.start(); this._change(); } catch (e) { this.bb.error('slot', `Mở lại slot ${s.driver.slotId} thất bại: ${e.message}`); }
    }
  }
  // ---- thanh toán
  markPaid(id, { amount, method = '', note = '' } = {}) {
    return this._live(async () => {
      const o = this.store.getOrder(id); if (!o) throw new Error('Không tìm thấy đơn.');
      if (['paid', 'free'].includes(o.payStatus)) throw new Error('Đơn đã ghi nhận thanh toán.');
      const had = o.payStatus === 'unpaid' ? (o.paidAmount || 0) : 0;      // tiền đã về một phần qua webhook
      const amt = amount == null || amount === '' ? Math.max(0, o.price - had) : Number(amount);
      const patch = { payStatus: 'paid', paidAmount: had + amt, payMethod: method || 'Chuyển khoản', payNote: note, paidAt: Date.now(), logs: [...o.logs, `Đã nhận ${amt.toLocaleString('vi-VN')}đ (${method || 'chuyển khoản'}).`] };
      if (o.status === 'awaiting_payment') patch.status = 'queued';
      const next = this._save(o, patch);
      if (amt > 0) this.store.addLedger({ type: 'in', amount: amt, category: o.kind === 'survey' ? 'Khảo sát hộ' : 'Đăng ký học phần', note: `${o.id}${note ? ' · ' + note : ''}`, method: method || 'Chuyển khoản', ref: o.id });
      this.bb.info('pay', `${o.id} đã thu ${amt}đ`); this._change(); return next;
    });
  }
  // ---- tiền về tự động (webhook ngân hàng). Mỗi mã giao dịch xử lý đúng 1 lần.
  receiveBankPayment(tx) {
    return this._live(async () => {
      if (this.store.hasBankTx(tx.txId)) return { status: 'duplicate' };
      const o = tx.orderId ? this.store.getOrder(tx.orderId) : null;
      this.store.addLedger({ type: 'in', amount: tx.amount, category: o ? (o.kind === 'survey' ? 'Khảo sát hộ' : 'Đăng ký học phần') : 'Tiền về chưa khớp đơn',
        note: `${o ? o.id : 'chưa khớp'} · ${tx.provider}: ${String(tx.content).slice(0, 80)}`, method: 'Chuyển khoản (tự động)', ref: o ? o.id : tx.txId.slice(0, 30) });
      if (!o) {
        const note = tx.orderId ? `Không có đơn ${tx.orderId}` : 'Nội dung CK không có mã đơn IUH';
        this.store.addBankTx({ ...tx, orderId: null, status: 'unmatched', note });
        this.bb.warn('pay', `Tiền về ${tx.amount}đ chưa khớp đơn – ${note}`); this._change(); return { status: 'unmatched' };
      }
      const r = this._applyPayment(o, tx.amount, tx.provider);
      this.store.addBankTx({ ...tx, orderId: o.id, status: r.status, note: r.note });
      return r;
    });
  }
  // Gán tay một giao dịch "chưa khớp" vào đơn (tiền đã nằm trong sổ, không ghi sổ lần nữa)
  assignBankTx(txId, orderId) {
    return this._live(async () => {
      const t = this.store.listBankTx().find((x) => x.txId === txId); if (!t) throw new Error('Không tìm thấy giao dịch.');
      if (t.status !== 'unmatched') throw new Error('Giao dịch này đã gán đơn.');
      const o = this.store.getOrder(String(orderId || '').trim().toUpperCase()); if (!o) throw new Error('Không tìm thấy đơn.');
      const r = this._applyPayment(o, t.amount, t.provider + ' (gán tay)');
      this.store.updateBankTx(txId, { orderId: o.id, status: r.status, note: r.note });
      return r;
    });
  }
  // Đơn giỏ bị huỷ vì hết hạn thanh toán mà tiền về sau đó: '' = được mở lại, còn lại = lý do không mở lại được (gọi trong lượt tuần tự)
  _lateBlock(o, got, now) {
    if (!(o.kind === 'register' && o.cart && o.cart.length && (o.payExpired || o.errorReason === PAY_EXPIRED_REASON))) return 'đơn đã huỷ';
    if (got < o.price) return `mới nhận ${vnd(got)}/${vnd(o.price)}`;
    if (!o.regDate || !parseRegDate(o.regDate, now).ok) return 'ngày đăng ký đã qua';
    if (this.store.slotsUsed(o.regDate, o.id) >= this.store.getConfig().dailyCap) return 'ngày đăng ký đã hết suất';
    if (this.store.listOrders({ studentCode: o.studentCode, kind: 'register' }).some((x) => x.id !== o.id && !TERMINAL.has(x.status))) return 'MSSV đã có đơn khác chưa xong';
    return '';
  }
  _applyPayment(o, amount, provider) {
    let status, note, patch;
    if (['paid', 'free', 'refunded'].includes(o.payStatus)) {
      status = 'over'; note = `Đơn đã thanh toán/miễn phí từ trước – cần hoàn ${vnd(amount)}`;
      patch = { logs: [...o.logs, `Nhận thêm ${vnd(amount)} qua ${provider} – đơn đã thanh toán, cần hoàn.`] };
    } else if (o.status === 'cancelled') {
      const got = (o.paidAmount || 0) + amount, now = Date.now(), why = this._lateBlock(o, got, now);
      if (!why) {
        // Tiền về sau hạn mà ngày còn hợp lệ, còn suất, MSSV không có đơn khác → mở lại đơn, chờ khách nhập lại mật khẩu (két đã xoá khi huỷ)
        status = got > o.price ? 'over' : 'matched';
        note = 'Tiền về sau khi hết hạn – đã mở lại đơn, chờ khách nhập lại mật khẩu' + (got > o.price ? ` – chuyển dư ${vnd(got - o.price)}, cần hoàn phần dư` : '');
        patch = { payStatus: 'paid', paidAmount: got, payMethod: 'Chuyển khoản (tự động)', paidAt: now, payNote: note.slice(0, 120), payExpired: false,
          status: 'needs_attention', needPassword: true, slotId: null, finishedAt: now, errorReason: LATE_PAID_REASON,
          logs: [...o.logs, `Nhận ${vnd(amount)} qua ${provider} sau khi đơn hết hạn – mở lại đơn (giữ chỗ ngày ${o.regDate}), chờ khách nhập lại mật khẩu.`] };
      } else {
        status = 'late'; note = `Đơn đã huỷ/hết hạn (${why}) – cần hoàn tiền ${vnd(amount)} cho khách`;
        patch = { paidAmount: got, payNote: ('Cần hoàn tiền: ' + why).slice(0, 120), logs: [...o.logs, `Nhận ${vnd(amount)} qua ${provider} sau khi đơn đã huỷ (${why}) – cần hoàn tiền.`] };
      }
    } else {
      const got = (o.paidAmount || 0) + amount;
      if (got >= o.price) {
        status = got > o.price ? 'over' : 'matched'; note = got > o.price ? `Chuyển dư ${vnd(got - o.price)} – cần hoàn phần dư` : '';
        patch = { payStatus: 'paid', paidAmount: got, payMethod: 'Chuyển khoản (tự động)', paidAt: Date.now(), payNote: note, logs: [...o.logs, `Đã nhận ${vnd(amount)} qua ${provider}${note ? ' – ' + note : ''}.`] };
        if (o.status === 'awaiting_payment') patch.status = 'queued';
      } else {
        status = 'partial'; note = `Đã nhận ${vnd(got)}/${vnd(o.price)} – còn thiếu ${vnd(o.price - got)}`;
        patch = { paidAmount: got, payNote: note, logs: [...o.logs, `Nhận ${vnd(amount)} qua ${provider} – ${note}.`] };
      }
    }
    const next = this._save(o, patch);
    this.bb[status === 'matched' ? 'info' : 'warn']('pay', `${o.id}: tiền về ${amount}đ (${provider}) → ${status}${note ? ' – ' + note : ''}`);
    this._change();
    return { status, note, order: next };
  }
  markFree(id) {
    return this._live(async () => {
      const o = this.store.getOrder(id); if (!o) throw new Error('Không tìm thấy đơn.');
      const patch = { payStatus: 'free', paidAmount: 0, logs: [...o.logs, 'Miễn phí.'] };
      if (o.status === 'awaiting_payment') patch.status = 'queued';
      const next = this._save(o, patch); this._change(); return next;
    });
  }
  // Hoàn tiền. Đơn chưa chạy xong (chờ trả / chờ chạy / cần xử lý) → HUỶ luôn: đơn đã hoàn tiền không bao giờ chạy lại được.
  refund(id, { amount, note = '', method = '' } = {}) {
    return this._live(async () => {
      const o = this.store.getOrder(id); if (!o) throw new Error('Không tìm thấy đơn.');
      if (!(o.payStatus === 'paid' || (o.payStatus === 'unpaid' && o.paidAmount > 0))) throw new Error('Đơn chưa thu tiền nên không hoàn được.');
      if (['running', 'awaiting_review'].includes(o.status)) throw new Error('Đơn đang chạy trên slot – chờ chạy xong (hoặc bấm Huỷ trước) rồi hoàn tiền.');
      const amt = amount == null || amount === '' ? o.paidAmount : Number(amount);
      if (!(amt > 0) || amt > o.paidAmount) throw new Error('Số tiền hoàn không hợp lệ.');
      const live = ['awaiting_payment', 'queued', 'needs_attention'].includes(o.status);
      const patch = { payStatus: 'refunded', payNote: note, logs: [...o.logs, `Hoàn ${vnd(amt)}.` + (live ? ' Đơn chưa chạy xong → huỷ đơn, xoá mật khẩu.' : '')] };
      if (live) Object.assign(patch, { status: 'cancelled', slotId: null, needPassword: false, finishedAt: Date.now() });
      const s = live && this.slots.find((x) => x.order && x.order.id === o.id);     // đơn cần xử lý đang giữ cửa sổ slot
      const next = this._save(o, patch);
      if (s) await this._clear(s);
      this._dropSecret(o.id);      // hoàn tiền → xoá mật khẩu (RAM + két)
      this.store.addLedger({ type: 'out', amount: amt, category: 'Hoàn tiền', note: `${o.id}${note ? ' · ' + note : ''}`, method: method || 'Chuyển khoản', ref: o.id });
      this.bb.info('pay', `${o.id} hoàn ${amt}đ`); this._change(); return next;
    });
  }
  approveSave(id) {
    return this._live(async () => {
      const s = this.slots.find((x) => x.order && x.order.id === id);
      if (!s || s.order.status !== 'awaiting_review') throw new Error('Đơn không ở trạng thái chờ duyệt.');
      const res = await s.driver.approveReview();
      if (!res || !res.ok) throw new Error((res && res.error) || 'Không bấm được Lưu.');
      s.order = this._save(s.order, { status: 'running', logs: [...s.order.logs, 'Đã duyệt – đang lưu trên Edusoft.'] });
      this._change(); return s.order;
    });
  }
  cancelOrder(id) {
    return this._live(async () => {
      const o = this.store.getOrder(id);
      if (!o) throw new Error('Không tìm thấy đơn.');
      if (!['awaiting_payment', 'queued', 'running', 'awaiting_review', 'needs_attention'].includes(o.status)) throw new Error('Không huỷ được ở trạng thái này.');
      return this._cancel(o, 'Đã huỷ đơn.');
    });
  }
  async _cancel(o, line) {
    const s = this.slots.find((x) => x.order && x.order.id === o.id);
    if (s) return this._finish(s, 'cancelled', '', null, true);
    const next = this._save(o, { status: 'cancelled', slotId: null, finishedAt: Date.now(), logs: [...o.logs, line] });
    this._change(); return next;
  }
  // Khách đổi ngày đăng ký (trang tra cứu). opts.check(order, parsed) chạy trong cùng lượt tuần tự – máy chủ kiểm suất ngày ở đây
  // (KHÔNG gọi hàm này từ bên trong _serialize: sẽ tự chờ chính mình).
  changeRegDate(orderId, regDate, { check = null } = {}) {
    return this._live(async () => {
      const o = this.store.getOrder(orderId); if (!o) throw new Error('Không tìm thấy đơn.');
      if (o.kind !== 'register' || !o.cart || !o.cart.length) throw new Error('Đơn này không đặt theo ngày đăng ký.');
      if (['running', 'awaiting_review'].includes(o.status)) throw new Error('Đơn đang chạy – không đổi ngày được.');
      if (!['awaiting_payment', 'queued', 'needs_attention'].includes(o.status)) throw new Error('Đơn đã kết thúc – không đổi ngày được.');
      const r = parseRegDate(regDate, Date.now());
      if (!r.ok) throw new Error(r.error);
      if (check) await check(o, r);
      const ketUntil = ketUntilFor(r.scheduledAt);
      const patch = { regDate, scheduledAt: r.scheduledAt, wrongDate: false, ketUntil, ...PRECHECK_RESET, logs: [...o.logs, `Đổi ngày đăng ký sang ${r.label}.`] };
      if (o.status === 'needs_attention' && o.wrongDate && ['paid', 'free'].includes(o.payStatus)) {
        if (this.hasPassword(o.id)) Object.assign(patch, { status: 'queued', slotId: null, attempt: o.attempt + 1, needPassword: false, savedCourses: [], missingCourses: [], errorReason: '', evidenceFile: '', finishedAt: null });
        else Object.assign(patch, { needPassword: true, errorReason: 'Đã đổi ngày nhưng mật khẩu đã bị xoá – cần nhập lại mật khẩu.' });
      }
      if (this.ket) { try { this.ket.extend(o.id, ketUntil); } catch (_) { this.bb.error('ket', `${o.id}: không kéo dài được hạn két.`); } }   // không rút ngắn; dọn định kỳ xoá theo ketUntil
      const s = this.slots.find((x) => x.order && x.order.id === o.id);
      const next = this._save(o, patch);
      if (s && next.status === 'queued') await this._clear(s);
      this.bb.info('order', `${o.id}: đổi ngày đăng ký → ${regDate}${next.status === 'queued' && o.status !== 'queued' ? ' (xếp lại hàng đợi)' : ''}`);
      this._change(); return next;
    });
  }
  // Chủ dự án: "Chạy lại các đơn Sai ngày hôm nay" – Edusoft mở cổng trễ hơn số lần thử của slot. Đơn giỏ đã trả tiền, ngày đăng ký = hôm nay (+07:00),
  // còn mật khẩu → về hàng đợi chạy ngay (giờ 08:00 đã qua). Đơn không còn mật khẩu thì để nguyên (khách nhập lại ở trang tra cứu).
  rerunWrongDateToday() {
    return this._live(async () => {
      const today = vnClock(Date.now()).day, queued = [], skipped = [];
      for (const o of this.store.listOrders('needs_attention')) {
        if (!o.wrongDate || o.regDate !== today || !(o.cart && o.cart.length) || !['paid', 'free'].includes(o.payStatus)) continue;
        if (!this.hasPassword(o.id)) { skipped.push(o.id); continue; }
        const s = this.slots.find((x) => x.order && x.order.id === o.id);
        this._save(o, { status: 'queued', slotId: null, attempt: o.attempt + 1, needPassword: false, wrongDate: false, savedCourses: [], missingCourses: [], errorReason: '', evidenceFile: '', finishedAt: null,
          logs: [...o.logs, 'Chủ dự án chạy lại các đơn Sai ngày hôm nay – đưa lại vào hàng đợi.'] });
        if (s) await this._clear(s);
        queued.push(o.id);
      }
      this.bb.info('order', `Chạy lại đơn Sai ngày hôm nay: ${queued.length} đơn vào hàng đợi${skipped.length ? `, ${skipped.length} đơn không còn mật khẩu (${skipped.join(', ')})` : ''}`);
      this._change(); return { queued, skipped };
    });
  }
  // Khách bấm "Xoá mật khẩu và huỷ đơn": huỷ đơn chưa chạy, xoá két + RAM.
  deletePassword(orderId) {
    return this._live(async () => {
      const o = this.store.getOrder(orderId); if (!o) throw new Error('Không tìm thấy đơn.');
      if (['running', 'awaiting_review'].includes(o.status)) throw new Error('Đơn đang chạy – chưa xoá mật khẩu được, vui lòng chờ đơn chạy xong.');
      if (!TERMINAL.has(o.status)) await this._cancel(o, 'Khách xoá mật khẩu và huỷ đơn.');
      this._dropSecret(o.id);
      this.bb.info('order', `${o.id}: đã xoá mật khẩu (RAM + két)`);
      this._change(); return this.store.getOrder(o.id);
    });
  }
  // ---- đọc CTĐT cho khách (việc phụ). Mật khẩu vào két 24 giờ (két không dùng được → chỉ RAM, mã hoá).
  requestCtdt({ studentCode, user, pass, ip } = {}) {   // ip: máy chủ tự giới hạn tốc độ, ở đây không lưu
    if (this.life !== 'live') throw new Error('App chưa sẵn sàng.');
    const sid = String(studentCode || '').trim().toUpperCase();
    if (!/^[A-Z]{4,8}\d{4,6}$/.test(sid)) throw new Error('MSSV chưa đúng dạng (vd ITITIU24001).');
    if (this.studentBusy(sid)) { const e = new Error(CTDT_BUSY_MSG); e.code = 'busy'; throw e; }
    if (typeof pass !== 'string' || !pass || pass.length > 128) throw new Error('Mật khẩu không hợp lệ.');
    const u = typeof user === 'string' && user.trim() ? user.trim() : sid.toLowerCase();
    if (u.length > 32) throw new Error('Tên đăng nhập không hợp lệ.');
    const id = 'CTDT-' + crypto.randomBytes(8).toString('hex'), now = Date.now();
    let where = 'ram';
    if (this._ketOk()) { try { this.ket.put(id, u, pass, now + CTDT_KET_MS); where = 'ket'; } catch (_) { where = 'ram'; } }
    if (where === 'ram') { try { this.creds.set(id, u, pass); } catch (_) { throw new Error('Mật khẩu không hợp lệ.'); } }
    this.side.set(id, { id, type: 'ctdt', state: 'queued', studentCode: sid, createdAt: now, startedAt: 0, finishedAt: 0, slotId: null, rows: null, sem: '', error: '' });
    this.bb.info('ctdt', `${id}: yêu cầu đọc CTĐT (mật khẩu ${where === 'ket' ? 'trong két' : 'chỉ trong RAM – két không dùng được'})`);
    this._change();
    return { jobId: id };
  }
  ctdtStatus(jobId) {
    const j = this.side.get(jobId);
    if (!j || j.type !== 'ctdt' || (j.finishedAt && Date.now() - j.finishedAt >= CTDT_KEEP_MS)) return null;
    const out = { state: j.state, ahead: 0, studentCode: j.studentCode };
    if (j.state === 'queued') for (const x of this.side.values()) { if (x === j) break; if (x.type === 'ctdt' && x.state === 'queued') out.ahead++; }
    if (j.state === 'done') { out.rows = structuredClone(j.rows); out.sem = j.sem; }
    if (j.state === 'error') out.error = j.error;
    return out;
  }
  // ---- lấy danh sách lớp kỳ này trên slot chủ dự án chọn (chủ dự án đã tự đăng nhập Edusoft trong slot đó)
  collectCatalog(codes, slotId) {
    if (this.life !== 'live') throw new Error('App chưa sẵn sàng.');
    const s = this._one(slotId);
    if (!s.reserved) throw new Error(`Slot ${slotId} chưa được giữ cho chủ dự án – bấm "Giữ slot cho chủ", đăng nhập Edusoft tài khoản của bạn trong slot đó rồi chạy lại.`);
    const list = [...new Set((Array.isArray(codes) ? codes : []).map((c) => String(c || '').trim().toUpperCase()).filter(Boolean))];
    if (!list.length) throw new Error('Chưa có mã môn nào để lấy lớp.');
    if (list.length > 300) throw new Error('Tối đa 300 mã môn mỗi lần.');
    const bad = list.find((c) => !IU_CODE_RE.test(c)); if (bad) throw new Error(`Mã môn "${bad}" chưa đúng dạng (vd IS103IU).`);
    if ([...this.side.values()].some((j) => j.type === 'collect' && ['queued', 'running'].includes(j.state))) throw new Error('Đang lấy danh sách lớp – chờ xong rồi chạy lại.');
    if (!s.driver.isRunning()) throw new Error(`Slot ${slotId} chưa mở – mở slot và đăng nhập Edusoft tài khoản của bạn trước.`);
    const id = 'LOP-' + crypto.randomBytes(6).toString('hex');
    this.side.set(id, { id, type: 'collect', state: 'queued', slotId, codes: list, done: 0, total: list.length, missing: [], createdAt: Date.now(), startedAt: 0, finishedAt: 0, error: '' });
    this.lastCollectId = id;
    this._change();
    return { jobId: id };
  }
  collectStatus() {
    const j = this.lastCollectId && this.side.get(this.lastCollectId);
    if (!j) return { state: 'idle', done: 0, total: 0, missing: [] };
    const waitingLogin = j.state === 'running' && !!j.waitingLogin;
    return { jobId: j.id, state: j.state, slotId: j.slotId, done: j.done, total: j.total, missing: [...j.missing], error: j.error, finishedAt: j.finishedAt || null,
      waitingLogin, note: waitingLogin ? `Chờ chủ dự án đăng nhập Edusoft trên slot ${j.slotId}` : '' };
  }
  resolveOrder(id, note = '') {
    return this._live(async () => {
      const o = this.store.getOrder(id);
      if (!o || o.status !== 'needs_attention') throw new Error('Đơn không ở mục cần xử lý.');
      const s = this.slots.find((x) => x.order && x.order.id === id);
      const next = this._save(o, { status: 'resolved', resolveNote: String(note || '').slice(0, 300), slotId: null, finishedAt: Date.now(), logs: [...o.logs, 'Đã đánh dấu xử lý xong.'] });
      if (s) await this._clear(s);
      this._change(); return next;
    });
  }
  // Chạy lại (bảng điều khiển hoặc khách nhập lại mật khẩu ở trang tra cứu)
  retryOrder(id, patch = {}, password = null) {
    return this._live(async () => {
      const o = this.store.getOrder(id);
      if (!o || o.status !== 'needs_attention') throw new Error('Đơn không ở mục cần xử lý.');
      if (o.payStatus === 'refunded') throw new Error('Đơn đã hoàn tiền – không chạy lại được.');
      if (password) {
        this.creds.set(id, o.studentCode.toLowerCase(), password);
        // Đơn giỏ còn hạn két: cất mật khẩu mới vào két để khởi động lại app vẫn chạy được
        if (o.cart && o.cart.length && this._ketOk() && o.ketUntil > Date.now()) {
          try { this.ket.put(id, o.studentCode.toLowerCase(), password, o.ketUntil); } catch (_) { this.bb.warn('ket', `${id}: không cất được mật khẩu mới vào két – chỉ giữ trong RAM.`); }
        }
      }
      if (o.kind === 'register' && !this.hasPassword(id)) throw new Error('Cần nhập mật khẩu Edusoft để chạy lại.');
      const s = this.slots.find((x) => x.order && x.order.id === id);
      const next = this._save(o, { ...patch, status: 'queued', slotId: null, attempt: o.attempt + 1, needPassword: false, wrongDate: false, savedCourses: [], missingCourses: [], surveyResult: [], ...PRECHECK_RESET,
        errorReason: '', resolveNote: '', evidenceFile: '', finishedAt: null, logs: [...o.logs, 'Đưa lại vào hàng đợi.'] });
      if (s) await this._clear(s);
      this._change(); return next;
    });
  }
}
module.exports = { ChromeOrchestrator, KIND_NAME, CTDT_TIMEOUT_MS, KET_GRACE_MS, CART_PAY_GRACE_MS, CTDT_BUSY_MSG, ketUntilFor };
