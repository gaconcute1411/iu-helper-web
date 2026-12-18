'use strict';
// Kiểm thử giới hạn tốc độ + chịu tải web khách (không cần Chrome, không cần mạng).
// Mô phỏng giờ cao điểm: nhiều SV dùng chung một IP (Wi-Fi trường, 4G CGNAT) và hàng trăm SV khác nhau mở trang cùng lúc.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), os = require('node:os');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
const { createServers } = require(path.join(APP, 'server'));
const { BlackBox } = require(path.join(APP, 'blackbox'));

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const PW = 'S3cret!Pass-Khach';
class FakeDriver { constructor(id) { this.slotId = id; } isRunning() { return false; } async start() { throw new Error('no chrome'); } async stop() {} async resetSlot() {} }
function sealFor(vault, sid, pw, t = Date.now()) {
  const key = crypto.createPublicKey({ key: Buffer.from(vault.publicKeySpki, 'base64'), format: 'der', type: 'spki' });
  return crypto.publicEncrypt({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(JSON.stringify({ u: sid, p: pw, t }))).toString('base64');
}
// Yêu cầu giống như đi qua Cloudflare Tunnel (có CF-Connecting-IP + CF-Ray)
async function req(port, p, { ip = '203.0.113.5', body, raw = false } = {}) {
  const headers = { 'CF-Connecting-IP': ip, 'CF-Ray': '8f00000000000000-SIN' };
  const init = body === undefined ? { headers } : { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const t = performance.now();
  const r = await fetch(`http://127.0.0.1:${port}${p}`, init);
  const buf = await r.arrayBuffer();
  return { status: r.status, ms: performance.now() - t, cc: r.headers.get('cache-control') || '', body: raw ? buf : (() => { try { return JSON.parse(Buffer.from(buf).toString()); } catch { return null; } })() };
}
const PAGE = ['/', '/web.css?v=2.1.3', '/web.js?v=2.1.3', '/common.js?v=2.1.3', '/qrcode.js?v=2.1.3', '/fonts/fonts.css?v=2.1.3', '/logo.png', '/cua-iu.png', '/api/info'];
async function pool(n, conc, fn) { let i = 0; const out = []; await Promise.all(Array.from({ length: conc }, async () => { while (i < n) { const k = i++; out[k] = await fn(k); } })); return out; }
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iuh-tai-'));
  const store = new OrderStore(dir).load();
  store.updateConfig({ requireCloudflare: true });
  const bb = new BlackBox(dir, { appVersion: 'test' }); const creds = new CredVault();
  const orch = new ChromeOrchestrator({ store, creds, bb, slotCount: 1, slotFactory: (id) => new FakeDriver(id), pollIntervalMs: 500, tickIntervalMs: 500 });
  const srv = createServers({ store, orchestrator: orch, creds, bb, dashboardPort: 0, publicPort: 0 });
  await srv.start();
  const P = srv.publicPort, D = srv.dashboardPort;
  const bans = async () => (await (await fetch(`http://127.0.0.1:${D}/api/security`)).json()).bans.map((b) => b.ip);
  try {
    console.log('— Tệp tĩnh: cho Cloudflare giữ bản sao');
    let r = await req(P, '/web.js?v=2.1.3');
    ok(r.status === 200 && /public, max-age=600/.test(r.cc), 'web.js: public, max-age=600 (Cloudflare giữ 10 phút)');
    r = await req(P, '/'); ok(r.status === 200 && r.cc === 'no-cache', 'index.html: no-cache (luôn lấy bản mới)');
    r = await req(P, '/web.css', { ip: '198.18.0.1' });
    ok(r.status === 200, 'tệp tĩnh không dấu ?v= vẫn mở được');

    console.log('— 80 SV dùng chung MỘT IP mở trang cùng lúc (Wi-Fi trường / 4G CGNAT)');
    const shared = '100.64.10.20';
    const res = await pool(80 * PAGE.length, 40, (k) => req(P, PAGE[k % PAGE.length], { ip: shared, raw: true }));
    const bad = res.filter((x) => x.status !== 200);
    ok(bad.length === 0, `${res.length} yêu cầu, ${bad.length} lỗi/429 (trước bản 2.1.3: bị 429 từ yêu cầu thứ 241 rồi chặn cả IP)`);
    ok(!(await bans()).includes(shared), 'IP dùng chung KHÔNG bị tự chặn');

    console.log('— Trang tra cứu tự làm mới: chủ đơn theo dõi lâu không bị chặn');
    const inv = (await req(D, '/api/invites', { body: { n: 2, kind: 'any', note: 'test', price: 0, paid: false } })).body.invites.map((i) => i.code);
    const base = { kind: 'register', studentCode: 'ITITIU24001', rawPlanText: 'IS103IU: 01 | 02', consent: true, elapsed: 4000, contact: 'zalo' };
    r = await req(P, '/api/orders', { ip: shared, body: { ...base, invite: inv[0], sealed: sealFor(creds, 'ITITIU24001', PW), scheduledAt: Date.now() + 3 * 3600000 } });
    ok(r.status === 201, 'đặt đơn qua IP dùng chung' + (r.status !== 201 ? ' → ' + r.status + ' ' + JSON.stringify(r.body) : ''));
    const { id, token } = r.body;
    let lookOk = 0; for (let i = 0; i < 35; i++) { const x = await req(P, '/api/lookup', { ip: shared, body: { id, token } }); if (x.status === 200) lookOk++; }
    ok(lookOk === 35, `35 lần làm mới liên tiếp đều được trả lời (${lookOk}/35)`);
    let x = null; for (let i = 0; i < 10; i++) x = await req(P, '/api/lookup', { ip: shared, body: { id, token } });
    ok(x.status === 429, 'làm mới dồn dập quá 40 lần/phút cho MỘT đơn → 429 (chống vòng lặp lỗi)');
    ok(!(await bans()).includes(shared), '…nhưng không chặn IP');
    const webjs = fs.readFileSync(path.join(APP, 'web', 'web.js'), 'utf8');
    ok(/far \? 30000 : 6000/.test(webjs) && /document\.hidden/.test(webjs), 'web: còn xa giờ mở cổng → 30 giây/lần; tab ẩn thì ngừng làm mới');

    console.log('— Kẻ dò mã vẫn bị chặn');
    const evil = '198.51.100.66';
    for (let i = 0; i < 12; i++) await req(P, '/api/lookup', { ip: evil, body: { id: 'ORD-20261218-' + (1000 + i), token: crypto.randomBytes(24).toString('base64url') } });
    ok((await bans()).includes(evil), 'đoán sai mã tra cứu 12 lần → tự chặn IP');
    r = await req(P, '/', { ip: evil }); ok(r.status === 403, 'IP bị chặn → 403 cả trang');

    console.log('— Đặt đơn dồn dập từ một IP: 429, không chặn');
    store.updateConfig({ maxOrdersPerHourPerIp: 3 });
    const ipO = '100.64.99.1'; let last;
    for (let i = 0; i < 5; i++) last = await req(P, '/api/orders', { ip: ipO, body: { ...base, studentCode: 'ITITIU2410' + i, sealed: sealFor(creds, 'ITITIU2410' + i, PW) } });
    ok(last.status === 429 && /chờ ít phút/.test(last.body.error || ''), 'quá số đơn/giờ → 429 kèm lời nhắn dễ hiểu');
    ok(!(await bans()).includes(ipO), 'không tự chặn vì quá số đơn (có thể là cả lớp chung Wi-Fi)');
    store.updateConfig({ maxOrdersPerHourPerIp: 40 });

    console.log('— Không qua Cloudflare → 403');
    const direct = await fetch(`http://127.0.0.1:${P}/api/info`);
    ok(direct.status === 403, 'gọi thẳng cổng 48300 (không có CF-Ray) → 403');

    console.log('— Chịu tải: 400 SV khác nhau mở trang cùng lúc (mỗi SV 9 yêu cầu)');
    const N = 400, t0 = performance.now();
    const all = await pool(N * PAGE.length, 100, (k) => req(P, PAGE[k % PAGE.length], { ip: `10.${(k / PAGE.length) >> 8 & 255}.${(k / PAGE.length) & 255}.7`, raw: true }));
    const sec = (performance.now() - t0) / 1000, ms = all.map((a) => a.ms), errs = all.filter((a) => a.status !== 200).length;
    console.log(`    ${all.length} yêu cầu trong ${sec.toFixed(1)} giây → ${(all.length / sec).toFixed(0)} yêu cầu/giây; p50 ${pct(ms, 50).toFixed(0)} ms, p95 ${pct(ms, 95).toFixed(0)} ms, p99 ${pct(ms, 99).toFixed(0)} ms`);
    ok(errs === 0, `không lỗi nào (${errs})`);
    ok(pct(ms, 95) < 2000, 'p95 dưới 2 giây');
  } catch (e) { failN++; console.log('LỖI', e.stack); }
  finally { await srv.close(); creds.clear(); }
  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
  process.exit(failN ? 1 : 0);
})();
