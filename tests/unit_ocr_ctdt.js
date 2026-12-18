'use strict';
// Kiểm thử bộ đọc ảnh CTĐT (Việc 10): ocrRowsFromText(chữ OCR, mã đã biết) → các dòng CTĐT. Không cần Chrome.
// Chạy: node tests/unit_ocr_ctdt.js
//  • Chữ mẫu tự soạn (có lỗi OCR điển hình) ở tests/mau-ctdt-ocr/ – đưa lên GitHub.
//  • Chữ OCR thật của ảnh CTĐT riêng của chủ dự án ở tests/mau-ctdt-ocr-rieng/ – CHỈ trên máy (có .gitignore), chỉ kiểm khi thư mục có.
// Tạo chữ OCR thật từ ảnh (Tesseract thật trong Chrome headless, trang web thật – ảnh không rời máy):
//   node tests/unit_ocr_ctdt.js --tao-mau anh1.png anh2.png …   → ghi tests/mau-ctdt-ocr-rieng/<tên ảnh>.txt
const fs = require('node:fs'), path = require('node:path');
const OCR = require(path.join(__dirname, '..', 'app', 'web', 'ocr-ctdt.js'));
const MAU = path.join(__dirname, 'mau-ctdt-ocr'), RIENG = path.join(__dirname, 'mau-ctdt-ocr-rieng');

if (process.argv[2] === '--tao-mau') { taoMau(process.argv.slice(3)).then((n) => process.exit(n ? 0 : 1), (e) => { console.error(e); process.exit(1); }); return; }

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const J = JSON.stringify;
const rowsOf = (t, k) => OCR.ocrRowsFromText(t, k || new Set());
const one = (t, k) => rowsOf(t, k)[0] || {};
const find = (rs, c) => rs.find((r) => r.code === c) || {};
const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '0') + '%';
// Chấm một bộ mẫu (đáp án + chữ OCR từng ảnh): mã đúng, mã thừa, Đã học/TC đúng, "chắc mà sai"
function cham(dir) {
  const dap = JSON.parse(fs.readFileSync(path.join(dir, 'dap-an.json'), 'utf8')).anh;
  const per = Object.keys(dap).map((f) => rowsOf(fs.readFileSync(path.join(dir, f), 'utf8')));
  const all = OCR.mergeRows(per), exp = new Map();
  for (const list of Object.values(dap)) for (const e of list) exp.set(e.code, e);
  const s = { all, exp, codes: 0, extra: [], missing: [], done: 0, doneN: 0, doneUnsure: 0, doneWrong: [], tc: 0, unsure: 0, sureWrong: [] };
  for (const [code, e] of exp) {
    const r = all.find((x) => x.code === code); if (!r) { s.missing.push(code); continue; }
    s.codes++; if (!r.sure) s.unsure++;
    if (e.done !== null) { s.doneN++; if (r.done === e.done) s.done++; else if (r.done === null) s.doneUnsure++; else s.doneWrong.push(code); }
    if (r.tc === e.tc) s.tc++;
    if (r.sure && ((e.done !== null && r.done !== e.done) || r.tc !== e.tc)) s.sureWrong.push(code);
  }
  s.extra = all.filter((r) => !exp.has(r.code)).map((r) => r.code);
  return s;
}

console.log('— Mẫu tự soạn: CTĐT bịa 96 môn, 3 ảnh chồng mép, mỗi ảnh 2 lượt đọc có lỗi OCR điển hình');
{
  const s = cham(MAU);
  ok(s.all.length >= 90, `đọc ra ≥ 90 mã (${s.all.length})`);
  ok(s.codes / s.exp.size >= 0.95 && !s.extra.length, `mã đúng ${s.codes}/${s.exp.size} (${pct(s.codes, s.exp.size)}), không thừa mã${s.extra.length ? ': ' + s.extra.join(', ') : ''}${s.missing.length ? ' · thiếu ' + s.missing.join(', ') : ''}`);
  ok(find(s.all, 'IS103IU').done === true, 'IS103IU: đã học (cột cuối "X")');
  ok(find(s.all, 'EN008IU').done === true, 'EN008IU: đã học (cột cuối là mã môn)');
  ok(find(s.all, 'BA130IU').done === true, 'BA130IU: đã học (cột cuối là mã môn khác thay thế)');
  ok(find(s.all, 'BA005IU').done === false, 'BA005IU: chưa học');
  ok(find(s.all, 'IS071IU').tc === 10, 'IS071IU: 10 TC');
  ok(find(s.all, 'MP001IU').tc === 0 && find(s.all, 'ENEE2001IU').code && find(s.all, 'IT007UN').code && find(s.all, 'MAFE308IU').code, 'đọc được mã 4 chữ, 4 số, đuôi UN và môn 0 TC');
  ok(!s.sureWrong.length, `không có dòng "chắc chắn" mà sai Đã học/TC${s.sureWrong.length ? ': ' + s.sureWrong.join(', ') : ''}`);
  ok(s.done / s.doneN >= 0.95 && !s.doneWrong.length, `Đã học đúng ${s.done}/${s.doneN} (${pct(s.done, s.doneN)}), chưa rõ ${s.doneUnsure}, sai hẳn ${s.doneWrong.length}`);
  ok(s.tc / s.codes >= 0.95, `TC đúng ${s.tc}/${s.codes} (${pct(s.tc, s.codes)})`);
  ok(s.unsure <= 10, `dòng ⚠ chưa chắc: ${s.unsure}`);
  ok(find(s.all, 'IS058IU').name === 'Time Series & Forecasting (thu)', 'tên môn giữ dấu & và ngoặc');
}

