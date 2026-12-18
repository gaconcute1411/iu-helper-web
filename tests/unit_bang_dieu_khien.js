'use strict';
// Kiểm thử Việc 9: bảng điều khiển của chủ dự án – giữ slot, lấy danh sách lớp, thiếu lớp, cột Ngày ĐK/Thứ tự/Két, bảng ngày, cảnh báo két.
// Không cần Chrome. Chạy: node tests/unit_bang_dieu_khien.js
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { Ket, testProtector } = require(path.join(APP, 'ket'));
const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
const { createServers } = require(path.join(APP, 'server'));

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const TMP = process.env.IUH_TEST_TMP || os.tmpdir();
const DAY = 864e5, MIN = 6e4, PW = 'Mk-Khach#Rieng-2026';
const vnDay = (d) => new Date(Date.now() + 7 * 3600e3 + d * DAY).toISOString().slice(0, 10);

class FakeDriver {
  constructor(id) { this.slotId = id; this.calls = []; this.coll = { phase: 'working', done: 0, total: 0 }; this.up = true; }
  isRunning() { return this.up; }
  async start() { this.up = true; } async stop() { this.up = false; } async focus() {}
  async resetSlot() { this.calls.push(['reset']); }
  async captureArtifact(p) { return p; } async callExtension() { return {}; }
  async dispatchJob(j) { this.calls.push(['dispatchJob', j.orderId]); return { ok: true, armed: true }; } async dispatchSurvey() { return { ok: true }; }
  async pollStatus() { return { phase: 'armed', progress: { done: 0, total: 1 }, chosen: [], missing: [], problems: [], lockedGroupMismatches: [], logs: [], errorReason: '' }; }
  async pollSurvey() { return { phase: 'working', results: [], logs: [] }; }
  async readCtdt() { this.calls.push(['readCtdt']); return { ok: true }; } async pollCtdt() { return { phase: 'working' }; }
  async collect(codes) { this.calls.push(['collect', codes]); return { ok: true }; } async pollCollect() { return this.coll; }
  n(x) { return this.calls.filter((c) => c[0] === x).length; }
}
const mk = (code, g) => ({ code, name: code + ' tên', group: g, tth: '', classCode: 'C' + code + g, sessions: [['Hai', 1, 3]] });
const item = (code, kind = 'main') => ({ code, name: code + ' tên', tc: 3, kind });
const D_ = [];
function env({ slots = 2, ket = 'ok' } = {}) {
  const dir = fs.mkdtempSync(path.join(TMP, 'bdk-')); D_.push(dir);
  const store = new OrderStore(dir).load(); store.updateConfig({ staggerMs: 0 });
  const creds = new CredVault();
  const k = ket === 'ok' ? Ket.open(path.join(dir, 'ket'), testProtector('s9')) : Ket.open(path.join(dir, 'ket'), null);
  const drivers = [];
  const orch = new ChromeOrchestrator({ store, creds, ket: k, slotCount: slots, slotFactory: (id) => { const d = new FakeDriver(id); drivers.push(d); return d; }, pollIntervalMs: 0, tickIntervalMs: 0 });
  orch.life = 'live';
  return { dir, store, creds, ket: k, orch, drivers, tick: () => orch._tick() };
}
let SEQ = 0;
function cartOrder(e, { sid, regDate, items = [item('AA101')], pay = 'paid', status = 'queued', ketUntil = 0, createdAt } = {}) {
  sid = sid || 'ITITIU24' + String(100 + ++SEQ);
  const o = e.store.createOrder({ kind: 'register', studentCode: sid, cart: items, regDate, parsedPlan: items.map((i) => ({ code: i.code, name: i.name, options: [] })), scheduledAt: Date.parse(regDate + 'T08:00:00+07:00') },
    { source: 'web', pay: { price: 100000, payStatus: pay, paidAmount: pay === 'paid' ? 100000 : 0 }, startStatus: ['queued', 'awaiting_payment'].includes(status) ? status : 'queued' });
  if (!['queued', 'awaiting_payment'].includes(status)) e.store.updateOrder(o.id, { status });
  if (ketUntil) { e.store.updateOrder(o.id, { ketUntil }); e.ket.put(o.id, sid.toLowerCase(), PW, ketUntil); }
  return e.store.getOrder(o.id);
}
const call = async (port, p, body, method) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, body === undefined ? { method: method || 'GET' } : { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
  return { status: r.status, body: json, text };
};
const throwsSync = (fn, re) => { try { fn(); } catch (e) { return re.test(e.message); } return false; };

