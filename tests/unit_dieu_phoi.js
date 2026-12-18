'use strict';
// Kiểm thử bộ điều phối (Việc 6): đọc CTĐT, lấy lớp, két, dựng lại kế hoạch lúc giao, sai ngày.
// Slot giả (không cần Chrome). Chạy: node tests/unit_dieu_phoi.js
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { Ket, testProtector } = require(path.join(APP, 'ket'));
const { parseRegDate } = require(path.join(APP, 'regdate'));
const { ChromeOrchestrator, CTDT_TIMEOUT_MS } = require(path.join(APP, 'chrome-orchestrator'));

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const PW = 'Mk-Khach#Rieng-2026', SID = 'ITITIU24001';
const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;   // đồng hồ giả để thử hết giờ
const TMP = process.env.IUH_TEST_TMP || os.tmpdir();
const DAY = 864e5, MIN = 60000;
const vnDay = (d) => new Date(Date.now() + 7 * 3600e3 + d * DAY).toISOString().slice(0, 10);
const dirs = [], vaults = [], allBb = [];
async function rejects(p, re) { try { await p; return false; } catch (e) { return re.test(e.message); } }
function throwsSync(fn, re) { try { fn(); return false; } catch (e) { return re.test(e.message); } }

class FakeDriver {
  constructor(id) { this.slotId = id; this.running = true; this.calls = []; this.snap = null; this.ctdt = { phase: 'working' }; this.coll = { phase: 'working', done: 0, total: 0 }; }
  isRunning() { return this.running; }
  async start() { this.running = true; }
  async stop() { this.running = false; }
  async focus() {}
  async resetSlot() { this.calls.push(['reset']); }
  async captureArtifact(p) { return p; }
  async callExtension() { return {}; }
  async dispatchJob(job) { this.calls.push(['dispatchJob', job]); return { ok: true, armed: false }; }
  async dispatchSurvey(job) { this.calls.push(['dispatchSurvey', job]); return { ok: true }; }
  async pollStatus() { return this.snap || { phase: 'working', progress: { done: 0, total: 1 }, chosen: [], missing: [], problems: [], lockedGroupMismatches: [], logs: [], errorReason: '' }; }
  async pollSurvey() { return { phase: 'working', results: [], logs: [] }; }
  async approveReview() { return { ok: true }; }
  async readCtdt(cred) { this.calls.push(['readCtdt', cred]); return { ok: true }; }
  async pollCtdt() { return this.ctdt; }
  async collect(codes, gapMs) { this.calls.push(['collect', codes, gapMs]); return { ok: true }; }
  async pollCollect() { return this.coll; }
  n(name) { return this.calls.filter((c) => c[0] === name).length; }
  last(name) { const c = this.calls.filter((x) => x[0] === name).at(-1); return c && c[1]; }
}
const snapOf = (o) => Object.assign({ phase: 'working', progress: { done: 0, total: 1 }, chosen: [], missing: [], problems: [], lockedGroupMismatches: [], logs: [], errorReason: '' }, o);
function recBb() {
  const lines = [];
  const f = (lvl) => (cat, msg, extra) => lines.push(`${lvl} ${cat} ${msg} ${JSON.stringify(extra || {})}`);
  allBb.push(lines);
  return { lines, info: f('info'), warn: f('warn'), error: f('error'), security: f('security') };
}
function env({ slots = 1, ket = 'ok' } = {}) {
  skew = 0;
  const dir = fs.mkdtempSync(path.join(TMP, 'dieuphoi-')); dirs.push(dir);
  const store = new OrderStore(dir).load(); store.updateConfig({ staggerMs: 0 });
  const creds = new CredVault(); vaults.push(creds);
  const kdir = path.join(dir, 'ket');
  const k = ket === 'ok' ? Ket.open(kdir, testProtector('s1')) : null;
  const drivers = [], bb = recBb();
  const orch = new ChromeOrchestrator({ store, creds, bb, ket: k, slotCount: slots, slotFactory: (id) => { const d = new FakeDriver(id); drivers.push(d); return d; }, pollIntervalMs: 0, tickIntervalMs: 0 });
  orch.life = 'live';     // không bật vòng hẹn giờ thật: kiểm thử tự gọi _tick
  return { dir, kdir, store, creds, ket: k, orch, drivers, bb, tick: () => orch._tick(), house: () => orch._housekeeping(Date.now(), store.getConfig()) };
}
const mk = (code, g, day = 'Hai', start = 1) => ({ code, name: code + ' tên', group: g, tth: '', classCode: 'C' + code + g, sessions: [[day, start, 3]] });
const item = (code, kind = 'main') => ({ code, name: code + ' tên', tc: 3, kind });
function cartOrder(e, { sid = SID, at = Date.now() + MIN, items = [item('AA101')], plan, pay = 'paid', status = 'queued', ram = true, ket = true } = {}) {
  plan = plan || items.map((i) => ({ code: i.code, name: i.name, options: [] }));
  const o = e.store.createOrder({ kind: 'register', studentCode: sid, cart: items, regDate: '2027-01-13', parsedPlan: plan, scheduledAt: at },
    { source: 'web', pay: { price: 100000, payStatus: pay, paidAmount: pay === 'paid' ? 100000 : 0 }, startStatus: status });
  const ketUntil = at + 3 * DAY;
  e.store.updateOrder(o.id, { ketUntil });
  if (ram) e.creds.set(o.id, sid.toLowerCase(), PW);
  if (ket && e.ket) e.ket.put(o.id, sid.toLowerCase(), PW, ketUntil);
  return e.store.getOrder(o.id);
}
const POOL = { AA101: [mk('AA101', '01'), mk('AA101', '02', 'Ba')] };

const tests = [];
const t = (name, fn) => tests.push([name, fn]);

t('Hằng số', async () => { ok(CTDT_TIMEOUT_MS === 90000, 'CTDT_TIMEOUT_MS = 90000'); });

t('Đơn đăng ký tới giờ được giao trước việc đọc CTĐT', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const { jobId } = e.orch.requestCtdt({ studentCode: 'ITITIU24002', user: 'ititiu24002', pass: PW, ip: '203.0.113.9' });
  ok(/^[A-Za-z0-9_-]+$/.test(jobId), 'requestCtdt trả jobId');
  const o = cartOrder(e, { at: Date.now() + MIN });
  await e.tick();
  const d = e.drivers[0];
  ok(d.n('dispatchJob') === 1 && d.n('readCtdt') === 0, 'slot duy nhất nhận đơn đăng ký, chưa đọc CTĐT');
  ok(e.store.getOrder(o.id).status === 'running', 'đơn đang chạy');
  const st = e.orch.ctdtStatus(jobId);
  ok(st && st.state === 'queued' && st.ahead === 0, 'việc đọc CTĐT vẫn chờ (ahead 0)');
  d.snap = snapOf({ phase: 'done', chosen: ['AA101'], progress: { done: 1, total: 1 } });
  await e.tick();
  ok(e.store.getOrder(o.id).status === 'done', 'đơn xong');
  ok(!e.ket.has(o.id) && !e.creds.has(o.id), 'đơn xong → xoá két + RAM');
  ok(d.n('readCtdt') === 1 && e.orch.ctdtStatus(jobId).state === 'running', 'slot rảnh → đọc CTĐT');
});

