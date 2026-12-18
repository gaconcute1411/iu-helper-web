'use strict';
// Kiểm thử Việc 7: API web khách cho luồng giỏ hàng – đọc CTĐT, báo giá, thanh toán theo ngày, đổi ngày, xoá mật khẩu.
// Không cần Chrome: slot giả đọc CTĐT xong ngay. Chạy: node tests/unit_gio_api.js
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), os = require('node:os');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { Ket, testProtector } = require(path.join(APP, 'ket'));
const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
const { createServers } = require(path.join(APP, 'server'));
const { BlackBox } = require(path.join(APP, 'blackbox'));
const { parseRegDate } = require(path.join(APP, 'regdate'));
const { quoteCart } = require(path.join(APP, 'cart'));
const { memoFor } = require(path.join(APP, 'vietqr'));

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const PW = 'Mk-Khach#Rieng-2026';
const DAY = 864e5;
const TMP = process.env.IUH_TEST_TMP || os.tmpdir();
const vnDay = (d) => new Date(Date.now() + 7 * 3600e3 + d * DAY).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROW_KEYS = ['code', 'done', 'failed', 'group', 'name', 'tc', 'term', 'year'];

// Slot giả: luôn chạy, đọc CTĐT xong ngay, có thêm trường thừa để kiểm máy chủ lọc bớt
class FakeDriver {
  constructor(id) { this.slotId = id; this.reads = 0; }
  isRunning() { return true; }
  async start() {} async stop() {} async focus() {} async resetSlot() {}
  async captureArtifact(p) { return p; } async callExtension() { return {}; }
  async dispatchJob() { return { ok: true, armed: true }; } async dispatchSurvey() { return { ok: true }; }
  async pollStatus() { return { phase: 'armed', progress: { done: 0, total: 1 }, chosen: [], missing: [], problems: [], lockedGroupMismatches: [], logs: [], errorReason: '' }; }
  async pollSurvey() { return { phase: 'working', results: [], logs: [] }; }
  async readCtdt() { this.reads++; return { ok: true }; }
  async pollCtdt() {
    return { phase: 'done', sem: '2026-2', rows: [
      { code: 'AA101IU', name: 'Môn A', tc: 3, year: 1, term: 1, group: '', done: true, failed: false, prereq: 'XX', diem: '9.5' },
      { code: 'BB202IU', name: 'Môn B', tc: 4, year: 2, term: 1, group: '0101', done: false, failed: true, diem: '3.0' },
      { code: 'CC303IU', name: 'Môn C', tc: 3, year: 2, term: 2, group: '', done: false, failed: false }] };
  }
  async collect() { return { ok: true }; } async pollCollect() { return { phase: 'working', done: 0, total: 0 }; }
}
function sealFor(vault, sid, pw, t = Date.now()) {
  const key = crypto.createPublicKey({ key: Buffer.from(vault.publicKeySpki, 'base64'), format: 'der', type: 'spki' });
  return crypto.publicEncrypt({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(JSON.stringify({ u: sid, p: pw, t }))).toString('base64');
}
const bodies = [];
async function call(port, p, body, { ip = '203.0.113.5', method, headers = {} } = {}) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, body === undefined ? { method: method || 'GET', headers: { 'CF-Connecting-IP': ip, ...headers } }
    : { method: method || 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...headers }, body: JSON.stringify(body) });
  const text = await r.text(); bodies.push(text);
  let json = null; try { json = JSON.parse(text); } catch (_) {}
  return { status: r.status, h: r.headers, body: json };
}
const mk = (code, g, day, start, extra = {}) => ({ code, name: code + ' lớp', group: g, tth: '', classCode: 'C' + code + g, size: '60', cl: '10', room: 'A1.' + g, lecturer: 'GV ' + g, sessions: [[day, start, 3]], ...extra });
const it = (code, kind = 'main', tc = 3) => ({ code, name: 'Môn ' + code, tc, kind });

