'use strict';
// Kiểm thử không cần Chrome: mã hoá mật khẩu, VietQR, dòng tiền, bảo vệ chống spam, hộp đen, API web khách + bảng điều khiển.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), os = require('node:os');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
const { createServers } = require(path.join(APP, 'server'));
const { BlackBox } = require(path.join(APP, 'blackbox'));
const { vietQr, crc16, memoFor } = require(path.join(APP, 'vietqr'));

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const PW = 'S3cret!Pass-Khach';

// Chrome giả: không bao giờ chạy (đơn nằm im trong hàng đợi)
class FakeDriver { constructor(id) { this.slotId = id; } isRunning() { return false; } async start() { throw new Error('no chrome in unit test'); } async stop() {} async resetSlot() {} }
function sealFor(vault, sid, pw, t = Date.now()) {
  const key = crypto.createPublicKey({ key: Buffer.from(vault.publicKeySpki, 'base64'), format: 'der', type: 'spki' });
  return crypto.publicEncrypt({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(JSON.stringify({ u: sid, p: pw, t }))).toString('base64');
}
async function call(port, p, body, { ip = '203.0.113.5', method, headers = {} } = {}) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, body === undefined ? { method: method || 'GET', headers: { 'CF-Connecting-IP': ip, ...headers } }
    : { method: method || 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...headers }, body: JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, h: r.headers, body: ct.includes('json') ? await r.json() : await r.text() };
}