t('Việc phụ không giao khi sắp tới giờ một đơn (preArm + 10 phút)', async () => {
  const e = env({ slots: 2 });
  const o = cartOrder(e, { at: Date.now() + 8 * MIN });
  const { jobId } = e.orch.requestCtdt({ studentCode: 'ITITIU24002', user: 'ititiu24002', pass: PW });
  const k = e.ket.list().find((x) => x.orderId === jobId);
  ok(k && Math.abs(k.deleteAfter - (Date.now() + DAY)) < 5000, 'mật khẩu đọc CTĐT vào két, tự xoá sau 24 giờ');
  ok(!e.creds.has(jobId), 'có két thì không giữ bản RAM');
  await e.tick();
  ok(e.drivers.every((d) => d.n('readCtdt') === 0 && d.n('dispatchJob') === 0) && e.orch.ctdtStatus(jobId).state === 'queued', 'đơn hẹn 8 phút nữa → không đọc CTĐT trên slot rảnh');
  e.store.updateOrder(o.id, { scheduledAt: Date.now() + 20 * MIN });
  await e.tick();
  const d = e.drivers.find((x) => x.n('readCtdt') === 1);
  ok(!!d && e.orch.ctdtStatus(jobId).state === 'running', 'đơn còn 20 phút → được đọc CTĐT');
  const cred = d && d.last('readCtdt');
  ok(cred && cred.user === 'ititiu24002' && cred.pass === PW, 'slot nhận đúng mật khẩu lấy từ két');
  ok(d && d.calls[0][0] === 'reset', 'dọn slot trước khi đăng nhập tài khoản khách');
});

t('Đọc CTĐT hết 90 giây → lỗi, slot rảnh lại', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const { jobId } = e.orch.requestCtdt({ studentCode: 'ITITIU24002', user: 'ititiu24002', pass: PW });
  await e.tick();
  ok(e.orch.ctdtStatus(jobId).state === 'running' && e.orch.getSlots()[0].side === 'ctdt', 'đang đọc');
  skew += CTDT_TIMEOUT_MS - 2000; await e.tick();
  ok(e.orch.ctdtStatus(jobId).state === 'running', '88 giây: vẫn chờ');
  skew += 3000; await e.tick();
  const st = e.orch.ctdtStatus(jobId);
  ok(st.state === 'error' && /Edusoft/.test(st.error) && /font/i.test(st.error), 'hết giờ → error, nhắc Edusoft/font: ' + (st && st.error));
  ok(e.orch.getSlots()[0].side === null && e.drivers[0].calls.at(-1)[0] === 'reset', 'slot được dọn và giải phóng');
  ok(!e.ket.has(jobId), 'lỗi → xoá mật khẩu đọc CTĐT');
  const o = cartOrder(e, { at: Date.now() + MIN });
  await e.tick();
  ok(e.drivers[0].n('dispatchJob') === 1 && e.store.getOrder(o.id).status === 'running', 'slot nhận đơn kế tiếp');
});

t('Đọc CTĐT xong: kết quả giữ 30 phút, két giữ 24 giờ', async () => {
  const e = env({ slots: 1 });
  const a = e.orch.requestCtdt({ studentCode: 'ITITIU24002', user: 'ititiu24002', pass: PW });
  const b = e.orch.requestCtdt({ studentCode: 'ITITIU24003', user: 'ititiu24003', pass: PW });
  ok(e.orch.ctdtStatus(b.jobId).ahead === 1, 'việc thứ hai thấy 1 việc phía trước');
  await e.tick();
  e.drivers[0].ctdt = { phase: 'done', rows: [{ code: 'IS103IU', name: 'Det', tc: 3, done: true }, { code: 'BA005IU', name: 'X', tc: 3, done: false }], sem: '2026-2' };
  await e.tick();
  const st = e.orch.ctdtStatus(a.jobId);
  ok(st.state === 'done' && st.rows.length === 2 && st.sem === '2026-2' && st.studentCode === 'ITITIU24002', 'done: rows, sem, MSSV');
  ok(e.ket.has(a.jobId), 'két còn giữ để khách mua (≤ 24 giờ)');
  ok(e.drivers[0].calls.filter((c) => c[0] === 'reset').length >= 2, 'đọc xong → dọn slot (đăng xuất khách)');
  ok(e.orch.ctdtStatus(b.jobId).state === 'running', 'việc thứ hai được chạy tiếp');
  skew += 31 * MIN;
  ok(e.orch.ctdtStatus(a.jobId) === null, 'sau 30 phút kết quả bị bỏ khỏi RAM');
  ok(e.orch.ctdtStatus('CTDT-khong-co') === null, 'jobId lạ → null');
  skew += DAY; await e.house();
  ok(!e.ket.has(a.jobId), 'quá 24 giờ → két tự xoá (sweep)');
});

t('Sai mật khẩu → dừng ngay, không thử lại', async () => {
  const e = env({ slots: 1 });
  const { jobId } = e.orch.requestCtdt({ studentCode: 'ITITIU24002', user: 'ititiu24002', pass: PW });
  await e.tick();
  e.drivers[0].ctdt = { phase: 'error', error: 'Edusoft báo sai mật khẩu.' };
  await e.tick(); await e.tick(); await e.tick();
  const st = e.orch.ctdtStatus(jobId);
  ok(st.state === 'error' && /sai mật khẩu/.test(st.error), 'báo sai mật khẩu');
  ok(e.drivers[0].n('readCtdt') === 1, 'đăng nhập đúng 1 lần');
  ok(!e.ket.has(jobId) && !e.creds.has(jobId), 'xoá mật khẩu sai');
});

t('Két không dùng được → mật khẩu đọc CTĐT chỉ trong RAM', async () => {
  const e = env({ slots: 1, ket: 'none' });
  const { jobId } = e.orch.requestCtdt({ studentCode: 'ITITIU24002', user: 'ititiu24002', pass: PW });
  ok(e.creds.has(jobId), 'giữ trong RAM (mã hoá)');
  await e.tick();
  ok(e.drivers[0].last('readCtdt').pass === PW, 'slot nhận mật khẩu từ RAM');
  ok(throwsSync(() => e.orch.requestCtdt({ studentCode: 'abc', pass: PW }), /MSSV/), 'MSSV sai dạng → lỗi');
  ok(throwsSync(() => e.orch.requestCtdt({ studentCode: 'ITITIU24002', pass: '' }), /mật khẩu/i), 'mật khẩu rỗng → lỗi');
});

t('Đơn giỏ: RAM không có, két có → vẫn giao; két khoá → cần nhập lại', async () => {
  let e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  let o = cartOrder(e, { ram: false });
  await e.tick();
  const job = e.drivers[0].last('dispatchJob');
  ok(job && job.cred && job.cred.pass === PW && job.cred.user === SID.toLowerCase(), 'dispatchJob nhận mật khẩu từ két');
  ok(e.store.getOrder(o.id).status === 'running', 'đơn chạy');
  ok(!JSON.stringify(e.store.getOrder(o.id)).includes(PW), 'đơn không chứa mật khẩu');

  e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  o = cartOrder(e, { ram: false });
  e.orch.ket = Ket.open(e.kdir, testProtector('khac'));
  ok(!!e.orch.ket.keyError, 'két mở bằng khoá khác → keyError');
  await e.tick();
  let x = e.store.getOrder(o.id);
  ok(x.status === 'needs_attention' && x.needPassword === true, 'két khoá → needs_attention + needPassword');
  ok(e.drivers[0].n('dispatchJob') === 0, 'không gọi dispatchJob');
  ok(e.bb.lines.some((l) => l.startsWith('error') && l.includes(o.id)), 'hộp đen cảnh báo đỏ');

  e = env({ slots: 1, ket: 'none' });
  e.store.setCatalog('HK2', POOL);
  o = cartOrder(e, { ram: false });
  await e.tick();
  x = e.store.getOrder(o.id);
  ok(x.status === 'needs_attention' && x.needPassword && e.drivers[0].n('dispatchJob') === 0, 'không két, không RAM → không chạy với mật khẩu rỗng');
});

