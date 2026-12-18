'use strict';
// Slot làm việc không phải đơn: đọc CTĐT của khách, lấy danh sách lớp có giãn cách, và chế độ khách khi nhận đơn.
// Chạy Chrome thật (tiện ích IU Helper) với Edusoft GIẢ của repo, giống e2e_slots.js:
//   python3 tests/mock/edusoft_multi.py 127.0.0.2 443 cert.pem key.pem
// (Chrome trỏ tên miền thật về 127.0.0.2 bằng --host-resolver-rules, bỏ qua lỗi chứng chỉ tự ký.)
const fs = require('node:fs'), path = require('node:path'), https = require('node:https');
const { CdpSlotDriver } = require(path.join(__dirname, '..', 'app', 'cdp-slot'));
const { parsePlanText } = require(path.join(__dirname, '..', 'app', 'parser'));
const { RM_SEED_CTDT } = require(path.join(__dirname, '..', 'extension', 'roadmap.js'));

const TMP = process.env.E2E_TMP || '/tmp/e2e-ctdt';
const PASSWORDS = ['Pass@1', 'Pass@3', 'Pass@4', 'Pass@9', 'sai-mat-khau-xyz'];
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const edu = (p) => new Promise((res, rej) => {
  const r = https.request({ host: '127.0.0.2', servername: 'edusoftweb.hcmiu.edu.vn', port: 443, path: p, rejectUnauthorized: false, headers: { Host: 'edusoftweb.hcmiu.edu.vn' } },
    (s) => { let b = ''; s.on('data', (c) => (b += c)); s.on('end', () => res(b)); });
  r.on('error', rej); r.end();
});
const state = async () => JSON.parse(await edu('/__state'));
// Hỏi lại mỗi giây tới khi fn trả kết quả khác 'working' (hoặc hết giờ → trả lần hỏi cuối)
async function settle(fn, ms) {
  const t0 = Date.now(); let r = null;
  while (Date.now() - t0 < ms) { r = await fn(); if (r && r.phase !== 'working') return r; await sleep(1000); }
  return r;
}
async function section(name, fn) {
  console.log('— ' + name);
  try { await fn(); } catch (e) { failN++; console.log('  ✗ LỖI', e.stack); }
}