console.log('— Sửa mã bằng danh sách mã đã biết (danh sách lớp của kỳ)');
ok(one('28   IS1O3IU   Deterministic models in OR   3   0   2026   2   X', new Set(['IS103IU'])).code === 'IS103IU', 'IS1O3IU → IS103IU (known)');
{
  const line = '1  ENOOSIU  Listening AE1  2  0  2025  1  X';
  const a = one(line), b = one(line, new Set(['EN008IU', 'MA001IU']));
  ok(a.code === 'EN005IU' && a.sure === false, 'S mơ hồ (5 hay 8), không có danh sách → đọc EN005IU nhưng ⚠ chưa chắc');
  ok(b.code === 'EN008IU' && b.sure === true, '…có EN008IU trong danh sách → EN008IU, chắc chắn');
  ok(one('1  ENOOSIU  Listening AE1  2  0  2025  1  ENOO8IU').code === 'EN008IU', 'không có danh sách: mã ở cột Đã học (cùng môn) giúp chọn EN008IU');
  const c = one('6  PEO15IU  Philosophy  3  0  2025  1  PE008IU');
  ok(c.code === 'PE015IU' && c.done === true, 'mã môn thay thế khác hẳn ở cột Đã học không làm đổi mã của dòng');
  const k = new Set(['ZZ999IU', 'IS067IU', 'MA001IU']);
  const r = rowsOf('24  ISO67IU  Warehouse  3  0  2026  2  X\n25  BAOOSIU  Accounting  3  0  2026  2', k);
  ok(J(r.map((x) => x.code)) === J(['IS067IU', 'BA005IU']), 'không bao giờ thêm mã chỉ có trong danh sách mà không đọc được (ZZ999IU, MA001IU)');
  ok(one('24  IS1S7IU  Warehouse  3  0  2026  2  X', new Set(['IS157IU', 'IS187IU'])).code === 'IS157IU', 'hai mã trong danh sách cùng khớp → giữ cách đọc rẻ nhất, không đoán bừa');
}

console.log('— Từng kiểu lỗi OCR ở cột mã (đo trên ảnh Xem CTĐT thật)');
for (const [w, want] of [['IS103IU', 'IS103IU'], ['1S113IU', 'IS113IU'], ['«1S113IU', 'IS113IU'], ['—sISLO9IU', 'IS109IU'], ['_—sis107IU', 'IS107IU'], ['Iso27lu', 'IS027IU'], ['Is027]U', 'IS027IU'],
  ['ISO045IU', 'IS045IU'], ['PEO171IU', 'PE017IU'], ['ENOQ12IU', 'EN012IU'], ['PEOQ19IU', 'PE019IU'], ['ISO0261U', 'IS026IU'], ['1$0311IU', 'IS031IU'], ['I$112IU', 'IS112IU'], ['CH0111U', 'CH011IU'],
  ['IT1201U', 'IT120IU'], ['IS1141U', 'IS114IU'], ['MAFE308I1U', 'MAFE308IU'], ['MAFE207IU', 'MAFE207IU'], ['ENEE2001IU', 'ENEE2001IU'], ['ENEE20081U', 'ENEE2008IU'], ['CHE2041IU', 'CHE2041IU'],
  ['IT007UN', 'IT007UN'], ['ITO11UN', 'IT011UN'], ['CES505IU', 'CE505IU'], ['CESOSIU', 'CE505IU'], ['BALS6IU', 'BA156IU'], ['BMO033IU', 'BM033IU'], ['ISoS8IU', 'IS058IU'], ['ISQ66IU', 'IS066IU']]) {
  ok(OCR.codeOf(w) === want, `${w} → ${want}${OCR.codeOf(w) !== want ? ' (đọc ra ' + OCR.codeOf(w) + ')' : ''}`);
}
ok(['Logistics', 'A2.402', '2026-2027', 'Management', 'X', 'xX', '0505', 'ENOOSIUXYZW', ''].every((w) => OCR.codeOf(w) === ''), 'chữ thường, số phòng, năm học, nhóm, dấu X… không thành mã');