t('Dựng lại kế hoạch lúc giao', async () => {
  let e = env({ slots: 1 });
  let o = cartOrder(e, { items: [item('AA101'), item('CC101')] });
  e.store.setCatalog('HK2', POOL);                 // AA101 có lớp sau khi đặt, CC101 vẫn chưa
  await e.tick();
  const job = e.drivers[0].last('dispatchJob');
  const aa = job && job.parsedPlan.find((p) => p.code === 'AA101');
  ok(aa && aa.options.length >= 1 && !!aa.options[0].group && aa.options[0].sessions.length, 'môn trước đó options [] → dispatchJob nhận nhóm');
  ok(job && !job.parsedPlan.some((p) => p.code === 'CC101'), 'môn chưa có lớp không gửi cho slot');
  let x = e.store.getOrder(o.id);
  ok(x.status === 'running' && x.missingCourses.some((m) => m.includes('CC101') && m.includes('chưa có danh sách lớp')), 'CC101 ghi thiếu kèm lý do, đơn vẫn chạy');
  ok(x.parsedPlan.find((p) => p.code === 'AA101').options.length >= 1, 'kế hoạch mới lưu vào đơn');
  e.drivers[0].snap = snapOf({ phase: 'done', chosen: ['AA101'], progress: { done: 1, total: 1 } });
  await e.tick();
  x = e.store.getOrder(o.id);
  ok(x.status === 'needs_attention' && x.savedCourses.includes('AA101') && x.missingCourses.some((m) => m.includes('CC101') && m.includes('chưa có danh sách lớp')), 'kết thúc: AA101 vào, CC101 vẫn ghi thiếu kèm lý do');
  ok(e.ket.has(o.id), 'cần xử lý → két giữ để chạy lại');

  e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  o = cartOrder(e, { plan: [{ code: 'AA101', name: '', options: [{ group: '02', tth: '', sessions: [['Ba', 1, 3]], classCode: 'CAA10102' }] }] });
  await e.tick();
  ok(e.drivers[0].last('dispatchJob').parsedPlan[0].options[0].group === '02', 'giữ nhóm khách đã thấy trong TKB dự kiến');

  e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  o = cartOrder(e, { items: [item('AA101'), item('BB101')], plan: [{ code: 'AA101', name: '', options: [] }, { code: 'BB101', name: '', options: [{ group: '05', tth: '', sessions: [['Tư', 1, 3]], classCode: 'CBB10105' }] }] });
  await e.tick();
  const bb = e.drivers[0].last('dispatchJob').parsedPlan.find((p) => p.code === 'BB101');
  ok(bb && bb.options[0].group === '05', 'danh sách lớp mới thiếu môn mà kế hoạch cũ có nhóm → giữ nhóm cũ');

  e = env({ slots: 1 });
  o = cartOrder(e, { items: [item('CC101'), item('DD101')] });
  await e.tick();
  x = e.store.getOrder(o.id);
  ok(x.status === 'needs_attention' && /chưa có danh sách lớp/i.test(x.errorReason),'không môn nào có lớp → cần xử lý, lý do rõ: ' + x.errorReason);
  ok(e.drivers[0].n('dispatchJob') === 0 && e.ket.has(o.id), 'không giao kế hoạch rỗng, két còn');
});

t('Sai ngày: Edusoft báo ngoài thời gian đăng ký → chọn lại ngày', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const o = cartOrder(e);
  await e.tick();
  e.drivers[0].snap = snapOf({ phase: 'error', errorReason: 'Ngoài thời gian đăng ký (đã hết số lần thử).', outOfTimeExceeded: true });
  await e.tick();
  let x = e.store.getOrder(o.id);
  ok(x.status === 'needs_attention' && x.wrongDate === true, 'needs_attention + wrongDate');
  ok(x.errorReason === 'Edusoft báo ngoài thời gian đăng ký – khách cần chọn lại ngày', 'lý do đúng chữ');
  ok(e.ket.has(o.id) && e.orch.getSlots()[0].orderId === null, 'két còn, slot rảnh');

  const d5 = vnDay(5), r = parseRegDate(d5, Date.now());
  x = await e.orch.changeRegDate(o.id, d5);
  ok(x.status === 'queued' && x.scheduledAt === r.scheduledAt && x.wrongDate === false && x.regDate === d5, 'changeRegDate → queued, scheduledAt mới, wrongDate false');
  ok(x.ketUntil === r.scheduledAt + 3 * DAY && e.ket.list().find((k) => k.orderId === o.id).deleteAfter === r.scheduledAt + 3 * DAY, 'ketUntil + két kéo dài tới ngày mới + 3 ngày');
  ok(await rejects(e.orch.changeRegDate(o.id, vnDay(-1)), /đã qua/), 'ngày đã qua → lỗi tiếng Việt');
  ok(await rejects(e.orch.changeRegDate(o.id, '2027-02-30'), /không hợp lệ/), 'ngày không có thật → lỗi');
  ok(await rejects(e.orch.changeRegDate(o.id, vnDay(6), { check: () => { throw new Error('Ngày này đã hết suất.'); } }), /hết suất/) && e.store.getOrder(o.id).regDate === d5, 'hàm kiểm tra suất của máy chủ chặn được, đơn giữ nguyên');

  // đơn cũ (không phải giỏ): giữ hành vi hiện tại
  const e2 = env({ slots: 1 });
  const legacy = e2.store.createOrder({ kind: 'register', studentCode: 'ITITIU24003', rawPlanText: 'IS103IU: 01', scheduledAt: Date.now() + MIN });
  e2.creds.set(legacy.id, 'ititiu24003', PW);
  await e2.tick();
  e2.drivers[0].snap = snapOf({ phase: 'error', errorReason: 'Ngoài thời gian đăng ký (đã hết số lần thử).' });
  await e2.tick();
  const y = e2.store.getOrder(legacy.id);
  ok(y.status === 'needs_attention' && !y.wrongDate && y.errorReason === 'Ngoài thời gian đăng ký (đã hết số lần thử).', 'đơn không phải giỏ: giữ hành vi cũ');
  ok(await rejects(e2.orch.changeRegDate(legacy.id, vnDay(5)), /ngày đăng ký/), 'đơn không phải giỏ → không đổi ngày');

  // slot cũ chỉ báo lỗi bằng chữ (chưa có cờ outOfTimeExceeded) vẫn nhận ra
  const e3 = env({ slots: 1 });
  e3.store.setCatalog('HK2', POOL);
  const o3 = cartOrder(e3);
  await e3.tick();
  e3.drivers[0].snap = snapOf({ phase: 'error', errorReason: 'Ngoài thời gian đăng ký (đã hết số lần thử).' });
  await e3.tick();
  ok(e3.store.getOrder(o3.id).wrongDate === true, 'nhận ra sai ngày từ lý do lỗi của slot');
  e3.drivers[0].snap = null;
  const o4 = cartOrder(e3, { sid: 'ITITIU24004' });
  await e3.tick();
  ok(await rejects(e3.orch.changeRegDate(o4.id, vnDay(5)), /đang chạy/), 'đơn đang chạy → không đổi ngày');
});

t('Xoá két khi done / resolved / cancelled / hoàn tiền / sweep', async () => {
  const e = env({ slots: 1 });
  const a = cartOrder(e, { sid: 'ITITIU24011', at: Date.now() + 2 * DAY });
  await e.orch.cancelOrder(a.id);
  ok(!e.ket.has(a.id) && !e.creds.has(a.id), 'huỷ → xoá két + RAM');

  const b = cartOrder(e, { sid: 'ITITIU24012', at: Date.now() + 2 * DAY });
  e.store.updateOrder(b.id, { status: 'needs_attention' });
  await e.orch.resolveOrder(b.id, 'xong');
  ok(!e.ket.has(b.id) && !e.creds.has(b.id), 'đã xử lý → xoá két + RAM');

  const c = cartOrder(e, { sid: 'ITITIU24013', at: Date.now() + 2 * DAY });
  await e.orch.refund(c.id, {});
  ok(!e.ket.has(c.id) && !e.creds.has(c.id), 'hoàn tiền → xoá két + RAM');

  const d = cartOrder(e, { sid: 'ITITIU24014', at: Date.now() - 4 * DAY });
  e.store.updateOrder(d.id, { status: 'needs_attention' });
  const f = cartOrder(e, { sid: 'ITITIU24015', at: Date.now() + 2 * DAY });
  e.store.updateOrder(f.id, { status: 'needs_attention' });
  e.ket.put(d.id, 'ititiu24014', PW, Date.now() + 10 * DAY);   // tệp két hạn xa hơn ketUntil (vd đổi ngày sớm hơn)
  await e.house();
  ok(!e.ket.has(d.id) && !e.creds.has(d.id), 'quá ketUntil (08:00 ngày chọn + 3 ngày) → sweep xoá');
  ok(e.ket.has(f.id), 'chưa tới ketUntil → giữ');
});

