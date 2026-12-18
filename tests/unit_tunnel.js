'use strict';
// Kiểm thử đường hầm Cloudflare chạy cùng app – dùng cloudflared GIẢ (không cần mạng, không cần token thật).
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const APP = path.join(__dirname, '..', 'app');
const { TunnelRunner, parseLine, hideToken, findCloudflared, TOKEN_FILE } = require(path.join(APP, 'tunnel'));
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
const { createServers } = require(path.join(APP, 'server'));
const { BlackBox } = require(path.join(APP, 'blackbox'));

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(25); } return fn(); };

// Token giả đúng dạng (base64 của {"a","t","s"}) – chỉ để kiểm thử
const FAKE = Buffer.from(JSON.stringify({ a: 'acc0000', t: 'd9308502-0000-0000-0000-000000000000', s: 'c2VjcmV0LWdpYQ==' })).toString('base64');

// cloudflared giả: in nhật ký giống thật theo chế độ trong biến môi trường
const FAKE_CF = `
const mode = process.env.FAKE_CF_MODE || 'ok';
const args = process.argv.slice(2);
require('fs').writeFileSync(process.env.FAKE_CF_ARGS, JSON.stringify(args));
const log = (s) => process.stderr.write(new Date().toISOString() + ' ' + s + '\\n');
log('INF Starting tunnel tunnelID=d9308502');
if (mode === 'badtoken') { log('ERR Provided Tunnel token is not valid.'); process.exit(1); }
if (mode === 'crash') { log('ERR failed to dial to edge with quic'); process.exit(2); }
setTimeout(() => log('INF Registered tunnel connection connIndex=0 connection=abc event=0 ip=198.41.200.13 location=sin07 protocol=quic'), 50);
setTimeout(() => log('INF Registered tunnel connection connIndex=1 connection=def event=0 ip=198.41.192.7 location=hkg01 protocol=quic'), 100);
setTimeout(() => log('WRN Connection terminated error="x" connIndex=1'), 200);
setTimeout(() => log('INF Registered tunnel connection connIndex=1 connection=ghi event=0 ip=198.41.192.7 location=hkg01 protocol=quic'), 300);
setInterval(() => {}, 1000);
`;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iuh-tun-'));
  const dataDir = path.join(dir, 'data'); fs.mkdirSync(dataDir);
  const fake = path.join(dir, 'fake-cloudflared.js'); fs.writeFileSync(fake, FAKE_CF);
  const argsFile = path.join(dir, 'args.json'); process.env.FAKE_CF_ARGS = argsFile;
  const cmd = [process.execPath, fake];
  const events = [];
  const bb = { info: (s, m) => events.push(['info', m]), warn: (s, m) => events.push(['warn', m]), error: (s, m) => events.push(['error', m]) };

  console.log('— Đọc nhật ký cloudflared');
  ok(parseLine('2026-12-18T08:00:00Z INF Registered tunnel connection connIndex=2 connection=x location=sin07 protocol=quic').kind === 'up', 'nhận dòng "Registered tunnel connection" = đã nối');
  ok(parseLine('INF Registered tunnel connection connIndex=2 location=sin07').loc === 'sin07', 'lấy được vị trí máy chủ Cloudflare (sin07)');
  ok(parseLine('WRN Connection terminated connIndex=3').kind === 'down', 'nhận dòng mất kết nối');
  ok(parseLine('ERR Provided Tunnel token is not valid.').kind === 'fatal', 'token sai = lỗi nặng (không tự chạy lại)');
  ok(parseLine('INF Starting metrics server') === null, 'dòng thường bị bỏ qua');
  ok(!hideToken('run --token ' + FAKE + ' x').includes(FAKE) && hideToken('a ' + FAKE).includes('[token]'), 'che token nếu lỡ lọt vào nhật ký');

  console.log('— Chưa có token / chưa có cloudflared');
  let t = new TunnelRunner({ appRoot: dir, dataDir, bb });
  ok(t.start() === false && t.status().state === 'no_token', 'chưa có token → không chạy, báo "chưa có token"');
  ok(/Luu-Token-Tunnel/.test(t.hint()), 'gợi ý chạy Luu-Token-Tunnel.cmd');
  fs.writeFileSync(path.join(dataDir, TOKEN_FILE), FAKE);
  const oldCf = process.env.CLOUDFLARED; delete process.env.CLOUDFLARED;
  ok(findCloudflared(dir) === null, 'không thấy cloudflared.exe trong tools');
  t = new TunnelRunner({ appRoot: dir, dataDir, bb });
  ok(t.start() === false && t.status().state === 'no_cloudflared', 'có token nhưng thiếu cloudflared → báo thiếu');
  fs.mkdirSync(path.join(dir, 'tools')); fs.writeFileSync(path.join(dir, 'tools', 'cloudflared.exe'), '');
  ok(findCloudflared(dir) === path.join(dir, 'tools', 'cloudflared.exe'), 'tìm thấy tools\\cloudflared.exe cạnh app');
  if (oldCf !== undefined) process.env.CLOUDFLARED = oldCf;

  console.log('— Chạy cùng app (cloudflared giả)');
  process.env.FAKE_CF_MODE = 'ok';
  t = new TunnelRunner({ appRoot: dir, dataDir, bb, command: cmd, restartMs: [50] });
  const states = []; t.on('update', (s) => states.push(s.state));
  ok(t.start() === true && t.status().state === 'connecting', 'bắt đầu: đang nối');
  ok(await until(() => t.status().connections === 2), 'nối đủ 2 kết nối tới Cloudflare');
  ok(t.status().state === 'connected' && ['sin07', 'hkg01'].includes(t.status().location), 'trạng thái: đã nối (máy chủ ' + t.status().location + ')');
  await sleep(250);
  ok(t.status().connections === 2 && states.includes('connected'), 'rớt 1 kết nối rồi tự nối lại');
  const args = JSON.parse(fs.readFileSync(argsFile, 'utf8'));
  ok(args.join(' ') === `tunnel --no-autoupdate run --token-file ${path.join(dataDir, TOKEN_FILE)}`, 'gọi cloudflared bằng --token-file, tắt tự cập nhật');
  ok(!args.join(' ').includes(FAKE), 'token KHÔNG nằm trên dòng lệnh (không lộ qua danh sách tiến trình)');
  ok(events.some((e) => e[0] === 'info' && /Đường hầm đã nối/.test(e[1])), 'hộp đen ghi "Đường hầm đã nối"');
  await t.stop();
  ok(t.status().state === 'off' && t.child === null, 'tắt app → đường hầm đóng');

  console.log('— Tự chạy lại khi cloudflared sập / dừng hẳn khi token sai');
  process.env.FAKE_CF_MODE = 'crash';
  t = new TunnelRunner({ appRoot: dir, dataDir, bb, command: cmd, restartMs: [40] });
  t.start();
  ok(await until(() => t.status().restarts >= 2), 'cloudflared sập → tự mở lại (đã thử lại ' + t.status().restarts + ' lần)');
  ok(t.status().state !== 'connected' && /failed to dial/.test(t.status().lastError), 'bảng điều khiển thấy lỗi cuối cùng');
  await t.stop(); await sleep(120);
  const r0 = t.status().restarts; await sleep(150);
  ok(t.status().restarts === r0 && t.status().state === 'off', 'đã tắt thì không tự mở lại');
  process.env.FAKE_CF_MODE = 'badtoken';
  t = new TunnelRunner({ appRoot: dir, dataDir, bb, command: cmd, restartMs: [40] });
  t.start();
  ok(await until(() => t.status().state === 'error'), 'token sai → báo lỗi');
  await sleep(200);
  ok(t.status().restarts === 0 && /Luu-Token-Tunnel/.test(t.status().lastError), 'token sai → không chạy lại vô ích, chỉ cách sửa');
  ok(events.some((e) => e[0] === 'error' && /Token đường hầm không hợp lệ/.test(e[1])), 'hộp đen ghi lỗi token');
  await t.stop();

  console.log('— Bảng điều khiển thấy trạng thái đường hầm');
  process.env.FAKE_CF_MODE = 'ok';
  const store = new OrderStore(dataDir).load();
  const bbx = new BlackBox(dataDir); const creds = new CredVault();
  class FakeDriver { constructor(id) { this.slotId = id; } isRunning() { return false; } async start() { throw new Error('no chrome'); } async stop() {} async resetSlot() {} }
  const orch = new ChromeOrchestrator({ store, creds, bb: bbx, slotCount: 1, slotFactory: (id) => new FakeDriver(id) });
  t = new TunnelRunner({ appRoot: dir, dataDir, bb: bbx, command: cmd });
  const srv = createServers({ store, orchestrator: orch, creds, bb: bbx, tunnel: t, dashboardPort: 0, publicPort: 0 });
  await srv.start();
  try {
    let s = await (await fetch(`http://127.0.0.1:${srv.dashboardPort}/api/status`)).json();
    ok(s.tunnel && s.tunnel.state === 'off', '/api/status có mục đường hầm (đang tắt)');
    t.start(); await until(() => t.status().connections === 2);
    s = await (await fetch(`http://127.0.0.1:${srv.dashboardPort}/api/status`)).json();
    ok(s.tunnel.state === 'connected' && s.tunnel.connections === 2, '/api/status: đã nối, 2 kết nối');
    ok(!JSON.stringify(s).includes(FAKE), 'trạng thái không chứa token');
    const pub = await fetch(`http://127.0.0.1:${srv.publicPort}/api/status`);
    ok(pub.status !== 200 || !JSON.stringify(await pub.json()).includes('tunnel'), 'web khách KHÔNG lộ trạng thái đường hầm');
  } catch (e) { failN++; console.log('LỖI', e.stack); }
  finally { await t.stop(); await srv.close(); creds.clear(); }

  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
  process.exit(failN ? 1 : 0);
})();