console.log('— Cột Số TC, Năm, Học kỳ, BB tự chọn, Đã học');
{
  const t = (line) => one(line);
  let r = t('45 IS1741U  Scientific Writing (test)  30  2027  2 0202');
  ok(r.tc === 3 && r.group === '0202' && r.done === false && r.year === 2027 && r.term === 2, '"30" = TC 3 + TCHP 0 dính nhau; nhóm 0202; chưa học');
  r = t('56 _—sis177IU  Simulation (test)  3  i)  2028  1');
  ok(r.code === 'IS177IU' && r.tc === 3 && r.done === false, 'TCHP đọc thành rác ("i)") → vẫn lấy TC 3');
  ok(t('97 ISO71IU Thesis 10 0 2029 1').tc === 10 && t('97 ISO71IU Thesis 100 2029 1').tc === 10 && t('97 ISO71IU Thesis 10 300 2029 1').tc === 10, 'Thesis 10 TC (kể cả "100" dính, TCHP đọc thành 300)');
  r = t('51  .  ISO79IU  Internship 2  .  3  0  .  2027  3  .');
  ok(r.tc === 3 && r.name === 'Internship 2' && r.term === 3 && r.done === false, 'tên có số ("Internship 2") + dấu chấm ngăn cột');
  ok(t('51 ISO79IU Internship 2 30 2027 3').tc === 3, 'tên có số + "30" dính');
  r = t('2        PHO23IU      Physics 1     2      0               2025        1                          xX');
  ok(r.code === 'PH023IU' && r.tc === 2 && r.done === true && r.name === 'Physics 1', '"xX" ở cột Đã học = đã học');
  r = t('93 -«IT1S7IU _ Statistics (test)  30  2088 °2=~= 2805  |');
  ok(r.code === 'IT157IU' && r.tc === 3 && r.done === false && r.year === '', 'năm đọc sai (2088) và nhóm đọc sai (2805) → chưa học, không ghi năm');
  r = t('87‘ ISO98IU _ Predictive Analytics (test)  30  202822”  |  .');
  ok(r.year === 2028 && r.term === 2 && r.done === false, 'Năm dính Học kỳ ("202822")');
  r = t('61 —‘IS087IU  International transportation & Logistics  30  2028  1  Bese omatoo');
  ok(r.done === null && r.sure === false && r.name === 'International transportation & Logistics', 'cột Đã học bị che (chữ lạ) → chưa rõ, ⚠');
  r = t('89  EEO59IU  Circuit Theory (test)  .  3  0  2028  2  0505  x');
  ok(r.done === true && r.group === '0505', 'nhóm 0505 + "x" → đã học');
  ok(t('29 MPOO2IU Defense Education (test) 0 0 2026 3 X').tc === 0, 'môn 0 TC');
  ok(t('12  ENG21IU  Writing (test)  2  0  2025  2  ENO21IU').code === 'EN021IU', 'G đọc nhầm từ 0 ("ENG21IU") được mã ở cột Đã học sửa lại');
  ok(!rowsOf('‘] XEM CHUONG TRINH DAO TAO KHOI LOP Hocky2-N3mhoc 2026-2027 00\nNganh: Ky thuat He thong Cong nghiep (test)\n| Sit Ma mon noe en mon Noe BO Te a> 1 CHE Nom Hocky Bs tucion Ba hoc |\nI .. | -------- lo. eo |').length, 'dòng tiêu đề, thanh cuộn, rác → không ra dòng nào');
}

