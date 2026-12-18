'use strict';
// Điều phối 5 slot Chrome: mỗi slot lấy lần lượt từng đơn trong hàng đợi → dọn sạch → nạp đơn → theo dõi → chụp bằng chứng
// → xoá mật khẩu khỏi RAM → dọn sạch (xoá cookie Edusoft/qato + toàn bộ dữ liệu tiện ích) → đơn kế tiếp.
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { CdpSlotDriver } = require('./cdp-slot');
const { TERMINAL } = require('./store');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KIND_NAME = { course: 'Đánh giá môn học', service: 'Chất lượng dịch vụ', firstyear: 'Sinh viên năm nhất' };

class ChromeOrchestrator extends EventEmitter {
  constructor({ store, creds, bb = null, slotFactory, slotCount = 5, headless = false, openEdusoftOnDispatch = true, pollIntervalMs = 1500, tickIntervalMs = 500 } = {}) {
    super();
    this.store = store; this.creds = creds;
    const noop = () => {}; this.bb = bb || { info: noop, warn: noop, error: noop, security: noop };
    this.lastHouse = 0;
    this.pollIntervalMs = pollIntervalMs; this.tickIntervalMs = tickIntervalMs;
    this.life = 'new'; this.paused = false; this.tail = Promise.resolve(); this.timer = null;
    this.lastTick = 0; this.lastPoll = 0; this.nextStart = 0; this.cursor = 0;
    const factory = slotFactory || ((id) => new CdpSlotDriver(id, { headless, openEdusoftOnDispatch }));
    this.slots = Array.from({ length: slotCount }, (_, i) => ({ driver: factory(i + 1), order: null, started: 0, held: false, armedUntil: 0, progress: { done: 0, total: 0 }, lastLog: '', wanted: false, restarts: [], restartAt: 0 }));
  }
  _serialize(fn) { const p = this.tail.then(fn); this.tail = p.catch(() => {}); return p; }
  _live(fn) { return this._serialize(async () => { if (this.life !== 'live') throw new Error('App chưa sẵn sàng.'); return fn(); }); }
  _change() { this.emit('update'); }
  isPaused() { return this.paused; }
  getSlots() {
    return this.slots.map((s) => ({
      slotId: s.driver.slotId, running: s.driver.isRunning(), orderId: s.order ? s.order.id : null, kind: s.order ? s.order.kind : null,
      studentCode: s.order ? s.order.studentCode : null, status: s.order ? s.order.status : (s.driver.isRunning() ? 'idle' : 'stopped'),
      held: s.held, progress: { ...s.progress }, lastLog: s.lastLog, wanted: s.wanted, restarts: s.restarts.length
    }));
  }
  init() {
    return this._serialize(async () => {
      if (this.life === 'live') return;
      for (const o of this.store.listOrders()) if (o.slotId !== null && !['queued'].includes(o.status)) this.store.updateOrder(o.id, { slotId: null });
      for (const o of this.store.consumeRecovered()) this.bb.warn('order', `${o.id}: app khởi động lại – mật khẩu trong RAM đã mất, cần nhập lại`);
      this.life = 'live'; this._arm();
    });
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
  focusSlot(id) { return this._live(() => this._one(id).driver.focus()); }
  setPaused(v) { return this._live(() => { this.paused = !!v; this._change(); return this.paused; }); }
  releaseSlot(id) {
    return this._live(async () => {
      const s = this._one(id);
      if (!s.order) { if (s.driver.isRunning()) await s.driver.resetSlot(); return; }
      if (s.held) await this._unhold(s);
      else await this._finish(s, 'needs_attention', 'Slot được giải phóng thủ công.', null, true);
      this._change();
    });
  }
  async _stopSlot(s) {
    if (s.order && !s.held) await this._finish(s, 'needs_attention', 'Slot Chrome đã tắt.', null, true);
    else if (s.held) await this._unhold(s);
    await s.driver.stop();
  }
  async _unhold(s) { this.store.updateOrder(s.order.id, { slotId: null }); await this._clear(s); }
  async _clear(s) {
    try { if (s.driver.isRunning()) await s.driver.resetSlot(); } catch (_) {}
    s.order = null; s.started = 0; s.held = false; s.armedUntil = 0; s.progress = { done: 0, total: 0 }; s.lastLog = '';
  }
  _save(o, patch) {
    const next = this.store.updateOrder(o.id, patch);
    if (TERMINAL.has(next.status)) this.creds.wipe(next.id);      // xong / huỷ / đã xử lý → xoá mật khẩu khỏi RAM ngay
    return next;
  }
  async _finish(s, status, reason, snap = null, forceRelease = false) {
    const o = this.store.getOrder(s.order.id);
    let evidenceFile = '', extBox = null;
    if (s.driver.isRunning()) { try { evidenceFile = path.basename(await s.driver.captureArtifact(this.store.evidencePath(o.id, o.attempt))); } catch (_) {} }
    if (status === 'needs_attention' && s.driver.isRunning()) { try { const st = await s.driver.callExtension('status', {}); extBox = { blackbox: st && st.blackbox, runLog: st && st.run && (st.run.log || []).slice(-60), phase: st && st.run && st.run.phase, survey: st && st.survey && { lastError: st.survey.lastError, log: (st.survey.log || []).slice(-20) } }; } catch (_) {} }
    const hold = status === 'needs_attention' && !forceRelease && this.store.getConfig().holdSlotOnError;
    const patch = { status, slotId: hold ? s.driver.slotId : null, finishedAt: Date.now(), errorReason: reason || '', evidenceFile,
      logs: [...o.logs, ...(snap && snap.logs ? snap.logs.slice(-15) : []), `Slot ${s.driver.slotId}: ${status === 'done' ? 'xong' : status === 'cancelled' ? 'đã huỷ' : 'cần xử lý – ' + (reason || '')}`] };
    if (o.kind === 'register') Object.assign(patch, { savedCourses: snap ? snap.chosen || [] : [], missingCourses: snap ? snap.missing || [] : [] });
    else Object.assign(patch, { surveyResult: snap ? snap.results || [] : [] });
    // Đơn đăng ký lỗi đăng nhập: mật khẩu sai → xoá luôn, khách nhập lại qua trang tra cứu
    if (o.kind === 'register' && snap && /đăng nhập/.test(snap.errorReason || '')) { this.creds.wipe(o.id); patch.needPassword = true; }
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
    if (snap.phase === 'error') return this._finish(s, 'needs_attention', snap.errorReason || 'Lỗi khi chạy trên Chrome.', snap);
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
      return this._finish(s, complete ? 'done' : 'needs_attention', complete ? '' : 'Thiếu môn hoặc có môn đã lưu sẵn ở nhóm khác.', snap);
    }
    this._change();
  }
  async _tick() {
    const now = Date.now(), cfg = this.store.getConfig();
    if (now - this.lastHouse >= 15000) { this.lastHouse = now; await this._housekeeping(now, cfg); }
    if (now - this.lastPoll >= this.pollIntervalMs) { this.lastPoll = now; for (const s of this.slots) await this._inspect(s, now); }
    if (this.paused || now - this.lastTick < this.tickIntervalMs) return;
    this.lastTick = now;
    const busy = new Set(this.slots.filter((s) => s.order).map((s) => s.order.studentCode));
    // Đơn có giờ mở cổng được giao cho slot sớm preArmMs để slot tự hẹn giờ theo đồng hồ máy chủ Edusoft
    const queue = this.store.listOrders('queued')
      .filter((o) => o.scheduledAt === null || o.scheduledAt - cfg.preArmMs <= now)
      .sort((a, b) => (a.scheduledAt ?? Infinity) - (b.scheduledAt ?? Infinity) || a.createdAt - b.createdAt);
    while (queue.length && Date.now() >= this.nextStart) {
      let slot = null;
      for (let i = 0; i < this.slots.length; i++) { const c = this.slots[(this.cursor + i) % this.slots.length]; if (c.driver.isRunning() && !c.order) { slot = c; break; } }
      const idx = queue.findIndex((o) => !busy.has(o.studentCode));
      if (!slot || idx < 0) break;
      const [order] = queue.splice(idx, 1);
      if (order.kind === 'register' && !this.creds.has(order.id)) {
        this._save(order, { status: 'needs_attention', needPassword: true, errorReason: 'Chưa có mật khẩu (app khởi động lại hoặc mật khẩu đã hết hạn 12 giờ) – cần nhập lại.', finishedAt: Date.now() });
        this._change(); continue;
      }
      await slot.driver.resetSlot();
      slot.order = this._save(order, { status: 'running', slotId: slot.driver.slotId, logs: [...order.logs, `Slot ${slot.driver.slotId} bắt đầu xử lý (lần ${order.attempt}).`] });
      slot.started = Date.now(); slot.armedUntil = order.scheduledAt || 0;
      slot.progress = { done: 0, total: order.kind === 'survey' ? order.surveyKinds.length : order.parsedPlan.length };
      slot.lastLog = order.kind === 'survey' ? 'Đang mở qato…' : 'Đang nạp danh sách môn…';
      busy.add(order.studentCode); this.cursor = slot.driver.slotId % this.slots.length;
      let res;
      if (order.kind === 'survey') {
        res = await slot.driver.dispatchSurvey({ orderId: order.id, sid: order.studentCode, kinds: order.surveyKinds, year: order.surveyYear, sem: order.surveySem, par: 2 });
      } else {
        const cred = this.creds.take(order.id);
        res = await slot.driver.dispatchJob({ orderId: order.id, studentCode: order.studentCode, parsedPlan: order.parsedPlan, requireClass: order.requireClass,
          autoReplan: order.autoReplan, saveMode: order.saveMode, scheduledAt: order.scheduledAt && order.scheduledAt > Date.now() ? order.scheduledAt : null, cred });
      }
      this.nextStart = Date.now() + cfg.staggerMs;
      this.bb.info('order', `${order.id} → slot ${slot.driver.slotId} (${order.kind}, lần ${order.attempt})${res.armed ? ' – đã hẹn giờ mở cổng' : ''}`);
      if (!res.ok) await this._finish(slot, 'needs_attention', res.error || 'Không nạp được đơn vào slot.');
      else this._change();
    }
  }
  async _housekeeping(now, cfg) {
    // Đơn chờ thanh toán quá hạn → huỷ, xoá mật khẩu
    for (const o of this.store.listOrders('awaiting_payment')) {
      if (o.paidAmount > 0) continue;   // đã nhận một phần tiền – để chủ máy xử lý, không tự huỷ
      if (now - o.createdAt >= cfg.payExpireMin * 60000) { this._save(o, { status: 'cancelled', finishedAt: now, errorReason: 'Quá hạn thanh toán – đơn tự huỷ.', logs: [...o.logs, 'Quá hạn thanh toán – tự huỷ, đã xoá mật khẩu.'] }); this.bb.info('pay', `${o.id} quá hạn thanh toán – tự huỷ`); this._change(); }
    }
    // Slot Chrome bị đóng/đứng bất ngờ → tự mở lại (tối đa 3 lần / 10 phút)
    if (!cfg.autoRestartSlots) return;
    for (const s of this.slots) {
      if (!s.wanted || s.driver.isRunning() || s.order) continue;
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
  _applyPayment(o, amount, provider) {
    const vnd = (n) => n.toLocaleString('vi-VN') + 'đ';
    let status, note, patch;
    if (['paid', 'free', 'refunded'].includes(o.payStatus)) {
      status = 'over'; note = `Đơn đã thanh toán/miễn phí từ trước – cần hoàn ${vnd(amount)}`;
      patch = { logs: [...o.logs, `Nhận thêm ${vnd(amount)} qua ${provider} – đơn đã thanh toán, cần hoàn.`] };
    } else if (o.status === 'cancelled') {
      status = 'late'; note = `Đơn đã huỷ/hết hạn – liên hệ khách để hoàn ${vnd(amount)} hoặc tạo lại đơn`;
      patch = { paidAmount: (o.paidAmount || 0) + amount, payNote: note, logs: [...o.logs, `Nhận ${vnd(amount)} qua ${provider} sau khi đơn đã huỷ.`] };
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
  refund(id, { amount, note = '', method = '' } = {}) {
    return this._live(async () => {
      const o = this.store.getOrder(id); if (!o) throw new Error('Không tìm thấy đơn.');
      if (o.payStatus !== 'paid') throw new Error('Đơn chưa thu tiền nên không hoàn được.');
      const amt = amount == null || amount === '' ? o.paidAmount : Number(amount);
      if (!(amt > 0) || amt > o.paidAmount) throw new Error('Số tiền hoàn không hợp lệ.');
      const next = this._save(o, { payStatus: 'refunded', payNote: note, logs: [...o.logs, `Hoàn ${amt.toLocaleString('vi-VN')}đ.`] });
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
      const s = this.slots.find((x) => x.order && x.order.id === id);
      if (s) return this._finish(s, 'cancelled', '', null, true);
      const next = this._save(o, { status: 'cancelled', slotId: null, finishedAt: Date.now(), logs: [...o.logs, 'Đã huỷ đơn.'] });
      this._change(); return next;
    });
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
      if (password) this.creds.set(id, o.studentCode.toLowerCase(), password);
      if (o.kind === 'register' && !this.creds.has(id)) throw new Error('Cần nhập mật khẩu Edusoft để chạy lại.');
      const s = this.slots.find((x) => x.order && x.order.id === id);
      const next = this._save(o, { ...patch, status: 'queued', slotId: null, attempt: o.attempt + 1, needPassword: false, savedCourses: [], missingCourses: [], surveyResult: [],
        errorReason: '', resolveNote: '', evidenceFile: '', finishedAt: null, logs: [...o.logs, 'Đưa lại vào hàng đợi.'] });
      if (s) await this._clear(s);
      this._change(); return next;
    });
  }
}
module.exports = { ChromeOrchestrator, KIND_NAME };
