'use strict';
// Hẹn giờ mở cổng: đơn được giao cho slot sớm (preArmMs), tiện ích IU Helper tự hẹn giờ theo đồng hồ máy chủ, đúng giờ mới chọn môn.
const fs = require('node:fs'), path = require('node:path'), https = require('node:https'), crypto = require('node:crypto');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
const { CdpSlotDriver } = require(path.join(APP, 'cdp-slot'));
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const edu = (p) => new Promise((res, rej) => { const r = https.request({ host: '127.0.0.2', servername: 'edusoftweb.hcmiu.edu.vn', port: 443, path: p, rejectUnauthorized: false, headers: { Host: 'edusoftweb.hcmiu.edu.vn' } }, (s) => { let b = ''; s.on('data', (c) => (b += c)); s.on('end', () => res(b)); }); r.on('error', rej); r.end(); });
(async () => {
  const TMP = '/tmp/e2e-gate'; fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP + '/data', { recursive: true });
  await edu('/__reset');
  const store = new OrderStore(TMP + '/data').load(); store.updateConfig({ preArmMs: 60000 });
  const creds = new CredVault();
  const orch = new ChromeOrchestrator({ store, creds, slotCount: 1, pollIntervalMs: 1000, tickIntervalMs: 400,
    slotFactory: (id) => new CdpSlotDriver(id, { headless: true, profileDir: TMP + '/prof' + id, preferredPort: 9350, extraArgs: ['--no-sandbox', '--no-proxy-server', '--ignore-certificate-errors', '--host-resolver-rules=MAP edusoftweb.hcmiu.edu.vn 127.0.0.2, MAP qato.hcmiu.edu.vn 127.0.0.3'] }) });
  await orch.init(); await orch.startSlots([1]);
  const gate = Date.now() + 80000;
  const o = store.createOrder({ kind: 'register', studentCode: 'ITDSIU26007', rawPlanText: 'IS103IU: 02 | 01', scheduledAt: gate });
  creds.set(o.id, 'itdsiu26007', 'Pass@7');
  let armedSeen = false, dispatchedAt = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 200000) {
    const s = orch.getSlots()[0], cur = store.getOrder(o.id);
    if (s.orderId && !dispatchedAt) dispatchedAt = Date.now();
    if (/Đã hẹn giờ/.test(s.lastLog)) armedSeen = true;
    if (['done', 'needs_attention'].includes(cur.status)) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const cur = store.getOrder(o.id), st = JSON.parse(await edu('/__state'));
  const sel = st.log.filter((e) => e.ev === 'sel' && e.user === 'itdsiu26007');
  ok(dispatchedAt && dispatchedAt < gate - 30000, `giao cho slot sớm ${Math.round((gate - dispatchedAt) / 1000)} giây trước giờ mở cổng`);
  ok(armedSeen, 'slot báo "Đã hẹn giờ … theo giờ máy chủ Edusoft"');
  ok(sel.length && sel[0].t * 1000 >= gate - 1500, `chọn môn lúc ${sel.length ? ((sel[0].t * 1000 - gate) / 1000).toFixed(1) : '?'} giây so với giờ mở cổng (không sớm hơn)`);
  ok(cur.status === 'done' && st.sel.itdsiu26007 && st.sel.itdsiu26007.IS103IU[0] === '02', `kết quả: ${cur.status} ${JSON.stringify(st.sel.itdsiu26007 || {})}`);
  ok(!creds.has(o.id), 'xong → mật khẩu đã xoá');
  await orch.shutdown(); creds.clear();
  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`); process.exit(failN ? 1 : 0);
})();