t('Đơn giỏ chưa trả tiền quá cartPayExpireMin → tự huỷ, xoá két', async () => {
  const e = env({ slots: 1 });
  const a = cartOrder(e, { status: 'awaiting_payment', pay: 'unpaid', at: Date.now() + 2 * DAY });
  const legacy = e.store.createOrder({ kind: 'register', studentCode: 'ITITIU24004', rawPlanText: 'IS103IU: 01' }, { pay: { price: 50000 }, startStatus: 'awaiting_payment' });
  const part = cartOrder(e, { sid: 'ITITIU24005', status: 'awaiting_payment', pay: 'unpaid', at: Date.now() + 2 * DAY });
  e.store.updateOrder(part.id, { paidAmount: 20000 });
  skew += 29 * MIN; await e.house();
  ok(e.store.getOrder(a.id).status === 'awaiting_payment', '29 phút: chưa huỷ');
  skew += 2 * MIN; await e.house();
  ok(e.store.getOrder(a.id).status === 'awaiting_payment' && e.ket.has(a.id), 'Q4: 31 phút (quá hạn hiển thị 30 phút) vẫn chưa huỷ – ân hạn 15 phút cho tiền về trễ, két còn');
  skew += 13 * MIN; await e.house();
  ok(e.store.getOrder(a.id).status === 'awaiting_payment', 'Q4: 44 phút: vẫn chờ');
  skew += 2 * MIN; await e.house();
  const ca = e.store.getOrder(a.id);
  ok(ca.status === 'cancelled' && ca.payExpired === true && !e.ket.has(a.id) && !e.creds.has(a.id), 'Q4: quá 30 + 15 phút → đơn giỏ tự huỷ (đánh dấu hết hạn), xoá két + RAM');
  ok(e.store.getOrder(legacy.id).status === 'awaiting_payment', 'đơn cũ vẫn theo payExpireMin (360 phút)');
  ok(e.store.getOrder(part.id).status === 'awaiting_payment' && e.ket.has(part.id), 'đã nhận một phần tiền → không tự huỷ');
});

t('Q3: hoàn tiền đơn chưa chạy xong → huỷ đơn, xoá mật khẩu; đơn đã hoàn tiền không chạy lại được', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const q = cartOrder(e, { sid: 'ITITIU24021', at: Date.now() + MIN });
  let x = await e.orch.refund(q.id, {});
  ok(x.status === 'cancelled' && x.payStatus === 'refunded' && !e.ket.has(q.id) && !e.creds.has(q.id), 'đơn đang chờ chạy + hoàn tiền → Đã huỷ, xoá két + RAM');
  await e.tick();
  ok(e.drivers[0].n('dispatchJob') === 0, 'đơn đã hoàn tiền không được giao cho slot');
  const na = cartOrder(e, { sid: 'ITITIU24022', at: Date.now() + 2 * DAY });
  e.store.updateOrder(na.id, { status: 'needs_attention', needPassword: true, errorReason: 'Sai mật khẩu' });
  x = await e.orch.refund(na.id, { amount: 100000, note: 'khách xin huỷ' });
  ok(x.status === 'cancelled' && x.payStatus === 'refunded' && !e.ket.has(na.id), 'đơn cần xử lý (cần nhập lại mật khẩu) + hoàn tiền → Đã huỷ, xoá két');
  ok(await rejects(e.orch.retryOrder(na.id, {}, PW), /cần xử lý/), 'khách/ chủ dự án nhập lại mật khẩu → không chạy lại được');
  const old = cartOrder(e, { sid: 'ITITIU24023', at: Date.now() + 2 * DAY });       // dữ liệu cũ: đã hoàn tiền nhưng vẫn "cần xử lý"
  e.store.updateOrder(old.id, { status: 'needs_attention', payStatus: 'refunded', needPassword: true });
  ok(await rejects(e.orch.retryOrder(old.id, {}, PW), /hoàn tiền/) && e.store.getOrder(old.id).status === 'needs_attention', 'đơn cũ đã hoàn tiền mà còn ở Cần xử lý → retryOrder từ chối');
  const legacyQ = cartOrder(e, { sid: 'ITITIU24024', at: Date.now() + MIN });
  e.store.updateOrder(legacyQ.id, { payStatus: 'refunded' });
  await e.tick();
  ok(e.drivers[0].n('dispatchJob') === 0 && e.store.getOrder(legacyQ.id).status === 'queued', 'hàng đợi 08:00 bỏ qua đơn đã hoàn tiền (dữ liệu cũ)');
  const part = cartOrder(e, { sid: 'ITITIU24025', status: 'awaiting_payment', pay: 'unpaid', at: Date.now() + 2 * DAY });
  e.store.updateOrder(part.id, { paidAmount: 40000 });
  x = await e.orch.refund(part.id, {});
  ok(x.status === 'cancelled' && x.payStatus === 'refunded' && !e.ket.has(part.id) && e.store.listLedger().some((l) => l.type === 'out' && l.amount === 40000 && l.ref === part.id), 'đơn chờ trả đã nhận một phần → hoàn được, huỷ đơn, ghi sổ chi 40.000đ');
  e.store.updateOrder(legacyQ.id, { payStatus: 'paid' });
  await e.tick();
  ok(e.store.getOrder(legacyQ.id).status === 'running', '(đơn khác chạy)');
  ok(await rejects(e.orch.refund(legacyQ.id, {}), /đang chạy/) && e.store.getOrder(legacyQ.id).payStatus === 'paid', 'đơn đang chạy trên slot → từ chối hoàn tiền (chờ xong hoặc Huỷ trước)');
  const done = cartOrder(e, { sid: 'ITITIU24026', at: Date.now() + 2 * DAY });
  e.store.updateOrder(done.id, { status: 'done' });
  x = await e.orch.refund(done.id, { amount: 50000 });
  ok(x.status === 'done' && x.payStatus === 'refunded', 'đơn đã xong → hoàn tiền (một phần) giữ trạng thái Hoàn tất');
});

