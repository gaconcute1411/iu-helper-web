'use strict';
// Chạy thử TOÀN BỘ: web khách → hàng đợi → 3 slot Chrome thật (tiện ích IU Helper) → Edusoft/qato GIẢ (HTTPS, nhiều tài khoản).
// Cần chạy trước: mock/start_mocks.sh (Edusoft giả ở 127.0.0.2:443, qato giả ở 127.0.0.3:443).
const fs = require('node:fs'), path = require('node:path'), https = require('node:https');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
const { createServers } = require(path.join(APP, 'server'));
const { CdpSlotDriver } = require(path.join(APP, 'cdp-slot'));
const { BlackBox } = require(path.join(APP, 'blackbox'));
const crypto = require('node:crypto');
function sealFor(vault, sid, pw) {
  const key = crypto.createPublicKey({ key: Buffer.from(vault.publicKeySpki, 'base64'), format: 'der', type: 'spki' });
  return crypto.publicEncrypt({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(JSON.stringify({ u: sid, p: pw, t: Date.now() }))).toString('base64');
}

const TMP = process.env.E2E_TMP || '/tmp/e2e-dkhp';
const DATA = path.join(TMP, 'data'), PROF = path.join(TMP, 'prof');
const SLOTS = Number(process.env.SLOTS || 3);
const PASSWORDS = ['Pass@1', 'Pass@2', 'Pass@3', 'Pass@4', 'Pass@5', 'wrong-pass-xyz'];
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mock(host, ip, p) {
  return new Promise((res, rej) => {
    const r = https.request({ host: ip, servername: host, port: 443, path: p, rejectUnauthorized: false, headers: { Host: host } }, (s) => { let b = ''; s.on('data', (c) => (b += c)); s.on('end', () => res(b)); });
    r.on('error', rej); r.end();
  });
}
const edu = (p) => mock('edusoftweb.hcmiu.edu.vn', '127.0.0.2', p);
const qato = (p) => mock('qato.hcmiu.edu.vn', '127.0.0.3', p);

async function call(port, p, body, ip = '203.0.113.9', method) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, body === undefined ? { headers: { 'CF-Connecting-IP': ip } } :
    { method: method || 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }, body: JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, body: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}

