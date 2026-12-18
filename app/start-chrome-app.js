'use strict';
// Mở app: bảng điều khiển http://127.0.0.1:48200 (chỉ máy này) + web khách http://127.0.0.1:48300 (Cloudflare Tunnel trỏ vào đây)
const path = require('node:path');
const { spawn } = require('node:child_process');
const { OrderStore } = require('./store');
const { CredVault } = require('./creds');
const { ChromeOrchestrator } = require('./chrome-orchestrator');
const { createServers } = require('./server');
const { findChrome } = require('./cdp-slot');
const { BlackBox } = require('./blackbox');
const { TunnelRunner, hideToken } = require('./tunnel');
const { Ket, dpapiProtector, testProtector, KET_OPEN_RETRY } = require('./ket');
const APP_VERSION = '2.0.0 (IU Helper 3.4.2)';

async function main() {
  const dataDir = path.join(__dirname, '..', 'data');
  const store = new OrderStore(dataDir).load();
  const bb = new BlackBox(dataDir, { appVersion: APP_VERSION });
  bb.info('app', `Khởi động app ${APP_VERSION}`);
  process.on('uncaughtException', (e) => { bb.error('app', 'Lỗi chưa bắt: ' + e.message, { stack: String(e.stack || '').split('\n').slice(0, 8) }); console.error(e); });
  process.on('unhandledRejection', (e) => { bb.error('app', 'Promise lỗi chưa bắt: ' + (e && e.message), { stack: String(e && e.stack || '').split('\n').slice(0, 8) }); });
  // Két mật khẩu trên ổ D (khoá bọc DPAPI). Ngoài Windows: tắt, trừ khi có IUH_KET_TEST_SECRET (e2e).
  const ketProtector = process.platform === 'win32' ? dpapiProtector() : (process.env.IUH_KET_TEST_SECRET ? testProtector(process.env.IUH_KET_TEST_SECRET) : null);
  let ket;
  try { ket = Ket.open(path.join(dataDir, 'ket'), ketProtector, KET_OPEN_RETRY); }      // DPAPI lỗi thoáng qua: thử 3 lần cách 2 giây
  catch (e) { ket = Ket.open(path.join(dataDir, 'ket'), null); ket.keyError = 'Không mở được két: ' + (e && e.message); }
  if (ket.keyError) bb.error('ket', ket.keyError); else bb.info('ket', 'Két mật khẩu đã mở.');
  const creds = new CredVault();
  BlackBox.addScrubber((t) => creds.scrub(t));
  BlackBox.addScrubber(hideToken);
  const orchestrator = new ChromeOrchestrator({ store, creds, bb, ket, headless: process.argv.includes('--headless') });
  const tunnel = new TunnelRunner({ appRoot: path.join(__dirname, '..'), dataDir, bb });
  const servers = createServers({ store, orchestrator, creds, bb, tunnel, ket });
  await servers.start();
  const dash = `http://127.0.0.1:${servers.dashboardPort}`;
  console.log(`Bảng điều khiển: ${dash}   (chỉ mở trên máy này)`);
  console.log(`Web cho khách:   http://127.0.0.1:${servers.publicPort}   (Cloudflare Tunnel trỏ vào cổng này)`);
  if (process.argv.includes('--no-tunnel')) console.log('Đường hầm Cloudflare: tắt (--no-tunnel).');
  else if (tunnel.start()) { console.log('Đường hầm Cloudflare: đang nối… (tắt app là đường hầm đóng)'); tunnel.once('update', function onUp(st) { if (st.state === 'connected') console.log(`Đường hầm Cloudflare: đã nối (${st.location || 'Cloudflare'}) – web khách đã ra Internet.`); else tunnel.once('update', onUp); }); }
  else console.log(tunnel.hint());
  const n = Number((process.argv.find((a) => a.startsWith('--slots=')) || '').split('=')[1] || 0);
  if (n > 0) orchestrator.startSlots(Array.from({ length: Math.min(5, n) }, (_, i) => i + 1)).then(() => console.log(`Đã mở ${n} slot Chrome.`)).catch((e) => console.error('Không mở được slot:', e.message));
  if (process.argv.includes('--open-ui')) {
    const chrome = findChrome();
    if (chrome) spawn(chrome, [`--app=${dash}`, '--window-size=1360,880'], { detached: true, stdio: 'ignore' }).unref();
  }
  let stopping = false;
  const shutdown = () => {
    if (stopping) return; stopping = true;
    console.log('\nĐang đóng app và các slot Chrome (mật khẩu trong RAM sẽ bị xoá)…'); bb.info('app', 'Tắt app');
    tunnel.stop().then(() => servers.close()).catch((e) => { console.error(e.message || e); process.exitCode = 1; }).finally(() => { creds.clear(); process.exit(); });
  };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
}
main().catch((e) => { console.error('Không khởi động được app:', e.message || e); process.exit(1); });