t('Q4: tiền về sau khi đơn giỏ hết hạn → mở lại nếu còn hợp lệ, không thì giữ huỷ + cần hoàn tiền', async () => {
  const e = env({ slots: 1 });
  const D5 = vnDay(5), at5 = parseRegDate(D5, Date.now()).scheduledAt;
  const mkExpired = (sid, extra = {}) => {
    const o = cartOrder(e, { sid, status: 'awaiting_payment', pay: 'unpaid', at: at5 });
    e.store.updateOrder(o.id, { regDate: D5, createdAt: Date.now() - 50 * MIN, ...extra });
    return o;
  };
  const a = mkExpired('ITITIU24031');
  await e.house();
  ok(e.store.getOrder(a.id).status === 'cancelled' && !e.ket.has(a.id), 'hết hạn + ân hạn → huỷ, két xoá');
  let n = 0; const pay = (o, amount) => e.orch.receiveBankPayment({ txId: 'TX' + (++n), amount, provider: 'SePay', content: 'IUH ' + o.id, orderId: o.id });
  let r = await pay(a, 100000);
  let x = e.store.getOrder(a.id);
  ok(r.status === 'matched' && x.payStatus === 'paid' && x.paidAmount === 100000 && x.status === 'needs_attention' && x.needPassword === true, 'đủ tiền, ngày còn hợp lệ, còn suất → mở lại: đã trả tiền, Cần xử lý, cần nhập lại mật khẩu');
  ok(x.errorReason === 'Đã nhận tiền sau khi hết hạn – hãy nhập lại mật khẩu Edusoft ở trang Tra cứu để giữ chỗ', 'lý do đúng chữ');
  ok(e.store.listBankTx().find((t) => t.txId === 'TX1').status === 'matched', 'giao dịch ghi khớp đơn');
  x = await e.orch.retryOrder(a.id, {}, PW);
  ok(x.status === 'queued' && e.ket.get(a.id) && e.ket.get(a.id).pass === PW, 'khách nhập lại mật khẩu → vào hàng đợi, mật khẩu vào két');

  const past = mkExpired('ITITIU24032'); await e.house();
  e.store.updateOrder(past.id, { regDate: vnDay(-1) });
  r = await pay(past, 100000); x = e.store.getOrder(past.id);
  ok(r.status === 'late' && x.status === 'cancelled' && x.paidAmount === 100000 && /Cần hoàn tiền/.test(x.payNote) && /ngày đăng ký đã qua/.test(x.payNote), 'ngày đã qua → giữ huỷ, ghi "Cần hoàn tiền"');
  const short = mkExpired('ITITIU24033'); await e.house();
  r = await pay(short, 60000);
  ok(r.status === 'late' && e.store.getOrder(short.id).status === 'cancelled', 'tiền về chưa đủ → giữ huỷ, cần hoàn tiền');
  const dup = mkExpired('ITITIU24034'); await e.house();
  cartOrder(e, { sid: 'ITITIU24034', at: at5 });       // khách đã đặt lại đơn mới (đang chờ chạy)
  r = await pay(dup, 100000);
  ok(r.status === 'late' && e.store.getOrder(dup.id).status === 'cancelled' && /đơn khác/.test(e.store.getOrder(dup.id).payNote), 'MSSV đã có đơn khác chưa xong → giữ huỷ, cần hoàn tiền');
  e.store.updateConfig({ dailyCap: 3 });             // ngày D5 đã có 2 đơn giữ suất (a + đơn đặt lại) + 1 dưới đây
  cartOrder(e, { sid: 'ITITIU24035', at: at5 }); e.store.listOrders({ studentCode: 'ITITIU24035' }).forEach((o) => e.store.updateOrder(o.id, { regDate: D5 }));
  e.store.listOrders({ studentCode: 'ITITIU24034' }).filter((o) => o.id !== dup.id).forEach((o) => e.store.updateOrder(o.id, { regDate: D5 }));
  const full = mkExpired('ITITIU24036'); await e.house();
  r = await pay(full, 100000);
  ok(r.status === 'late' && e.store.getOrder(full.id).status === 'cancelled' && /hết suất/.test(e.store.getOrder(full.id).payNote), 'ngày đã hết suất → giữ huỷ, cần hoàn tiền');
  e.store.updateConfig({ dailyCap: 25 });
  const self = cartOrder(e, { sid: 'ITITIU24037', status: 'awaiting_payment', pay: 'unpaid', at: at5 });
  await e.orch.cancelOrder(self.id);                  // khách tự huỷ (không phải hết hạn)
  r = await pay(self, 100000);
  ok(r.status === 'late' && e.store.getOrder(self.id).status === 'cancelled', 'đơn khách tự huỷ (không phải hết hạn) → không tự mở lại');
});

t('Nh5: đơn giỏ thử "ngoài thời gian đăng ký" 10 lần (≈ 5 phút); đơn khác 3 lần; nút chạy lại đơn Sai ngày hôm nay', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const o = cartOrder(e);
  await e.tick();
  ok(e.drivers[0].last('dispatchJob').outOfTimeRetries === 10, 'đơn giỏ → outOfTimeRetries 10');
  const e2 = env({ slots: 1 });
  const legacy = e2.store.createOrder({ kind: 'register', studentCode: 'ITITIU24003', rawPlanText: 'IS103IU: 01', scheduledAt: Date.now() + MIN });
  e2.creds.set(legacy.id, 'ititiu24003', PW);
  await e2.tick();
  ok(e2.drivers[0].last('dispatchJob').outOfTimeRetries === 3, 'đơn dán kế hoạch → 3 như cũ');
  const { CdpSlotDriver } = require(path.join(APP, 'cdp-slot'));
  const drv = new CdpSlotDriver(1, { chromePath: '/khong-co' }); let sent = null;
  drv.isRunning = () => true; drv.callExtension = async (name, payload) => { sent = payload; return { ok: true }; };
  const base = { parsedPlan: [{ code: 'AA101', options: [] }], saveMode: 'auto', cred: { user: 'u', pass: 'p' } };
  await drv.dispatchJob({ ...base, outOfTimeRetries: 10 }); const a = sent.settings.outOfTimeMaxRetries;
  await drv.dispatchJob(base); const b = sent.settings.outOfTimeMaxRetries;
  await drv.dispatchJob({ ...base, outOfTimeRetries: 99 }); const c = sent.settings.outOfTimeMaxRetries;
  ok(a === 10 && b === 3 && c === 20, `slot gửi tiện ích outOfTimeMaxRetries 10 / mặc định 3 / chặn trên 20 (${a}, ${b}, ${c})`);

  const e3 = env({ slots: 1 });
  e3.store.setCatalog('HK2', POOL);
  const today = vnDay(0), mkWrong = (sid, extra = {}) => { const x = cartOrder(e3, { sid, at: Date.now() - 30 * MIN, ...extra }); e3.store.updateOrder(x.id, { regDate: today, status: 'needs_attention', wrongDate: true, errorReason: 'Edusoft báo ngoài thời gian đăng ký – khách cần chọn lại ngày' }); return x; };
  const w1 = mkWrong('ITITIU24041'), w2 = mkWrong('ITITIU24042', { ram: false, ket: false }), w3 = mkWrong('ITITIU24043');
  e3.store.updateOrder(w3.id, { regDate: vnDay(1) });
  const unpaid = mkWrong('ITITIU24044', { pay: 'unpaid' });
  const r = await e3.orch.rerunWrongDateToday();
  ok(r.queued.join() === w1.id && r.skipped.join() === w2.id, 'chỉ đơn Sai ngày của HÔM NAY, đã trả tiền, còn mật khẩu được đưa lại hàng đợi; đơn mất mật khẩu được báo lại');
  const x1 = e3.store.getOrder(w1.id);
  ok(x1.status === 'queued' && x1.wrongDate === false && x1.attempt === 2 && !x1.errorReason, 'đơn vào hàng đợi, bỏ cờ sai ngày, lần chạy 2');
  ok(e3.store.getOrder(w2.id).status === 'needs_attention' && e3.store.getOrder(w3.id).status === 'needs_attention' && e3.store.getOrder(unpaid.id).status === 'needs_attention', 'đơn mất mật khẩu / ngày khác / chưa trả tiền: để nguyên');
  await e3.tick();
  const job = e3.drivers[0].last('dispatchJob');
  ok(job && job.orderId === w1.id && job.scheduledAt === null, 'giao slot ngay (giờ 08:00 hôm nay đã qua → không hẹn giờ)');
});

t('Nh6: MSSV đang chạy trên slot → không nhận đọc CTĐT; việc đọc CTĐT đang chờ không đăng nhập song song', async () => {
  const e = env({ slots: 2 });
  e.store.setCatalog('HK2', POOL);
  const { jobId } = e.orch.requestCtdt({ studentCode: SID, user: SID.toLowerCase(), pass: PW });   // khách đọc CTĐT trước khi đơn tới giờ
  const o = cartOrder(e, { at: Date.now() + MIN });
  await e.tick();
  ok(e.store.getOrder(o.id).status === 'running', 'đơn của MSSV đó đang chạy trên slot 1');
  ok(e.drivers.every((d) => d.n('readCtdt') === 0) && e.orch.ctdtStatus(jobId).state === 'queued', 'việc đọc CTĐT của cùng MSSV chờ, không đăng nhập ở slot 2');
  let err = null; try { e.orch.requestCtdt({ studentCode: SID, user: SID.toLowerCase(), pass: PW }); } catch (x) { err = x; }
  ok(err && err.code === 'busy' && /đang được máy đăng ký/.test(err.message), 'requestCtdt mới cho MSSV đang chạy → từ chối (busy), câu tiếng Việt');
  ok(e.orch.studentBusy(SID) && !e.orch.studentBusy('ITITIU24099'), 'studentBusy đúng');
  e.drivers[0].snap = snapOf({ phase: 'done', chosen: ['AA101'], progress: { done: 1, total: 1 } });
  await e.tick();
  ok(e.store.getOrder(o.id).status === 'done' && e.drivers.some((d) => d.n('readCtdt') === 1), 'đơn xong → việc đọc CTĐT mới chạy');
});