(async () => {
  fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(DATA, { recursive: true });
  await edu('/__reset'); await qato('/reset');
  await edu('/__seed?user=itdsiu26003&c=IS020IU&g=02');   // đã lưu đúng nhóm → coi như xong, không đụng
  await edu('/__seed?user=itdsiu26005&c=IS020IU&g=03');   // đã lưu KHÁC nhóm → phải dừng, tuyệt đối không huỷ/đổi

  const store = new OrderStore(DATA).load();
  store.updateConfig({ staggerMs: 300, orderTimeoutMs: 4 * 60000 });
  const creds = new CredVault();
  const bb = new BlackBox(DATA, { appVersion: 'e2e' }); BlackBox.addScrubber((t) => creds.scrub(t));
  const extraArgs = ['--no-sandbox', '--no-proxy-server', '--ignore-certificate-errors',
    '--host-resolver-rules=MAP edusoftweb.hcmiu.edu.vn 127.0.0.2, MAP qato.hcmiu.edu.vn 127.0.0.3'];
  const orch = new ChromeOrchestrator({ store, creds, bb, slotCount: SLOTS, pollIntervalMs: 1000, tickIntervalMs: 400,
    slotFactory: (id) => new CdpSlotDriver(id, { headless: true, profileDir: path.join(PROF, 'Profile_' + id), preferredPort: 9300 + id, extraArgs }) });
  const srv = createServers({ store, orchestrator: orch, creds, bb, dashboardPort: 0, publicPort: 0 });
  await srv.start();
  const D = srv.dashboardPort, P = srv.publicPort;
  try {
    console.log('— Bảng điều khiển: tạo mã đơn');
    const inv = (await call(D, '/api/invites', { n: 7, kind: 'any', note: 'e2e' })).body.invites.map((i) => i.code);
    ok(inv.length === 7, '7 mã đơn');

    console.log('— Khách đặt đơn trên web (mỗi khách 1 IP)');
    const orders = [
      { sid: 'ITDSIU26001', pw: 'Pass@1', plan: 'IS103IU: 01 | 02\nIS057IU: 01', want: { IS103IU: '01', IS057IU: '01' }, end: 'done' },
      { sid: 'ITDSIU26002', pw: 'Pass@2', plan: 'IS026IU: 01 | 02\nIS074IU: 03', want: { IS026IU: '02', IS074IU: '03' }, end: 'done' },
      { sid: 'ITDSIU26003', pw: 'Pass@3', plan: 'IS020IU: 02\nIS103IU: 02', want: { IS020IU: '02', IS103IU: '02' }, end: 'done' },
      { sid: 'ITDSIU26004', pw: 'wrong-pass-xyz', plan: 'EE049IU: 01', want: { EE049IU: '01' }, end: 'needs_attention' },
      { sid: 'ITDSIU26005', pw: 'Pass@5', plan: 'IS020IU: 01', want: { IS020IU: '03' }, end: 'needs_attention' },
    ];
    for (const [i, o] of orders.entries()) {
      const r = await call(P, '/api/orders', { kind: 'register', invite: inv[i], studentCode: o.sid, sealed: sealFor(creds, o.sid, o.pw), elapsed: 5000, rawPlanText: o.plan, contact: 'zalo ' + i, consent: true }, '198.51.100.' + (10 + i));
      ok(r.status === 201 && r.body.id && r.body.token, `đơn ${o.sid} → ${r.status}`);
      ok(!JSON.stringify(r.body).includes(o.pw), '  phản hồi không chứa mật khẩu');
      Object.assign(o, { id: r.body.id, token: r.body.token });
    }
    const sv = await call(P, '/api/orders', { kind: 'survey', invite: inv[5], studentCode: 'ITDSIU26006', surveyKinds: ['course', 'service', 'firstyear'], surveyYear: '2026-2027', surveySem: '1', consent: true, elapsed: 5000 }, '198.51.100.30');
    ok(sv.status === 201, 'đơn khảo sát ITDSIU26006 (môn học + dịch vụ + năm nhất)');
    ok(creds.size() === 5, '5 mật khẩu đang giữ trong RAM');
    const disk0 = fs.readdirSync(DATA).map((f) => { try { return fs.readFileSync(path.join(DATA, f), 'utf8'); } catch { return ''; } }).join('\n');
    ok(!PASSWORDS.some((p) => disk0.includes(p)), 'không có mật khẩu nào trong thư mục data');

    console.log(`— Mở ${SLOTS} slot Chrome`);
    const st = await call(D, '/api/slots/start', {});
    ok(st.status === 200 && st.body.slots.filter((s) => s.running).length === SLOTS, `${SLOTS} slot chạy` + (st.status !== 200 ? ' ' + JSON.stringify(st.body) : ''));
    if (st.status !== 200) throw new Error('slot');

    const t0 = Date.now(), all = () => [...orders.map((o) => o.id), sv.body.id];
    const terminal = new Set(['done', 'needs_attention', 'cancelled', 'resolved']);
    let maxBusy = 0;
    while (Date.now() - t0 < 8 * 60000) {
      const s = store; const ls = all().map((id) => s.getOrder(id));
      maxBusy = Math.max(maxBusy, orch.getSlots().filter((x) => x.orderId).length);
      if (ls.every((o) => terminal.has(o.status))) break;
      if ((Date.now() - t0) % 30000 < 1600) console.log('   …', ls.map((o) => o.studentCode.slice(-2) + ':' + o.status).join(' '));
      await sleep(1500);
    }
    console.log(`  (xong vòng 1 sau ${Math.round((Date.now() - t0) / 1000)} giây, tối đa ${maxBusy} slot bận cùng lúc)`);
    const usedSlots = new Set(all().flatMap((id) => store.getOrder(id).logs.map((l) => (l.match(/^Slot (\d) bắt đầu/) || [])[1]).filter(Boolean)));
    ok(usedSlots.size >= 2, `các slot chạy song song (dùng slot ${[...usedSlots].join(', ')})`);

    for (const o of orders) {
      const g = store.getOrder(o.id);
      ok(g.status === o.end, `${o.sid}: ${g.status}${g.errorReason ? ' – ' + g.errorReason : ''}`);
    }
    const d4 = store.getOrder(orders[3].id);
    ok(d4.needPassword === true && !creds.has(d4.id), 'sai mật khẩu → xoá mật khẩu, chờ khách nhập lại');
    const d5 = store.getOrder(orders[4].id);
    ok(/IS020IU/.test(d5.errorReason), 'môn đã lưu ở nhóm khác → dừng, báo lỗi');

    console.log('— Khách tra cứu và nhập lại mật khẩu');
    const lk = await call(P, '/api/lookup', { id: orders[3].id, token: orders[3].token }, '198.51.100.13');
    ok(lk.status === 200 && lk.body.order.needPassword === true, 'tra cứu thấy "cần nhập lại mật khẩu"');
    const bad = await call(P, '/api/lookup', { id: orders[3].id, token: orders[0].token }, '198.51.100.13');
    ok(bad.status === 404, 'mã tra cứu của đơn khác → không xem được');
    const rp = await call(P, '/api/lookup/password', { id: orders[3].id, token: orders[3].token, sealed: sealFor(creds, 'ITDSIU26004', 'Pass@4') }, '198.51.100.13');
    ok(rp.status === 200 && ['queued', 'running'].includes(rp.body.order.status), 'nhập lại mật khẩu → đơn quay lại hàng đợi' + (rp.status !== 200 ? ' ' + JSON.stringify(rp.body) : ''));
    const t1 = Date.now();
    while (Date.now() - t1 < 4 * 60000 && !terminal.has(store.getOrder(orders[3].id).status)) await sleep(1500);
    const d4b = store.getOrder(orders[3].id);
    ok(d4b.status === 'done' && d4b.attempt === 2, `ITDSIU26004 lần 2: ${d4b.status} ${d4b.errorReason || ''}`);

    console.log('— Edusoft giả: kiểm từng tài khoản');
    const ms = JSON.parse(await edu('/__state'));
    for (const o of orders) {
      const u = o.sid.toLowerCase(), sel = ms.sel[u] || {};
      const got = Object.fromEntries(Object.entries(sel).map(([c, [g]]) => [c, g]));
      ok(JSON.stringify(got, Object.keys(got).sort()) === JSON.stringify(o.want, Object.keys(o.want).sort()), `${u}: ${JSON.stringify(got)}`);
      const unsaved = Object.entries(sel).filter(([, [, s]]) => s !== 'Đã lưu vào CSDL');
      ok(!unsaved.length, `${u}: mọi môn "Đã lưu vào CSDL"`);
    }
    ok(!ms.log.some((e) => e.ev === 'cancel'), 'không có lệnh huỷ môn nào');
    const fails = ms.log.filter((e) => e.ev === 'login' && !e.ok);
    ok(fails.length === 1 && fails[0].user === 'itdsiu26004', 'chỉ 1 lần đăng nhập sai (không thử đi thử lại)');
    const okLogins = ms.log.filter((e) => e.ev === 'login' && e.ok);
    ok(new Set(okLogins.map((e) => e.sid)).size === okLogins.length, 'mỗi lần đăng nhập là một phiên mới (cookie đã xoá giữa các đơn)');
    const users = new Set(ms.log.filter((e) => e.ev !== 'login').map((e) => e.user));
    ok([...users].every((u) => orders.some((o) => o.sid.toLowerCase() === u)), 'không thao tác trên tài khoản lạ');

    console.log('— Khảo sát hộ');
    const svo = store.getOrder(sv.body.id);
    ok(svo.status === 'done', `đơn khảo sát: ${svo.status} ${svo.errorReason || ''}`);
    const kinds = Object.fromEntries((svo.surveyResult || []).map((r) => [r.kind, r]));
    ok(kinds.course && kinds.course.n === 3, `phiếu môn học: ${JSON.stringify(kinds.course)}`);
    ok(kinds.service && kinds.service.n >= 1, `phiếu dịch vụ: ${JSON.stringify(kinds.service)}`);
    ok(kinds.firstyear && kinds.firstyear.n >= 1, `phiếu năm nhất: ${JSON.stringify(kinds.firstyear)}`);
    const ql = JSON.parse(await qato('/log'));
    const fy = ql.log.filter((e) => e.kind === 'firstyearsurvey');
    ok(fy.length === 1 && fy[0].sid === 'ITDSIU26006', 'phiếu năm nhất nộp đúng 1 lần cho đúng MSSV');
    const fyFact = fy[0] ? fy[0].answers.filter((a) => a && typeof a.text === 'string' && a.text && !/^\[[^\]]*\]$/.test(a.text)) : [];
    ok(fyFact.length === 0, 'không bịa thông tin cá nhân (ô tự luận để trống)');

    console.log('— Bằng chứng và dọn sạch');
    const ev = await call(P, '/api/lookup/evidence', { id: orders[0].id, token: orders[0].token }, '198.51.100.10');
    ok(ev.status === 200 && ev.body.slice(1, 4).toString() === 'PNG', 'khách tải được ảnh bằng chứng');
    ok(creds.size() === 1 && creds.has(orders[4].id), 'RAM chỉ còn mật khẩu của đơn lỗi (giữ tối đa 2 giờ để chạy lại), đơn xong đã xoá');
    ok(creds.expiresAt(orders[4].id) - Date.now() <= 120 * 60000 + 5000, 'đơn lỗi: mật khẩu tự xoá sau ≤ 2 giờ');
    const evs = bb.recent({ limit: 500 });
    const e5 = evs.find((e) => e.lvl === 'error' && e.msg.includes(orders[4].id));
    ok(e5 && e5.data && e5.data.ext && (e5.data.ext.runLog || []).length > 0, 'hộp đen có nhật ký IU Helper của đơn lỗi');
    ok(!JSON.stringify(evs).match(/Pass@\d|wrong-pass-xyz/), 'hộp đen không chứa mật khẩu nào');
    for (const s of orch.slots) {
      const x = await s.driver.callExtension('status', {});
      ok(x && !x.credSet && !x.run && !x.settings, `slot ${s.driver.slotId}: tiện ích đã xoá sạch (không mật khẩu, không đơn cũ)`);
      const { cookies } = await s.driver.cdp.send('Storage.getCookies', {});
      ok(!cookies.some((c) => /hcmiu/.test(c.domain)), `slot ${s.driver.slotId}: không còn cookie Edusoft/qato`);
    }
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    const leak = walk(DATA).filter((f) => !f.endsWith('.png')).filter((f) => { const t = fs.readFileSync(f, 'latin1'); return PASSWORDS.some((p) => t.includes(p)); });
    ok(!leak.length, 'thư mục data không chứa mật khẩu' + (leak.length ? ': ' + leak.join(', ') : ''));
  } catch (e) { failN++; console.log('LỖI', e.stack); }
  finally { await srv.close(); }
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  let profLeak = [];
  try { profLeak = walk(PROF).filter((f) => { try { const st2 = fs.statSync(f); if (st2.size > 20e6) return false; const t = fs.readFileSync(f, 'latin1'); return ['Pass@1', 'Pass@2', 'Pass@3', 'Pass@4', 'Pass@5'].some((p) => t.includes(p)); } catch { return false; } }); } catch {}
  ok(!profLeak.length, 'hồ sơ Chrome không lưu mật khẩu' + (profLeak.length ? ': ' + profLeak.slice(0, 5).join(', ') : ''));

  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
  process.exit(failN ? 1 : 0);
})();