(async () => {
  fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
  let st0 = null;
  try { st0 = await state(); } catch (_) {}
  if (!st0) { console.log('Không thấy Edusoft giả ở 127.0.0.2:443 – chạy: python3 tests/mock/edusoft_multi.py 127.0.0.2 443 cert.pem key.pem'); process.exit(1); }
  if (!(st0.features || []).includes('ctdt')) { console.log('Edusoft giả đang chạy là bản cũ (chưa có trang CTĐT) – chạy lại bằng tests/mock/edusoft_multi.py của repo.'); process.exit(1); }
  await edu('/__reset');

  const drv = new CdpSlotDriver(1, { headless: true, profileDir: path.join(TMP, 'prof1'), preferredPort: 9360,
    extraArgs: ['--no-sandbox', '--no-proxy-server', '--ignore-certificate-errors', '--host-resolver-rules=MAP edusoftweb.hcmiu.edu.vn 127.0.0.2, MAP qato.hcmiu.edu.vn 127.0.0.3'] });
  try {
    await drv.start();

    await section('Đọc CTĐT: đúng mật khẩu', async () => {
      await drv.resetSlot();
      const t0 = Date.now();
      const r = await drv.readCtdt({ user: 'itdsiu26001', pass: 'Pass@1' });
      ok(r && r.ok, 'slot nhận việc đọc CTĐT ' + JSON.stringify(r));
      const p = await settle(() => drv.pollCtdt(), 60000);
      ok(p && p.phase === 'done', `phase 'done' sau ${Math.round((Date.now() - t0) / 1000)} giây` + (p && p.error ? ' – ' + p.error : ''));
      const rows = (p && p.rows) || [], by = Object.fromEntries(rows.map((x) => [x.code, x]));
      ok(rows.length >= 90, `${rows.length} dòng CTĐT (≥ 90)`);
      ok(by.IS103IU && by.IS103IU.done === true, 'IS103IU đã học (cột Đã học ghi "X")');
      ok(by.EN008IU && by.EN008IU.done === true, 'EN008IU đã học (cột Đã học ghi mã môn)');
      ok(by.BA005IU && by.BA005IU.done === false, 'BA005IU chưa học');
      ok(by.IS113IU && by.IS113IU.group === '0101', 'IS113IU thuộc nhóm tự chọn 0101');
      ok(by.IS071IU && by.IS071IU.tc === 10 && by.IS071IU.year === 2029 && by.IS071IU.term === 1, 'IS071IU: 10 TC, năm 2029, học kỳ 1');
      ok(p && p.sem === '2026-2', `sem ${p && p.sem} = 2026-2`);
      ok(p && !JSON.stringify(p).includes('Pass@1'), 'kết quả không chứa mật khẩu');
      const lg = (await state()).log.filter((e) => e.ev === 'login' && e.user === 'itdsiu26001');
      ok(lg.length === 1 && lg[0].ok, 'đăng nhập đúng 1 lần');
    });

    await section('Lấy danh sách lớp (slot đang đăng nhập), giãn cách giữa hai lần lọc', async () => {
      const since = Date.now() / 1000;
      const r = await drv.collect(['IS103IU', 'IT069IU'], 4000);
      ok(r && r.ok, 'slot nhận việc lấy danh sách lớp ' + JSON.stringify(r));
      const p = await settle(() => drv.pollCollect(), 120000);
      ok(p && p.phase === 'done' && p.done === 2 && p.total === 2, `phase ${p && p.phase}, ${p && p.done}/${p && p.total}` + (p && p.error ? ' – ' + p.error : ''));
      const pool = (p && p.pool) || {};
      ok(Object.keys(pool).sort().join() === 'IS103IU,IT069IU' && pool.IS103IU.length === 2 && pool.IT069IU.length === 2, 'pool 2 môn, mỗi môn 2 lớp: ' + Object.keys(pool).join(', '));
      const x = (pool.IT069IU || []).find((c) => c.group === '01') || {};
      ok(x.classCode === 'ITIT26IU01' && JSON.stringify(x.sessions) === JSON.stringify([['Ba', 1, 4]]), 'lớp IT069IU-01 đủ mã lớp và giờ học');
      ok(p && Array.isArray(p.missing) && !p.missing.length, 'không môn nào thiếu lớp');
      const ms = await state(), f = ms.log.filter((e) => e.ev === 'filter' && e.t >= since - 1);
      ok(f.map((e) => e.c).join() === 'IS103IU,IT069IU', 'Edusoft giả nhận đúng 2 lần lọc: ' + f.map((e) => e.c).join(', '));
      const gaps = f.slice(1).map((e, i) => e.t - f[i].t);
      ok(gaps.length === 1 && gaps.every((g) => g >= 4), `cách nhau ${gaps.map((g) => g.toFixed(2)).join(', ')} giây (≥ 4)`);
      ok(!ms.log.some((e) => ['sel', 'save', 'cancel'].includes(e.ev)), 'chỉ đọc: không chọn, lưu hay huỷ môn nào');
    });

    // Slot vẫn đăng nhập itdsiu26001 (vừa lấy lớp). readCtdt cho khách khác phải tự làm sạch phiên trước,
    // nếu không trang đăng nhập (đang đăng nhập → về trang chủ) sẽ dẫn thẳng tới CTĐT của itdsiu26001.
    await section('Đọc CTĐT cho khách khác khi slot còn phiên cũ: không bao giờ trả CTĐT của người trước', async () => {
      const since = Date.now() / 1000;
      const r = await drv.readCtdt({ user: 'itdsiu26004', pass: 'Pass@4' });
      ok(r && r.ok, 'slot nhận việc');
      const p = await settle(() => drv.pollCtdt(), 60000);
      ok(p && p.phase === 'done', `phase ${p && p.phase}` + (p && p.error ? ' – ' + p.error : ''));
      const ev = (await state()).log.filter((e) => e.t >= since);
      ok(ev.some((e) => e.ev === 'login' && e.ok && e.user === 'itdsiu26004'), 'đăng nhập bằng tài khoản khách itdsiu26004');
      const views = ev.filter((e) => e.ev === 'ctdt').map((e) => e.user);
      ok(views.length >= 1 && views.every((u) => u === 'itdsiu26004'), 'trang CTĐT chỉ mở dưới phiên itdsiu26004: ' + views.join(', '));
    });

    await section('Đọc CTĐT: sai mật khẩu', async () => {
      await drv.resetSlot();
      const r = await drv.readCtdt({ user: 'itdsiu26002', pass: 'sai-mat-khau-xyz' });
      ok(r && r.ok, 'slot nhận việc');
      const p = await settle(() => drv.pollCtdt(), 30000);
      ok(p && p.phase === 'error' && /sai mật khẩu/.test(p.error || ''), `phase ${p && p.phase}: ${p && p.error}`);
      await sleep(6000);   // hơn một vòng đọc trang (5 giây) – không được tự đăng nhập lại
      const lg = (await state()).log.filter((e) => e.ev === 'login' && e.user === 'itdsiu26002');
      ok(lg.length === 1 && !lg[0].ok, `Edusoft giả nhận đúng 1 lần đăng nhập (${lg.length})`);
      ok((await drv.pollCtdt()).phase === 'error', 'vẫn báo lỗi, không thử lại');
      ok(!JSON.stringify(p).includes('sai-mat-khau-xyz'), 'lỗi không chứa mật khẩu');
    });

    // Quyết định của bộ điều phối: hết giờ 90 giây là việc của Task 6. Ở đây tiện ích thấy ngay trang CTĐT hiện font VNI
    // (không đọc được) và báo lỗi "font" luôn, không chờ 90 giây.
    await section('Đọc CTĐT: tài khoản để font VNI', async () => {
      await drv.resetSlot();
      const t0 = Date.now();
      const r = await drv.readCtdt({ user: 'itdsiu26009', pass: 'Pass@9' });
      ok(r && r.ok, 'slot nhận việc');
      const p = await settle(() => drv.pollCtdt(), 30000);
      ok(p && p.phase === 'error' && /font/i.test(p.error || '') && /VNI/.test(p.error || ''), `phase ${p && p.phase} sau ${Math.round((Date.now() - t0) / 1000)} giây: ${p && p.error}`);
      const st = await drv.callExtension('status', {});
      ok(st && st.ctdt && !(st.ctdt.rows || []).length, 'không ghi CTĐT đọc sai chữ');
    });

    await section('Chế độ khách: đơn 1 môn', async () => {
      await drv.resetSlot();
      const plan = parsePlanText('IT069IU: 01 | 02').courses;
      const seed = RM_SEED_CTDT.map((x) => x[0]).filter((c) => c !== 'MP001IU');   // MP001IU: môn Quân sự toàn trường (allowedExtra), không riêng chủ dự án
      const leaks = (st) => { const blob = JSON.stringify({ settings: st.settings, run: st.run }); return seed.filter((c) => blob.includes(c)); };
      const d = await drv.dispatchJob({ orderId: 'E2E-T5', studentCode: 'ITDSIU26003', parsedPlan: plan, requireClass: '', saveMode: 'auto', autoReplan: true,
        scheduledAt: null, cred: { user: 'itdsiu26003', pass: 'Pass@3' } });
      ok(d && d.ok, 'nhận đơn ' + JSON.stringify(d));
      const s1 = await drv.callExtension('status', {});
      ok(s1.settings && s1.settings.plan.map((c) => c.code).join() === 'IT069IU', 'settings.plan chỉ có IT069IU');
      ok(s1.settings && s1.settings.requireClass === '' && s1.settings.allowedExtra === 'MP001IU', 'requireClass lấy từ đơn (rỗng), allowedExtra giữ MP001IU');
      ok(!leaks(s1).length, 'ngay khi nhận đơn: không mã nào của RM_SEED_CTDT trong eds_settings/eds_run ' + leaks(s1).join(' '));
      const p = await settle(() => drv.pollStatus(), 120000);
      ok(p && p.phase === 'done' && p.chosen.includes('IT069IU'), `đơn chạy xong: ${p && p.phase} ${JSON.stringify(p && p.chosen)}` + (p && p.errorReason ? ' – ' + p.errorReason : ''));
      const s2 = await drv.callExtension('status', {});
      ok(s2.run && s2.run.planList.map((c) => c.code).join() === 'IT069IU', 'eds_run chỉ chạy IT069IU');
      ok(!leaks(s2).length, 'chạy xong: không mã nào của RM_SEED_CTDT trong eds_settings/eds_run ' + leaks(s2).join(' '));
      const sel = (await state()).sel.itdsiu26003 || {};
      ok(JSON.stringify(sel) === JSON.stringify({ IT069IU: ['01', 'Đã lưu vào CSDL'] }), 'Edusoft giả: itdsiu26003 đã lưu IT069IU nhóm 01 ' + JSON.stringify(sel));
    });

    // Kiểm tra mật khẩu tối hôm trước: chỉ đăng nhập rồi thôi; slot tự dọn phiên cũ trước khi đăng nhập.
    await section('Kiểm tra mật khẩu: đúng mật khẩu → ok, chỉ đăng nhập (không mở CTĐT, không lọc, không lưu)', async () => {
      const since = Date.now() / 1000;
      const r = await drv.checkLogin({ user: 'itdsiu26001', pass: 'Pass@1' });
      ok(r && r.ok, 'slot nhận việc ' + JSON.stringify(r));
      const p = await settle(() => drv.pollLogin(), 40000);
      ok(p && p.phase === 'ok', `phase ${p && p.phase}` + (p && p.error ? ' – ' + p.error : ''));
      await sleep(6000);   // hơn một vòng đọc trang: không được mở thêm trang nào
      const ev = (await state()).log.filter((e) => e.t >= since);
      ok(ev.filter((e) => e.ev === 'login' && e.user === 'itdsiu26001' && e.ok).length === 1, 'Edusoft giả nhận đúng 1 lần đăng nhập đúng');
      ok(!ev.some((e) => ['ctdt', 'filter', 'sel', 'save', 'cancel'].includes(e.ev)), 'không mở CTĐT, không lọc, không chọn/lưu môn: ' + ev.map((e) => e.ev).join());
      ok(!JSON.stringify(p).includes('Pass@1'), 'kết quả không chứa mật khẩu');
      await drv.resetSlot();
    });

    await section('Kiểm tra mật khẩu: sai mật khẩu → failed, đăng nhập đúng 1 lần, không thử lại', async () => {
      const since = Date.now() / 1000;
      const r = await drv.checkLogin({ user: 'itdsiu26002', pass: 'sai-mat-khau-xyz' });
      ok(r && r.ok, 'slot nhận việc');
      const p = await settle(() => drv.pollLogin(), 40000);
      ok(p && p.phase === 'failed', `phase ${p && p.phase}`);
      await sleep(6000);
      const lg = (await state()).log.filter((e) => e.ev === 'login' && e.user === 'itdsiu26002' && e.t >= since);
      ok(lg.length === 1 && !lg[0].ok, `Edusoft giả nhận đúng 1 lần đăng nhập (${lg.length})`);
      ok((await drv.pollLogin()).phase === 'failed' && !JSON.stringify(p).includes('sai-mat-khau-xyz'), 'vẫn failed, không chứa mật khẩu');
    });

    await section('Kiểm tra mật khẩu: slot còn phiên của khách trước → đăng nhập lại bằng tài khoản mới', async () => {
      await drv.resetSlot();
      await drv.checkLogin({ user: 'itdsiu26001', pass: 'Pass@1' });
      await settle(() => drv.pollLogin(), 40000);                    // slot đang đăng nhập itdsiu26001
      const since = Date.now() / 1000;
      const r = await drv.checkLogin({ user: 'itdsiu26004', pass: 'Pass@4' });
      ok(r && r.ok, 'slot nhận việc');
      const p = await settle(() => drv.pollLogin(), 40000);
      ok(p && p.phase === 'ok', `phase ${p && p.phase}`);
      const ev = (await state()).log.filter((e) => e.ev === 'login' && e.t >= since);
      ok(ev.length === 1 && ev[0].user === 'itdsiu26004' && ev[0].ok, 'đăng nhập đúng tài khoản mới, không dùng phiên cũ');
      ok((await drv.pollLogin()).phase !== 'failed', 'cờ sai mật khẩu của lần trước không còn');
    });

    await section('Dọn slot', async () => {
      await drv.resetSlot();
      const x = await drv.callExtension('status', {});
      ok(x && !x.credSet && !x.run && !x.settings && !x.ctdt && !x.login && !x.pool && !x.collect, 'slot sạch: không mật khẩu, không CTĐT, không danh sách lớp');
      const p = await drv.pollCtdt();
      ok(p.phase === 'error', 'hỏi CTĐT khi slot chưa nhận việc → báo lỗi, không treo');
    });

    await section('Lấy lớp khi slot chưa đăng nhập: chờ chủ dự án đăng nhập, không lọc gì', async () => {
      const since = Date.now() / 1000;
      const r = await drv.collect(['IS103IU'], 2000);
      ok(r && r.ok, 'slot nhận việc');
      const s = await drv.callExtension('status', {});
      ok(s.collect && s.collect.gapMs === 4000 && s.run && s.run.settings.collectGapMs === 4000, 'giãn cách xin 2 giây → nâng lên 4 giây');
      ok(s.settings === null, 'không ghi cài đặt lấy lớp vào eds_settings');
      let p = null;
      for (let i = 0; i < 15 && !(p && p.waitingLogin); i++) { await sleep(1000); p = await drv.pollCollect(); }
      ok(p && p.phase === 'working' && p.waitingLogin === true && p.done === 0 && p.total === 1, 'báo đang chờ đăng nhập ' + JSON.stringify(p));
      ok(!(await state()).log.some((e) => (e.t || 0) >= since), 'không đăng nhập, không lọc trên Edusoft');
      await drv.resetSlot();
    });
  } catch (e) { failN++; console.log('LỖI', e.stack); }
  finally { await drv.stop(); }

  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  let leak = [];
  try { leak = walk(TMP).filter((f) => { try { if (fs.statSync(f).size > 20e6) return false; const t = fs.readFileSync(f, 'latin1'); return PASSWORDS.some((p) => t.includes(p)); } catch { return false; } }); } catch {}
  ok(!leak.length, 'hồ sơ Chrome không lưu mật khẩu' + (leak.length ? ': ' + leak.slice(0, 5).join(', ') : ''));
  console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
  process.exit(failN ? 1 : 0);
})();