t('deletePassword', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const a = cartOrder(e, { at: Date.now() + 2 * DAY });
  const x = await e.orch.deletePassword(a.id);
  ok(x.status === 'cancelled' && !e.ket.has(a.id) && !e.creds.has(a.id), 'đơn chưa chạy → huỷ + xoá két + RAM');
  const b = cartOrder(e, { sid: 'ITITIU24002' });
  await e.tick();
  ok(await rejects(e.orch.deletePassword(b.id), /đang chạy/) && e.ket.has(b.id), 'đơn đang chạy → từ chối, két còn');
  ok(await rejects(e.orch.deletePassword('ORD-20261218-FFFF'), /Không tìm thấy/), 'đơn không có → lỗi');
});

t('Lấy danh sách lớp trên slot chủ dự án chọn', async () => {
  const e = env({ slots: 2 });
  e.store.setCatalog('HK2 2026-2027', { AA101: [mk('AA101', '01')], ZZ101: [mk('ZZ101', '01')] });
  ok(e.orch.collectStatus().state === 'idle', 'chưa chạy → idle');
  ok(throwsSync(() => e.orch.collectCatalog(['AA101'], 9), /Slot/), 'slot không hợp lệ → lỗi');
  ok(throwsSync(() => e.orch.collectCatalog(['AA101'], 2), /Giữ slot cho chủ/), 'slot chưa giữ cho chủ → lỗi');
  await e.orch.reserveSlot(2, true);
  ok(throwsSync(() => e.orch.collectCatalog(['AA1'], 2), /AA1/), 'mã môn sai dạng → lỗi');
  const { jobId } = e.orch.collectCatalog(['aa101', 'BB101', 'CC101', 'BB101'], 2);
  ok(!!jobId && throwsSync(() => e.orch.collectCatalog(['AA101'], 2), /Đang lấy/), 'đang chờ/chạy → không nhận việc thứ hai');
  await e.tick();
  const d2 = e.drivers[1];
  ok(d2.n('collect') === 1 && e.drivers[0].n('collect') === 0, 'chỉ chạy trên slot 2');
  const [, codes, gap] = d2.calls.find((c) => c[0] === 'collect');
  ok(codes.join() === 'AA101,BB101,CC101' && gap >= 4000 && gap <= 6000, 'mã chuẩn hoá, giãn cách 4–6 giây');
  ok(d2.n('reset') === 0 && d2.n('readCtdt') === 0, 'không dọn slot (giữ phiên chủ dự án), không truyền mật khẩu');
  d2.coll = { phase: 'working', done: 1, total: 3 }; await e.tick();
  ok(e.orch.collectStatus().state === 'running' && e.orch.collectStatus().done === 1 && e.orch.collectStatus().total === 3, 'tiến độ 1/3');
  d2.coll = { phase: 'done', done: 3, total: 3, pool: { AA101: [mk('AA101', '07')], BB101: [mk('BB101', '01')], CC101: [] } };
  await e.tick();
  const cat = e.store.getCatalog();
  ok(cat.label === 'HK2 2026-2027' && cat.pool.AA101[0].group === '07' && cat.pool.ZZ101 && cat.pool.BB101 && !cat.pool.CC101, 'gộp: dữ liệu mới thắng theo mã, giữ môn cũ, giữ tên kỳ');
  const st = e.orch.collectStatus();
  ok(st.state === 'done' && st.missing.join() === 'CC101', 'missing = môn không lấy được lớp');
  ok(e.orch.getSlots()[1].side === null, 'slot rảnh lại');
});

t('Sai mật khẩu lúc chạy đơn giỏ; chạy lại; việc phụ chờ quá lâu; giải phóng slot', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const o = cartOrder(e, { at: Date.now() + MIN });
  await e.tick();
  e.drivers[0].snap = snapOf({ phase: 'error', errorReason: 'Edusoft báo sai thông tin đăng nhập.' });
  await e.tick();
  let x = e.store.getOrder(o.id);
  ok(x.status === 'needs_attention' && x.needPassword && !e.ket.has(o.id) && !e.creds.has(o.id), 'Edusoft báo sai đăng nhập → xoá mật khẩu sai khỏi két + RAM, cần nhập lại');
  ok(await rejects(e.orch.retryOrder(o.id), /mật khẩu/), 'chạy lại khi không còn mật khẩu → từ chối');
  e.store.updateOrder(o.id, { wrongDate: true });
  x = await e.orch.retryOrder(o.id, {}, 'Mk-Moi#2026-Khach');
  ok(x.status === 'queued' && x.wrongDate === false && !x.needPassword, 'nhập lại mật khẩu → vào hàng đợi, xoá cờ sai ngày');
  ok(e.ket.get(o.id) && e.ket.get(o.id).pass === 'Mk-Moi#2026-Khach' && e.ket.list().find((k) => k.orderId === o.id).deleteAfter === x.ketUntil, 'mật khẩu mới cất vào két tới ketUntil');
  e.ket.remove(o.id); e.creds.wipe(o.id);

  const { jobId } = e.orch.requestCtdt({ studentCode: 'ITITIU24009', user: 'ititiu24009', pass: PW });
  e.store.updateOrder(o.id, { status: 'queued', scheduledAt: Date.now() + 5 * MIN });   // giờ cao điểm: việc phụ bị chặn
  skew += 11 * MIN; await e.house();
  const st = e.orch.ctdtStatus(jobId);
  ok(st.state === 'error' && /bận/.test(st.error) && !e.ket.has(jobId), 'chờ quá 10 phút → báo bận, xoá mật khẩu');

  const e2 = env({ slots: 1 });
  const j2 = e2.orch.requestCtdt({ studentCode: 'ITITIU24009', user: 'ititiu24009', pass: PW }).jobId;
  await e2.tick();
  await e2.orch.releaseSlot(1);
  ok(e2.orch.ctdtStatus(j2).state === 'error' && e2.orch.getSlots()[0].side === null && !e2.ket.has(j2), 'giải phóng slot thủ công → việc đọc CTĐT dừng, xoá mật khẩu');
});

t('Khởi động lại: két còn mật khẩu → đơn giữ hàng đợi', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const run = cartOrder(e, { sid: 'ITITIU24007', at: Date.now() + MIN });
  await e.tick();
  ok(e.store.getOrder(run.id).status === 'running', 'một đơn đang chạy lúc tắt app');
  const a = cartOrder(e, { at: Date.now() + 2 * DAY, ram: false });
  const b = cartOrder(e, { sid: 'ITITIU24006', at: Date.now() + 2 * DAY, ram: false, ket: false });
  const boot = (protector) => {
    const store = new OrderStore(e.dir).load();
    const orch = new ChromeOrchestrator({ store, creds: new CredVault(), bb: recBb(), ket: Ket.open(e.kdir, protector), slotCount: 1, slotFactory: (id) => new FakeDriver(id), pollIntervalMs: 1e9, tickIntervalMs: 1e9 });
    return { store, orch };
  };
  let r = boot(testProtector('khac'));
  ok(r.store.getOrder(a.id).status === 'needs_attention', 'kho đánh dấu cần mật khẩu khi khởi động lại');
  await r.orch.init(); await r.orch.shutdown();
  ok(r.store.getOrder(a.id).status === 'needs_attention' && r.store.getOrder(a.id).needPassword, 'két khoá → vẫn cần nhập lại mật khẩu');
  e.store.updateOrder(a.id, { status: 'queued', needPassword: false });   // trạng thái trước khi tắt app (kho cũ trong RAM)
  r = boot(testProtector('s1'));
  await r.orch.init(); await r.orch.shutdown();
  const x = r.store.getOrder(a.id), y = r.store.getOrder(b.id);
  ok(x.status === 'queued' && !x.needPassword && !x.errorReason, 'két mở được, có mật khẩu → giữ hàng đợi');
  ok(y.status === 'needs_attention' && y.needPassword, 'két không có mật khẩu → cần nhập lại');
  const z = r.store.getOrder(run.id);
  ok(z.status === 'needs_attention' && z.needPassword, 'đơn đã giao cho slot trước khi tắt → để chủ dự án xem (không tự chạy lại)');
});