(async () => {
  console.log('— Mã hoá mật khẩu (CredVault)');
  const v = new CredVault();
  const sealed = sealFor(v, 'ITITIU24001', PW);
  ok(v.openSealed(sealed, 'ititiu24001') === PW, 'mở đúng gói mã hoá RSA-OAEP từ trình duyệt');
  ok(v.openSealed(sealed, 'ITITIU24002') === null, 'gói của MSSV khác → từ chối');
  ok(v.openSealed(sealFor(v, 'ITITIU24001', PW, Date.now() - 20 * 60000), 'ITITIU24001') === null, 'gói cũ hơn 15 phút → từ chối (chống gửi lại)');
  ok(v.openSealed('AAAA' + sealed.slice(4), 'ITITIU24001') === null && v.openSealed('rác', 'X') === null, 'gói hỏng → từ chối');
  const v2 = new CredVault(); ok(v2.openSealed(sealed, 'ITITIU24001') === null, 'khoá đổi mỗi lần mở app → gói cũ vô dụng');
  v.set('ORD-20261218-AAAA', 'ititiu24001', PW);
  ok(v.take('ORD-20261218-AAAA').pass === PW, 'cất AES-GCM trong RAM, giải mã đúng lúc dùng');
  ok(!require('node:util').inspect(v, { showHidden: true, depth: 5 }).includes(PW), 'không lộ bản rõ khi in đối tượng');
  v.shorten('ORD-20261218-AAAA', -1); v.sweep(); ok(!v.has('ORD-20261218-AAAA'), 'hết hạn → tự xoá');
  v.clear(); v2.clear();

  console.log('— VietQR');
  ok(crc16('123456789') === '29B1', 'CRC16-CCITT chuẩn');
  const q = vietQr({ bin: '970436', account: '0123456789', amount: 50000, memo: memoFor('ORD-20261218-AB12') });
  ok(q.startsWith('000201010212') && q.includes('A000000727') && q.includes('970436') && q.includes('5405' + '50000') && q.includes('IUH 20261218AB12') && crc16(q.slice(0, -4)) === q.slice(-4), 'chuỗi EMVCo có BIN, STK, số tiền, nội dung, CRC đúng');

  console.log('— Kho, dòng tiền, hộp đen, API');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dkhp-unit-'));
  const store = new OrderStore(dir).load();
  const bb = new BlackBox(dir, { appVersion: 'test' });
  const creds = new CredVault();
  BlackBox.addScrubber((t) => creds.scrub(t));
  const orch = new ChromeOrchestrator({ store, creds, bb, slotCount: 2, slotFactory: (id) => new FakeDriver(id), pollIntervalMs: 200, tickIntervalMs: 200 });
  const srv = createServers({ store, orchestrator: orch, creds, bb, dashboardPort: 0, publicPort: 0 });
  await srv.start();
  const D = srv.dashboardPort, P = srv.publicPort;
  try {
    let r = await call(P, '/api/info');
    ok(r.status === 200 && r.body.pubkey && r.body.payQr === false && r.body.stats, '/api/info: khoá công khai, chưa có VietQR, số liệu');
    ok(/script-src 'self'/.test(r.h.get('content-security-policy')) && r.h.get('x-frame-options') === 'DENY', 'CSP + chống nhúng iframe');
    const base = { kind: 'register', studentCode: 'ITITIU24001', rawPlanText: 'IS103IU: 01 | 02', consent: true, elapsed: 4000, contact: 'zalo 0900000000' };
    r = await call(P, '/api/orders', { ...base, sealed: sealFor(creds, 'ITITIU24001', PW) });
    ok(r.status === 400 && /mã đơn/i.test(r.body.error), 'chưa cài ngân hàng → bắt buộc mã đơn');
    r = await call(P, '/api/orders', { ...base, website: 'http://spam', sealed: sealFor(creds, 'ITITIU24001', PW) }, { ip: '198.51.100.1' });
    ok(r.status === 400, 'bẫy bot (ô ẩn) → từ chối');
    r = await call(P, '/api/orders', { ...base, elapsed: 300, sealed: sealFor(creds, 'ITITIU24001', PW) }, { ip: '198.51.100.1' });
    ok(r.status === 400 && /nhanh/.test(r.body.error), 'điền form quá nhanh (bot) → từ chối');
    const inv = (await call(D, '/api/invites', { n: 3, kind: 'any', note: 'Khách A', price: 50000, paid: true, method: 'Chuyển khoản' })).body.invites.map((i) => i.code);
    r = await call(P, '/api/orders', { ...base, invite: inv[0], password: PW });
    ok(r.status === 400 && /mã hoá/.test(r.body.error), 'gửi mật khẩu dạng thường (không mã hoá) → từ chối');
    r = await call(P, '/api/orders', { ...base, invite: inv[0], sealed: sealFor(creds, 'ITITIU24001', PW) });
    ok(r.status === 201 && r.body.order.status === 'queued' && r.body.order.payStatus === 'paid', 'mã đơn đã trả tiền → vào hàng đợi, ghi "đã thu"');
    ok(!JSON.stringify(r.body).includes(PW), 'phản hồi không chứa mật khẩu');
    const o1 = r.body; ok(creds.has(o1.id), 'mật khẩu (mã hoá) đang giữ trong RAM');
    r = await call(P, '/api/orders', { ...base, invite: inv[1], sealed: sealFor(creds, 'ITITIU24001', PW) });
    ok(r.status === 409, 'MSSV đang có đơn cùng loại → 409');
    let led = (await call(D, '/api/ledger')).body;
    ok(led.ledger.length === 3 && led.summary.today.in === 150000, 'bán 3 mã đã thu → sổ thu 150.000đ');

    console.log('— Bảo vệ: tự chặn IP thử mã liên tục');
    const bad = '192.0.2.77';
    for (let i = 0; i < 12; i++) await call(P, '/api/orders', { ...base, studentCode: 'ITITIU2400' + (i % 9), invite: 'IU-SAIMA0-' + String(1000 + i), sealed: 'x' }, { ip: bad });
    r = await call(P, '/api/info', undefined, { ip: bad });
    ok(r.status === 403, 'sau 12 lần sai mã đơn → IP bị chặn');
    r = await call(P, '/api/info', undefined, { ip: '192.0.2.78' });
    ok(r.status === 200, 'IP khác vẫn vào bình thường');
    const sec = (await call(D, '/api/security')).body;
    ok(sec.bans.some((b) => b.ip === bad) && sec.events.length > 0, 'bảng điều khiển thấy IP bị chặn + sự kiện');
    await call(D, '/api/security/unban', { ip: bad });
    ok((await call(P, '/api/info', undefined, { ip: bad })).status === 200, 'gỡ chặn được');
    for (let i = 0; i < 3; i++) await call(P, '/api/lookup', { id: o1.id, token: 'x'.repeat(30) }, { ip: '192.0.2.90' });
    ok((await call(D, '/api/security')).body.events.some((e) => /Sai mã tra cứu/.test(e.msg)), 'sai mã tra cứu được ghi lại');

    console.log('— VietQR: khách không có mã → chờ thanh toán');
    r = await call(D, '/api/config', { priceRegister: 80000, priceSurvey: 20000, bankBin: '970436', bankAccount: '0123456789', bankHolder: 'NGUYEN VAN A', bankLabel: 'Vietcombank' }, { method: 'PATCH' });
    ok(r.status === 200 && r.body.config.bankBin === '970436', 'lưu cấu hình ngân hàng + giá');
    r = await call(D, '/api/config', { bankBin: '12' }, { method: 'PATCH' });
    ok(r.status === 400, 'BIN sai dạng → từ chối');
    r = await call(P, '/api/orders', { ...base, studentCode: 'ITITIU24009', sealed: sealFor(creds, 'ITITIU24009', PW) });
    ok(r.status === 201 && r.body.order.status === 'awaiting_payment' && r.body.order.payment.qr.includes('970436') && r.body.order.payment.amount === 80000, 'đơn chờ thanh toán + mã VietQR 80.000đ');
    const o2 = r.body;
    r = await call(P, '/api/lookup', { id: o2.id, token: o2.token });
    ok(r.status === 200 && r.body.order.payment && r.body.order.payment.memo === memoFor(o2.id), 'tra cứu thấy mã QR và nội dung CK');
    await new Promise((res) => setTimeout(res, 600));
    ok(store.getOrder(o2.id).status === 'awaiting_payment', 'chưa nhận tiền → không bao giờ chạy');
    r = await call(D, `/api/orders/${o2.id}/paid`, { amount: 80000, method: 'Chuyển khoản' });
    ok(r.status === 200 && r.body.order.status === 'queued' && r.body.order.payStatus === 'paid', 'bấm "Đã nhận tiền" → vào hàng đợi');
    r = await call(D, `/api/orders/${o2.id}/paid`, { amount: 80000 });
    ok(r.status === 409, 'không ghi thu 2 lần');
    r = await call(D, `/api/orders/${o2.id}/cancel`, {});
    r = await call(D, `/api/orders/${o2.id}/refund`, { amount: 80000, note: 'Không đăng ký được' });
    ok(r.status === 200 && r.body.order.payStatus === 'refunded', 'hoàn tiền');
    led = (await call(D, '/api/ledger')).body;
    ok(led.summary.today.in === 230000 && led.summary.today.out === 80000, 'sổ: thu 230.000đ, chi (hoàn) 80.000đ');
    ok(!creds.has(o2.id), 'đơn huỷ → mật khẩu đã xoá khỏi RAM');
    r = await call(D, '/api/ledger', { type: 'out', amount: 120000, category: 'Tên miền / Cloudflare', note: 'iuhelper.vn 1 năm' }, {});
    ok(r.status === 201, 'ghi khoản chi tay');
    r = await call(D, '/api/ledger.csv');
    ok(r.status === 200 && r.body.includes('Tên miền / Cloudflare') && r.body.includes('Hoàn tiền'), 'xuất CSV sổ thu chi');
    r = await call(P, '/api/orders', { kind: 'survey', studentCode: 'ITITIU24005', surveyKinds: ['service'], consent: true, elapsed: 3000 });
    ok(r.status === 201 && r.body.order.status === 'awaiting_payment' && r.body.order.payment.amount === 20000, 'đơn khảo sát chờ thanh toán 20.000đ');
    store.updateConfig({ payExpireMin: 0 }); await orch._housekeeping(Date.now() + 1000, store.getConfig()); store.updateConfig({ payExpireMin: 360 });
    ok(store.getOrder(r.body.id).status === 'cancelled', 'quá hạn thanh toán → tự huỷ');

    console.log('— Turnstile, Cloudflare, bảng điều khiển');
    await call(D, '/api/config', { turnstileSiteKey: '0x4AAAAAAA-test', turnstileSecret: '0x4AAAAAAA-secret' }, { method: 'PATCH' });
    r = await call(D, '/api/config');
    ok(r.body.config.turnstileSecret === '' && r.body.config.turnstileSecretSet === true, 'không trả secret Turnstile ra ngoài');
    await call(D, '/api/config', { turnstileSecret: '' }, { method: 'PATCH' });
    ok(store.getConfig().turnstileSecret === '0x4AAAAAAA-secret', 'để trống secret = giữ nguyên');
    r = await call(P, '/api/info'); ok(r.body.turnstile === '0x4AAAAAAA-test' && /challenges\.cloudflare\.com/.test(r.h.get('content-security-policy')), 'web khách nhận site key + CSP cho phép Turnstile');
    r = await call(P, '/api/orders', { ...base, studentCode: 'ITITIU24007', invite: inv[1], sealed: sealFor(creds, 'ITITIU24007', PW) }, { ip: '198.51.100.40' });
    ok(r.status === 400 && /người thật/.test(r.body.error), 'không có Turnstile token → từ chối');
    await call(D, '/api/config', { clearTurnstileSecret: true, turnstileSiteKey: '' }, { method: 'PATCH' });
    await call(D, '/api/config', { requireCloudflare: true }, { method: 'PATCH' });
    ok((await call(P, '/api/info')).status === 403 && (await call(P, '/api/info', undefined, { headers: { 'CF-Ray': 'abc-SIN' } })).status === 200, 'bật "chỉ qua Cloudflare": thiếu CF-Ray → 403');
    await call(D, '/api/config', { requireCloudflare: false }, { method: 'PATCH' });
    const st403 = await new Promise((res) => require('node:http').get({ host: '127.0.0.1', port: D, path: '/api/status', headers: { Host: 'evil.example:' + D } }, (x) => { x.resume(); res(x.statusCode); }));
    ok(st403 === 403, 'bảng điều khiển từ tên miền lạ (DNS rebinding) → 403');
    creds.set('ORD-20261218-ZZZZ', 'ititiu24003', 'Mk-Rieng-123'); bb.warn('ext', 'Trang lỗi lặp lại: Mk-Rieng-123'); 
    ok(!JSON.stringify(bb.recent({ limit: 1 })).includes('Mk-Rieng-123'), 'mật khẩu đang giữ lọt vào thông điệp → tự ẩn'); creds.wipe('ORD-20261218-ZZZZ');
    r = await fetch(`http://127.0.0.1:${P}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' });
    ok(r.status === 403, 'web khách: Origin lạ → 403');
    r = await call(P, '/api/config'); ok(r.status === 404, 'web khách không có API quản trị');

    console.log('— Hộp đen');
    bb.error('order', 'Thử lỗi cho ITITIU24001 mật khẩu ' + PW, { password: PW, contact: '0900', token: 'abc' });
    r = await call(D, '/api/blackbox/export', {});
    const pack = r.body.json;
    ok(r.status === 200 && fs.existsSync(r.body.file), 'xuất hộp đen ra file: ' + path.basename(r.body.file));
    ok(!pack.includes('ITITIU24001') && pack.includes('ITITIU24•••'), 'MSSV đã che bớt');
    ok(!pack.includes('0900000000') && !pack.includes('0123456789') && !pack.includes('0x4AAAAAAA-secret'), 'không lộ liên hệ, số tài khoản, secret');
    ok(JSON.parse(pack).tomTatLoi.length > 0 && JSON.parse(pack).donLoi !== undefined, 'có tóm tắt lỗi + danh sách đơn lỗi');
    const all = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
    const leaks = all.filter((f) => fs.readFileSync(f, 'utf8').includes(PW.slice(0, 10)));
    ok(leaks.length === 0, 'KHÔNG file nào trong data chứa mật khẩu' + (leaks.length ? ': ' + leaks.join(', ') : ''));
    r = await call(D, '/api/blackbox'); ok(r.body.unseen >= 1, 'bảng điều khiển báo số lỗi chưa xem');
  } catch (e) { failN++; console.log('LỖI', e.stack); }
  finally { await srv.close(); creds.clear(); }
  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
  process.exit(failN ? 1 : 0);
})();