console.log('— Gộp các lượt đọc và nhiều ảnh');
{
  const p1 = '7   PTOO3IU   Physical Training 3   3   0   2025   1   X', p2 = '7  PT003IU  Physical Training 3  3  0  2025  1  X';
  ok(one([p1, p2]).sure === true && rowsOf([p1, p2]).length === 1 && one(p1 + '\n\f\n' + p2).sure === true, '2 lượt đọc khớp nhau (mảng hoặc cách nhau \\f) → 1 dòng, chắc chắn');
  ok(one(p1).sure === false, 'chỉ 1 lượt đọc (mã không có trong danh sách) → ⚠ chưa chắc');
  const d = one(['7 PTOO3IU Physical Training 3 3 0 2025 1 X', '7 PT003IU Physical Training 3 3 0 2025 1']);
  ok(d.done === null && d.sure === false, '2 lượt mâu thuẫn ở Đã học → chưa rõ, ⚠');
  const t2 = one(['7 PTOO3IU Physical Training 3 3 0 2025 1 X', '7 PT003IU Physical Training 3 2 0 2025 1 X']);
  const sp = rowsOf(['6  MAOOZIU  Calculus (test)  4  0  2025  2  X', '6  MAOOSIU  Calculus (test)  4  0  2025  2  X']);
  ok(sp.length === 1 && sp[0].sure === false && sp[0].codeSure === false, 'cùng STT ở hai lượt mà mã đọc khác hẳn → vẫn một dòng, ⚠ (không đẻ thêm mã thừa)');
  const two = rowsOf('3 PEO31IU General Law (test) 3 0 2025 1 X\n4 ENOO9IU Writing (test) 2 0 2025 1 X\n1 MAOO5IU Calculus (test) 4 0 2025 1 X\n2 PHO19IU Physics (test) 2 0 2025 1 X');
  ok(two.length === 4, 'STT quay về đầu trong cùng một chữ = lượt đọc mới, các dòng khác nhau không bị gộp nhầm');
  ok(t2.sure === false, '2 lượt mâu thuẫn ở TC → ⚠');
  const s1 = { code: 'IS103IU', name: 'A', tc: 3, done: true, sure: true }, s2 = { code: 'IS103IU', name: 'A', tc: 3, done: false, sure: true }, u = { code: 'IS103IU', name: '', tc: null, done: null, sure: false };
  ok(OCR.mergeRows([[u], [s1]]).length === 1 && OCR.mergeRows([[u], [s1]])[0].sure === true, 'ảnh chồng mép: một mã một dòng, ưu tiên bản chắc chắn');
  const m = OCR.mergeRows([[s1], [s2]])[0];
  ok(m.sure === false && m.done === null, 'hai ảnh "chắc chắn" nhưng ngược nhau → ⚠ chưa rõ');
  const f = OCR.mergeRows([[{ ...u }], [{ code: 'IS103IU', name: 'B', tc: 3, done: true, sure: false }]])[0];
  ok(f.done === true && f.tc === 3 && f.sure === false, 'hai ảnh đều chưa chắc → lấy cột đọc được (Đã học, TC), vẫn ⚠');
  ok(rowsOf('5 MAOO5IU Calculus (test) 4 0 2025 1 X\n5 MAOO5IU Calculus (test) 4 0 2025 1 X\n9 MAOO5IU Calculus (test) 4 0 2025 2').length === 1, 'cùng mã ở hai dòng khác nhau → vẫn một dòng');
}

console.log('— Dữ liệu lạ, an toàn');
{
  ok(J(rowsOf('')) === '[]' && J(rowsOf(null)) === '[]' && J(rowsOf(undefined)) === '[]' && J(rowsOf('x'.repeat(5000))) === '[]', 'chuỗi rỗng / null / rác → []');
  const t0 = Date.now(), big = rowsOf(('12 IS1O3IU ' + 'a '.repeat(30) + '3 0 2026 2 X\n').repeat(20000));
  ok(Date.now() - t0 < 3000 && big.length === 1, `chữ rất dài (${Math.round(20000 * 80 / 1e6)} MB) xử lý trong ${Date.now() - t0} ms, cắt ở 400 kB`);
  const h = one('3 IS103IU <img src=x onerror=alert(1)> "q" 3 0 2026 2 X');
  ok(typeof h.name === 'string' && h.name.includes('<img') && h.name.length <= 200, 'tên môn trả nguyên chữ (web tự esc() khi vẽ), tối đa 200 ký tự');
  ok(rowsOf('1 ' + 'A'.repeat(40) + '123IU x 3 0 2025 1').length === 0, 'từ quá dài không thành mã');
  const thr = (f) => { try { OCR.checkFile(f); return false; } catch (e) { return /ảnh|8 MB/.test(e.message); } };
  ok(OCR.LIMITS.files === 6 && OCR.LIMITS.bytes === 8 * 1024 * 1024, 'tối đa 6 ảnh, mỗi ảnh 8 MB');
  ok(thr({ type: 'image/png', size: 9e6 }) && thr({ type: 'text/html', size: 10 }) && thr(null) && !thr({ type: 'image/jpeg', size: 2e6 }), 'kiểm tệp: chỉ ảnh, ≤ 8 MB');
}