// ---- Kiểm tra mật khẩu 20:00 hôm trước (Task 11) ----
const LOGIN_OUT = {};      // tên đăng nhập → 'ok' | 'failed' | 'error' | 'working' (mặc định ok)
FakeDriver.prototype.checkLogin = async function (cred) { this.calls.push(['checkLogin', cred.user, Date.now()]); this.cur = cred.user; return { ok: cred.pass === PW }; };
FakeDriver.prototype.pollLogin = async function () { const o = LOGIN_OUT[this.cur] || 'ok'; return o === 'error' ? { phase: 'error', error: 'Edusoft lỗi' } : { phase: o }; };
const REG_AT = Date.parse('2027-01-13T08:00:00+07:00');
const atVn = (iso) => { skew = Date.parse(iso) - realNow(); };       // đặt đồng hồ giả
const checks = (e) => e.drivers.flatMap((d) => d.calls.filter((c) => c[0] === 'checkLogin').map((c) => ({ user: c[1], t: c[2], slot: d.slotId })));
const sids = ['ITITIU24001', 'ITITIU24002', 'ITITIU24003'];
for (const k of Object.keys(LOGIN_OUT)) delete LOGIN_OUT[k];

t('Tối hôm trước: mỗi đơn đã trả tiền thử đúng một lần, cách nhau ≥ 5 giây, không thử lại khi đã xong', async () => {
  const e = env({ slots: 3 });
  atVn('2027-01-12T19:59:00+07:00');
  const os = sids.map((sid) => cartOrder(e, { sid, at: REG_AT }));
  const unpaid = cartOrder(e, { sid: 'ITITIU24004', at: REG_AT, pay: 'unpaid', status: 'awaiting_payment' });
  await e.tick();
  ok(checks(e).length === 0, '19:59 chưa thử gì');
  atVn('2027-01-12T20:00:00+07:00');
  await e.tick();
  ok(checks(e).length === 1, '20:00: lần đăng nhập đầu tiên');
  await e.tick();
  ok(checks(e).length === 1, 'chưa đủ 5 giây → chưa đăng nhập lần hai (dù còn slot rảnh)');
  for (let i = 0; i < 8; i++) { skew += 5001; await e.tick(); }
  const c = checks(e);
  ok(c.length === 3 && new Set(c.map((x) => x.user)).size === 3, 'mỗi đơn đúng 1 lần: ' + c.map((x) => x.user).join());
  ok(c.every((x, i) => i === 0 || x.t - c[i - 1].t >= 5000), 'hai lần liền nhau cách ≥ 5 giây: ' + c.slice(1).map((x, i) => x.t - c[i].t).join());
  ok(!c.some((x) => x.user === 'ititiu24004'), 'đơn chưa trả tiền không bị thử');
  ok(os.every((o) => { const x = e.store.getOrder(o.id); return x.status === 'queued' && x.precheck === 'ok' && x.precheckAt > 0 && x.scheduledAt === REG_AT; }), 'mật khẩu đúng: đơn vẫn queued, ghi precheckAt, giờ chạy giữ nguyên');
  ok(e.drivers.every((d) => d.n('checkLogin') === 0 || d.calls.at(-1)[0] === 'reset'), 'xong là đăng xuất slot (resetSlot)');
  ok(e.orch.getSlots().every((s) => s.side === null), 'slot được giải phóng');
  skew += 60 * MIN; for (let i = 0; i < 3; i++) { skew += 6000; await e.tick(); }
  ok(checks(e).length === 3, 'sau này không kiểm tra lại đơn đã xong');
  const e2 = new ChromeOrchestrator({ store: e.store, creds: e.creds, bb: recBb(), ket: e.ket, slotCount: 1, slotFactory: (id) => new FakeDriver(id), pollIntervalMs: 1e9, tickIntervalMs: 1e9 });
  e2._planPrechecks(Date.now(), e.store.getConfig());
  ok(![...e2.side.values()].length, 'app khởi động lại: precheckAt còn trên đơn → không kiểm tra lại');
});

t('Chỉ đơn giỏ, ngày mai, khung 20:00–23:30 (giờ +07:00), kể cả khi máy lệch múi giờ', async () => {
  const e = env({ slots: 1 });
  const o = cartOrder(e, { at: REG_AT });
  const plain = e.store.createOrder({ kind: 'register', studentCode: 'ITITIU24005', rawPlanText: 'AA101: 01', scheduledAt: REG_AT }, { source: 'web', pay: { price: 1, payStatus: 'paid', paidAmount: 1 }, startStatus: 'queued' });
  e.creds.set(plain.id, 'ititiu24005', PW);
  atVn('2027-01-12T10:00:00+07:00'); await e.tick();
  ok(checks(e).length === 0, '10:00 sáng: chưa thử');
  atVn('2027-01-12T23:31:00+07:00'); await e.tick();
  ok(checks(e).length === 0, '23:31 không bắt đầu kiểm tra mới');
  atVn('2027-01-12T23:29:00+07:00'); e.orch.lastTick = 0; await e.tick();   // đồng hồ giả lùi lại → xoá mốc tick
  ok(checks(e).length === 1 && checks(e)[0].user === 'ititiu24001', '23:29 còn được bắt đầu; chỉ đơn giỏ ngày mai (không phải đơn dán kế hoạch, không phải đơn ngày kia)');
  ok(e.store.getOrder(plain.id).precheckAt === undefined, 'đơn dán kế hoạch không bị đụng');
  const far = cartOrder(e, { sid: 'ITITIU24006', at: REG_AT + DAY }); e.store.updateOrder(far.id, { regDate: '2027-01-14' });
  atVn('2027-01-13T20:30:00+07:00'); skew += 6000; await e.tick();       // 20:30 ngày 13: "ngày mai" là 14 → chỉ đơn ngày 14
  ok(checks(e).map((x) => x.user).join() === 'ititiu24001,ititiu24006', 'đơn ngày 14 được thử vào tối ngày 13, đơn ngày 13 (đã xong) không lặp lại');
});

t('Sai mật khẩu: cần xử lý, giờ chạy giữ nguyên, xoá két; khách nhập lại → vào hàng đợi lại, không chạy trước giờ', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  atVn('2027-01-12T20:00:00+07:00');
  const o = cartOrder(e, { at: REG_AT });
  LOGIN_OUT.ititiu24001 = 'failed';
  await e.tick(); await e.tick();
  const x = e.store.getOrder(o.id);
  ok(x.status === 'needs_attention' && x.needPassword === true && x.precheck === 'wrong', 'needs_attention + needPassword');
  ok(x.errorReason === 'Sai mật khẩu Edusoft (kiểm tra tối hôm trước) – khách cần nhập lại mật khẩu trên trang tra cứu', 'lý do đúng chữ');
  ok(x.scheduledAt === REG_AT && x.regDate === '2027-01-13', 'scheduledAt/regDate giữ nguyên');
  ok(!e.ket.has(o.id) && !e.creds.has(o.id), 'xoá mật khẩu sai khỏi két và RAM');
  skew += 20000; await e.tick(); skew += 20000; await e.tick();
  ok(checks(e).length === 1, 'không thử lại khi sai mật khẩu');
  LOGIN_OUT.ititiu24001 = 'ok';
  const r = await e.orch.retryOrder(o.id, {}, PW);
  ok(r.status === 'queued' && r.scheduledAt === REG_AT && !r.needPassword && e.ket.has(o.id), 'khách nhập lại: queued, CÙNG scheduledAt, két có mật khẩu mới');
  for (let i = 0; i < 3; i++) { skew += 7000; await e.tick(); }
  ok(e.drivers[0].n('dispatchJob') === 0 && checks(e).length === 2 && e.store.getOrder(o.id).precheck === 'ok' && e.store.getOrder(o.id).status === 'queued', 'Nh10: nhập lại mật khẩu lúc còn trong khung 20:00–23:30 → kiểm tra lại 1 lần (đúng), chưa giao slot');
  atVn('2027-01-13T07:58:00+07:00'); await e.tick();
  ok(e.drivers[0].n('dispatchJob') === 1, 'tới giờ mở cổng thì mới giao cho slot');
});