(async () => {
  console.log('— Giữ slot cho chủ (bộ điều phối)');
  {
    const e = env({ slots: 2 });
    ok(e.orch.getSlots().every((s) => s.reserved === false), 'mặc định không giữ');
    ok(throwsSync(() => e.orch.collectCatalog(['AA101IU'], 1), /Giữ slot cho chủ/), 'lấy lớp trên slot chưa giữ → báo chủ giữ slot và đăng nhập trước');
    await e.orch.reserveSlot(1, true);
    ok(e.orch.getSlots()[0].reserved === true && e.orch.getSlots()[1].reserved === false, 'snapshot có reserved theo slot');
    e.store.setCatalog('HK', { AA101: [mk('AA101', '01')] });
    const o = cartOrder(e, { regDate: vnDay(0), items: [item('AA101')], status: 'queued' }); e.store.updateOrder(o.id, { scheduledAt: null }); e.creds.set(o.id, o.studentCode.toLowerCase(), PW);
    await e.tick();
    ok(e.drivers[0].n('dispatchJob') === 0 && e.drivers[0].n('reset') === 0 && e.drivers[1].n('dispatchJob') === 1, 'đơn không giao cho slot đang giữ, slot giữ không bị dọn');
    // đọc CTĐT chỉ có slot giữ rảnh → không chạy
    const e2 = env({ slots: 1 }); await e2.orch.reserveSlot(1, true);
    e2.creds.set('CTDT-aaaaaaaaaaaaaaaa', 'u', PW);
    e2.orch.side.set('CTDT-aaaaaaaaaaaaaaaa', { id: 'CTDT-aaaaaaaaaaaaaaaa', type: 'ctdt', state: 'queued', createdAt: Date.now() });
    await e2.tick();
    ok(e2.drivers[0].n('readCtdt') === 0 && e2.drivers[0].n('reset') === 0 && e2.orch.side.get('CTDT-aaaaaaaaaaaaaaaa').state === 'queued', 'đọc CTĐT không dùng slot giữ (không đăng nhập khách, không dọn)');
    await e2.orch.reserveSlot(1, false); await e2.tick();
    ok(e2.drivers[0].n('readCtdt') === 1, 'bỏ giữ → slot nhận việc khách lại');
  }

  console.log('— Lấy danh sách lớp: đồng hồ hết giờ');
  {
    const e = env({ slots: 1 }); await e.orch.reserveSlot(1, true);
    const realNow = Date.now; let t = realNow();
    Date.now = () => t;
    try {
      const { jobId } = e.orch.collectCatalog(['AA101IU', 'BB101IU'], 1); await e.tick();
      const d = e.drivers[0];
      d.coll = { phase: 'working', done: 0, total: 2, waitingLogin: true };
      await e.tick(); t += 1; await e.tick();
      let st = e.orch.collectStatus();
      ok(st.state === 'running' && st.waitingLogin === true && /Chờ chủ dự án đăng nhập Edusoft trên slot 1/.test(st.note), 'waitingLogin → "Chờ chủ dự án đăng nhập Edusoft trên slot 1"');
      ok(/Chờ chủ dự án đăng nhập/.test(e.orch.getSlots()[0].lastLog), 'dòng log của slot cũng báo chờ đăng nhập');
      t += 3600e3; await e.tick();      // 1 giờ chờ đăng nhập (ngân sách 60+600 s) → đồng hồ tạm dừng, không hết giờ
      ok(e.orch.collectStatus().state === 'running', 'chờ đăng nhập 1 giờ không bị tính hết giờ');
      d.coll = { phase: 'working', done: 0, total: 2, waitingLogin: false }; t += 1000; await e.tick();
      ok(e.orch.collectStatus().waitingLogin === false, 'đăng nhập xong → bỏ cờ chờ');
      t += 600e3; await e.tick();      // 600 s đang làm: còn trong ngân sách 60 + 2×300 = 660 s
      ok(e.orch.collectStatus().state === 'running', 'ngân sách 60 s + 300 s/mã: 600 s vẫn chạy');
      t += 100e3; await e.tick();
      st = e.orch.collectStatus();
      ok(st.state === 'error' && /quá lâu/.test(st.error), 'quá 660 s đang làm → hết giờ');
      ok(jobId.startsWith('LOP-'), 'mã việc LOP-');
    } finally { Date.now = realNow; }
    const e3 = env({ slots: 1 }); await e3.orch.reserveSlot(1, true);
    e3.orch.collectCatalog(['AA101IU'], 1);
    let rejected = false; try { await e3.orch.reserveSlot(1, false); } catch (_) { rejected = true; }
    ok(rejected, 'không bỏ giữ slot khi đang có việc lấy lớp');
  }

  console.log('— Bảng điều khiển (HTTP)');
  const e = env({ slots: 2 });
  e.store.setCatalog('HK2', { AA101IU: [mk('AA101IU', '01')] });
  e.store.updateConfig({ dailyCap: 5, cartPayExpireMin: 30 });
  const day1 = vnDay(10), day2 = vnDay(11);
  const KU = Date.parse(day1 + 'T08:00:00+07:00') + 3 * DAY;
  const oA = cartOrder(e, { regDate: day1, items: [item('AA101IU'), item('BB202IU')], ketUntil: KU, status: 'queued' });
  const oB = cartOrder(e, { regDate: day1, items: [item('CC303IU')], pay: 'free', status: 'queued' });
  const oC = cartOrder(e, { regDate: day1, items: [item('DD404IU')], pay: 'unpaid', status: 'awaiting_payment' });
  const oOld = cartOrder(e, { regDate: day1, items: [item('OLD101IU')], pay: 'unpaid', status: 'awaiting_payment' });
  e.store.updateOrder(oOld.id, { createdAt: Date.now() - 2 * 3600e3 });
  const oD = cartOrder(e, { regDate: day1, items: [item('EE505IU')], pay: 'paid', status: 'cancelled' });
  const oDone = cartOrder(e, { regDate: day2, items: [item('FF606IU')], pay: 'paid', status: 'done' });
  const oR = cartOrder(e, { regDate: day2, items: [item('GG707IU')], pay: 'paid', status: 'resolved' });
  const day3 = vnDay(12);
  const oGrace = cartOrder(e, { regDate: day3, items: [item('HH808IU')], pay: 'unpaid', status: 'awaiting_payment' });
  e.store.updateOrder(oGrace.id, { createdAt: Date.now() - 40 * MIN });      // quá hạn hiển thị 30 phút, còn trong 15 phút ân hạn
  const dayT = vnDay(1);
  cartOrder(e, { regDate: dayT, items: [item('AA101IU'), item('ZZ909IU')], pay: 'paid', status: 'queued' });
  const srv = createServers({ store: e.store, orchestrator: e.orch, creds: e.creds, ket: e.ket, dashboardPort: 0, publicPort: 0 });
  await srv.start();
  const D = srv.dashboardPort, P = srv.publicPort;
  try {
    let r = await call(D, '/api/catalog/missing');
    ok(r.status === 200 && !r.body.codes.includes('AA101IU') && !r.body.codes.includes('BB101'), 'missing: không liệt kê mã đã có lớp');
    ok(['BB202IU', 'CC303IU', 'DD404IU'].every((c) => r.body.codes.includes(c)), 'missing: có đơn đã trả / miễn phí / chờ trả tiền');
    ok(!r.body.codes.includes('EE505IU') && !r.body.codes.includes('FF606IU') && !r.body.codes.includes('GG707IU'), 'missing: bỏ đơn huỷ / hoàn tất / đã xử lý');

    r = await call(D, '/api/orders');
    const by = Object.fromEntries(r.body.orders.map((o) => [o.id, o]));
    ok(by[oA.id].regLabel === by[oB.id].regLabel && /^.+, \d\d\/\d\d\/\d{4} lúc 08:00$/.test(by[oA.id].regLabel), 'cột Ngày ĐK: regLabel');
    ok(by[oA.id].position === 1 && by[oB.id].position === 2 && by[oC.id].position === null, 'Thứ tự FCFS trong ngày (chỉ đơn đã trả / miễn phí; đơn huỷ không tính)');
    ok(by[oD.id].position === null, 'đơn huỷ không có thứ tự');
    ok(by[oA.id].ketDeleteAfter === KU && by[oB.id].ketDeleteAfter === null, 'Két: hạn xoá từ ket.list(), không két → null');
    ok(by[oA.id].passwordHeld === true && by[oA.id].passwordWhere === 'ket' && by[oB.id].passwordHeld === false && by[oB.id].passwordWhere === '', 'Nh1: mật khẩu chỉ còn trong két → "có mật khẩu (két)", không ghi "không có mật khẩu"');
    ok(!/Mk-Khach/.test(r.text), 'không lộ mật khẩu trong /api/orders');
    const days = Object.fromEntries(r.body.days.map((d) => [d.regDate, d]));
    ok(days[day1] && days[day1].paid === 2 && days[day1].waiting === 1 && days[day1].capLeft === 2, 'Các ngày có đơn: ngày 1 paid 2, waiting 1 (đơn quá hạn không tính), capLeft 5−2−1');
    ok(days[day2] && days[day2].paid === 2 && days[day2].waiting === 0 && days[day2].capLeft === 3, 'ngày 2: paid 2 (done + resolved), capLeft 3');
    ok(r.body.days.map((d) => d.regDate).join() === [dayT, day1, day2, day3].join(), 'bảng ngày sắp theo ngày tăng dần');
    ok(days[day1].noClass.join() === 'BB202IU,CC303IU' && days[day2].noClass.length === 0 && days[day3].noClass.length === 0, 'Q2: môn chưa có lớp của đơn đã trả/miễn phí chưa xong (bỏ đơn chờ trả, huỷ, xong, đã xử lý)');
    ok(days[dayT].tomorrow === true && days[dayT].noClass.join() === 'ZZ909IU' && days[day1].tomorrow === false, 'Q2: ngày mai được đánh dấu (nổi bật) và có môn thiếu lớp');
    ok(days[day3] && days[day3].waiting === 1 && days[day3].capLeft === 4, 'Q4: đơn chờ trả 40 phút (còn trong ân hạn 15 phút) vẫn tính đang chờ / giữ suất');

    r = await call(D, '/api/status');
    ok(r.body.ketError === '' && r.body.collect && r.body.collect.state === 'idle', 'status: ketError rỗng, collect idle');
    ok(r.body.slots.every((s) => s.reserved === false), 'status: slots có reserved');

    console.log('— giữ slot & lấy lớp qua HTTP');
    r = await call(D, '/api/slots/1/reserve', { on: true });
    ok(r.status === 200 && r.body.reserved === true && (await call(D, '/api/status')).body.slots[0].reserved === true, 'POST /api/slots/1/reserve {on:true}');
    r = await call(D, '/api/slots/9/reserve', { on: true }); ok(r.status === 404, 'slot 9 → 404');
    r = await call(D, '/api/catalog/collect', { codes: ['BB202IU'], slotId: 2 });
    ok(r.status === 409 && /Giữ slot cho chủ/.test(r.body.error), 'collect trên slot chưa giữ → 409 kèm lời nhắc tiếng Việt');
    ok(!Object.keys((await call(P, '/api/catalog')).body.pool).includes('BB202IU'), '(web khách đang có danh sách lớp cũ)');
    r = await call(D, '/api/catalog/collect', { codes: ['BB202IU', 'CC303IU'], slotId: 1 });
    ok(r.status === 202 && /^LOP-/.test(r.body.jobId), 'collect trên slot đã giữ → 202 {jobId}');
    r = await call(D, '/api/catalog/collect', { codes: ['BB202IU'], slotId: 1 }); ok(r.status === 409, 'đang chạy → không nhận việc thứ hai');
    await e.tick(); e.drivers[0].coll = { phase: 'working', done: 0, total: 2, waitingLogin: true }; await e.tick();
    r = await call(D, '/api/catalog/collect');
    ok(r.status === 200 && r.body.state === 'running' && r.body.waitingLogin === true && /Chờ chủ dự án đăng nhập Edusoft trên slot 1/.test(r.body.note), 'GET collect: đang chờ chủ đăng nhập');
    r = await call(D, '/api/slots/1/reserve', { on: false }); ok(r.status === 409, 'đang lấy lớp → không bỏ giữ (409)');
    e.drivers[0].coll = { phase: 'done', done: 2, total: 2, pool: { BB202IU: [mk('BB202IU', '01')], CC303IU: [] } }; await e.tick();
    r = await call(D, '/api/catalog/collect');
    ok(r.body.state === 'done' && r.body.missing.join() === 'CC303IU', 'xong: missing = CC303IU');
    r = await call(D, '/api/catalog/missing'); ok(!r.body.codes.includes('BB202IU') && r.body.codes.includes('CC303IU'), 'missing cập nhật sau khi lấy');
    r = await call(P, '/api/catalog');
    ok(r.status === 200 && Object.keys(r.body.pool).includes('BB202IU'), 'Nh7: lấy lớp tự động xong → danh sách lớp của web khách (/api/catalog) cập nhật ngay');
    r = await call(D, '/api/slots/1/reserve', { on: false }); ok(r.status === 200 && r.body.reserved === false, 'bỏ giữ khi xong');

    console.log('— cài đặt mới');
    r = await call(D, '/api/config', { pricePerCourse: 120000, pricePerImprove: 60000, dailyCap: 30, cartPayExpireMin: 45, ctdtReadEnabled: false, precheckEnabled: false }, 'PATCH');
    const c = r.body.config;
    ok(c.pricePerCourse === 120000 && c.pricePerImprove === 60000 && c.dailyCap === 30 && c.cartPayExpireMin === 45 && c.ctdtReadEnabled === false && c.precheckEnabled === false, 'PATCH lưu 6 cài đặt mới');

    console.log('— Nh5: chạy lại các đơn Sai ngày hôm nay (HTTP)');
    const oW = cartOrder(e, { regDate: vnDay(0), items: [item('AA101IU')], pay: 'paid', status: 'needs_attention', ketUntil: Date.now() + DAY });
    e.store.updateOrder(oW.id, { wrongDate: true });
    r = await call(D, '/api/orders/rerun-wrong-date', {});
    ok(r.status === 200 && r.body.queued.includes(oW.id) && e.store.getOrder(oW.id).status === 'queued', 'POST /api/orders/rerun-wrong-date → đơn Sai ngày hôm nay vào hàng đợi');
    ok((await call(P, '/api/orders/rerun-wrong-date', {})).status === 404, 'cổng khách không có tuyến này');

    console.log('— két lỗi → cảnh báo đỏ');
    const e4 = env({ slots: 1, ket: 'locked' });
    const s4 = createServers({ store: e4.store, orchestrator: e4.orch, creds: e4.creds, ket: e4.ket, dashboardPort: 0, publicPort: 0 }); await s4.start();
    r = await call(s4.dashboardPort, '/api/status');
    ok(typeof r.body.ketError === 'string' && r.body.ketError.length > 0 && r.body.ketError === e4.ket.keyError, 'status.ketError = ket.keyError');
    r = await call(s4.dashboardPort, '/api/orders'); ok(r.status === 200, '/api/orders vẫn chạy khi két khoá');
    await s4.close();

    console.log('— cổng web khách không có tuyến bảng điều khiển');
    for (const [m, p, b] of [['GET', '/api/catalog/collect'], ['POST', '/api/catalog/collect', { codes: ['AA101IU'], slotId: 1 }], ['GET', '/api/catalog/missing'], ['POST', '/api/slots/1/reserve', { on: true }], ['GET', '/api/orders'], ['GET', '/api/status']]) {
      r = await call(P, p, b, m === 'GET' ? undefined : 'POST'); ok(r.status === 404, `${m} ${p} trên cổng khách → 404`);
    }
    ok(e.orch.getSlots()[0].reserved === false, 'cổng khách không giữ được slot');

    console.log('— dán bảng lớp vào bảng điều khiển (mọi định dạng IUGen)');
    const MAU = path.join(__dirname, 'mau-dan');
    const thoA = fs.readFileSync(path.join(MAU, 'edusoft-chrome-IS103IU.txt'), 'utf8'), thoB = fs.readFileSync(path.join(MAU, 'edusoft-chrome-IT069IU-co-lab.txt'), 'utf8');
    const flat = (t) => t.replace(/\r?\n/g, ' ');
    r = await call(D, '/api/catalog', { label: 'IUGen', rawTable: flat(thoA) + '\t' + flat(thoB) });
    ok(r.status === 200 && r.body.courses === 2 && r.body.classes === 8, 'dán kiểu IUGen Chromium (một dòng): 2 môn, 8 lớp');
    r = await call(D, '/api/catalog'); ok(r.body.catalog && r.body.catalog.courses === 2 && r.body.catalog.classes === 8, 'danh mục lưu 2 môn');
    r = await call(D, '/api/catalog', { label: 'Thô', rawTable: thoA + '\n' + thoB });
    ok(r.status === 200 && r.body.courses === 2 && r.body.classes === 8, 'dán thô nhiều dòng từ Edusoft vẫn đọc được: 2 môn');
    r = await call(D, '/api/catalog', { label: 'Gộp', merge: true, rawTable: flat(thoA) });
    ok(r.status === 200 && r.body.courses === 2 && r.body.classes === 4, 'merge giữ môn cũ, ghi đè môn dán lại');
    r = await call(D, '/api/catalog', { label: 'Rác', rawTable: 'Hello? :V' });
    ok(r.status === 400, 'rác → 400, không ghi đè danh mục');
    r = await call(D, '/api/catalog'); ok(r.body.catalog.courses === 2, 'danh mục không đổi sau lần dán hỏng');

    console.log('— giao diện: mọi chuỗi của khách đều qua esc()');
    const js = fs.readFileSync(path.join(APP, 'public', 'app.js'), 'utf8');
    ok(/esc\(o\.regLabel/.test(js) && /esc\(d\.regDate\)/.test(js) && /esc\(new Date\(o\.ketDeleteAfter\)/.test(js), 'app.js escape regLabel, regDate, hạn két');
    ok(/\$\('#ketBanner'\)\.textContent = SNAP\.ketError/.test(js) || /textContent = SNAP\.ketError \?/.test(js), 'cảnh báo két gán bằng textContent (không phải HTML)');
    ok(/\$\('#cartBanner'\)\.textContent = SNAP\.cartWarn/.test(js), 'Q1: băng đỏ giỏ đóng gán bằng textContent');
    ok(/#noClassWarn/.test(js) && /d\.noClass\.map\(esc\)/.test(js) && /\$\('#colCodes'\)\.value = b\.dataset\.fill/.test(js) && /NGÀY MAI/.test(js), 'Q2: cảnh báo đỏ môn chưa có lớp ở tab Chạy (mã qua esc), nút điền sẵn vào Lấy danh sách lớp, ngày mai nổi bật');
    const html = fs.readFileSync(path.join(APP, 'public', 'index.html'), 'utf8');
    ok(html.includes('id="noClassWarn"') && html.includes('id="cartBanner"'), 'index.html có chỗ cho hai cảnh báo đỏ');
    ok(html.includes('id="fPrecheck"> Kiểm tra mật khẩu lúc 20:00 hôm trước ngày đăng ký</label>') && !html.includes('Kiểm tra trước (báo giá'), 'Nh2: nhãn công tắc kiểm tra mật khẩu 20:00 đúng nghĩa');
    ok(/id="fCtdtRead"> Cho khách để máy chủ đọc CTĐT hộ <span[^>]*>\(tắt = khách vẫn đặt được bằng cách gửi ảnh chụp CTĐT/.test(html), 'ghi rõ tắt Đọc CTĐT tự động thì khách vẫn đặt bằng ảnh CTĐT');
    ok(html.includes('id="rerunWrong"') && /api\('\/api\/orders\/rerun-wrong-date'/.test(js) && /confirm\('Đưa các đơn "Sai ngày" có ngày đăng ký HÔM NAY/.test(js), 'Nh5: nút "Chạy lại các đơn Sai ngày hôm nay" có hỏi xác nhận');
    ok(/passwordWhere === 'ket' \? ' · 🔑 có mật khẩu \(két\)'/.test(js), 'Nh1: bảng điều khiển ghi "(két)"');
  } finally { await srv.close(); }

  for (const d of D_) try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {}
  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`); process.exit(failN ? 1 : 0);
})().catch((err) => { console.log('  ✗ LỖI', err); process.exit(1); });