if (fs.existsSync(path.join(RIENG, 'dap-an.json'))) {
  console.log('— Ảnh CTĐT thật của chủ dự án (chỉ trên máy này, không có trên GitHub)');
  const s = cham(RIENG);
  ok(s.codes / s.exp.size >= 0.95 && s.extra.length <= 1, `mã đúng ${s.codes}/${s.exp.size} (${pct(s.codes, s.exp.size)}), thừa ${s.extra.length}${s.missing.length ? ' · thiếu ' + s.missing.join(', ') : ''}${s.extra.length ? ' · thừa ' + s.extra.join(', ') : ''}`);
  ok(!s.sureWrong.length && !s.doneWrong.length, `Đã học đúng ${s.done}/${s.doneN} (${pct(s.done, s.doneN)}), chưa rõ ${s.doneUnsure}, sai hẳn ${s.doneWrong.length}${s.sureWrong.length ? ' · chắc mà sai: ' + s.sureWrong.join(', ') : ''}`);
  ok(s.tc / s.codes >= 0.95, `TC đúng ${s.tc}/${s.codes} (${pct(s.tc, s.codes)}) · dòng ⚠ ${s.unsure}`);
} else console.log('— (không có tests/mau-ctdt-ocr-rieng/ – bỏ qua phần ảnh thật)');

console.log(`\nKết quả: ${pass} đạt, ${failN} lỗi`);
process.exit(failN ? 1 : 0);

// ---------------- Tạo chữ OCR thật từ ảnh (chỉ chạy tay) ----------------
async function taoMau(files) {
  if (!files.length) throw new Error('Cần đường dẫn ảnh: node tests/unit_ocr_ctdt.js --tao-mau anh1.png …');
  const os = require('node:os'), net = require('node:net'), { spawn } = require('node:child_process');
  const APP = path.join(__dirname, '..', 'app');
  const { OrderStore } = require(path.join(APP, 'store'));
  const { CredVault } = require(path.join(APP, 'creds'));
  const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
  const { createServers } = require(path.join(APP, 'server'));
  const CHROME = process.env.IU_CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
  if (!CHROME) throw new Error('Không có Chrome.');
  const TMP = process.env.IUH_TEST_TMP || os.tmpdir();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dir = fs.mkdtempSync(path.join(TMP, 'ocr-mau-'));
  const store = new OrderStore(path.join(dir, 'data')).load();
  const creds = new CredVault();
  const orch = new ChromeOrchestrator({ store, creds, slotCount: 0, slotFactory: () => null });
  const srv = createServers({ store, orchestrator: orch, creds, dashboardPort: 0, publicPort: 0 });
  await srv.start();
  const port = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-proxy-server', '--disable-background-networking', `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(dir, 'prof')}`, 'about:blank'], { stdio: 'ignore' });
  let page = null;
  for (let i = 0; i < 150 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch (_) {} if (!page) await sleep(100); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); const w = m.id && wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); } };
  const send = (method, params = {}) => new Promise((ok_, no) => { const id = ++n; wait.set(id, { ok: ok_, no }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; };
  let done = 0;
  try {
    await send('Page.enable'); await send('DOM.enable');
    await send('Page.navigate', { url: `http://127.0.0.1:${srv.publicPort}/#reg` });
    for (let i = 0; i < 100 && !(await ev("document.documentElement.dataset.ready==='1' && !!window.IUOcrCtdt").catch(() => false)); i++) await sleep(100);
    fs.mkdirSync(RIENG, { recursive: true });
    for (const f of files) {
      await ev("(()=>{let i=document.getElementById('__mau');if(!i){i=document.createElement('input');i.type='file';i.id='__mau';document.body.append(i);}return true})()");
      const { root } = await send('DOM.getDocument', { depth: -1 });
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#__mau' });
      await send('DOM.setFileInputFiles', { nodeId, files: [path.resolve(f)] });
      const t0 = Date.now();
      const texts = await ev("(async()=>{const r=IUOcrCtdt.createReader();try{return await r.read(document.getElementById('__mau').files[0]);}finally{await r.close();}})()");
      const out = path.join(RIENG, path.basename(f).replace(/\.[a-z]+$/i, '') + '.txt');
      fs.writeFileSync(out, texts.join('\n\f\n'));
      console.log(`${f} → ${out} (${texts.length} lượt, ${Date.now() - t0} ms)`);
      done++;
    }
  } finally { try { ws.close(); } catch (_) {} proc.kill('SIGKILL'); await srv.close().catch(() => {}); await sleep(300); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
  return done;
}