t('Q2: 20:00 hôm trước – đơn đã trả còn môn chưa có lớp → cảnh báo hộp đen (1 lần mỗi tối)', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);       // AA101 có lớp
  atVn('2027-01-12T19:59:00+07:00');
  const a = cartOrder(e, { at: REG_AT, items: [item('AA101'), item('CC101')] });
  cartOrder(e, { sid: 'ITITIU24002', at: REG_AT, items: [item('DD101')], pay: 'unpaid', status: 'awaiting_payment' });   // chưa trả tiền → không tính
  cartOrder(e, { sid: 'ITITIU24003', at: REG_AT, items: [item('AA101')] });                                               // đủ lớp
  const warn = () => e.bb.lines.filter((l) => l.startsWith('warn catalog') && l.includes('CHƯA có danh sách lớp'));
  await e.house();
  ok(warn().length === 0, '19:59: chưa cảnh báo');
  atVn('2027-01-12T20:00:00+07:00'); await e.house();
  ok(warn().length === 1 && warn()[0].includes('(CC101)') && !warn()[0].includes('DD101') && !warn()[0].includes('AA101') && warn()[0].includes(a.id), '20:00: cảnh báo đúng môn thiếu lớp (CC101) của đơn đã trả tiền, kèm mã đơn: ' + (warn()[0] || '').slice(0, 120));
  skew += 60000; await e.house(); skew += 3600e3; await e.house();
  ok(warn().length === 1, 'không lặp lại trong cùng tối');
  const e2 = env({ slots: 1 }); e2.store.setCatalog('HK2', POOL);
  atVn('2027-01-12T20:00:00+07:00');
  cartOrder(e2, { at: REG_AT, items: [item('AA101')] });
  await e2.house();
  ok(!e2.bb.lines.some((l) => l.includes('CHƯA có danh sách lớp')), 'đủ lớp → không cảnh báo');
});

t('Q2d: đơn có môn bị bỏ vì chưa có lớp kết thúc ở Cần xử lý (không phải Hoàn tất), liệt kê môn đó', async () => {
  const e = env({ slots: 1 });
  e.store.setCatalog('HK2', POOL);
  const o = cartOrder(e, { items: [item('AA101'), item('CC101')] });
  await e.tick();
  e.drivers[0].snap = snapOf({ phase: 'done', chosen: ['AA101'], progress: { done: 1, total: 1 } });
  await e.tick();
  const x = e.store.getOrder(o.id);
  ok(x.status === 'needs_attention' && /CC101/.test(x.errorReason) && x.missingCourses.some((m) => m.startsWith('CC101')), 'needs_attention, lý do + missingCourses ghi CC101 (chưa có danh sách lớp)');
});

t('Nh10: đổi ngày sau khi đã kiểm tra → tối hôm trước ngày mới kiểm tra lại', async () => {
  const e = env({ slots: 1 });
  atVn('2027-01-12T20:00:00+07:00');
  const o = cartOrder(e, { at: REG_AT });
  await e.tick(); await e.tick();
  ok(checks(e).length === 1 && e.store.getOrder(o.id).precheck === 'ok', 'kiểm tra lần 1 cho ngày 13: đúng');
  const x = await e.orch.changeRegDate(o.id, '2027-01-15');
  ok(x.regDate === '2027-01-15' && !x.precheckTries && !x.precheckAt, 'đổi ngày → xoá dấu đã kiểm tra');
  atVn('2027-01-14T20:00:00+07:00'); await e.tick(); await e.tick();
  ok(checks(e).length === 2 && e.store.getOrder(o.id).precheck === 'ok', 'tối 14 (hôm trước ngày mới) kiểm tra lại');
});

t('precheckEnabled=false: không kiểm tra đơn nào', async () => {
  const e = env({ slots: 2 });
  e.store.updateConfig({ precheckEnabled: false });
  atVn('2027-01-12T20:05:00+07:00');
  cartOrder(e, { at: REG_AT });
  for (let i = 0; i < 3; i++) { skew += 6000; await e.tick(); }
  ok(checks(e).length === 0 && ![...e.orch.side.values()].length, 'không có lần đăng nhập, không có việc phụ');
});

t('Lỗi Edusoft: thử lại đúng 1 lần, hết giờ 90 giây tính là lỗi; không bao giờ lần ba', async () => {
  const e = env({ slots: 1 });
  atVn('2027-01-12T20:00:00+07:00');
  const o = cartOrder(e, { at: REG_AT });
  LOGIN_OUT.ititiu24001 = 'working';
  await e.tick(); skew += 91000; await e.tick();
  let x = e.store.getOrder(o.id);
  ok(x.precheck === 'error' && x.status === 'queued' && x.precheckTries === 1, 'quá 90 giây → error, đơn vẫn queued');
  skew += 2 * MIN; await e.tick();
  ok(checks(e).length === 1, 'chưa tới 10 phút thì chưa thử lại');
  LOGIN_OUT.ititiu24001 = 'error';
  skew += 10 * MIN; await e.tick(); await e.tick();
  ok(checks(e).length === 2 && e.store.getOrder(o.id).precheckTries === 2 && e.store.getOrder(o.id).precheck === 'error', 'thử lại 1 lần, lại error');
  skew += 30 * MIN; await e.tick(); await e.tick();
  ok(checks(e).length === 2, 'không lần thứ ba');
  ok(e.store.getOrder(o.id).status === 'queued' && e.ket.has(o.id), 'lỗi Edusoft không làm hỏng đơn');
});

t('Slot giữ cho chủ dự án không bao giờ nhận kiểm tra; việc phụ không giữ slot khi đơn tới giờ', async () => {
  const e = env({ slots: 2 });
  await e.orch.reserveSlot(1, true);
  atVn('2027-01-12T20:00:00+07:00');
  cartOrder(e, { at: REG_AT });
  await e.tick();
  ok(e.drivers[0].n('checkLogin') === 0 && e.drivers[1].n('checkLogin') === 1, 'chỉ slot 2 (không giữ) đăng nhập kiểm tra');
  const e2 = env({ slots: 1 });
  await e2.orch.reserveSlot(1, true);
  atVn('2027-01-12T20:00:00+07:00');
  cartOrder(e2, { at: REG_AT });
  for (let i = 0; i < 3; i++) { skew += 6000; await e2.tick(); }
  ok(checks(e2).length === 0, 'chỉ có slot giữ → không kiểm tra');
});

(async () => {
  for (const [name, fn] of tests) {
    console.log('— ' + name);
    try { await fn(); } catch (e) { failN++; console.log('  ✗ LỖI', e && e.stack); }
  }
  // Không tệp nào, không dòng hộp đen nào chứa mật khẩu dạng rõ
  const leaks = [];
  for (const d of dirs) for (const f of fs.readdirSync(d, { recursive: true })) {
    const p = path.join(d, f); if (fs.statSync(p).isFile() && fs.readFileSync(p).includes(PW)) leaks.push(p);
  }
  ok(leaks.length === 0, 'không tệp nào trong data chứa mật khẩu' + (leaks.length ? ': ' + leaks.join(', ') : ''));
  ok(!allBb.flat().some((l) => l.includes(PW)), 'hộp đen không chứa mật khẩu');
  for (const v of vaults) v.clear();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  Date.now = realNow;
  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
  process.exit(failN ? 1 : 0);
})();
