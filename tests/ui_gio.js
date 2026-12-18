'use strict';
// Kiểm thử Việc 8 + 10: web khách đặt đăng ký theo CTĐT (4 bước + popup) trên Chrome THẬT (headless, CDP)
// với máy chủ THẬT (createServers) + slot giả đọc CTĐT xong ngay. Tiền về giả bằng webhook SePay như tests/unit_gio_api.js.
// Việc 10: cách 2 "📷 Gửi ảnh CTĐT" – vẽ một bảng Xem CTĐT GIẢ thành ảnh PNG, tải lên, Tesseract thật đọc ngay trong trang.
// Chạy: node tests/ui_gio.js   (Chrome: IU_CHROME hoặc /usr/bin/google-chrome; ảnh chụp: UI_SHOT_DIR, mặc định thư mục tạm)
// Chỉ dữ liệu giả: MSSV, mật khẩu, CTĐT đều bịa.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), net = require('node:net');
const { spawn } = require('node:child_process');
const APP = path.join(__dirname, '..', 'app');
const { OrderStore } = require(path.join(APP, 'store'));
const { CredVault } = require(path.join(APP, 'creds'));
const { Ket, testProtector } = require(path.join(APP, 'ket'));
const { ChromeOrchestrator } = require(path.join(APP, 'chrome-orchestrator'));
const { createServers } = require(path.join(APP, 'server'));
const { BlackBox } = require(path.join(APP, 'blackbox'));
const { parseRegDate } = require(path.join(APP, 'regdate'));
const { iuParseClassTable } = require(path.join(APP, 'parser'));
const { memoFor } = require(path.join(APP, 'vietqr'));

let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { failN++; console.log('  ✗', m); } };
const PW = 'Thu-Nghiem#Gio-2026x';           // mật khẩu giả – không được xuất hiện ở bất cứ đâu ngoài ô nhập
const DAY = 864e5;
const TMP = process.env.IUH_TEST_TMP || os.tmpdir();
const SHOT = process.env.UI_SHOT_DIR || fs.mkdtempSync(path.join(TMP, 'ui-gio-shot-'));
fs.mkdirSync(SHOT, { recursive: true });
const CHROME = process.env.IU_CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const vnDay = (d) => new Date(Date.now() + 7 * 3600e3 + d * DAY).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const money = (n) => n.toLocaleString('vi-VN') + 'đ';
const labelOf = (d) => parseRegDate(d, Date.now()).label;
const PRICE = 120000, PRICE_IMP = 60000;

// CTĐT giả ~20 môn: đã học, rớt, chưa học, nhiều năm/kỳ, một môn tự chọn không có năm/kỳ
const R = (code, name, tc, year, term, st = '', group = '') => ({ code, name, tc, year, term, group, done: st === 'done', failed: st === 'fail', diem: st === 'done' ? '8.0' : '' });
const ROWS = [
  R('MA001IU', 'Giải tích 1 (thử)', 4, 1, 1, 'done'), R('PH013IU', 'Vật lý 1 (thử)', 2, 1, 1, 'done'), R('EN007IU', 'Viết học thuật 1 (thử)', 2, 1, 1, 'done'), R('PE008IU', 'Tư duy phản biện (thử)', 3, 1, 1, 'done'),
  R('MA003IU', 'Giải tích 2 (thử)', 4, 1, 2, 'done'), R('PH014IU', 'Vật lý 2 (thử)', 2, 1, 2, 'fail'), R('IT064IU', 'Nhập môn tin học (thử)', 3, 1, 2, 'done'), R('EN008IU', 'Nghe học thuật 1 (thử)', 2, 1, 2, 'done'),
  R('IS103IU', 'Mô hình tất định trong VTH (thử)', 3, 2, 1), R('IT069IU', 'Lập trình hướng đối tượng (thử)', 4, 2, 1), R('MA024IU', 'Phương trình vi phân (thử)', 4, 2, 1), R('IS020IU', 'Vẽ kỹ thuật (thử)', 3, 2, 1, 'done'),
  R('XY201IU', 'Môn thử trùng giờ A', 3, 2, 2), R('XY202IU', 'Môn thử trùng giờ B', 3, 2, 2), R('IS017IU', 'Thiết kế công việc (thử)', 3, 2, 2),
  R('IS054IU', 'Quản lý chất lượng (thử)', 3, 3, 1), R('IS057IU', 'Quản lý sản xuất (thử)', 3, 3, 1), R('IS080IU', 'Chuỗi cung ứng (thử)', 3, 3, 2), R('IS035IU', 'Mô phỏng (thử)', 3, 3, 2),
  R('IS090IU', 'Luận văn (thử) <b>x</b>', 10, 4, 2), R('PE015IU', 'Tự chọn thể chất (thử)', 2, 0, 0, '', 'FREE')
];

// Bảng Xem CTĐT GIẢ để vẽ thành ảnh cho cách "📷 Gửi ảnh CTĐT": [mã, tên, TC, năm, kỳ, nhóm tự chọn, cột Đã học]
// IS020IU: ô Đã học ghi chữ lạ → đọc chưa chắc (⚠) để thử nút đổi trạng thái.
const OROWS = [
  ['MA001IU', 'Calculus 1 (test)', 4, 2025, 1, '', 'X'], ['PH013IU', 'Physics 1 (test)', 2, 2025, 1, '', 'X'], ['EN008IU', 'Listening AE1 (test)', 2, 2025, 1, '', 'EN008IU'],
  ['IT064IU', 'Introduction to Computing (test)', 3, 2025, 2, '', 'X'], ['PH014IU', 'Physics 2 (test)', 2, 2025, 2, '', ''], ['MA003IU', 'Calculus 2 (test)', 4, 2025, 2, '', 'X'],
  ['IS103IU', 'Deterministic Models in OR (test)', 3, 2026, 1, '', ''], ['IT069IU', 'Object-Oriented Programming (test)', 4, 2026, 1, '', ''], ['MA024IU', 'Differential Equations (test)', 4, 2026, 1, '', 'X'],
  ['IS020IU', 'Engineering Drawing (test)', 3, 2026, 1, '', 'Pending review'], ['XY201IU', 'Clash Test A', 3, 2026, 2, '', ''], ['IS017IU', 'Work Design (test)', 3, 2026, 2, '0101', ''],
  ['IS054IU', 'Quality Management (test)', 3, 2027, 1, '0202', ''], ['IS090IU', 'Thesis (test)', 10, 2029, 1, '', '']
];

class FakeDriver {
  constructor(id) { this.slotId = id; this.t0 = 0; this.delay = 0; }
  isRunning() { return true; }
  async start() {} async stop() {} async focus() {} async resetSlot() {}
  async captureArtifact(p) { return p; } async callExtension() { return {}; }
  async dispatchJob() { return { ok: true, armed: true }; } async dispatchSurvey() { return { ok: true }; }
  async pollStatus() { return { phase: 'armed', progress: { done: 0, total: 1 }, chosen: [], missing: [], problems: [], lockedGroupMismatches: [], logs: [], errorReason: '' }; }
  async pollSurvey() { return { phase: 'working', results: [], logs: [] }; }
  async readCtdt() { this.t0 = Date.now(); return { ok: true }; }
  async pollCtdt() { return Date.now() - this.t0 < this.delay ? { phase: 'working' } : { phase: 'done', sem: '2026-2', rows: structuredClone(ROWS) }; }
  async collect() { return { ok: true }; } async pollCollect() { return { phase: 'working', done: 0, total: 0 }; }
}

// ---- CDP tối giản (Node 22 có WebSocket toàn cục)
class Cdp {
  constructor(url) { this.url = url; this.n = 0; this.wait = new Map(); this.subs = new Map(); }
  connect() {
    return new Promise((ok, no) => {
      const ws = this.ws = new WebSocket(this.url);
      ws.onopen = () => ok(); ws.onerror = () => no(new Error('CDP: không kết nối được'));
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data));
        if (m.id) { const w = this.wait.get(m.id); if (w) { this.wait.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); } }
        else for (const f of this.subs.get(m.method) || []) f(m.params);
      };
    });
  }
  send(method, params = {}) { const id = ++this.n; return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  on(method, f) { if (!this.subs.has(method)) this.subs.set(method, []); this.subs.get(method).push(f); }
  close() { try { this.ws.close(); } catch (_) {} }
}
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function openChrome(prof) {
  const port = await freePort();
  const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--hide-scrollbars',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--password-store=basic', '--lang=vi-VN',
    '--disable-features=Translate,PasswordManagerOnboarding,AutofillServerCommunication', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--window-size=1280,1000', 'about:blank'], { stdio: 'ignore' });
  let page = null;
  for (let i = 0; i < 150 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch (_) {} if (!page) await sleep(100); }
  if (!page) { proc.kill('SIGKILL'); throw new Error('Không mở được Chrome headless.'); }
  const cdp = new Cdp(page.webSocketDebuggerUrl); await cdp.connect();
  return { proc, cdp };
}
// Trợ giúp chạy trong trang
const H = "const $=(s)=>document.querySelector(s),$$=(s)=>[...document.querySelectorAll(s)];" +
  "const vis=(s)=>{const e=typeof s==='string'?$(s):s;if(!e)return false;const r=e.getClientRects();return r.length>0&&getComputedStyle(e).visibility!=='hidden'&&e.offsetWidth+e.offsetHeight>0};" +
  "const txt=(s)=>{const e=$(s);return e?e.textContent.replace(/\\s+/g,' ').trim():''};" +
  "const setv=(s,v)=>{const e=$(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};" +
  "const clk=(s)=>{const e=typeof s==='string'?$(s):s;if(!e)throw new Error('không thấy '+s);e.click();};";