(async () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'gio-api-'));
  const store = new OrderStore(dir).load();
  const bb = new BlackBox(dir, { appVersion: 'test' });
  const creds = new CredVault();
  BlackBox.addScrubber((t) => creds.scrub(t));
  const ket = Ket.open(path.join(dir, 'ket'), testProtector('gio-api'));
  const orch = new ChromeOrchestrator({ store, creds, bb, ket, slotCount: 1, slotFactory: (id) => new FakeDriver(id), pollIntervalMs: 50, tickIntervalMs: 50 });
  // Danh sách lớp: AA101IU 2 nhóm, BB202IU 1 nhóm, CC303IU không có lớp (máy tự xếp lúc mở cổng)
  const pool = { AA101IU: [mk('AA101IU', '01', 'Hai', 1), mk('AA101IU', '02', 'Ba', 4)], BB202IU: [mk('BB202IU', '01', 'Hai', 1, { lecturer: 'GV B' })] };
  // Giỏ "khó": 13 môn × 4 nhóm + 2 môn luôn trùng nhau → bộ xếp lịch phải duyệt hết (hàng chục giây) → máy chủ không được treo
  const DAYS = ['Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy'];
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const heavy = [];
  for (let i = 0; i < 13; i++) { const c = 'HV' + (100 + i) + 'IU'; heavy.push(c); pool[c] = Array.from({ length: 4 }, (_, g) => mk(c, String(g + 1).padStart(2, '0'), DAYS[Math.floor(rnd() * 6)], 1 + 3 * Math.floor(rnd() * 5))); }
  for (const c of ['ZZ100IU', 'ZZ200IU']) { heavy.push(c); pool[c] = Array.from({ length: 6 }, (_, g) => ({ ...mk(c, '01', 'Hai', 1), tth: String(g + 1), sessions: [['Hai', 1, 3], [DAYS[g % 6], 13, 3]] })); }
  // Giỏ lớn nhưng xếp được: 8 môn × 5 nhóm (ước lượng > 3e5 nút → tính trong luồng phụ), nhóm 01 của mọi môn không trùng nhau
  const wk = [];
  for (let i = 0; i < 8; i++) { const c = 'WK' + (100 + i) + 'IU'; wk.push(c); pool[c] = Array.from({ length: 5 }, (_, g) => mk(c, String(g + 1).padStart(2, '0'), g ? DAYS[Math.floor(rnd() * 6)] : DAYS[i % 6], g ? 1 + 3 * Math.floor(rnd() * 5) : 1 + 3 * Math.floor(i / 6))); }
  store.setCatalog('HK2 2026-2027', pool);
  const srv = createServers({ store, orchestrator: orch, creds, bb, ket, dashboardPort: 0, publicPort: 0, cartWorkMs: 1500 });
  await srv.start();
  const D = srv.dashboardPort, P = srv.publicPort;
  const HOOK = 'khoa-webhook-thu-nghiem-123456';
  await call(D, '/api/config', { pricePerCourse: 100000, pricePerImprove: 50000, bankBin: '970436', bankAccount: '0123456789', bankHolder: 'NGUYEN VAN A', bankLabel: 'Vietcombank', payWebhookSecret: HOOK }, { method: 'PATCH' });
  const sepay = (id, amount, content) => ({ id, gateway: 'Vietcombank', transactionDate: '2026-12-18 14:02:37', accountNumber: '0123456789', code: null, content, transferType: 'in', transferAmount: amount, referenceCode: 'FT' + id, description: '' });
  const hook = (body) => call(P, '/api/pay/webhook', body, { ip: '203.0.113.200', headers: { Authorization: 'Apikey ' + HOOK } });
  const form = { consent: true, elapsed: 4000, turnstile: '', website: '' };
  const readCtdt = (sid, ip, extra = {}) => call(P, '/api/ctdt/read', { ...form, studentCode: sid, sealed: sealFor(creds, sid, PW), ...extra }, { ip });
  const checkout = (sid, items, regDate, extra = {}, ip = '198.51.100.10') => call(P, '/api/checkout', { ...form, studentCode: sid, items, regDate, confirmDate: true, sealed: sealFor(creds, sid, PW), contact: 'zalo 0900', ...extra }, { ip });
  let o;
  const bans = async () => (await call(D, '/api/security')).body.bans.map((b) => b.ip);
  const secEvents = async (re) => (await call(D, '/api/security')).body.events.filter((e) => re.test(e.msg)).length;
  try {
    console.log('— /api/info');
    let r = await call(P, '/api/info');
    ok(r.status === 200 && r.body.prices.course === 100000 && r.body.prices.improve === 50000 && 'register' in r.body.prices && 'survey' in r.body.prices, 'prices có course/improve (giữ register/survey)');
    ok(r.body.ctdtRead === true && r.body.cartPayMin === 30 && r.body.dailyCap === 25, 'ctdtRead, cartPayMin 30, dailyCap 25');

    console.log('— Đọc CTĐT tự động');
    await call(D, '/api/config', { ctdtReadEnabled: false }, { method: 'PATCH' });
    r = await readCtdt('ITITIU24001', '198.51.100.1');
    ok(r.status === 503 && typeof r.body.error === 'string' && r.body.error.length > 0, 'tính năng tắt → 503 kèm lý do');
    ok((await call(P, '/api/info')).body.ctdtRead === false, '/api/info báo ctdtRead=false');
    await call(D, '/api/config', { ctdtReadEnabled: true }, { method: 'PATCH' });
    r = await readCtdt('ITITIU24001', '198.51.100.1', { consent: false });
    ok(r.status === 400, 'chưa tích đồng ý → 400');
    r = await readCtdt('ITITIU24001', '198.51.100.1', { sealed: sealFor(creds, 'ITITIU24009', PW) });
    ok(r.status === 400 && /mã hoá/.test(r.body.error), 'gói mật khẩu của MSSV khác → 400');
    r = await readCtdt('ITITIU24001', '198.51.100.1', { website: 'http://spam' });
    ok(r.status === 400, 'bẫy bot → 400');
    r = await readCtdt('ITITIU24001', '198.51.100.1');
    ok(r.status === 202 && /^CTDT-/.test(r.body.jobId) && /^[0-9a-f]{32}$/.test(r.body.token), '202 {jobId, token 128 bit}');
    const job = r.body;
    ok(ket.has(job.jobId), 'mật khẩu đọc CTĐT nằm trong két (mã hoá)');
    r = await call(P, '/api/ctdt/status', { jobId: job.jobId, token: '0'.repeat(32) }, { ip: '198.51.100.2' });
    ok(r.status === 404, 'sai mã đọc CTĐT → 404');
    ok(await secEvents(/Sai mã đọc CTĐT/) === 1, 'sai mã đọc CTĐT được ghi (guard.fail)');
    let st = null;
    for (let i = 0; i < 60; i++) { st = await call(P, '/api/ctdt/status', { jobId: job.jobId, token: job.token }, { ip: '198.51.100.1' }); if (st.body && st.body.state === 'done') break; await sleep(50); }
    ok(st.status === 200 && st.body.state === 'done' && st.body.studentCode === 'ITITIU24001' && st.body.sem === '2026-2' && st.body.ahead === 0, 'đọc xong: state done, MSSV, học kỳ');
    ok(st.body.rows.length === 3 && st.body.rows.every((x) => JSON.stringify(Object.keys(x).sort()) === JSON.stringify(ROW_KEYS)), 'rows chỉ gồm code, name, tc, group, done, failed, year, term');
    ok(st.body.rows[0].done === true && st.body.rows[1].failed === true && st.body.rows[1].group === '0101' && !JSON.stringify(st.body).includes('9.5'), 'giữ trạng thái học, bỏ điểm/trường thừa');
    const vn = new Date(Date.now() + 7 * 3600e3), startY = vn.getUTCMonth() + 1 >= 8 ? vn.getUTCFullYear() : vn.getUTCFullYear() - 1;
    ok(st.body.cohort === 2024 && st.body.studyYear === startY - 2024 + 1, `cohort 2024, studyYear ${startY - 2024 + 1} (theo năm học hiện tại)`);
    ok(!('error' in st.body) && !('token' in st.body), 'không trả lỗi/mã khi đọc xong');
    ok((await call(P, '/api/ctdt/status', { jobId: 'CTDT-0000000000000000', token: job.token }, { ip: '198.51.100.3' })).status === 404 && await secEvents(/Sai mã đọc CTĐT/) === 1, 'job không tồn tại (vd app vừa khởi động lại) → 404, không tính đáng ngờ');

    console.log('— Nh6: MSSV đang được đăng ký trên slot → không đọc CTĐT');
    const busyO = store.createOrder({ kind: 'register', studentCode: 'ITITIU24050', cart: [it('AA101IU')], regDate: vnDay(3), parsedPlan: [{ code: 'AA101IU', name: 'x', options: [] }], scheduledAt: parseRegDate(vnDay(3), Date.now()).scheduledAt },
      { source: 'web', pay: { price: 100000, payStatus: 'paid', paidAmount: 100000 }, startStatus: 'queued' });
    store.updateOrder(busyO.id, { status: 'running' });
    r = await readCtdt('ITITIU24050', '198.51.100.70');
    ok(r.status === 409 && /đang được máy đăng ký/.test(r.body.error), 'đơn của MSSV đang chạy → 409 kèm câu tiếng Việt');
    store.updateOrder(busyO.id, { status: 'done' });
    for (let i = 0; i < 3; i++) r = await readCtdt('ITITIU24050', '198.51.100.7' + (1 + i));
    ok(r.status === 202, 'chạy xong → đọc được, lần bị từ chối không trừ vào 3 lượt/ngày của MSSV');

    console.log('— Giới hạn đọc CTĐT (không chặn IP)');
    for (let i = 0; i < 2; i++) r = await readCtdt('ITITIU24001', '198.51.100.' + (20 + i));
    ok(r.status === 202, 'MSSV đọc lần 2, 3 trong ngày → vẫn nhận');
    r = await readCtdt('ITITIU24001', '198.51.100.30');
    ok(r.status === 429 && /3 lần/.test(r.body.error), 'MSSV đọc lần 4 trong ngày → 429 kèm lý do');
    const shared = '100.64.1.1';
    for (let i = 0; i < 10; i++) { r = await readCtdt('IELSIU25' + String(100 + i), shared); if (r.status !== 202) break; }
    ok(r.status === 202, 'cùng IP 10 lần/giờ (10 MSSV) → nhận đủ');
    r = await readCtdt('IELSIU25200', shared);
    ok(r.status === 429 && /10 lần/.test(r.body.error), 'lần thứ 11 trong giờ từ cùng IP → 429 kèm lý do');
    ok(!(await bans()).includes(shared) && (await call(P, '/api/info', undefined, { ip: shared })).status === 200, 'IP quá lượt đọc CTĐT KHÔNG bị chặn');

    console.log('— Báo giá giỏ');
    const D1 = vnDay(5), D2 = vnDay(6), D3 = vnDay(9), D4 = vnDay(12);
    const items = [it('AA101IU'), it('BB202IU', 'main', 4), it('CC303IU', 'improve')];
    const asMain = (list) => list.map((i) => ({ ...i, kind: 'main' }));
    const expect = quoteCart({ items: asMain(items), pool, cfg: store.getConfig() });
    r = await call(P, '/api/cart/quote', { items, regDate: D1, amount: 1 });
    ok(r.status === 200 && r.body.amount === 300000 && r.body.amount === expect.amount && r.body.items[2].kind === 'main', 'N1: tiền do máy chủ tính; không có phiên Đọc CTĐT → "cải thiện" tính như môn chính (3 × 100.000đ), bỏ qua amount trình duyệt gửi');
    ok(r.body.totalTc === 10 && r.body.clash === false && r.body.auto.join() === 'CC303IU' && r.body.items[2].hasClasses === false, 'tổng TC, môn chưa có lớp vào auto');
    ok(r.body.picks && r.body.picks.AA101IU.group === '02' && r.body.picks.BB202IU.lecturer === 'GV B' && JSON.stringify(Object.keys(r.body.picks.AA101IU).sort()) === JSON.stringify(['code', 'group', 'lecturer', 'name', 'room', 'sessions', 'tth']), 'picks không trùng giờ, đúng trường hợp đồng');
    ok(r.body.regDate.ok === true && r.body.regDate.label === parseRegDate(D1, Date.now()).label && r.body.regDate.scheduledAt === parseRegDate(D1, Date.now()).scheduledAt && r.body.capLeft === 25, 'regDate ok + label + capLeft');
    r = await call(P, '/api/cart/quote', { items, regDate: vnDay(-1) });
    ok(r.status === 200 && r.body.regDate.ok === false && /đã qua/.test(r.body.regDate.error) && !('capLeft' in r.body), 'ngày đã qua → regDate.ok=false kèm lý do');
    r = await call(P, '/api/cart/quote', { items });
    ok(r.status === 200 && !('regDate' in r.body), 'không gửi ngày → không có regDate');
    ok((await call(P, '/api/cart/quote', { items: [it('AA101IU'), it('aa101iu')] })).status === 400, 'trùng mã môn → 400');
    ok((await call(P, '/api/cart/quote', { items: Array.from({ length: 16 }, (_, i) => it('QQ' + (100 + i) + 'IU')) })).status === 400, '16 môn → 400');
    ok((await call(P, '/api/cart/quote', { items: [it('IS 103')] })).status === 400, 'mã môn sai dạng → 400');
    ok((await call(P, '/api/cart/quote', { items: [{ ...it('AA101IU'), kind: 'vip' }] })).status === 400, 'loại môn lạ → 400');
    ok((await call(P, '/api/cart/quote', { items: 'AA101IU' })).status === 400, 'items không phải mảng → 400');

    console.log('— N1: môn cải thiện chỉ khi máy chủ xác nhận "đã học" từ lần Đọc CTĐT');
    const ev0 = await secEvents(/Sai mã đọc CTĐT/);
    const impItems = [it('AA101IU', 'improve'), it('BB202IU', 'improve', 4)];
    r = await call(P, '/api/cart/quote', { items: impItems, ctdtJobId: job.jobId, token: job.token });
    ok(r.status === 200 && r.body.amount === 150000 && r.body.items[0].kind === 'improve' && r.body.items[1].kind === 'main', 'phiên hợp lệ: AA101IU đã học → giá cải thiện 50.000đ; BB202IU (rớt) → giá môn chính');
    r = await call(P, '/api/cart/quote', { items: impItems, ctdtJobId: job.jobId, token: 'e'.repeat(32) }, { ip: '198.51.100.41' });
    ok(r.status === 200 && r.body.amount === 200000 && r.body.items.every((x) => x.kind === 'main') && await secEvents(/Sai mã đọc CTĐT/) === ev0, 'mã phiên sai → tính môn chính, không tính đáng ngờ (báo giá gọi liên tục)');
    r = await call(P, '/api/cart/quote', { items: impItems, ctdtJobId: 'CTDT-abc', token: job.token });
    ok(r.status === 200 && r.body.amount === 200000, 'mã phiên sai dạng → tính môn chính');
    await call(D, '/api/config', { pricePerImprove: 0 }, { method: 'PATCH' });
    r = await call(P, '/api/cart/quote', { items: impItems, ctdtJobId: job.jobId, token: job.token });
    ok(r.body.amount === 200000, 'giá cải thiện để trống (0) → môn cải thiện tính giá môn chính, không miễn phí');
    await call(D, '/api/config', { pricePerImprove: 50000 }, { method: 'PATCH' });
    r = await checkout('ITITIU24031', [it('AA101IU', 'improve')], D1, { ctdtJobId: job.jobId, token: job.token }, '198.51.100.42');
    o = r.status === 201 ? store.getOrder(r.body.id) : null;
    ok(o && o.price === 100000 && o.cart[0].kind === 'main' && ket.has(job.jobId), 'gói mật khẩu mới + phiên Đọc CTĐT của MSSV khác → không dùng phiên đó: tính môn chính, két của phiên giữ nguyên');

    console.log('— Giỏ "khó" không làm treo máy chủ');
    const heavyItems = heavy.map((c) => it(c));
    const t0 = Date.now();
    const pq = call(P, '/api/cart/quote', { items: heavyItems });
    await sleep(100);
    const ti = Date.now(); r = await call(P, '/api/info', undefined, { ip: '198.51.100.99' }); const infoMs = Date.now() - ti;
    ok(r.status === 200 && infoMs < 400, `máy chủ vẫn trả lời trong lúc tính giỏ khó (${infoMs} ms)`);
    r = await pq;
    ok(r.status === 200 && r.body.clash === true && r.body.picks === null && r.body.amount === 1500000 && Date.now() - t0 < 6000, `giỏ khó: dừng sau giới hạn thời gian, báo trùng giờ (${Date.now() - t0} ms)`);
    r = await checkout('ITITIU24077', heavyItems, D4, {}, '198.51.100.77');
    o = r.status === 201 ? store.getOrder(r.body.id) : null;
    ok(o && o.parsedPlan.length === heavyItems.length && o.parsedPlan.filter((c) => c.options.length).length === heavyItems.length, 'thanh toán giỏ khó → 201 (spec: trùng giờ chỉ cảnh báo), kế hoạch tham lam đủ mọi môn');
    const wkItems = wk.map((c) => it(c)), wkExpect = quoteCart({ items: wkItems, pool, cfg: store.getConfig() });
    r = await call(P, '/api/cart/quote', { items: wkItems });
    ok(r.status === 200 && r.body.clash === false && wk.every((c) => r.body.picks[c] && r.body.picks[c].group === wkExpect.picks[c].group && r.body.picks[c].tth === wkExpect.picks[c].tth), 'giỏ lớn xếp được (luồng phụ): picks giống hệt quoteCart');
    r = await checkout('ITITIU24078', wkItems, vnDay(40), {}, '198.51.100.78');
    o = r.status === 201 ? store.getOrder(r.body.id) : null;
    ok(o && o.price === 800000 && o.parsedPlan.length === 8 && o.parsedPlan.every((p) => p.options.length >= 1), 'thanh toán giỏ lớn: kế hoạch dựng trong luồng phụ, đủ nhóm cho 8 môn');
    r = await checkout('ITITIU24079', items, vnDay(41), { ctdtJobId: 'CTDT-0123456789abcdef', token: 'a'.repeat(32) }, '198.51.100.79');
    ok(r.status === 201 && await secEvents(/Sai mã đọc CTĐT/) === 1, 'có gói mật khẩu mới + phiên Đọc CTĐT cũ (app khởi động lại) → vẫn nhận, không tính đáng ngờ');

    console.log('— Thanh toán');
    const n0 = store.listOrders().length;
    console.log('— Q1: chưa có giá / chưa có tài khoản nhận tiền → không nhận đơn giỏ');
    await call(D, '/api/config', { pricePerCourse: 0 }, { method: 'PATCH' });
    r = await checkout('ITITIU24030', items, D1, {}, '198.51.100.40');
    ok(r.status === 503 && r.body.error === 'Chưa mở nhận đơn đăng ký – vui lòng quay lại sau.' && store.listOrders().length === n0, 'Q1: giá mỗi môn 0 → 503 "Chưa mở nhận đơn đăng ký", không tạo đơn miễn phí');
    ok((await call(P, '/api/info')).body.cartClosed === true, 'Q1: /api/info cartClosed = true');
    ok(/giá mỗi môn đang là 0/.test((await call(D, '/api/status')).body.cartWarn), 'Q1: bảng điều khiển có băng đỏ (cartWarn)');
    await call(D, '/api/config', { pricePerCourse: 100000, bankAccount: '' }, { method: 'PATCH' });
    r = await checkout('ITITIU24030', items, D1, {}, '198.51.100.40');
    ok(r.status === 503 && /Chưa mở nhận đơn/.test(r.body.error) && store.listOrders().length === n0, 'Q1: thiếu tài khoản ngân hàng → 503, không tạo đơn');
    ok(/thiếu ngân hàng/.test((await call(D, '/api/status')).body.cartWarn) && (await call(P, '/api/info')).body.cartClosed === true, 'Q1: cartWarn nêu thiếu ngân hàng, web đóng bước thanh toán');
    await call(D, '/api/config', { bankAccount: '0123456789' }, { method: 'PATCH' });
    r = await call(P, '/api/orders', { ...form, kind: 'register', studentCode: 'ITITIU24032', rawPlanText: 'AA101IU: 01', sealed: sealFor(creds, 'ITITIU24032', PW) }, { ip: '198.51.100.43' });
    ok(r.status === 400 && /mã đơn/.test(r.body.error) && store.listOrders().length === n0, 'Q1: luồng đơn cũ /api/orders (đăng ký, không mã đơn) khi giá đơn đăng ký = 0 → 400, không tạo đơn miễn phí');
    ok((await call(P, '/api/info')).body.cartClosed === false && (await call(D, '/api/status')).body.cartWarn === '', 'Q1: đủ giá + ngân hàng → mở (cartClosed false, không có băng đỏ)');
    r = await checkout('ITITIU24002', items, D1, { confirmDate: false });
    ok(r.status === 400 && /xác nhận ngày/.test(r.body.error) && store.listOrders().length === n0, 'thiếu confirmDate → 400 "xác nhận ngày", không tạo đơn');
    r = await checkout('ITITIU24002', items, vnDay(-2));
    ok(r.status === 400 && /đã qua/.test(r.body.error) && store.listOrders().length === n0, 'ngày đã qua → 400, không tạo đơn');
    r = await checkout('ITITIU24002', items, D1, { sealed: undefined });
    ok(r.status === 400 && store.listOrders().length === n0, 'không có mật khẩu (sealed/ctdtJobId) → 400');
    r = await checkout('ITITIU24002', items, D1, { consent: false });
    ok(r.status === 400 && store.listOrders().length === n0, 'chưa đồng ý → 400');
    r = await checkout('ITITIU24002', [], D1);
    ok(r.status === 400 && store.listOrders().length === n0, 'giỏ trống → 400');
    ket.keyError = 'thử két khoá';
    r = await checkout('ITITIU24002', items, D1);
    ok(r.status === 503 && store.listOrders().length === n0, 'két không mở được → 503, không nhận tiền');
    ket.keyError = null;
    r = await checkout('ITITIU24002', items, D1, { amount: 1, price: 1 });
    ok(r.status === 201 && r.body.id && r.body.token && r.body.order && r.body.order.id === r.body.id, '201 {id, token, order}');
    const c1 = r.body;
    ok(c1.payment.qr.startsWith('000201') && c1.payment.amount === expect.amount && c1.payment.total === expect.amount && c1.payment.received === 0, 'payment.qr bắt đầu 000201, amount khớp quoteCart (bỏ qua giá trình duyệt)');
    ok(c1.payment.memo === memoFor(c1.id) && c1.payment.bank === 'Vietcombank' && c1.payment.account === '0123456789' && c1.payment.holder === 'NGUYEN VAN A', 'memo, ngân hàng, STK, chủ TK');
    ok(c1.payment.expiresAt === store.getOrder(c1.id).createdAt + 30 * 60000, 'hạn thanh toán 30 phút (cartPayExpireMin)');
    ok(c1.scheduledLabel === parseRegDate(D1, Date.now()).label, 'scheduledLabel = nhãn ngày');
    o = store.getOrder(c1.id);
    const sch1 = parseRegDate(D1, Date.now()).scheduledAt;
    ok(o.status === 'awaiting_payment' && o.price === 300000 && o.cart[2].kind === 'main' && o.regDate === D1 && o.scheduledAt === sch1 && o.cart.length === 3 && o.parsedPlan.length === 3, 'đơn chờ thanh toán, giá, ngày, giờ chạy 08:00, giỏ, kế hoạch');
    ok(o.parsedPlan.find((p) => p.code === 'AA101IU').options[0].group === '02' && o.parsedPlan.find((p) => p.code === 'CC303IU').options.length === 0, 'kế hoạch dựng từ danh sách lớp (môn chưa có lớp: options rỗng)');
    ok(o.ketUntil === sch1 + 3 * DAY && ket.list().some((x) => x.orderId === c1.id && x.deleteAfter === sch1 + 3 * DAY), 'két giữ mật khẩu tới 3 ngày sau 08:00 ngày đăng ký');
    ok(ket.get(c1.id) && ket.get(c1.id).pass === PW && ket.get(c1.id).user === 'ititiu24002', 'két mở ra đúng MSSV + mật khẩu');
    ok(c1.order.passwordHeld === true && c1.order.regDate === D1 && c1.order.regLabel === c1.scheduledLabel && c1.order.wrongDate === false && c1.order.paidAmount === 0, 'publicView: passwordHeld, regDate, regLabel, wrongDate, paidAmount');
    ok(JSON.stringify(c1.order.cart) === JSON.stringify(asMain(items).map(({ code, name, tc, kind }) => ({ code, name, tc, kind }))), 'publicView.cart (loại môn theo máy chủ)');
    r = await checkout('ITITIU24002', items, D2);
    ok(r.status === 409 && /chưa xong/.test(r.body.error), 'MSSV đã có đơn chưa xong → 409');

    console.log('— Dùng mật khẩu đã đọc CTĐT');
    r = await checkout('ITITIU24009', items, D1, { sealed: undefined, ctdtJobId: job.jobId, token: job.token });
    ok(r.status === 400 && store.listOrders().length === n0 + 1, 'MSSV khác với phiên đọc CTĐT → 400');
    r = await checkout('ITITIU24001', items, D1, { sealed: undefined, ctdtJobId: job.jobId, token: 'f'.repeat(32) }, '198.51.100.50');
    ok(r.status === 400 && await secEvents(/Sai mã đọc CTĐT/) === 2, 'sai mã phiên đọc CTĐT → 400, ghi đáng ngờ');
    const jItems = [it('AA101IU', 'improve'), it('BB202IU', 'main', 4), it('CC303IU', 'improve')];
    const jq = await call(P, '/api/cart/quote', { items: jItems, regDate: D1, ctdtJobId: job.jobId, token: job.token });
    r = await checkout('ITITIU24001', jItems, D1, { sealed: undefined, ctdtJobId: job.jobId, token: job.token });
    ok(r.status === 201, 'ctdtJobId + token đúng → 201 không cần nhập lại mật khẩu');
    const c2 = r.body;
    ok(jq.body.amount === 250000 && store.getOrder(c2.id).price === jq.body.amount && c2.payment.amount === jq.body.amount, 'N1: báo giá và thanh toán cùng số tiền (AA101IU cải thiện 50.000đ + 2 môn chính)');
    ok(store.getOrder(c2.id).cart.map((c) => c.kind).join() === 'improve,main,main', 'N1: giỏ lưu trong đơn theo loại máy chủ xác nhận (CC303IU chưa học → main)');
    ok(!ket.has(job.jobId) && ket.get(c2.id) && ket.get(c2.id).pass === PW && !creds.has(job.jobId), 'mục két chuyển từ jobId sang mã đơn');
    ok(ket.list().find((x) => x.orderId === c2.id).deleteAfter === sch1 + 3 * DAY, 'hạn két theo ngày đăng ký');
    await call(P, '/api/lookup/delete', { id: c2.id, token: c2.token });
    r = await checkout('ITITIU24001', items, D1, { sealed: undefined, ctdtJobId: job.jobId, token: job.token });
    ok(r.status === 400 && /mật khẩu/.test(r.body.error), 'phiên đọc CTĐT đã dùng (không còn mật khẩu) → 400 yêu cầu nhập mật khẩu');

    console.log('— Thứ tự trong ngày, thanh toán một phần, webhook');
    r = await hook(sepay(201, 100000, 'MBVCB.' + memoFor(c1.id)));
    ok(r.body.results[0].status === 'partial', 'chuyển thiếu → partial');
    r = await call(P, '/api/lookup', { id: c1.id, token: c1.token });
    let pv = r.body.order;
    ok(pv.status === 'awaiting_payment' && pv.paidAmount === 100000 && pv.payment.amount === 200000 && pv.payment.total === 300000 && pv.payment.received === 100000, 'payment.amount = còn phải trả, total, received');
    ok(pv.payment.qr.includes('5406200000') && !pv.payment.qr.includes('5406300000'), 'QR mã hoá đúng phần còn thiếu');
    r = await hook(sepay(202, 200000, memoFor(c1.id)));
    r = await call(P, '/api/lookup', { id: c1.id, token: c1.token });
    pv = r.body.order;
    ok(pv.status === 'queued' && pv.payStatus === 'paid' && pv.regLabel === parseRegDate(D1, Date.now()).label && pv.payment === null, 'webhook đủ tiền → queued, paid, regLabel đúng');
    ok(pv.ahead === 0, 'đơn trả tiền đầu tiên của ngày: ahead 0');
    r = await checkout('ITITIU24003', items, D1, {}, '198.51.100.11');
    const c3 = r.body;
    await call(D, `/api/orders/${c3.id}/free`, {});
    ok((await call(P, '/api/lookup', { id: c3.id, token: c3.token })).body.order.ahead === 1, 'đơn trả sau cùng ngày: ahead 1 (ai đặt trước chạy trước)');

    console.log('— Suất mỗi ngày (dailyCap = 1), đặt song song');
    await call(D, '/api/config', { dailyCap: 1 }, { method: 'PATCH' });
    const [ra, rb] = await Promise.all([checkout('ITITIU24004', items, D2, {}, '198.51.100.12'), checkout('ITITIU24005', items, D2, {}, '198.51.100.13')]);
    ok([ra.status, rb.status].sort().join() === '201,409', `hai khách cùng lúc khi còn 1 suất → một 201, một 409 (${ra.status}, ${rb.status})`);
    const lose = ra.status === 409 ? ra : rb, win = ra.status === 201 ? ra : rb;
    ok(/hết suất/.test(lose.body.error) && store.listOrders({ regDate: D2 }).length === 1, 'đơn thứ hai nhận 409 "hết suất", chỉ một đơn được tạo');
    r = await call(P, '/api/cart/quote', { items, regDate: D2 });
    ok(r.body.capLeft === 0, 'capLeft = 0 (đơn đang chờ trả tiền giữ suất)');
    await hook(sepay(203, 300000, memoFor(win.body.id)));
    ok(store.getOrder(win.body.id).payStatus === 'paid', 'đơn thắng đã trả tiền (webhook)');
    r = await checkout('ITITIU24006', items, D2, {}, '198.51.100.14');
    ok(r.status === 409 && /hết suất/.test(r.body.error), 'ngày đã đủ đơn trả tiền → 409 hết suất');
    const [s1, s2] = await Promise.all([checkout('ITITIU24008', items, D3, {}, '198.51.100.15'), checkout('ITITIU24008', items, D4, {}, '198.51.100.16')]);
    ok([s1.status, s2.status].sort().join() === '201,409' && store.listOrders({ studentCode: 'ITITIU24008' }).length === 1, `cùng MSSV hai tab song song → một 201, một 409 (${s1.status}, ${s2.status})`);
    const sWin = s1.status === 201 ? s1 : s2;
    store.updateConfig({ cartPayExpireMin: 5 });
    await orch._housekeeping(Date.now() + 6 * 60000, store.getConfig());
    ok(store.getOrder(sWin.body.id).status === 'awaiting_payment' && ket.has(sWin.body.id), 'Q4: quá hạn hiển thị (5 phút) nhưng còn trong 15 phút ân hạn → chưa huỷ');
    await orch._housekeeping(Date.now() + 21 * 60000, store.getConfig());
    store.updateConfig({ cartPayExpireMin: 30 });
    ok(store.getOrder(sWin.body.id).status === 'cancelled' && !ket.has(sWin.body.id), 'quá hạn thanh toán + 15 phút → huỷ, két xoá');
    r = await checkout('ITITIU24010', items, store.getOrder(sWin.body.id).regDate, {}, '198.51.100.17');
    ok(r.status === 201, 'đơn chờ trả tiền đã hết hạn không còn giữ suất');
    const c10 = r.body;
    r = await hook(sepay(210, 300000, memoFor(sWin.body.id)));
    o = store.getOrder(sWin.body.id);
    ok(r.body.results[0].status === 'late' && o.status === 'cancelled' && /hết suất/.test(o.payNote || ''), 'Q4: tiền về sau hạn nhưng ngày đã hết suất → giữ huỷ, ghi cần hoàn tiền');
    ok((await call(D, '/api/ledger')).body.summary.refundDue.ids.includes(sWin.body.id), 'Q4: đơn đó hiện trong danh sách cần hoàn tiền của bảng điều khiển');

    console.log('— Đổi ngày, xoá mật khẩu');
    const winId = win.body.id, winTok = win.body.token;
    r = await call(P, '/api/lookup/date', { id: winId, token: 'x'.repeat(32), regDate: D4, confirmDate: true }, { ip: '198.51.100.60' });
    ok(r.status === 404 && await secEvents(/Sai mã tra cứu/) >= 1, 'đổi ngày sai mã tra cứu → 404, ghi đáng ngờ');
    r = await call(P, '/api/lookup/date', { id: winId, token: winTok, regDate: D4 });
    ok(r.status === 400 && /xác nhận ngày/.test(r.body.error), 'đổi ngày thiếu confirmDate → 400');
    r = await call(P, '/api/lookup/date', { id: winId, token: winTok, regDate: vnDay(-1), confirmDate: true });
    ok(r.status === 400 && /đã qua/.test(r.body.error), 'đổi sang ngày đã qua → 400');
    r = await call(P, '/api/lookup/date', { id: winId, token: winTok, regDate: store.getOrder(c10.id).regDate, confirmDate: true });
    ok(r.status === 409 && /hết suất/.test(r.body.error) && store.getOrder(winId).regDate === D2, 'đổi sang ngày đã hết suất → 409, giữ ngày cũ');
    const D5 = vnDay(20), sch5 = parseRegDate(D5, Date.now()).scheduledAt;
    r = await call(P, '/api/lookup/date', { id: winId, token: winTok, regDate: D5, confirmDate: true });
    ok(r.status === 200 && r.body.order.regDate === D5 && r.body.order.regLabel === parseRegDate(D5, Date.now()).label && store.getOrder(winId).scheduledAt === sch5, 'đổi ngày → 200, regDate/regLabel/giờ chạy mới');
    ok(ket.list().find((x) => x.orderId === winId).deleteAfter === sch5 + 3 * DAY && store.getOrder(winId).ketUntil === sch5 + 3 * DAY, 'két kéo dài tới 3 ngày sau ngày mới');
    const D6 = vnDay(25);
    const [rd, rc] = await Promise.all([call(P, '/api/lookup/date', { id: winId, token: winTok, regDate: D6, confirmDate: true }), checkout('ITITIU24011', items, D6, {}, '198.51.100.18')]);
    const onD6 = store.listOrders({ regDate: D6 }).filter((x) => x.status !== 'cancelled').length;
    ok((rd.status === 200) !== (rc.status === 201) && [rd.status, rc.status].includes(409) && onD6 === 1, `đổi ngày và đặt mới cùng lúc tranh suất cuối → chỉ một bên được (${rd.status}, ${rc.status})`);
    // Bộ điều phối đang giữ lượt tuần tự (vd đang ghi nhận tiền về cho đơn khác cùng ngày) → thanh toán phải chờ lượt rồi mới đếm suất
    const D7 = vnDay(30);
    let release; const held = orch._serialize(() => new Promise((res) => { release = res; }));
    const pc = checkout('ITITIU24012', items, D7, {}, '198.51.100.19');
    await sleep(300);
    store.createOrder({ kind: 'register', studentCode: 'ITITIU24013', cart: [items[0]], regDate: D7, parsedPlan: [{ code: 'AA101IU', name: 'x', options: [] }], scheduledAt: parseRegDate(D7, Date.now()).scheduledAt },
      { source: 'web', pay: { price: 100000, payStatus: 'paid', paidAmount: 100000 }, startStatus: 'queued' });
    const createdDuringHold = store.listOrders({ studentCode: 'ITITIU24012' }).length;
    release(); await held;
    r = await pc;
    ok(createdDuringHold === 0 && r.status === 409 && /hết suất/.test(r.body.error), 'thanh toán chờ lượt tuần tự của bộ điều phối, đếm cả đơn vừa trả tiền trong lượt trước → 409');
    r = await call(P, '/api/lookup/delete', { id: 'ORD-20990101-AAAA', token: 'y'.repeat(32) }, { ip: '198.51.100.61' });
    ok(r.status === 404, 'xoá mật khẩu sai mã → 404');
    r = await call(P, '/api/lookup/delete', { id: c3.id, token: c3.token });
    ok(r.status === 200 && r.body.order.status === 'cancelled' && r.body.order.passwordHeld === false && !ket.has(c3.id) && !creds.has(c3.id), 'xoá mật khẩu và huỷ đơn → huỷ, két + RAM trống');

    console.log('— Q4: tiền về sau hạn → mở lại đơn; Q3: đơn đã hoàn tiền không nhập lại mật khẩu được');
    await call(D, '/api/config', { dailyCap: 25 }, { method: 'PATCH' });
    r = await checkout('ITITIU24040', items, vnDay(33), {}, '198.51.100.20');
    const late = r.body;
    await orch._housekeeping(Date.now() + 46 * 60000, store.getConfig());
    ok(store.getOrder(late.id).status === 'cancelled' && !ket.has(late.id), 'quá 30 + 15 phút → huỷ, két xoá');
    r = await hook(sepay(220, 300000, memoFor(late.id)));
    pv = (await call(P, '/api/lookup', { id: late.id, token: late.token })).body.order;
    ok(r.body.results[0].status === 'matched' && pv.status === 'needs_attention' && pv.payStatus === 'paid' && pv.needPassword === true && /hãy nhập lại mật khẩu Edusoft ở trang Tra cứu để giữ chỗ/.test(pv.errorReason), 'Q4: tiền về sau hạn, ngày còn suất → mở lại đơn, khách thấy cần nhập lại mật khẩu');
    r = await call(P, '/api/lookup/password', { id: late.id, token: late.token, sealed: sealFor(creds, 'ITITIU24040', PW) }, { ip: '198.51.100.62' });
    ok(r.status === 200 && r.body.order.status === 'queued' && ket.get(late.id) && ket.get(late.id).pass === PW, 'Q4: khách nhập lại mật khẩu → đơn vào hàng đợi, mật khẩu vào két');
    store.updateOrder(late.id, { status: 'needs_attention', needPassword: true });   // vd sai mật khẩu lúc kiểm tra 20:00
    r = await call(D, `/api/orders/${late.id}/refund`, { note: 'khách xin huỷ' });
    ok(r.status === 200 && r.body.order.status === 'cancelled' && r.body.order.payStatus === 'refunded' && !ket.has(late.id) && !creds.has(late.id), 'Q3: hoàn tiền đơn cần xử lý → huỷ đơn, xoá két + RAM');
    r = await call(P, '/api/lookup/password', { id: late.id, token: late.token, sealed: sealFor(creds, 'ITITIU24040', PW) }, { ip: '198.51.100.63' });
    ok(r.status === 409 && store.getOrder(late.id).status === 'cancelled', 'Q3: khách nhập lại mật khẩu cho đơn đã hoàn tiền → 409, không chạy lại');
    store.updateOrder(late.id, { status: 'needs_attention', needPassword: true });   // dữ liệu cũ: đã hoàn tiền mà còn "cần xử lý"
    r = await call(P, '/api/lookup/password', { id: late.id, token: late.token, sealed: sealFor(creds, 'ITITIU24040', PW) }, { ip: '198.51.100.64' });
    ok(r.status === 409 && store.getOrder(late.id).status === 'needs_attention' && !ket.has(late.id) && !creds.has(late.id), 'Q3: đơn cũ đã hoàn tiền mà còn Cần xử lý → 409, không giữ mật khẩu');
    store.updateOrder(late.id, { status: 'cancelled', needPassword: false });

    console.log('— Chỉ qua Cloudflare');
    await call(D, '/api/config', { requireCloudflare: true }, { method: 'PATCH' });
    const routes = ['/api/ctdt/read', '/api/ctdt/status', '/api/cart/quote', '/api/checkout', '/api/lookup/date', '/api/lookup/delete'];
    const st403 = await Promise.all(routes.map((p) => call(P, p, { items })));
    ok(st403.every((x) => x.status === 403), 'requireCloudflare: các tuyến mới không qua Cloudflare → 403');
    ok((await call(P, '/api/cart/quote', { items }, { headers: { 'CF-Ray': 'abc-SIN' } })).status === 200, 'có CF-Ray → vào được');
    await call(D, '/api/config', { requireCloudflare: false }, { method: 'PATCH' });

    console.log('— Không lộ mật khẩu');
    ok(!bodies.some((b) => b.includes(PW)), `không phản hồi nào (${bodies.length}) chứa mật khẩu`);
    const all = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
    const leaks = all.filter((f) => fs.readFileSync(f).includes(PW));
    ok(leaks.length === 0, `không tệp nào trong data (${all.length} tệp) chứa mật khẩu` + (leaks.length ? ': ' + leaks.join(', ') : ''));
    ok(!JSON.stringify(store.listOrders()).includes(PW), 'đơn (JSON) không chứa mật khẩu');
  } catch (e) { failN++; console.log('LỖI', e.stack); }
  finally { await srv.close(); creds.clear(); }
  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
  process.exit(failN ? 1 : 0);
})();