(async () => {
  if (!CHROME) { console.log('Không có Chrome – bỏ qua (chưa chạy được).'); process.exit(2); }
  const dir = fs.mkdtempSync(path.join(TMP, 'ui-gio-'));
  const store = new OrderStore(path.join(dir, 'data')).load();
  const bb = new BlackBox(path.join(dir, 'data'), { appVersion: 'test' });
  const creds = new CredVault();
  BlackBox.addScrubber((t) => creds.scrub(t));
  const ket = Ket.open(path.join(dir, 'data', 'ket'), testProtector('ui-gio'));
  let drv = null;
  const orch = new ChromeOrchestrator({ store, creds, bb, ket, slotCount: 1, slotFactory: (id) => (drv = new FakeDriver(id)), pollIntervalMs: 50, tickIntervalMs: 50 });
  // Danh sách lớp: 2 mẫu Edusoft thật (IS103IU, IT069IU) + 2 môn giả luôn trùng giờ (Thứ Tư tiết 1–3)
  const pool = {};
  for (const f of fs.readdirSync(path.join(__dirname, 'mau-dan')).filter((x) => x.endsWith('.txt'))) Object.assign(pool, iuParseClassTable(fs.readFileSync(path.join(__dirname, 'mau-dan', f), 'utf8')).pool);
  for (const c of ['XY201IU', 'XY202IU']) pool[c] = [{ code: c, name: c + ' lớp', group: '01', tth: '', classCode: 'C' + c, size: '60', cl: '10', room: 'A1.101', lecturer: 'GV thử', sessions: [['Tư', 1, 3]] }];
  store.setCatalog('HK2 2026-2027', pool);
  const srv = createServers({ store, orchestrator: orch, creds, bb, ket, dashboardPort: 0, publicPort: 0 });
  await srv.start();
  const D = srv.dashboardPort, P = srv.publicPort;
  const HOOK = 'khoa-webhook-thu-nghiem-ui-123456';
  const api = async (port, p, body, { method, headers = {} } = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, body === undefined ? { method: method || 'GET' } : { method: method || 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    let j = null; try { j = await r.json(); } catch (_) {} return { status: r.status, body: j };
  };
  await api(D, '/api/config', { pricePerCourse: PRICE, pricePerImprove: PRICE_IMP, dailyCap: 5, bankBin: '970436', bankAccount: '0123456789', bankHolder: 'NGUYEN VAN THU', bankLabel: 'Vietcombank', payWebhookSecret: HOOK, staggerMs: 0 }, { method: 'PATCH' });
  let txn = 900;
  const pay = (orderId, amount) => api(P, '/api/pay/webhook', { id: ++txn, gateway: 'Vietcombank', transactionDate: '2026-12-18 14:02:37', accountNumber: '0123456789', code: null, content: 'MBVCB.' + memoFor(orderId), transferType: 'in', transferAmount: amount, referenceCode: 'FT' + txn, description: '' },
    { headers: { Authorization: 'Apikey ' + HOOK, 'CF-Connecting-IP': '203.0.113.200' } });

  const prof = fs.mkdtempSync(path.join(TMP, 'ui-gio-prof-'));
  const { proc, cdp } = await openChrome(prof);
  const reqs = [], logs = [], errors = [], netErrors = [];
  const resps = new Map();
  cdp.on('Network.requestWillBeSent', (p) => reqs.push({ id: p.requestId, url: p.request.url, method: p.request.method, body: p.request.postData || '', has: !!p.request.hasPostData, ct: String((p.request.headers || {})['Content-Type'] || (p.request.headers || {})['content-type'] || '') }));
  cdp.on('Network.responseReceived', (p) => resps.set(p.requestId, { url: p.response.url, status: p.response.status }));
  cdp.on('Runtime.consoleAPICalled', (p) => logs.push(p.args.map((a) => a.value !== undefined ? String(a.value) : a.description || '').join(' ')));
  cdp.on('Runtime.exceptionThrown', (p) => errors.push((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text));
  cdp.on('Log.entryAdded', (p) => { if (p.entry.level === 'error') (p.entry.source === 'network' ? netErrors : errors).push(p.entry.text + ' ' + (p.entry.url || '')); });
  cdp.on('Page.javascriptDialogOpening', () => cdp.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}));
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable'); await cdp.send('Network.enable'); await cdp.send('Log.enable');
  const ev = async (body) => {
    const r = await cdp.send('Runtime.evaluate', { expression: `(async()=>{${H}${body}})()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('JS: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
    return r.result.value;
  };
  const waitFor = async (body, ms = 6000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { try { v = await ev(body); } catch (_) { v = false; } if (v) return v; await sleep(80); } return v; };
  let W = 1280, loadedAt = 0;
  const viewport = async (w) => { W = w; await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 500 ? 812 : 1000, deviceScaleFactor: 1, mobile: w < 500 }); };
  // Luôn mở tài liệu MỚI (đổi #hash trên cùng trang không tải lại); chờ trang cũ biến mất rồi trang mới sẵn sàng
  const fresh = "return !window.__old && document.readyState==='complete' && document.documentElement.dataset.ready==='1'";
  let nav = 0;
  const load = async (hash = '#reg') => {
    await ev('window.__old = 1; return true').catch(() => {});
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${P}/?n=${++nav}${hash}` });
    ok(await waitFor(fresh, 10000), `tải trang ${hash}`);
    loadedAt = Date.now();
    await sleep(900);         // trang tự cuộn mượt tới #app khi mở bằng #reg
  };
  const reload = async () => {
    await ev('window.__old = 1; return true');
    await cdp.send('Page.reload', { ignoreCache: true });
    ok(await waitFor(fresh, 10000), 'tải lại trang (F5)');
    loadedAt = Date.now();
  };
  const noHScroll = async () => ev('return document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth');
  // Ảnh: phần trang đang nhìn thấy (giống người dùng), cuộn tới phần tử trước
  const shot = async (name, sel, full = false) => {
    if (sel) await ev(`const e=$(${JSON.stringify(sel)});if(e){const y=e.getBoundingClientRect().top+scrollY-(innerWidth<900?190:140);scrollTo({top:Math.max(0,y),behavior:'instant'});}`);
    await sleep(sel ? 300 : 1200);           // không có phần tử = chụp popup: chờ dấu tích vẽ xong
    let opt = { format: 'png' };
    if (full && sel) {
      const b = await ev(`const e=$(${JSON.stringify(sel)});const r=e.getBoundingClientRect();return {y:r.top+scrollY,h:r.height}`);
      opt = { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: Math.max(0, b.y - 12), width: W, height: Math.ceil(b.h + 24), scale: 1 } };
    }
    const { data } = await cdp.send('Page.captureScreenshot', opt);
    fs.writeFileSync(path.join(SHOT, `${W}-${name}.png`), Buffer.from(data, 'base64'));
  };
  const elapsedOk = async () => { const w = 2700 - (Date.now() - loadedAt); if (w > 0) await sleep(w); };
  const freshSession = async () => { await ev('sessionStorage.clear(); return true'); };
  const readCtdt = async (sid, { delay = 0 } = {}) => {
    drv.delay = delay;
    await ev(`setv('#cSid', ${JSON.stringify(sid)}); setv('#cPass', ${JSON.stringify(PW)}); setv('#cPass2', ${JSON.stringify(PW)}); if (!$('#cConsent').checked) clk('#cConsent'); return true`);
    await elapsedOk();
    await ev("clk('#cSubmit'); return true");
  };
  const tick = (code) => ev(`clk('#ctdtTable input[data-c="${code}"]'); return true`);
  // Tải tệp vào ô chọn tệp như người dùng (CDP DOM.setFileInputFiles – tệp đi thẳng vào trang, không qua mạng)
  const setFiles = async (sel, files) => {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    await cdp.send('DOM.setFileInputFiles', { nodeId, files });
  };
  // Vẽ bảng Xem CTĐT GIẢ giống Edusoft (Tahoma 13px như trang thật, tiêu đề xanh) rồi chụp thành PNG
  const ocrPng = async (file, rows) => {
    const tr = rows.map((r, i) => `<tr><td>${i + 1}</td><td>${r[0]}</td><td class="l">${r[1]}</td><td>${r[2]}</td><td class="b">0</td><td>${r[3]}</td><td>${r[4]}</td><td>${r[5]}</td><td>${r[6]}</td></tr>`).join('');
    const html = '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fff;font:13px Tahoma,"DejaVu Sans",Verdana,sans-serif;color:#1d1d8f}table{border-collapse:collapse;margin:12px}' +
      'th{background:#2d8ccd;color:#fff;font-weight:bold;padding:5px 9px;border:1px solid #fff}td{border:1px solid #9a9a9a;padding:3px 9px;text-align:center;background:#f8f8f8}td.l{text-align:left;min-width:320px}td.b{color:#0000c8}</style>' +
      `<table id="t"><tr><th>STT</th><th>Mã môn học</th><th>Tên môn học</th><th>Số TC</th><th>Số TCHP</th><th>Năm</th><th>Học kỳ</th><th>BB tự chọn</th><th>Đã học</th></tr>${tr}</table>`;
    await ev('window.__old = 1; return true').catch(() => {});
    await cdp.send('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(html) });
    await waitFor("return !window.__old && !!document.getElementById('t')", 5000);
    const b = await ev("const r=$('#t').getBoundingClientRect();return {w:Math.ceil(r.right+12),h:Math.ceil(r.bottom+12)}");
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: b.w, height: b.h, scale: 1 } });
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    return fs.statSync(file).size;
  };
  const gioRows = () => ev("const g=JSON.parse(sessionStorage.getItem('iu_gio')||'{}'); return g.rows||[]");
  const quoted = () => waitFor("return vis('#step-cart') && /\\d/.test(txt('#cartAmount')) && !txt('#cartAmount').includes('…')", 6000);
  const orderOf = (sid) => store.listOrders({ studentCode: sid }).slice(-1)[0];
  const SID1 = 'ITITIU25901', SID2 = 'ITITIU25902', SID3 = 'ITITIU25903';
  const D1 = vnDay(12), D2 = vnDay(13), D3 = vnDay(14), D4 = vnDay(15), D5 = vnDay(16), D6 = vnDay(17);

  try {
    // ================= Kịch bản A (1280 px): đường chính qua API thật =================
    await viewport(1280);
    await load('#reg');
    console.log('— Bước 1: Đọc CTĐT tự động');
    ok(await ev("return vis('#step-ctdt') && txt('#step-ctdt').includes('⭐ Đọc CTĐT tự động – tính năng độc quyền')"), 'thẻ "⭐ Đọc CTĐT tự động – tính năng độc quyền" hiện ở bước 1');
    ok(await ev("return txt('#step-ctdt').includes('chỉ đọc trang Xem CTĐT') && !txt('#step-ctdt').includes('sắp có') && vis('#ocrForm') && txt('#ocrForm').includes('📷 Gửi ảnh CTĐT')"), 'giải thích chỉ đọc trang Xem CTĐT + thẻ thứ hai "📷 Gửi ảnh CTĐT" (bỏ dòng "sắp có")');
    ok(await ev("const a=$('#ctdtForm').getBoundingClientRect(), b=$('#ocrForm').getBoundingClientRect(); return Math.abs(a.top-b.top) < 4 && b.left > a.right"), '1280 px: hai thẻ ⭐ và 📷 nằm cạnh nhau');
    ok(await ev("return !vis('#step-table') && !vis('#step-cart') && !vis('#step-pay') && !vis('#regForm')"), 'các bước sau ẩn, form dán danh sách môn cũ đã bỏ');
    ok(await ev("return ['gen','svy','look'].every((t)=>!!$('#pane-'+t)) && !!$('#catList') && !!$('#svyForm')"), 'tab Xếp lịch, Khảo sát, Tra cứu vẫn còn');
    ok(await ev("return [...document.querySelectorAll('link[rel=stylesheet],script[src]')].every((e)=>/\\?v=2\\.2\\.2$/.test(e.getAttribute('href')||e.getAttribute('src')))"), 'mọi tài nguyên có ?v=2.2.2');
    await shot('1-ctdt', '#pane-reg');
    await readCtdt(SID1, { delay: 2500 });
    ok(await waitFor("return vis('#cWait') && /Đang xếp hàng|Đang đọc CTĐT…/.test(txt('#cWait'))", 4000), 'đang đọc: hiện "Đang xếp hàng…/Đang đọc CTĐT…"');
    ok(await ev("return $('#cPass').value==='' && $('#cPass2').value===''"), 'ô mật khẩu được xoá ngay sau khi mã hoá');
    await shot('1b-dang-doc', '#pane-reg');
    ok(await waitFor("return vis('#step-table') && $$('#ctdtTable tbody tr').length > 5", 12000), 'đọc xong → sang bảng môn');

    console.log('— Bước 2: Bảng môn');
    ok(await ev("return !vis('#toCart')"), '[1] chưa chọn môn → #toCart ẩn');
    ok(await ev("return $('#tblFilter [data-f=todo]').classList.contains('on') && !$('#ctdtTable tr.is-done') && txt('#ctdtTable').includes('Năm 2 · Học kỳ 1')"), 'mặc định lọc "Chưa học", nhóm theo Năm/Học kỳ');
    ok(await ev("return txt('#ctdtMeta').includes('ITITIU25901') && txt('#ctdtMeta').includes('K25')"), 'đầu bảng ghi MSSV và khoá K25 (cohort là số)');
    ok(await ev("return txt('#ctdtTable').includes('Luận văn (thử) <b>x</b>') && !$('#ctdtTable b')"), 'tên môn từ CTĐT được esc() (không thành thẻ HTML)');
    await tick('IS103IU');
    ok(await ev("return vis('#toCart') && txt('#toCart') === '→ 1 môn · 3 TC'"), '[1] tích 1 môn 3 TC → "→ 1 môn · 3 TC"');
    await ev("clk('#tblFilter [data-f=all]'); return true");
    ok(await ev("const d=$$('#ctdtTable tr.is-done'); return d.length===8 && d.every((r)=>!r.querySelector('input'))"), '[2] môn đã học (8) không có ô tích');
    ok(await ev("const r=$('#ctdtTable tr.is-failed'); return !!r && r.textContent.includes('❌ Rớt') && !!r.querySelector('input[data-c=PH014IU]')"), 'môn rớt ghi "❌ Rớt" và tích lại được');
    ok(await ev("return txt('#ctdtTable').includes('✅ Đã học') && txt('#ctdtTable').includes('Chưa học') && !txt('#ctdtTable').includes('⬜')"), 'trạng thái ✅ Đã học / ❌ Rớt / Chưa học (không dùng ô vuông giống ô tích)');
    await ev("setv('#improve', 'ZZ999IU'); return true");
    ok(await ev("return vis('#improveErr') && txt('#improveErr').includes('ZZ999IU')"), '[2] mã cải thiện không có trong CTĐT → báo lỗi dưới ô');
    await ev("setv('#improve', 'IT069IU'); return true");
    ok(await ev("return vis('#improveErr') && txt('#improveErr').includes('IT069IU')"), 'mã cải thiện là môn chưa học → báo lỗi');
    await ev("setv('#improve', 'abc!'); return true");
    ok(await ev("return vis('#improveErr')"), 'mã cải thiện sai dạng → báo lỗi');
    await ev("setv('#improve', 'ma001iu, MA001IU'); return true");
    ok(await ev("return !vis('#improveErr') && txt('#toCart') === '→ 2 môn · 7 TC'"), 'mã cải thiện hợp lệ (đã học) tính vào nút: "→ 2 môn · 7 TC"');
    await tick('IT069IU'); await tick('MA024IU');
    ok(await ev("return txt('#toCart') === '→ 4 môn · 15 TC'"), 'thêm 2 môn → "→ 4 môn · 15 TC"');
    await shot('2-bang-mon', '#step-table');

    console.log('— Bước 3: Giỏ hàng');
    await ev("clk('#toCart'); return true");
    ok(await quoted(), 'sang giỏ, có báo giá');
    ok(await ev(`return txt('#cartAmount') === ${JSON.stringify(money(3 * PRICE + PRICE_IMP))} && txt('#cartTc').startsWith('15')`), 'số tiền = 3 môn chính + 1 cải thiện (theo máy chủ), 15 TC');
    ok(await ev("return txt('#cartList').includes('MA001IU') && txt('#cartList').includes('Cải thiện')"), 'danh sách giỏ ghi môn cải thiện');
    ok(await ev("return $$('#cartGrid .blk').length >= 3 && $$('#cartGrid .pl').length === 16 && txt('#cartGrid').includes('Bảy')"), 'TKB dự kiến: lưới tiết 1–16 × Thứ 2–7, có các buổi học');
    ok(await ev("return txt('#step-cart').includes('Dự kiến – máy chọn nhóm không trùng lịch lúc mở cổng')"), 'chú thích "Dự kiến – máy chọn nhóm không trùng lịch lúc mở cổng"');
    ok(await ev("return txt('#cartAuto').includes('MA024IU') && txt('#cartAuto').includes('chưa có danh sách lớp – chủ dự án sẽ bổ sung trước ngày đăng ký; nếu tới giờ vẫn không có lớp, môn này được hoàn tiền') && !txt('#cartAuto').includes('máy tự xếp')"), 'Q2: môn chưa có lớp: "chủ dự án sẽ bổ sung…; nếu tới giờ vẫn không có lớp, môn này được hoàn tiền"');
    ok(await ev("return !txt('#cartAuto').includes('tính giá môn thường')"), 'N1: môn cải thiện đã học (xác nhận qua phiên Đọc CTĐT) không bị hạ giá');
    ok(await ev("return !vis('#cartClash')"), 'giỏ không trùng giờ → không có hộp vàng');
    ok(await ev("return txt('#step-cart').includes('Xem ngày của khoá bạn trong thông báo đăng ký học phần trên Edusoft. Máy chạy lúc 08:00 sáng ngày đó.')"), 'chú thích ô ngày đăng ký');
    await ev("clk('#backTable'); return true");
    ok(await waitFor("return vis('#step-table')"), '← Quay lại → bảng môn');
    ok(await ev("return ['IS103IU','IT069IU','MA024IU'].every((c)=>$('#ctdtTable input[data-c='+c+']').checked) && $('#improve').value.includes('MA001IU') && txt('#toCart')==='→ 4 môn · 15 TC'"), '[3] Quay lại giữ nguyên lựa chọn và ô cải thiện');
    await ev("clk('#toCart'); return true");
    ok(await quoted(), 'vào lại giỏ');
    ok(await ev("return $('#toPay').disabled && $('#confirmDate').disabled"), '[4] chưa có ngày → #toPay và #confirmDate bị vô hiệu');
    await ev(`setv('#regDate', ${JSON.stringify(vnDay(-1))}); return true`);
    ok(await waitFor("return txt('#regDateErr').includes('Ngày đăng ký đã qua.')", 4000), 'ngày đã qua → hiện lỗi máy chủ dưới ô');
    ok(await ev("return $('#toPay').disabled && $('#confirmDate').disabled"), 'ngày sai → vẫn vô hiệu');
    await ev(`setv('#regDate', ${JSON.stringify(D1)}); return true`);
    ok(await waitFor(`return txt('#confirmBox') === ${JSON.stringify('Tôi xác nhận ngày đăng ký chính thức của tôi là ' + labelOf(D1))}`, 4000), '[4] câu xác nhận chứa đúng label máy chủ');
    ok(await ev("return !txt('#regDateErr') && $('#toPay').disabled && !$('#confirmDate').disabled"), 'ngày hợp lệ nhưng chưa tích → #toPay vẫn vô hiệu');
    ok(await ev("return txt('#regCap') === 'Ngày này còn 5 suất'"), 'capLeft ≤ 5 → "Ngày này còn 5 suất"');
    await ev("clk('#confirmDate'); return true");
    ok(await ev("return !$('#toPay').disabled"), '[4] ngày hợp lệ + đã tích → #toPay bật');
    await ev(`setv('#regDate', ${JSON.stringify(D2)}); return true`);
    ok(await ev("return !$('#confirmDate').checked && $('#toPay').disabled"), '[4] đổi ngày → tự bỏ tích, #toPay vô hiệu');
    ok(await waitFor(`return txt('#confirmBox').endsWith(${JSON.stringify(labelOf(D2))})`, 4000), 'câu xác nhận theo ngày mới');
    await ev("clk('#confirmDate'); return true");
    ok(await ev("return !$('#toPay').disabled"), 'tích lại → bật');
    await shot('3-gio', '#step-cart');
    await shot('3-gio-full', '#step-cart', true);
    await ev("clk('#theme'); return true"); await shot('3-gio-toi', '#step-cart'); await ev("clk('#theme'); return true");

    console.log('— Bước 4: Thanh toán');
    await ev("clk('#toPay'); return true");
    ok(await waitFor("return vis('#step-pay') && vis('#payForm')"), 'sang bước thanh toán');
    ok(await ev("return vis('#pHeld') && txt('#pHeld') === '🔐 Dùng mật khẩu bạn đã nhập ở bước 1 (đang giữ mã hoá)' && !vis('#pPwBox')"), 'đã đọc CTĐT → không hỏi lại mật khẩu');
    ok(await ev("return txt('#payForm').includes('Mật khẩu được mã hoá ngay trên máy bạn, lưu mã hoá trên máy chạy tới khi đăng ký xong và tự xoá chậm nhất 3 ngày sau ngày đăng ký. Hãy đổi mật khẩu Edusoft sau khi xong.') && !document.body.textContent.includes('không ghi ra ổ đĩa')"), 'hộp cảnh báo đúng câu mới, bỏ câu sai "không ghi ra ổ đĩa"');
    ok(await ev(`return txt('#paySum').includes(${JSON.stringify(labelOf(D2))}) && txt('#paySum').includes(${JSON.stringify(money(3 * PRICE + PRICE_IMP))})`), 'tóm tắt: ngày đăng ký và số tiền');
    await shot('4-thanh-toan', '#step-pay');
    await ev("setv('#pContact', 'zalo thử 0900'); clk('#pConsent'); clk('#paySubmit'); return true");
    ok(await waitFor("return vis('#payBox') && !!$('#payBox .qr svg')", 6000), 'tạo đơn → hiện QR');
    const o1 = orderOf(SID1);
    ok(!!o1 && o1.status === 'awaiting_payment' && o1.regDate === D2 && o1.price === 3 * PRICE + PRICE_IMP && o1.cart.length === 4, 'đơn thật trên máy chủ: chờ thanh toán, đúng ngày, giá, giỏ 4 môn');
    ok(await ev(`return txt('#payBox').includes(${JSON.stringify(memoFor(o1.id))}) && txt('#payBox').includes('0123456789') && txt('#payBox').includes('NGUYEN VAN THU') && /\\d\\d:\\d\\d/.test(txt('#payBox .cd'))`), 'QR + nội dung CK + STK + chủ TK + đếm ngược');
    ok(await ev("return txt('#payBox').includes('nếu đã chuyển khoản, vui lòng đợi vài phút')"), 'Q4: QR có lời nhắn "nếu đã chuyển khoản, vui lòng đợi vài phút"');
    const lookups0 = reqs.filter((r) => /\/api\/lookup$/.test(r.url)).length;
    await ev("clk('#payBox [data-paycheck]'); return true");
    ok(await waitFor(`return !!$('#payBox .qr svg') && !!$('#payBox [data-paycheck]') && !$('#payBox [data-paycheck]').disabled`, 3000) && reqs.filter((r) => /\/api\/lookup$/.test(r.url)).length > lookups0, 'Nh11: nút "Tôi đã chuyển tiền" hỏi máy chủ ngay rồi vẽ lại QR');
    ok(await ev(`const l=JSON.parse(localStorage.getItem('iu_orders')||'[]'); return l.some((x)=>x.id===${JSON.stringify(o1.id)} && typeof x.token==='string')`), 'lưu {id, token} vào localStorage');
    ok(await ev("const g=JSON.parse(sessionStorage.getItem('iu_gio')||'{}'); return !g.ctdtJobId && !g.token"), 'phiên đọc CTĐT đã dùng → bỏ khỏi sessionStorage');
    await shot('4b-qr', '#step-pay');
    await pay(o1.id, 200000);
    ok(await waitFor(`return txt('#payBox').includes(${JSON.stringify('Đã nhận ' + money(200000) + ', còn thiếu ' + money(3 * PRICE + PRICE_IMP - 200000))})`, 4500), '[6] nhận một phần → "Đã nhận X, còn thiếu Y"');
    ok(await ev(`return $('#payBox .qr').dataset.amount === '${3 * PRICE + PRICE_IMP - 200000}'`), '[6] QR vẽ lại cho phần còn thiếu');
    await shot('4c-con-thieu', '#step-pay');
    await pay(o1.id, 3 * PRICE + PRICE_IMP - 200000);
    const t0 = Date.now();
    const popped = await waitFor(`return vis('#paidPopup') && txt('#paidPopup').includes(${JSON.stringify(o1.id)})`, 4500);
    ok(popped && Date.now() - t0 <= 4000, `[6] đủ tiền → #paidPopup hiện trong ≤ 4 giây, có mã đơn (${Date.now() - t0} ms)`);
    ok(await ev(`return txt('#paidPopup').includes('Thanh toán thành công') && txt('#ppAmt')===${JSON.stringify(money(3 * PRICE + PRICE_IMP))} && txt('#paidPopup').includes(${JSON.stringify('Máy sẽ đăng ký lúc ' + labelOf(D2))})`), 'popup: tiêu đề, số tiền, giờ đăng ký');
    ok(await ev("return !!$('#ppSave') && txt('#ppSave').includes('Lưu mã tra cứu') && txt('#ppView')==='Xem đơn'"), 'popup có "📋 Lưu mã tra cứu" và "Xem đơn"');
    ok(await ev("const k=getComputedStyle($('#paidPopup .pp-k')); return k.animationName!=='none' && $('#paidPopup .pp-k').getAttribute('stroke-dasharray')!==null || k.strokeDasharray!=='none'"), 'dấu tích vẽ dần (stroke-dasharray + animation)');
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    ok(await ev("const k=getComputedStyle($('#paidPopup .pp-k')); return k.animationName==='none' && parseFloat(k.strokeDashoffset)===0"), 'prefers-reduced-motion → không chuyển động, dấu tích hiện đủ');
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    await shot('5-popup');
    await ev("clk('#theme'); return true"); await shot('5-popup-toi'); await ev("clk('#theme'); return true");
    await ev("clk('#ppView'); return true");
    ok(await waitFor(`return vis('#pane-look') && !vis('#paidPopup') && txt('#lookOut').includes(${JSON.stringify(labelOf(D2))})`, 5000), 'Xem đơn → tab Tra cứu, có ngày đăng ký (regLabel)');
    ok(await ev("return txt('#lookOut').includes('Bạn đứng thứ 1 trong ngày')"), 'tra cứu: "Bạn đứng thứ 1 trong ngày"');
    ok(await ev("return ['IS103IU','IT069IU','MA024IU','MA001IU'].every((c)=>txt('#lookOut').includes(c)) && txt('#lookOut').includes('đang giữ (mã hoá)')"), 'tra cứu: danh sách môn trong giỏ + mật khẩu đang giữ');
    ok(await ev("return vis('#chDateBtn') && txt('#delPwBtn')==='🗑 Xoá mật khẩu và huỷ đơn' && !$('#cancelBtn')"), 'đơn chưa chạy: nút "Đổi ngày" và "Xoá mật khẩu và huỷ đơn"');
    await shot('6-tra-cuu', '#lookOut');
    console.log('— Tra cứu: đổi ngày, sai ngày');
    await ev("clk('#chDateBtn'); return true");
    await ev(`setv('#lDate', ${JSON.stringify(D3)}); return true`);
    ok(await waitFor(`return txt('#lConfirmBox') === ${JSON.stringify('Tôi xác nhận ngày đăng ký chính thức của tôi là ' + labelOf(D3))} && !$('#lConfirm').disabled`, 4000), 'đổi ngày: câu xác nhận đúng label máy chủ');
    ok(await ev("return $('#lDateBtn').disabled"), 'chưa tích xác nhận → nút lưu vô hiệu');
    await sleep(6500);    // tra cứu tự làm mới (6 s) không được xoá ô đang nhập
    ok(await ev(`return vis('#lDate') && $('#lDate').value === ${JSON.stringify(D3)}`), 'tự làm mới tra cứu không xoá ô ngày đang nhập');
    await ev("clk('#lConfirm'); clk('#lDateBtn'); return true");
    ok(await waitFor(`return txt('#lookOut').includes(${JSON.stringify(labelOf(D3))}) && !vis('#lDate')`, 5000) && store.getOrder(o1.id).regDate === D3, 'đổi ngày qua /api/lookup/date → đơn có ngày mới');
    store.updateOrder(o1.id, { status: 'needs_attention', wrongDate: true, errorReason: 'Edusoft báo ngoài thời gian đăng ký.' });
    await ev(`clk('#mine [data-look="${o1.id}"]'); return true`);
    ok(await waitFor("return txt('#lookOut').includes('Edusoft báo ngoài thời gian đăng ký – hãy chọn lại ngày') && vis('#lDate')", 5000), 'wrongDate → hộp đỏ + ô chọn lại ngày');
    await shot('6b-sai-ngay', '#lookOut');
    await ev(`setv('#lDate', ${JSON.stringify(D4)}); return true`);
    await waitFor("return !$('#lConfirm').disabled", 4000);
    await ev("clk('#lConfirm'); clk('#lDateBtn'); return true");
    ok(await waitFor(`return txt('#lookOut').includes(${JSON.stringify(labelOf(D4))}) && !txt('#lookOut').includes('hãy chọn lại ngày')`, 5000) && store.getOrder(o1.id).status === 'queued', 'chọn lại ngày → đơn quay lại hàng đợi, không phải trả tiền lại');

    console.log('— ctdtRead tắt');
    await api(D, '/api/config', { ctdtReadEnabled: false }, { method: 'PATCH' });
    await freshSession(); await load('#reg');
    ok(await ev("return !vis('#ctdtForm') && vis('#ctdtOff')"), 'ctdtRead=false → ẩn thẻ đọc CTĐT, báo tạm tắt');
    ok(await ev("return vis('#ocrForm') && !$('#oSubmit').disabled && txt('#ctdtOff').includes('📷 Gửi ảnh CTĐT')"), 'ctdtRead=false → thẻ 📷 Gửi ảnh CTĐT vẫn dùng được (chỉ ẩn thẻ đọc tự động)');
    await shot('1e-tu-dong-tat', '#step-ctdt');
    await api(D, '/api/config', { ctdtReadEnabled: true }, { method: 'PATCH' });

    // ================= Kịch bản B (1280 px): trùng giờ, F5, phiên CTĐT hết hạn, hết hạn thanh toán =================
    console.log('— Giỏ trùng giờ, F5, phiên đọc CTĐT hết hạn');
    await freshSession(); await load('#reg');
    await readCtdt(SID2);
    ok(await waitFor("return vis('#step-table')", 10000), 'đọc CTĐT (MSSV 2)');
    await tick('XY201IU'); await tick('XY202IU');
    await ev("setv('#improve', 'MA001IU'); return true");
    await ev("clk('#toCart'); return true");
    ok(await quoted(), 'giỏ 2 môn trùng giờ có báo giá');
    ok(await ev(`return txt('#cartAmount') === ${JSON.stringify(money(2 * PRICE + PRICE_IMP))}`), 'N1: phiên Đọc CTĐT còn hiệu lực → MA001IU tính giá cải thiện');
    ok(await ev("return vis('#cartClash') && txt('#cartClash').includes('Các môn bị trùng giờ ở mọi nhóm – nên bỏ bớt 1 môn')"), '[5] trùng giờ → hộp vàng gợi ý bỏ bớt môn');
    await ev(`setv('#regDate', ${JSON.stringify(D5)}); return true`);
    await waitFor("return !$('#confirmDate').disabled", 4000);
    await ev("clk('#confirmDate'); return true");
    ok(await ev("return !$('#toPay').disabled"), '[5] vẫn cho sang thanh toán');
    await shot('3b-gio-trung-gio', '#step-cart');
    await ev("const g=JSON.parse(sessionStorage.getItem('iu_gio')); g.ctdtJobId='CTDT-0000000000000000'; sessionStorage.setItem('iu_gio', JSON.stringify(g)); return true");
    await reload();
    ok(await waitFor(`return vis('#step-cart') && $('#regDate').value===${JSON.stringify(D5)} && txt('#cartList').includes('XY201IU') && txt('#cartList').includes('XY202IU')`, 6000), 'F5 → khôi phục giỏ và ngày từ sessionStorage');
    ok(await waitFor("return !$('#confirmDate').disabled && !$('#confirmDate').checked", 4000), 'sau F5 phải tích xác nhận lại');
    ok(await waitFor(`return txt('#cartAmount') === ${JSON.stringify(money(3 * PRICE))} && txt('#cartAuto').includes('MA001IU') && txt('#cartAuto').includes('tính giá môn thường')`, 4000), 'N1: phiên Đọc CTĐT không hợp lệ → máy chủ tính MA001IU giá môn thường, web báo rõ');
    await ev("clk('#confirmDate'); clk('#toPay'); return true");
    ok(await waitFor("return vis('#payForm') && vis('#pHeld')"), 'thanh toán: còn mã phiên đọc CTĐT → không hỏi mật khẩu');
    await elapsedOk();
    await ev("clk('#pConsent'); clk('#paySubmit'); return true");
    ok(await waitFor("return txt('#pMsg').includes('Lần Đọc CTĐT') && vis('#pPwBox') && !vis('#pHeld')", 5000), 'máy chủ báo phiên đọc CTĐT hết hạn → hiện lại ô mật khẩu');
    await shot('4d-nhap-lai-mat-khau', '#step-pay');
    await ev(`setv('#pPass', ${JSON.stringify(PW)}); setv('#pPass2', ${JSON.stringify(PW)}); clk('#paySubmit'); return true`);
    ok(await waitFor("return vis('#payBox') && !!$('#payBox .qr svg')", 6000), 'nhập mật khẩu → tạo đơn, hiện QR');
    ok(await ev("return !$('#pPass') || $('#pPass').value===''"), 'ô mật khẩu thanh toán đã xoá');
    const o2 = orderOf(SID2);
    ok(!!o2 && o2.cart.length === 3 && ket.has(o2.id), 'đơn trùng giờ được tạo, mật khẩu trong két');
    ok(o2.price === 3 * PRICE && o2.cart.find((c) => c.code === 'MA001IU').kind === 'main' && await ev(`return txt('#paySum').includes(${JSON.stringify(money(3 * PRICE))})`), 'N1: số tiền thu = số tiền báo giá đã hiện (MA001IU lưu là môn chính)');
    await api(D, `/api/orders/${o2.id}/cancel`, {});
    ok(await waitFor("return txt('#payBox').includes('Đơn đã hết hạn thanh toán') && vis('#reorder')", 4500), 'đơn bị huỷ/hết hạn → "Đơn đã hết hạn thanh toán" + nút Đặt lại');
    ok(!ket.has(o2.id), 'đơn huỷ → két đã xoá mật khẩu (đúng như trang ghi)');
    await shot('4e-het-han', '#step-pay');
    await ev("clk('#reorder'); return true");
    ok(await waitFor("return vis('#step-cart') && txt('#cartList').includes('XY201IU') && txt('#cartList').includes('XY202IU')", 4000), 'Đặt lại → về giỏ cũ');
    console.log('— Q1: chưa có giá mỗi môn → bước thanh toán báo chưa mở nhận đơn');
    await api(D, '/api/config', { pricePerCourse: 0 }, { method: 'PATCH' });
    await reload();
    ok(await waitFor("return vis('#step-cart') && !$('#confirmDate').disabled", 6000), 'tải lại: về giỏ');
    await ev("clk('#confirmDate'); clk('#toPay'); return true");
    ok(await waitFor("return vis('#payBox') && txt('#payBox').includes('Chưa mở nhận đơn đăng ký – vui lòng quay lại sau.') && !vis('#payForm')", 4000), 'Q1: giá 0 → bước thanh toán hiện "Chưa mở nhận đơn đăng ký", không có form thanh toán');
    await shot('4f-chua-mo', '#step-pay');
    await ev("clk('#closedBack'); return true");
    ok(await waitFor("return vis('#step-cart')", 3000), 'Q1: nút quay lại giỏ');
    await api(D, '/api/config', { pricePerCourse: PRICE }, { method: 'PATCH' });

    // ================= Kịch bản D (1280 px): 📷 Gửi ảnh CTĐT – OCR trên máy khách, đặt đơn tới hết =================
    console.log('— Gửi ảnh CTĐT: máy chủ phục vụ bộ đọc ảnh');
    {
      const g = async (u) => { const r = await fetch(`http://127.0.0.1:${P}${u}`); return { s: r.status, t: r.headers.get('content-type'), c: r.headers.get('cache-control'), csp: r.headers.get('content-security-policy'), n: (await r.arrayBuffer()).byteLength }; };
      const w = await g('/vendor/ocr/tesseract-core-lstm.wasm'), td = await g('/vendor/ocr/eng.traineddata'), js = await g('/vendor/ocr/tesseract.min.js'), wk = await g('/vendor/ocr/worker.min.js');
      ok(w.s === 200 && w.t === 'application/wasm' && td.s === 200 && td.t === 'application/octet-stream' && /^application\/javascript/.test(js.t) && wk.s === 200, '/vendor/ocr/: wasm → application/wasm, traineddata → application/octet-stream, js đúng kiểu');
      ok([w, td, js, wk].every((x) => x.c === 'public, max-age=604800'), 'bộ đọc ảnh: Cache-Control public, max-age=604800');
      const no = await Promise.all(['/vendor/ocr/ocr.js', '/vendor/ocr/../common.js', '/vendor/ocr/%2e%2e/edusoft.js', '/vendor/ocr/', '/vendor/manifest.json', '/schedule/vendor/tesseract.min.js', '/vendor/ocr/eng.traineddata.gz', '/edusoft.js', '/manifest.json'].map((u) => g(u)));
      ok(no.every((x) => x.s === 404), 'chỉ đúng các tệp bộ đọc ảnh – không lộ tệp nào khác của extension/');
      const csp = (await g('/')).csp || '';
      ok(/script-src 'self' 'wasm-unsafe-eval'/.test(csp) && /worker-src 'self'/.test(csp) && !/'unsafe-eval'/.test(csp) && csp.split(';').filter((d) => d.includes('blob:')).every((d) => d.trim().startsWith('img-src')) && /object-src 'none'/.test(csp), `CSP chỉ thêm 'wasm-unsafe-eval' + worker-src 'self' (không 'unsafe-eval'): ${csp}`);
    }
    console.log('— Gửi ảnh CTĐT: 1280 px, Tesseract thật trong trang');
    const SID4 = 'ITITIU25904', D7 = vnDay(18), png = path.join(dir, 'ctdt-gia.png');
    const pngSize = await ocrPng(png, OROWS);
    fs.copyFileSync(png, path.join(SHOT, 'ctdt-gia-de-ocr.png'));         // ảnh bảng CTĐT giả đã tải lên (để xem lại)
    await load('#reg'); await freshSession(); await load('#reg');
    ok(await ev("return vis('#ocrForm') && txt('#ocrForm').includes('Ảnh chỉ được đọc trên máy bạn, không gửi lên máy chủ.') && vis('#oSid')"), 'thẻ 📷: "Ảnh chỉ được đọc trên máy bạn, không gửi lên máy chủ." + ô MSSV');
    ok(await ev("const f=$('#oFiles'); return f.type==='file' && f.multiple && f.accept==='image/*'"), 'ô chọn ảnh: image/*, chọn nhiều ảnh');
    await shot('1c-gui-anh', '#step-ctdt');
    await ev("clk('#theme'); return true"); await shot('1c-gui-anh-toi', '#step-ctdt'); await ev("clk('#theme'); return true");
    await ev("clk('#oSubmit'); return true");
    ok(await ev("return txt('#oMsg').includes('MSSV chưa đúng dạng')"), 'chưa nhập MSSV → báo lỗi');
    await ev("setv('#oSid', 'ititiu25904'); clk('#oSubmit'); return true");
    ok(await ev("return txt('#oMsg').includes('Chọn ít nhất 1 ảnh')"), 'chưa chọn ảnh → báo lỗi');
    const notImg = path.join(dir, 'khong-phai-anh.txt'); fs.writeFileSync(notImg, 'không phải ảnh');
    await setFiles('#oFiles', [notImg]);
    ok(await waitFor("return txt('#oMsg').includes('Chỉ nhận tệp ảnh') && !$$('#oList .oi').length", 3000), 'tệp không phải ảnh → từ chối');
    await setFiles('#oFiles', [png]);
    ok(await waitFor("return $$('#oList .oi').length===1 && txt('#oSubmit')==='📷 Đọc 1 ảnh CTĐT' && txt('#oList').includes('ctdt-gia.png')", 3000), 'chọn ảnh → danh sách 1 ảnh, nút "📷 Đọc 1 ảnh CTĐT"');
    const reqFrom = reqs.length, tOcr = Date.now();
    await ev("clk('#oSubmit'); return true");
    ok(await waitFor("return $$('#oList .oi.run').length===1 && $('#oSubmit').disabled && $('#oSid').disabled", 5000), 'đang đọc: tiến độ từng ảnh, khoá form');
    await waitFor("return /Đang đọc… \\d+%/.test(txt('#oList'))", 30000);
    await shot('1d-dang-doc-anh', '#ocrForm');
    ok(await waitFor("return vis('#step-table') && $$('#ctdtTable tbody tr').length > 3", 120000), `đọc ảnh xong → sang bảng môn (${Date.now() - tOcr} ms)`);
    const orows = await gioRows(), oby = new Map(orows.map((r) => [r.code, r]));
    const okCodes = OROWS.filter((r) => oby.has(r[0])).length;
    ok(okCodes === OROWS.length && orows.length === OROWS.length, `đọc đúng ${okCodes}/${OROWS.length} mã, không thừa (${orows.map((r) => r.code).join(' ')})`);
    ok(OROWS.filter((r) => r[6] !== 'Pending review').every((r) => oby.get(r[0]) && oby.get(r[0]).done === (r[6] !== '')), 'cột Đã học: "X" và mã môn → đã học, trống → chưa học');
    ok(OROWS.every((r) => oby.get(r[0]) && oby.get(r[0]).tc === r[2]), 'Số TC đúng mọi môn (kể cả Thesis 10 TC)');
    ok(oby.get('IS020IU') && oby.get('IS020IU').sure === false && OROWS.filter((r) => r[0] !== 'IS020IU').every((r) => oby.get(r[0]).sure === true), 'chỉ IS020IU (ô Đã học có chữ lạ) là ⚠ chưa chắc');
    ok(await ev(`return txt('#ctdtMeta').includes('${SID4}') && txt('#ctdtMeta').includes('K25') && txt('#ctdtMeta').includes('📷 từ ảnh') && txt('#gioNote').includes('📷 Đã đọc ${OROWS.length} môn từ ảnh')`), 'đầu bảng: MSSV, K25, "📷 từ ảnh"; ghi chú số môn đọc được');
    ok(await ev("return vis('#ocrLegend') && txt('#ocrLegend').includes('⚠ 1 môn') && !!$('#ctdtTable tr.is-unsure button[data-tg=IS020IU]') && txt('#ctdtTable tr.is-unsure').includes('⚠')"), '⚠ ở dòng chưa chắc + chú thích cách sửa');
    ok(await ev("return !!$('#ctdtTable input[data-c=IS020IU]')"), 'IS020IU (chưa chắc, đang là Chưa học) vẫn tích được');
    await ev("clk('#ctdtTable button[data-tg=IS020IU]'); return true");
    ok(await ev("const r=$('#ctdtTable button[data-tg=IS020IU]').closest('tr'); return r.classList.contains('is-done') && !r.querySelector('input') && txt('#ctdtMeta').includes('đã học 7/14')"), 'bấm ⚠ → đổi thành Đã học (vẫn hiện ở lọc "Chưa học" để sửa lại), bỏ ô tích');
    await ev("clk('#ctdtTable button[data-tg=IS020IU]'); return true");
    ok(await ev("return !!$('#ctdtTable input[data-c=IS020IU]') && txt('#ctdtMeta').includes('đã học 6/14') && JSON.parse(sessionStorage.getItem('iu_gio')).rows.find((r)=>r.code==='IS020IU').done===false"), 'bấm lần nữa → Chưa học; lưu vào phiên');
    ok(await ev("return $$('#ctdtTable input[data-c]').every((i)=>!i.checked) && !vis('#toCart')"), 'bấm ⚠ không tích nhầm môn');
    await tick('IS103IU');
    await ev("setv('#improve', 'MA001IU'); return true");
    ok(await ev("return vis('#improveOcr') && txt('#improveOcr').includes('tính giá như môn thường') && !vis('#improveErr') && txt('#toCart')==='→ 2 môn · 7 TC'"), 'CTĐT từ ảnh: ghi chú môn cải thiện tính giá môn thường cạnh ô cải thiện');
    await shot('2b-bang-mon-tu-anh', '#step-table');
    await ev("clk('#theme'); return true"); await shot('2b-bang-mon-tu-anh-toi', '#step-table'); await ev("clk('#theme'); return true");
    await ev("clk('#toCart'); return true");
    ok(await quoted(), 'giỏ (CTĐT từ ảnh) có báo giá');
    ok(await ev(`return txt('#cartAmount') === ${JSON.stringify(money(2 * PRICE))} && txt('#cartAuto').includes('MA001IU') && txt('#cartAuto').includes('CTĐT gửi bằng ảnh nên máy chưa xác nhận được là môn đã học')`), 'máy chủ tính MA001IU (cải thiện) giá môn thường, web nói rõ vì gửi bằng ảnh');
    await ev(`setv('#regDate', ${JSON.stringify(D7)}); return true`);
    await waitFor("return !$('#confirmDate').disabled", 4000);
    await ev("clk('#confirmDate'); clk('#toPay'); return true");
    ok(await waitFor("return vis('#payForm')", 4000), 'sang thanh toán');
    ok(await ev(`return !vis('#pHeld') && vis('#pPwBox') && vis('#pSidBox') && $('#pSid').value===${JSON.stringify(SID4)} && vis('#pPass') && vis('#pPass2')`), 'thanh toán (CTĐT từ ảnh): hỏi MSSV (điền sẵn để kiểm) + mật khẩu 2 lần');
    await shot('4g-thanh-toan-tu-anh', '#step-pay');
    await elapsedOk();
    await ev("clk('#pConsent'); clk('#paySubmit'); return true");
    ok(await waitFor("return txt('#pMsg').includes('Nhập mật khẩu Edusoft')", 3000), 'thiếu mật khẩu → báo lỗi, không gửi');
    await ev(`setv('#pPass', ${JSON.stringify(PW)}); setv('#pPass2', ${JSON.stringify(PW + 'x')}); clk('#paySubmit'); return true`);
    ok(await waitFor("return txt('#pMsg').includes('chưa khớp')", 3000), 'hai lần mật khẩu không khớp → báo lỗi');
    await ev(`setv('#pPass', ${JSON.stringify(PW)}); setv('#pPass2', ${JSON.stringify(PW)}); clk('#paySubmit'); return true`);
    ok(await waitFor("return vis('#payBox') && !!$('#payBox .qr svg')", 8000), 'tạo đơn → QR');
    const co = reqs.filter((r) => /\/api\/checkout$/.test(r.url)).pop();
    ok(!!co && resps.get(co.id) && resps.get(co.id).status === 201, 'POST /api/checkout → 201');
    const o4 = orderOf(SID4);
    ok(!!o4 && o4.price === 2 * PRICE && o4.cart.length === 2 && o4.cart.every((c) => c.kind === 'main') && o4.regDate === D7 && ket.has(o4.id), 'đơn thật: 2 môn đều tính môn chính (MA001IU không xác nhận được qua ảnh), đúng ngày, mật khẩu trong két');
    await pay(o4.id, 100000);
    ok(await waitFor(`return txt('#payBox').includes(${JSON.stringify('còn thiếu ' + money(2 * PRICE - 100000))})`, 4500), 'nhận một phần → còn thiếu');
    await pay(o4.id, 2 * PRICE - 100000);
    ok(await waitFor(`return vis('#paidPopup') && txt('#paidPopup').includes(${JSON.stringify(o4.id)}) && txt('#ppAmt')===${JSON.stringify(money(2 * PRICE))}`, 4500), 'đủ tiền → popup thanh toán thành công');
    await ev("clk('#ppClose'); return true");
    for (const r of reqs.slice(reqFrom)) if (r.has && !r.body) { try { r.body = (await cdp.send('Network.getRequestPostData', { requestId: r.id })).postData || ''; } catch (_) {} }
    const sent = reqs.slice(reqFrom).filter((r) => r.method !== 'GET');
    ok(sent.length >= 3 && sent.every((r) => r.body.length < 8000 && !/multipart/i.test(r.ct) && !/iVBORw0KGgo|\x89PNG|data:image/.test(r.body)), `ảnh (${pngSize} byte) không bao giờ gửi lên máy chủ: ${sent.length} yêu cầu gửi đi, lớn nhất ${Math.max(...sent.map((r) => r.body.length))} byte, không multipart`);
    ok(reqs.slice(reqFrom).some((r) => /\/vendor\/ocr\/tesseract\.min\.js$/.test(r.url)) && reqs.every((r) => !/\/vendor\/ocr\//.test(r.url) || r.method === 'GET'), 'bộ đọc ảnh tải từ /vendor/ocr/ của chính trang');
    ok(await ev("const a=JSON.stringify(Object.assign({}, localStorage))+JSON.stringify(Object.assign({}, sessionStorage)); return a.length < 20000 && !a.includes('iVBORw0KGgo') && !a.includes('Pending review')"), 'không lưu ảnh hay chữ OCR thô vào bộ nhớ trình duyệt');

    // ================= Kịch bản C (375 px): cả luồng trên điện thoại =================
    console.log('— Điện thoại 375 px');
    await viewport(375);
    await freshSession(); await load('#reg');
    const widths = [];
    widths.push(['bước 1', await noHScroll()]);
    await shot('1-ctdt', '#pane-reg');
    console.log('— Xếp lịch → "Chọn lịch này" → tích sẵn ở bước đặt đăng ký');
    await ev("clk('.tab[data-tab=gen]'); return true");
    ok(await waitFor("return !!$('#catList input[data-c=IS103IU]')", 5000), 'tab Xếp lịch có danh sách lớp');
    await ev("clk('#catList input[data-c=IS103IU]'); clk('#catList input[data-c=IT069IU]'); if ($('#gOpen').checked) clk('#gOpen'); clk('#genBtn'); return true");
    ok(await waitFor("return !!$('#genOut button[data-i=\"0\"]')", 5000), 'Xếp lịch ra lịch không trùng giờ');
    widths.push(['xếp lịch', await noHScroll()]);
    await ev("clk('#genOut button[data-i=\"0\"]'); return true");
    ok(await waitFor("return vis('#step-ctdt') && txt('#gioNote').includes('Đã nhớ 2 môn')", 4000), '"Chọn lịch này" → sang Đặt đăng ký, nhớ 2 môn chờ đọc CTĐT');
    await readCtdt(SID3, { delay: 1500 });
    await waitFor("return vis('#cWait')", 3000);
    await shot('1b-dang-doc', '#pane-reg');
    ok(await waitFor("return vis('#step-table')", 10000), 'đọc CTĐT (MSSV 3)');
    ok(await ev("return $('#ctdtTable input[data-c=IS103IU]').checked && $('#ctdtTable input[data-c=IT069IU]').checked && txt('#gioNote').includes('Đã tích sẵn 2 môn')"), 'môn từ lịch đã chọn được tích sẵn trong bảng');
    widths.push(['bảng môn', await noHScroll()]);
    await tick('PH014IU');
    await ev("setv('#improve', 'PH013IU'); return true");
    ok(await ev("return txt('#toCart')==='→ 4 môn · 11 TC'"), 'nút nổi trên điện thoại "→ 4 môn · 11 TC"');
    widths.push(['bảng môn + nút nổi', await noHScroll()]);
    await shot('2-bang-mon', '#step-table');
    await ev("clk('#toCart'); return true");
    await quoted();
    await ev(`setv('#regDate', ${JSON.stringify(D6)}); return true`);
    await waitFor("return !$('#confirmDate').disabled", 4000);
    await ev("clk('#confirmDate'); return true");
    widths.push(['giỏ', await noHScroll()]);
    ok(await ev("const g=$('#cartGrid'), w=g.parentElement; return w.scrollWidth >= w.clientWidth && getComputedStyle(w).overflowX==='auto'"), 'lưới TKB cuộn ngang trong khung của nó');
    await shot('3-gio', '#step-cart');
    await shot('3-gio-full', '#step-cart', true);
    await ev("clk('#toPay'); return true");
    await waitFor("return vis('#payForm')");
    widths.push(['thanh toán', await noHScroll()]);
    await shot('4-thanh-toan', '#step-pay');
    await shot('4-thanh-toan-full', '#step-pay', true);
    await ev("clk('#pConsent'); clk('#paySubmit'); return true");
    ok(await waitFor("return vis('#payBox') && !!$('#payBox .qr svg')", 6000), 'điện thoại: tạo đơn, hiện QR');
    widths.push(['QR', await noHScroll()]);
    await shot('4b-qr', '#step-pay');
    const o3 = orderOf(SID3), total3 = 3 * PRICE + PRICE_IMP;
    await pay(o3.id, 100000);
    ok(await waitFor(`return txt('#payBox').includes(${JSON.stringify('còn thiếu ' + money(total3 - 100000))})`, 4500), 'điện thoại: nhận một phần → còn thiếu');
    widths.push(['còn thiếu', await noHScroll()]);
    await shot('4c-con-thieu', '#step-pay');
    await pay(o3.id, total3 - 100000);
    ok(await waitFor(`return vis('#paidPopup') && txt('#paidPopup').includes(${JSON.stringify(o3.id)})`, 4500), 'điện thoại: popup thành công');
    widths.push(['popup', await noHScroll()]);
    await shot('5-popup');
    await ev("clk('#ppView'); return true");
    ok(await waitFor(`return vis('#pane-look') && txt('#lookOut').includes(${JSON.stringify(labelOf(D6))})`, 5000), 'điện thoại: tra cứu có ngày đăng ký');
    widths.push(['tra cứu', await noHScroll()]);
    await shot('6-tra-cuu', '#lookOut');
    await ev("clk('#delPwBtn'); return true");     // confirm() được CDP tự đồng ý
    ok(await waitFor("return txt('#lookOut').includes('Đã huỷ') && txt('#lookOut').includes('đã xoá')", 5000) && store.getOrder(o3.id).status === 'cancelled' && !ket.has(o3.id), '"Xoá mật khẩu và huỷ đơn" → huỷ đơn, xoá két');
    const badW = widths.filter(([, v]) => !v).map(([n]) => n);
    ok(!badW.length, `[8] 375 px: không có thanh cuộn ngang ở mọi bước${badW.length ? ' – lỗi ở: ' + badW.join(', ') : ''}`);

    console.log('— Gửi ảnh CTĐT trên điện thoại 375 px');
    await freshSession(); await load('#reg');
    ok(await ev("const a=$('#ctdtForm').getBoundingClientRect(), b=$('#ocrForm').getBoundingClientRect(); return b.top > a.bottom && vis('.or')"), '375 px: hai thẻ xếp dọc, giữa có "hoặc"');
    ok(await noHScroll(), '375 px: bước 1 hai thẻ không có thanh cuộn ngang');
    await shot('1c-gui-anh', '#ocrForm');
    await ev("setv('#oSid', 'ITITIU25905'); return true");
    await setFiles('#oFiles', [png]);
    await waitFor("return $$('#oList .oi').length===1", 3000);
    ok(await noHScroll(), '375 px: danh sách ảnh không tràn ngang');
    await shot('1c-gui-anh-da-chon', '#ocrForm');
    await ev("clk('#oSubmit'); return true");
    ok(await waitFor("return vis('#step-table') && $$('#ctdtTable tbody tr').length > 3", 120000), '375 px: đọc ảnh xong → bảng môn');
    const m375 = await ev("return { w: document.documentElement.scrollWidth, b: document.body.scrollWidth, iw: innerWidth, tg: vis('#ctdtTable button[data-tg=IS020IU]'), lg: vis('#ocrLegend'), codes: JSON.parse(sessionStorage.getItem('iu_gio')).rows.map((r)=>r.code+(r.sure?'':'⚠')).join(' ') }");
    ok(m375.tg && m375.lg, `375 px: bảng môn từ ảnh có ⚠ (${m375.codes})`);
    ok(await noHScroll(), `375 px: bảng môn từ ảnh không tràn ngang (${m375.w}/${m375.b}/${m375.iw})`);
    await shot('2b-bang-mon-tu-anh', '#step-table');

    // ================= Không lộ mật khẩu =================
    console.log('— Không lộ mật khẩu');
    const stor = await ev('return JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage))');
    ok(!stor.includes(PW), '[7] localStorage/sessionStorage không chứa mật khẩu');
    for (const r of reqs) if (r.has && !r.body) { try { r.body = (await cdp.send('Network.getRequestPostData', { requestId: r.id })).postData || ''; } catch (_) {} }
    const posts = reqs.filter((r) => r.method === 'POST');
    ok(posts.length > 10 && !posts.some((r) => r.body.includes(PW)), `[7] không yêu cầu nào (${posts.length} POST) chứa mật khẩu`);
    const quotes = posts.filter((r) => /\/api\/cart\/quote$/.test(r.url)).map((r) => { try { return JSON.parse(r.body); } catch (_) { return {}; } });
    ok(quotes.some((b) => /^CTDT-[0-9a-f]{16}$/.test(b.ctdtJobId || '') && /^[0-9a-f]{32}$/.test(b.token || '')), 'N1: báo giá gửi kèm mã phiên Đọc CTĐT để máy chủ xác nhận môn cải thiện');
    const sensitive = posts.filter((r) => /\/api\/(ctdt\/read|checkout)$/.test(r.url)).map((r) => JSON.parse(r.body));
    ok(sensitive.length >= 5 && sensitive.every((b) => !('password' in b) && !('pass' in b) && !('pw' in b)) && sensitive.filter((b) => b.sealed).length >= 4, '[7] đọc CTĐT/thanh toán chỉ gửi gói "sealed" (không có trường mật khẩu rõ)');
    ok(!reqs.some((r) => r.url.includes(PW) || r.url.includes(encodeURIComponent(PW))) && !(await ev('return location.href')).includes(PW), 'URL không chứa mật khẩu');
    ok(!logs.some((t) => t.includes(PW)), 'console không chứa mật khẩu');
    ok(reqs.every((r) => /^(?:http:\/\/127\.0\.0\.1:\d+\/|data:|blob:|about:)/.test(r.url)), 'không tải gì từ CDN ngoài');
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.isFile() ? [path.join(d, e.name)] : []));
    const pw8 = Buffer.from(PW, 'utf8'), pw16 = Buffer.from(PW, 'utf16le');
    const leak = (files) => files.filter((f) => { try { const b = fs.readFileSync(f); return b.includes(pw8) || b.includes(pw16); } catch (_) { return false; } });
    ok(!leak(walk(path.join(dir, 'data'))).length, '[7] thư mục dữ liệu (đơn, két, hộp đen) không chứa mật khẩu');
    ok(!JSON.stringify(bb.recent({ limit: 5000 })).includes(PW), '[7] hộp đen không chứa mật khẩu');
    const profLeak = leak(walk(prof));
    ok(!profLeak.length, `hồ sơ Chrome không lưu mật khẩu${profLeak.length ? ': ' + profLeak.map((f) => path.relative(prof, f)).join(', ') : ''}`);
    ok(!errors.length, `không có lỗi JS/CSP trong trang${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
    ok(netErrors.length === 1 && /400.*\/api\/checkout/.test(netErrors[0]), `lỗi mạng duy nhất là 400 cố ý (phiên đọc CTĐT hết hạn)${netErrors.length !== 1 ? ': ' + netErrors.join(' | ') : ''}`);
  } catch (e) {
    failN++; console.log('  ✗ lỗi chạy kiểm thử:', e.message);
  } finally {
    cdp.close(); proc.kill('SIGKILL');
    await srv.close().catch(() => {});
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (_) {}
  }
  console.log(`\nẢnh chụp: ${SHOT}`);
  console.log(`${pass} đạt, ${failN} lỗi`);
  process.exit(failN ? 1 : 0);
})();
