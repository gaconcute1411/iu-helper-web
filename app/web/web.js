// IU Helper – web cho khách. Xếp lịch dùng đúng bộ xếp của IU Helper (common.js: iuParseClassTable, iuGenerate, iuScheduleToPlan).
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = ['#f97316', '#2563eb', '#16a34a', '#9333ea', '#db2777', '#0891b2', '#ca8a04', '#4f46e5', '#dc2626', '#0d9488'];
  const GRID_DAYS = ['Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy'];
  const KIND = { course: 'Đánh giá môn học', service: 'Chất lượng dịch vụ', firstyear: 'Sinh viên năm nhất' };
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  async function api(path, body, raw) {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    if (raw && r.ok) return r.blob();
    let j = {}; try { j = await r.json(); } catch {}
    if (!r.ok) { const e = new Error(j.error || 'Có lỗi, thử lại sau.'); e.status = r.status; throw e; }
    return j;
  }
  const msg = (el, text, kind) => { el.textContent = text || ''; el.className = 'msg ' + (kind || ''); };
  const money = (n) => (Number(n) || 0).toLocaleString('vi-VN') + 'đ';
  const T0 = Date.now();

  // ---------- mã hoá mật khẩu ngay trên trình duyệt (RSA-OAEP-SHA256, khoá công khai của máy chạy)
  let PUBKEY = null;
  async function seal(sid, pw) {
    if (!window.crypto || !crypto.subtle) throw new Error('Trình duyệt không hỗ trợ mã hoá – hãy mở trang bằng https:// trên Chrome/Edge/Safari mới.');
    if (!PUBKEY) {
      if (!INFO || !INFO.pubkey) INFO = await api('/api/info');
      const der = Uint8Array.from(atob(INFO.pubkey), (c) => c.charCodeAt(0));
      PUBKEY = await crypto.subtle.importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
    }
    const data = new TextEncoder().encode(JSON.stringify({ u: sid.trim().toUpperCase(), p: pw, t: Date.now() }));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, PUBKEY, data));
    data.fill(0);
    let bin = ''; ct.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin);
  }
  // Hai ô mật khẩu (ẩn) phải khớp – giống ô "Tự đăng nhập" của IU Helper
  function pwPair(a, b, note) {
    const check = () => {
      const p1 = $(a).value, p2 = $(b).value;
      const bad = p2 && p1 !== p2;
      $(b).classList.toggle('bad', !!bad);
      if (note) { $(note).classList.toggle('bad', !!bad); $(note).textContent = bad ? '⚠ Hai lần nhập mật khẩu chưa khớp.' : '🔐 Mật khẩu được mã hoá ngay trên máy bạn trước khi gửi – kể cả chúng tôi cũng không đọc được trên đường truyền.'; }
      return p1 && p1 === p2;
    };
    $(a).addEventListener('input', check); $(b).addEventListener('input', check);
    $(b).addEventListener('paste', (e) => e.preventDefault());      // bắt gõ lại, không dán
    return check;
  }

  // ---------- Cloudflare Turnstile (chỉ khi bạn đã dán khoá trong Cài đặt)
  const TS = {};
  function turnstileInit(siteKey) {
    if (!siteKey) return;
    window.__tsReady = () => { for (const id of ['cTs', 'pTs', 'sTs']) TS[id] = window.turnstile.render('#' + id, { sitekey: siteKey, theme: document.body.classList.contains('dark') ? 'dark' : 'light', callback: (t) => (TS[id + 'Tok'] = t), 'expired-callback': () => (TS[id + 'Tok'] = '') }); };
    const sc = document.createElement('script'); sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__tsReady'; sc.async = true; document.head.appendChild(sc);
  }
  const tsToken = (id) => TS[id + 'Tok'] || '';
  const tsReset = (id) => { try { if (TS[id] !== undefined) window.turnstile.reset(TS[id]); TS[id + 'Tok'] = ''; } catch {} };

  // ---------- giao diện sáng/tối + tab
  const dark = store.get('iu_dark', matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.classList.toggle('dark', dark);
  $('#theme').onclick = () => { const d = !document.body.classList.contains('dark'); document.body.classList.toggle('dark', d); store.set('iu_dark', d); };
  function tab(name, scroll) {
    if (scroll) $('#app').scrollIntoView({ behavior: 'smooth' });
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === name));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + name));
    if (name === 'look') renderMine();
    history.replaceState(null, '', '#' + name);
  }
  document.querySelectorAll('.tab').forEach((t) => (t.onclick = () => tab(t.dataset.tab)));
  if (/^#(gen|reg|svy|look)$/.test(location.hash)) tab(location.hash.slice(1), true);
  document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); tab(b.dataset.go, true); }));
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: .12 }) : null;
  document.querySelectorAll('.reveal').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));
  document.querySelectorAll('.eye').forEach((b) => (b.onclick = () => { const i = document.getElementById(b.dataset.for); i.type = i.type === 'password' ? 'text' : 'password'; }));

  // ---------- lưới thời khoá biểu (giống tab Đăng ký của IU Helper)
  function timetable(el, blocks, periods = 12) {
    let h = '<div class="hd"></div>' + GRID_DAYS.map((d) => `<div class="hd">${d}</div>`).join('');
    for (let p = 1; p <= periods; p++) {
      h += `<div class="pl" style="grid-row:${p + 1};grid-column:1">${p}</div>`;
      for (let c = 0; c < 6; c++) h += `<div class="cell" style="grid-row:${p + 1};grid-column:${c + 2}"></div>`;
    }
    for (const b of blocks) {
      const c = GRID_DAYS.indexOf(b.day); if (c < 0 || !(b.start >= 1 && b.start <= periods)) continue;
      const len = Math.max(1, Math.min(b.len || 3, periods + 1 - b.start));
      h += `<div class="blk${b.clash ? ' clash' : ''}" title="${esc(b.title || b.label)}" style="grid-column:${c + 2};grid-row:${b.start + 1}/span ${len};background:${b.color}">${esc(b.label)}</div>`;
    }
    el.innerHTML = h;
  }

  // ---------- XẾP LỊCH
  let INFO = null, CAT = null, PASTE = null, SRC = 'cat', SEL = [], GEN = null, PAGE = 0, AVOID = new Set();
  const pool = () => (SRC === 'cat' ? (CAT && CAT.pool) : PASTE) || {};
  GRID_DAYS.concat(['CN']).forEach((d) => { const b = document.createElement('button'); b.textContent = d; b.type = 'button'; b.onclick = () => { AVOID.has(d) ? AVOID.delete(d) : AVOID.add(d); b.classList.toggle('on'); }; $('#gDays').appendChild(b); });
  document.querySelectorAll('#srcSeg button').forEach((b) => (b.onclick = () => {
    SRC = b.dataset.src; document.querySelectorAll('#srcSeg button').forEach((x) => x.classList.toggle('on', x === b));
    $('#srcCatBox').hidden = SRC !== 'cat'; $('#srcPasteBox').hidden = SRC !== 'paste';
    SEL = SEL.filter((c) => pool()[c]); renderSel(); renderCat();
  }));
  function renderSel() {
    $('#selCount').textContent = SEL.length ? `(${SEL.length})` : '';
    $('#selChips').innerHTML = SEL.length ? SEL.map((c) => `<button class="chip" data-c="${esc(c)}" type="button">${esc(c)}<span class="x">✕</span></button>`).join('') : '<span class="muted sm">Chưa chọn môn nào.</span>';
    $('#selChips').querySelectorAll('.chip').forEach((b) => (b.onclick = () => { SEL = SEL.filter((x) => x !== b.dataset.c); renderSel(); renderCat(); }));
  }
  function renderCat() {
    const p = pool(), q = ($('#catSearch').value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const codes = Object.keys(p).sort();
    const rows = codes.filter((c) => { const n = (p[c][0] && p[c][0].name) || ''; return !q || (c + ' ' + n).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q); }).slice(0, 200);
    if (SRC !== 'cat') return;
    $('#catList').innerHTML = rows.length ? rows.map((c) => `<label class="crow"><input type="checkbox" data-c="${esc(c)}" ${SEL.includes(c) ? 'checked' : ''}><b>${esc(c)}</b><span class="nm">${esc((p[c][0] && p[c][0].name) || '')}</span><span class="n">${p[c].length} nhóm</span></label>`).join('') : '<div class="hint" style="padding:10px">Không có môn phù hợp.</div>';
    $('#catList').querySelectorAll('input').forEach((i) => (i.onchange = () => { const c = i.dataset.c; SEL = i.checked ? [...new Set([...SEL, c])] : SEL.filter((x) => x !== c); renderSel(); }));
  }
  $('#catSearch').oninput = renderCat;
  $('#pasteRead').onclick = () => {
    const r = iuParseClassTable($('#pasteTable').value);
    PASTE = Object.assign({}, PASTE || {}, r.pool);
    $('#pasteInfo').textContent = r.count ? `Đọc được ${r.count} lớp của ${Object.keys(r.pool).length} môn${r.errors.length ? ' · ' + r.errors.length + ' dòng chưa đọc được lịch' : ''}.` : 'Không đọc được lớp nào – chép cả các dòng lớp trên trang Đăng ký môn học.';
    SEL = [...new Set([...SEL, ...Object.keys(r.pool)])]; renderSel();
  };
  $('#genBtn').onclick = () => {
    const p = pool();
    if (!SEL.length) { $('#genInfo').textContent = 'Chọn ít nhất một môn.'; return; }
    GEN = iuGenerate(p, { codes: SEL, onlyOpen: $('#gOpen').checked, noAdjacent: $('#gAdj').checked, avoidMorning: $('#gMorning').checked, avoidAfternoon: $('#gAfternoon').checked,
      avoidDays: [...AVOID], requireClass: $('#gReq').value.trim().toUpperCase(), prefer: $('#gPrefer').value, limit: 3000 });
    GEN.pool = p; PAGE = 0;
    $('#genInfo').textContent = GEN.schedules.length ? `Có ${GEN.schedules.length}${GEN.truncated ? '+' : ''} lịch không trùng giờ.` + (GEN.empty.length ? ` Không còn lớp hợp điều kiện: ${GEN.empty.join(', ')}.` : '')
      : 'Không xếp được lịch nào không trùng giờ' + (GEN.empty.length ? ` – không còn lớp hợp điều kiện cho ${GEN.empty.join(', ')}` : '') + '. Thử bớt điều kiện.';
    renderGen();
  };
  function renderGen() {
    const out = $('#genOut'), per = 6;
    if (!GEN || !GEN.schedules.length) { out.innerHTML = ''; $('#pager').innerHTML = ''; return; }
    const list = GEN.schedules.slice(PAGE * per, PAGE * per + per);
    out.innerHTML = '<div class="schedules">' + list.map((s, k) => `<div class="card sch"><div class="sh">Lịch ${PAGE * per + k + 1} <span class="muted">${s.days} ngày học · ${s.dayList.join(', ')}${s.gaps ? ' · ' + s.gaps + ' tiết trống' : ''}</span></div><div class="tt" id="g${k}"></div>
      <div class="picks">${Object.entries(s.picks).map(([c, x]) => `<span><b>${esc(c)}</b> nhóm ${esc(x.group)}${x.tth ? '-' + esc(x.tth) : ''}${x.classCode ? ' · ' + esc(x.classCode) : ''}</span>`).join('')}</div>
      <button class="btn pri wide" data-i="${PAGE * per + k}" type="button">✅ Chọn lịch này</button></div>`).join('') + '</div>';
    list.forEach((s, k) => timetable(document.getElementById('g' + k), Object.entries(s.picks).flatMap(([c, x], i) => x.sessions.map(([d, st, l]) => ({ day: d, start: st, len: l || 3, label: c.replace(/IU$/, '') + '·' + x.group, color: COLORS[i % COLORS.length] })))));
    out.querySelectorAll('button[data-i]').forEach((b) => (b.onclick = () => choose(GEN.schedules[Number(b.dataset.i)])));
    const pages = Math.ceil(GEN.schedules.length / per);
    $('#pager').innerHTML = pages > 1 ? `<button class="btn ghost sm" ${PAGE ? '' : 'disabled'} data-p="-1">‹ Trước</button><span class="muted sm">Trang ${PAGE + 1}/${pages}</span><button class="btn ghost sm" ${PAGE < pages - 1 ? '' : 'disabled'} data-p="1">Sau ›</button>` : '';
    $('#pager').querySelectorAll('button').forEach((b) => (b.onclick = () => { PAGE = Math.min(pages - 1, Math.max(0, PAGE + Number(b.dataset.p))); renderGen(); scrollTo({ top: $('#genOut').offsetTop - 10, behavior: 'smooth' }); }));
  }
  function choose(s) { gioFromSchedule(Object.keys(s.picks)); }      // tích sẵn các môn ở luồng đặt đăng ký theo CTĐT

  // ---------- ĐẶT ĐĂNG KÝ THEO CTĐT (4 bước: lấy CTĐT → bảng môn → giỏ + ngày → thanh toán)
  // Mật khẩu KHÔNG BAO GIỜ vào localStorage/sessionStorage/URL/console: mã hoá bằng seal() ngay trước khi gửi rồi xoá ô.
  // sessionStorage 'iu_gio' chỉ giữ CTĐT (rows), giỏ, ngày và mã phiên đọc CTĐT (ctdtJobId + token) để F5 không mất.
  // Không gửi CTĐT đầy đủ lên máy chủ: chỉ gửi items của giỏ.
  const GIO_KEY = 'iu_gio', CART_MAX = 15, STEPS = ['ctdt', 'table', 'cart', 'pay'], ENDED = ['done', 'resolved', 'cancelled'];
  const CODE_RE = typeof IU_CODE_RE !== 'undefined' ? IU_CODE_RE : /^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/;
  const SID_RE = /^[A-Z]{4,8}\d{4,6}$/;
  const vnDate = (d = 0) => new Date(Date.now() + 7 * 3600e3 + d * 864e5).toISOString().slice(0, 10);
  const G = { step: 'ctdt', rows: null, meta: null, sel: [], improve: '', date: '', ctdtJobId: '', token: '', orderId: '', filter: 'todo', popped: '', pre: false };
  (() => {
    let s = null; try { s = JSON.parse(sessionStorage.getItem(GIO_KEY)); } catch {}
    if (!s || typeof s !== 'object') return;
    if (STEPS.includes(s.step)) G.step = s.step;
    if (Array.isArray(s.rows)) G.rows = s.rows;
    if (s.meta && typeof s.meta === 'object') G.meta = s.meta;
    if (Array.isArray(s.sel)) G.sel = s.sel.filter((c) => typeof c === 'string' && CODE_RE.test(c)).slice(0, CART_MAX);
    for (const k of ['improve', 'date', 'ctdtJobId', 'token', 'orderId', 'popped']) if (typeof s[k] === 'string') G[k] = s[k];
    if (s.filter === 'all') G.filter = 'all';
  })();
  const persist = () => { try { sessionStorage.setItem(GIO_KEY, JSON.stringify({ step: G.step, rows: G.rows, meta: G.meta, sel: G.sel, improve: G.improve, date: G.date, ctdtJobId: G.ctdtJobId, token: G.token, orderId: G.orderId, filter: G.filter, popped: G.popped })); } catch {} };
  const clearPw = (...ids) => ids.forEach((i) => { const e = $(i); if (e) { e.value = ''; e.classList.remove('bad'); } });
  const note = (text) => { const n = $('#gioNote'); n.textContent = text || ''; n.hidden = !text; };
  // Hỏi máy chủ định kỳ; tab ẩn thì dừng, hiện lại thì hỏi ngay. fn trả false để dừng hẳn.
  function poller(fn, ms) {
    let t = null, waiting = false, alive = true;
    const self = { stop() { alive = false; clearTimeout(t); document.removeEventListener('visibilitychange', onVis); } };
    async function run() {
      t = null; if (!alive) return;
      if (document.hidden) { waiting = true; return; }
      let again = true; try { again = await fn(); } catch {}
      if (!alive) return;
      if (again === false) self.stop(); else t = setTimeout(run, ms);
    }
    function onVis() { if (alive && waiting && !document.hidden) { waiting = false; run(); } }
    document.addEventListener('visibilitychange', onVis);
    run();
    return self;
  }
  function go(step, scroll) {
    if (step !== 'ctdt' && !G.rows) step = 'ctdt';
    G.step = step; persist();
    for (const s of STEPS) $('#step-' + s).hidden = s !== step;
    const k = STEPS.indexOf(step);
    document.querySelectorAll('#gioSteps li').forEach((li) => {
      const i = STEPS.indexOf(li.dataset.s);
      li.classList.toggle('on', i === k); li.classList.toggle('done', i < k);
      if (i === k) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    if (step === 'table') renderTable();
    if (step === 'cart') { renderCartItems(); requote(0); }
    if (step === 'pay') renderPay();
    if (scroll) $('#app').scrollIntoView({ behavior: 'smooth' });
  }
  function gioFromSchedule(codes) {
    tab('reg', true);
    if (G.orderId) { note('Bạn đang có một đơn ở bước thanh toán – hoàn tất đơn đó trước khi chọn lịch mới.'); return; }
    G.sel = codes.filter((c) => CODE_RE.test(c)).slice(0, CART_MAX); G.pre = true; persist();
    if (G.rows) return renderCtdt(G.rows, G.meta);
    note(`Đã nhớ ${G.sel.length} môn từ lịch bạn chọn – đọc CTĐT để tiếp tục, các môn này sẽ được tích sẵn (nhóm cụ thể do máy chọn lúc mở cổng).`);
    go('ctdt'); setTimeout(() => ($('#ctdtForm').hidden ? $('#oSid') : $('#cSid')).focus(), 400);
  }

  // ----- Bước 1: đọc CTĐT tự động
  const ctdtPwOk = pwPair('#cPass', '#cPass2', '#cPwNote');
  let ctdtPoll = null;
  function ctdtBusy(on, text) {
    $('#cWait').hidden = !on; if (text) $('#cWaitTx').textContent = text;
    $('#cSubmit').disabled = on;
    for (const i of ['#cSid', '#cPass', '#cPass2', '#cConsent']) $(i).disabled = on;
  }
  $('#ctdtForm').onsubmit = async (e) => {
    e.preventDefault();
    const m = $('#cMsg'), sid = $('#cSid').value.trim().toUpperCase();
    if (!SID_RE.test(sid)) return msg(m, 'MSSV chưa đúng dạng (vd ITITIU24001).', 'err');
    if (!$('#cPass').value) return msg(m, 'Nhập mật khẩu Edusoft.', 'err');
    if (!ctdtPwOk()) return msg(m, 'Hai lần nhập mật khẩu chưa khớp.', 'err');
    if (!$('#cConsent').checked) return msg(m, 'Bạn cần tích ô đồng ý phía trên nút.', 'err');
    if (INFO && INFO.turnstile && !tsToken('cTs')) return msg(m, 'Bấm xác minh “Tôi là người thật” phía trên nút.', 'err');
    msg(m, ''); ctdtBusy(true, '🔐 Đang mã hoá và gửi…');
    let sealed = '';
    try { sealed = await seal(sid, $('#cPass').value); }
    catch (err) { ctdtBusy(false); return msg(m, err.message, 'err'); }
    finally { clearPw('#cPass', '#cPass2'); }
    try {
      const r = await api('/api/ctdt/read', { studentCode: sid, sealed, consent: true, turnstile: tsToken('cTs'), website: $('#cWeb').value, elapsed: Date.now() - T0 });
      G.ctdtJobId = r.jobId; G.token = r.token; G.meta = { studentCode: sid }; G.rows = null; persist();
      waitCtdt();
    } catch (err) { ctdtBusy(false); msg(m, err.message, 'err'); }
    finally { sealed = ''; tsReset('cTs'); }
  };
  function waitCtdt() {
    if (ctdtPoll) ctdtPoll.stop();
    ctdtBusy(true, 'Đang xếp hàng…');
    const stop = (text) => { G.ctdtJobId = ''; G.token = ''; persist(); ctdtBusy(false); msg($('#cMsg'), text, 'err'); return false; };
    ctdtPoll = poller(async () => {
      let s;
      try { s = await api('/api/ctdt/status', { jobId: G.ctdtJobId, token: G.token }); }
      catch (err) { if (err.status === 404 || err.status === 400) return stop(err.message); $('#cWaitTx').textContent = 'Mất kết nối – đang thử lại…'; return true; }
      if (s.state === 'queued') $('#cWaitTx').textContent = Number(s.ahead) > 0 ? `Đang xếp hàng (còn ${Number(s.ahead)} người trước bạn)…` : 'Đang xếp hàng (sắp tới lượt bạn)…';
      else if (s.state === 'running') $('#cWaitTx').textContent = 'Đang đọc CTĐT…';
      else if (s.state === 'done') { ctdtBusy(false); renderCtdt(s.rows, { studentCode: s.studentCode, cohort: s.cohort, studyYear: s.studyYear, sem: s.sem || '', source: 'auto' }); return false; }
      else if (s.state === 'error') return stop(s.error || 'Không đọc được CTĐT.');
      return true;
    }, 3000);
  }
  // Dùng chung cho mọi nguồn CTĐT: đọc tự động (bây giờ) và ảnh chụp + OCR (Việc 10 chỉ cần gọi hàm này).
  // rows: [{ code, name, tc, group, done, failed, year, term }] · meta: { studentCode, cohort, studyYear, sem, source }
  const ytv = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : String(v == null ? '' : v).slice(0, 20));
  function renderCtdt(rows, meta) {
    G.rows = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === 'object').map((r) => ({
      code: String(r.code || '').trim().toUpperCase(), name: String(r.name || '').slice(0, 200), tc: Math.max(0, Math.min(15, Math.round(Number(r.tc) || 0))),
      group: String(r.group || '').slice(0, 20), done: !!r.done, failed: !!r.failed && !r.done, year: ytv(r.year), term: ytv(r.term), sure: r.sure !== false })).filter((r) => CODE_RE.test(r.code));
    G.meta = Object.assign({}, meta || {});
    const by = rowMap(), want = G.sel;
    G.sel = [...new Set(want.filter((c) => by.has(c) && !by.get(c).done))].slice(0, CART_MAX);
    const dropped = want.filter((c) => !G.sel.includes(c));
    const unsure = G.meta.source === 'ocr' ? new Set(G.rows.filter((r) => !r.sure).map((r) => r.code)).size : 0;
    note((G.meta.warn ? G.meta.warn + ' ' : '') + (G.meta.source === 'ocr' ? `📷 Đã đọc ${by.size} môn từ ảnh${unsure ? ` (${unsure} môn ⚠ cần bạn kiểm tra)` : ''} – đối chiếu với Edusoft trước khi chọn môn. ` : '') +
      (G.pre && G.sel.length ? `Đã tích sẵn ${G.sel.length} môn từ lịch bạn chọn ở tab Xếp lịch (nhóm cụ thể do máy chọn lúc mở cổng). ` : '') +
      (dropped.length ? `Bỏ qua ${dropped.length} môn đã học hoặc không có trong CTĐT: ${dropped.join(', ')}.` : ''));
    G.pre = false;
    go('table', true);
  }

  // ----- Bước 1 (cách 2): gửi ảnh CTĐT – quét chữ (OCR) ngay trên máy khách bằng ocr-ctdt.js (Tesseract.js ở /vendor/ocr/).
  // Ảnh KHÔNG BAO GIỜ gửi lên máy chủ (không fetch/POST ảnh); ảnh và chữ đọc được chỉ nằm trong bộ nhớ trang, không vào localStorage/sessionStorage.
  // MSSV khách tự gõ; mật khẩu chỉ hỏi ở bước thanh toán (2 lần). Môn cải thiện không xác nhận được → máy chủ tính giá môn thường.
  const sidInfo = (sid) => {        // khoá + năm học (chỉ để hiển thị "K25 · năm 2"), năm học HCMIU tính từ tháng 8
    const m = /^[A-Z]{4}[A-Z]{2}(\d{2})\d{2,5}$/.exec(sid); if (!m) return {};
    const vn = new Date(Date.now() + 7 * 3600e3), start = vn.getUTCMonth() + 1 >= 8 ? vn.getUTCFullYear() : vn.getUTCFullYear() - 1, cohort = 2000 + Number(m[1]);
    return { cohort, studyYear: Math.max(1, start - cohort + 1) };
  };
  const OCRF = (() => {
    const X = window.IUOcrCtdt, LIM = X ? X.LIMITS : { files: 6, bytes: 8 * 1024 * 1024 };
    const self = { files: [], busy: false, render };
    const size = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
    const stText = (it) => (it.state === 'run' ? (it.pct < 12 ? 'Đang tải bộ đọc ảnh (chỉ lần đầu)…' : `Đang đọc… ${it.pct}%`) : it.state === 'ok' ? `✓ ${it.n} môn` : it.state === 'none' ? '⚠ Không thấy mã môn nào' : it.state === 'err' ? '⚠ ' + it.err : 'Chờ đọc');
    function render() {
      $('#oList').innerHTML = self.files.map((it, i) => `<div class="oi ${it.state || 'idle'}" data-i="${i}"><span class="on" title="${esc(it.file.name)}">🖼 ${esc(it.file.name || 'Ảnh dán')}</span><span class="os">${size(it.file.size)}</span>` +
        `${self.busy ? '' : `<button class="rm" type="button" data-orm="${i}" title="Bỏ ảnh này" aria-label="Bỏ ảnh ${esc(it.file.name)}">✕</button>`}<div class="bar"><i style="width:${it.state === 'ok' || it.state === 'none' ? 100 : Number(it.pct) || 0}%"></i></div><span class="ost">${esc(stText(it))}</span></div>`).join('');
      $('#oSubmit').textContent = self.busy ? '⏳ Đang đọc ảnh trên máy bạn…' : self.files.length ? `📷 Đọc ${self.files.length} ảnh CTĐT` : '📷 Đọc ảnh CTĐT';
    }
    function tick(i) {
      const it = self.files[i], el = document.querySelector(`#oList .oi[data-i="${i}"]`); if (!it || !el) return;
      el.querySelector('.bar i').style.width = (Number(it.pct) || 0) + '%'; el.querySelector('.ost').textContent = stText(it);
    }
    function add(list) {
      if (self.busy || !X) return;
      const errs = [];
      for (const f of Array.from(list || [])) {
        if (self.files.length >= LIM.files) { errs.push(`Tối đa ${LIM.files} ảnh mỗi lần.`); break; }
        try { X.checkFile(f); } catch (e) { errs.push(`${f && f.name ? f.name + ': ' : ''}${e.message}`); continue; }
        if (self.files.some((x) => x.file.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified)) continue;
        self.files.push({ file: f, state: '', pct: 0 });
      }
      msg($('#oMsg'), errs.join(' '), errs.length ? 'err' : '');
      render();
    }
    function busy(on) {
      self.busy = on;
      for (const i of ['#oSid', '#oFiles', '#oSubmit']) $(i).disabled = on;
      $('#oDrop').classList.toggle('off', on); render();
    }
    const drop = $('#oDrop');
    ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); if (!self.busy) drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('over')));
    drop.addEventListener('drop', (e) => { e.preventDefault(); add(e.dataTransfer && e.dataTransfer.files); });
    $('#oFiles').addEventListener('change', () => { add($('#oFiles').files); $('#oFiles').value = ''; });
    document.addEventListener('paste', (e) => {         // dán ảnh (Ctrl+V) khi đang ở bước 1
      if (G.step !== 'ctdt' || !$('#pane-reg').classList.contains('on')) return;
      const imgs = Array.from((e.clipboardData && e.clipboardData.files) || []).filter((f) => /^image\//i.test(f.type));
      if (imgs.length) { e.preventDefault(); add(imgs); }
    });
    $('#oList').addEventListener('click', (e) => { const b = e.target.closest('[data-orm]'); if (!b || self.busy) return; self.files.splice(Number(b.dataset.orm), 1); msg($('#oMsg'), ''); render(); });
    $('#ocrForm').onsubmit = async (e) => {
      e.preventDefault(); if (self.busy) return;
      const m = $('#oMsg'), sid = $('#oSid').value.trim().toUpperCase();
      if (!SID_RE.test(sid)) { $('#oSid').focus(); return msg(m, 'MSSV chưa đúng dạng (vd ITITIU24001).', 'err'); }
      if (!X) return msg(m, 'Không tải được bộ đọc ảnh – tải lại trang rồi thử lại.', 'err');
      if (!self.files.length) return msg(m, 'Chọn ít nhất 1 ảnh chụp trang Xem CTĐT.', 'err');
      msg(m, ''); busy(true);
      for (const it of self.files) { it.state = ''; it.pct = 0; }
      const known = new Set([...Object.keys((CAT && CAT.pool) || {}), ...(G.rows || []).map((r) => r.code)]);   // danh sách lớp của kỳ: sửa mã đọc nhầm
      const reader = X.createReader({ known }), lists = [], bad = [];
      try {
        for (let i = 0; i < self.files.length; i++) {
          const it = self.files[i]; it.state = 'run'; it.pct = 1; render();
          try {
            const rows = X.ocrRowsFromText(await reader.read(it.file, (p) => { it.pct = p; tick(i); }), known);      // mảng chữ các lượt đọc
            it.n = rows.length; it.state = rows.length ? 'ok' : 'none'; lists.push(rows);
          } catch (err) { it.state = 'err'; it.err = (err && err.message) || 'Không đọc được ảnh này.'; }
          if (it.state !== 'ok') bad.push(it.file.name || 'ảnh dán');
          render();
        }
      } finally { await reader.close().catch(() => {}); busy(false); }
      const rows = X.mergeRows(lists).filter((r) => CODE_RE.test(r.code));
      if (!rows.length) return msg(m, 'Không đọc được mã môn nào. Chụp rõ hơn (đủ sáng, không nghiêng, thấy rõ cột Mã môn học) rồi thử lại.', 'err');
      if (ctdtPoll) ctdtPoll.stop();
      ctdtBusy(false); G.ctdtJobId = ''; G.token = '';
      self.files = []; render();
      renderCtdt(rows.map((r) => ({ ...r, done: r.done === true })), { studentCode: sid, ...sidInfo(sid), source: 'ocr',
        warn: bad.length ? `⚠ ${bad.length} ảnh không đọc được (${bad.join(', ').slice(0, 120)}) – nếu thiếu môn, bấm “↻ Đọc lại CTĐT” và gửi lại ảnh rõ hơn.` : '' });
    };
    render();
    return self;
  })();

  // ----- Bước 2: bảng môn
  function rowMap() {     // gộp theo mã (CTĐT có thể ghi một mã ở nhiều nhóm tự chọn): đã học nếu có dòng đã học
    const m = new Map();
    for (const r of G.rows || []) { const x = m.get(r.code); if (!x) m.set(r.code, { ...r }); else { x.done = x.done || r.done; x.failed = !x.done && (x.failed || r.failed); x.sure = x.sure !== false && r.sure !== false; } }
    return m;
  }
  const yNum = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 99; };
  function ytLabel(y, t) {
    const part = (v, w) => (Number(v) > 0 ? `${w} ${Number(v)}` : typeof v === 'string' && v.trim() && !/^0+$/.test(v.trim()) ? v.trim() : '');
    return [part(y, 'Năm'), part(t, 'Học kỳ')].filter(Boolean).join(' · ') || 'Môn tự chọn / chưa xếp năm';
  }
  // "Chưa học" không dùng ô vuông ⬜: đứng cạnh ô tích thật dễ bị nhầm là ô tích thứ hai (nhất là trên điện thoại)
  const statusOf = (r) => (r.done ? '<span class="st-i">✅</span><span class="st-x"> Đã học</span>' : r.failed ? '<span class="st-i">❌</span><span class="st-x"> Rớt</span>'
    : '<span class="st-i st-todo" aria-hidden="true">–</span><span class="st-x st-todo">Chưa học</span>');
  function improveCodes() {
    const by = rowMap(), codes = [], errs = [];
    for (const raw of String(G.improve || '').split(/[\s,;]+/)) {
      const t = raw.trim().toUpperCase(); if (!t) continue;
      const r = by.get(t);
      if (!CODE_RE.test(t)) errs.push(`“${t.slice(0, 14)}” chưa đúng dạng mã môn`);
      else if (!r) errs.push(`${t} không có trong CTĐT`);
      else if (!r.done) errs.push(`${t} chưa học – tích ở bảng phía trên`);
      else if (!codes.includes(t)) codes.push(t);
    }
    return { codes, errs };
  }
  function showImproveErr(imp) {
    const over = G.sel.length + imp.codes.length > CART_MAX;
    $('#improveErr').textContent = imp.errs.length ? '⚠ ' + imp.errs.join('; ') + '. Chỉ ghi cải thiện cho môn đã học trong CTĐT.' : over ? `⚠ Tối đa ${CART_MAX} môn mỗi đơn.` : '';
    $('#improve').classList.toggle('bad', !!(imp.errs.length || over));
  }
  const toItem = (r, kind) => ({ code: r.code, name: r.name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 120), tc: Math.min(15, r.tc), kind });
  function cartItems() {
    const by = rowMap(), out = [];
    for (const c of G.sel) { const r = by.get(c); if (r && !r.done) out.push(toItem(r, 'main')); }
    for (const c of improveCodes().codes) { const r = by.get(c); if (r && r.done) out.push(toItem(r, 'improve')); }
    return out.slice(0, CART_MAX);
  }
  function updateToCart() {
    const items = cartItems(), tc = items.reduce((s, i) => s + i.tc, 0), b = $('#toCart');
    b.hidden = !items.length; b.textContent = `→ ${items.length} môn · ${tc} TC`;
  }
  function renderTable() {
    const meta = G.meta || {}, by = rowMap(), done = [...by.values()].filter((r) => r.done).length;
    const ocr = meta.source === 'ocr', unsure = [...by.values()].filter((r) => r.sure === false).length;
    $('#ctdtMeta').textContent = [meta.studentCode, Number(meta.cohort) > 0 ? 'K' + String(meta.cohort).slice(2) : '', Number(meta.studyYear) > 0 ? 'năm ' + Number(meta.studyYear) : '',
      meta.sem ? 'kỳ ' + meta.sem : '', `đã học ${done}/${by.size} môn`, ocr ? '📷 từ ảnh' : ''].filter(Boolean).join(' · ');
    $('#ocrLegend').hidden = !unsure;
    $('#ocrLegend').textContent = unsure ? `⚠ ${unsure} môn đọc từ ảnh chưa chắc – kiểm tra với Edusoft, bấm vào ô Trạng thái để đổi Đã học ↔ Chưa học.` : '';
    $('#improveOcr').hidden = !ocr;
    document.querySelectorAll('#tblFilter button').forEach((b) => b.classList.toggle('on', b.dataset.f === G.filter));
    const imp = improveCodes(), full = G.sel.length + imp.codes.length >= CART_MAX;
    const sorted = (G.rows || []).map((r, i) => ({ r, i })).sort((a, b) => yNum(a.r.year) - yNum(b.r.year) || yNum(a.r.term) - yNum(b.r.term) || a.i - b.i);
    let h = '', last = null, shown = 0;
    for (const { r } of sorted) {
      const st = by.get(r.code);
      if (G.filter === 'todo' && st.done && st.sure !== false) continue;          // môn ⚠ luôn hiện để khách kiểm
      const g = ytLabel(r.year, r.term);
      if (g !== last) { h += `<tr class="grp"><th colspan="5">${esc(g)}</th></tr>`; last = g; }
      const on = G.sel.includes(r.code);
      const s = st.sure === false ? `<button class="tgl" type="button" data-tg="${esc(r.code)}" title="Đọc từ ảnh chưa chắc – bấm để đổi Đã học ↔ Chưa học" aria-label="${esc(r.code)}: ${st.done ? 'Đã học' : 'Chưa học'} (đọc chưa chắc) – bấm để đổi"><span class="st-w">⚠</span>${statusOf(st)}</button>` : statusOf(st);
      h += `<tr class="${st.done ? 'is-done' : st.failed ? 'is-failed' : 'is-todo'}${on ? ' is-on' : ''}${st.sure === false ? ' is-unsure' : ''}"><td class="c">${esc(r.code)}</td><td class="n">${esc(r.name)}</td><td class="t">${r.tc}</td><td class="s">${s}</td>` +
        `<td class="x">${st.done ? '' : `<input type="checkbox" data-c="${esc(r.code)}" aria-label="Thêm ${esc(r.code)} vào giỏ"${on ? ' checked' : ''}${full && !on ? ' disabled' : ''}>`}</td></tr>`;
      shown++;
    }
    if (!shown) h = `<tr><td colspan="5" class="empty">${G.filter === 'todo' ? '🎉 Bạn đã học hết các môn trong CTĐT. Chọn “Tất cả” để xem lại.' : 'CTĐT trống.'}</td></tr>`;
    $('#ctdtTable tbody').innerHTML = h;
    if ($('#improve').value !== G.improve) $('#improve').value = G.improve;
    showImproveErr(imp); updateToCart();
  }
  function syncTable() {          // đổi lựa chọn mà không vẽ lại cả bảng (giữ vị trí cuộn, tiêu điểm)
    const full = G.sel.length + improveCodes().codes.length >= CART_MAX;
    document.querySelectorAll('#ctdtTable input[data-c]').forEach((i) => { const on = G.sel.includes(i.dataset.c); i.checked = on; i.disabled = full && !on; i.closest('tr').classList.toggle('is-on', on); });
    updateToCart();
  }
  function toggleSel(code, on) {
    G.sel = on ? [...new Set([...G.sel, code])] : G.sel.filter((c) => c !== code);
    if (G.sel.length + improveCodes().codes.length > CART_MAX) G.sel = G.sel.filter((c) => c !== code);
    persist(); syncTable(); showImproveErr(improveCodes());
  }
  $('#ctdtTable').addEventListener('change', (e) => { const i = e.target.closest('input[data-c]'); if (i) toggleSel(i.dataset.c, i.checked); });
  $('#ctdtTable').addEventListener('click', (e) => {      // bấm cả dòng cũng tích (dễ bấm trên điện thoại)
    const tg = e.target.closest('button[data-tg]');
    if (tg) return toggleDone(tg.dataset.tg);
    if (e.target.closest('input')) return;
    const i = e.target.closest('tr') && e.target.closest('tr').querySelector('input[data-c]');
    if (i && !i.disabled) { i.checked = !i.checked; toggleSel(i.dataset.c, i.checked); }
  });
  // Môn đọc từ ảnh chưa chắc (⚠): khách tự đổi Đã học ↔ Chưa học (môn chuyển sang Đã học thì bỏ khỏi giỏ)
  function toggleDone(code) {
    const now = !(rowMap().get(code) || {}).done;
    for (const r of G.rows || []) if (r.code === code && r.sure === false) { r.done = now; r.failed = false; }
    if (now) G.sel = G.sel.filter((c) => c !== code);
    persist(); renderTable();
    const b = document.querySelector(`#ctdtTable button[data-tg="${code}"]`); if (b) b.focus();
  }
  $('#tblFilter').onclick = (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; G.filter = b.dataset.f; persist(); renderTable(); };
  $('#improve').addEventListener('input', () => { G.improve = $('#improve').value; persist(); showImproveErr(improveCodes()); syncTable(); });
  $('#toCart').onclick = () => {
    const imp = improveCodes();
    if (imp.errs.length || G.sel.length + imp.codes.length > CART_MAX) { showImproveErr(imp); $('#improve').focus(); return; }
    if (cartItems().length) go('cart', true);
  };
  $('#reCtdt').onclick = () => {
    const ocr = G.meta && G.meta.source === 'ocr';
    if (!confirm(ocr ? 'Gửi lại ảnh CTĐT? Các môn đã tích được giữ lại.' : 'Đọc lại CTĐT? Bạn sẽ nhập lại mật khẩu (mỗi MSSV đọc tối đa 3 lần/ngày). Các môn đã tích được giữ lại.')) return;
    G.rows = null; G.ctdtJobId = ''; G.token = ''; persist(); go('ctdt', true);
  };

  // ----- Bước 3: giỏ hàng + ngày đăng ký (báo giá từ máy chủ, chờ 300 ms sau thao tác cuối)
  let Q = null, qSeq = 0, qTimer = null;
  function renderCartItems() {
    const items = cartItems();
    $('#cartList').innerHTML = items.map((i) => `<div class="ci"><b>${esc(i.code)}</b><span class="nm" title="${esc(i.name)}">${esc(i.name)}</span>${i.kind === 'improve' ? '<span class="tag">Cải thiện</span>' : ''}<span class="tc">${i.tc} TC</span>` +
      `<button class="rm" type="button" data-rm="${esc(i.code)}" data-k="${i.kind}" title="Bỏ khỏi giỏ" aria-label="Bỏ ${esc(i.code)} khỏi giỏ">✕</button></div>`).join('');
    $('#cartTc').textContent = items.reduce((s, i) => s + i.tc, 0) + ' TC';
    $('#regDate').min = vnDate(0); $('#regDate').max = vnDate(60);
    if ($('#regDate').value !== G.date) $('#regDate').value = G.date;
  }
  $('#cartList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    if (b.dataset.k === 'improve') G.improve = improveCodes().codes.filter((x) => x !== b.dataset.rm).join(', ');
    else G.sel = G.sel.filter((x) => x !== b.dataset.rm);
    persist();
    if (!cartItems().length) return go('table');
    renderCartItems(); requote();
  });
  function requote(delay = 300) {
    clearTimeout(qTimer); Q = null; qSeq++;
    $('#cartAmount').textContent = '…'; setPayable();
    qTimer = setTimeout(doQuote, delay);
  }
  async function doQuote() {
    const seq = ++qSeq, items = cartItems();
    if (!items.length) return;
    const body = { items }; if (G.date) body.regDate = G.date;
    if (G.ctdtJobId && G.token) { body.ctdtJobId = G.ctdtJobId; body.token = G.token; }     // máy chủ tự xác nhận môn cải thiện "đã học"
    try {
      const q = await api('/api/cart/quote', body);
      if (seq !== qSeq) return;
      Q = q; msg($('#cartMsg'), ''); renderQuote();
    } catch (err) {
      if (seq !== qSeq) return;
      Q = null; $('#cartAmount').textContent = '–'; msg($('#cartMsg'), err.message, 'err'); confirmText(''); setPayable();
      if ((err.status === 503 || err.status === 429) && G.step === 'cart') { clearTimeout(qTimer); qTimer = setTimeout(doQuote, 4000); }   // máy bận → tự thử lại
    }
  }
  function renderQuote() {
    const q = Q, picks = Object.values(q.picks || {});
    $('#cartAmount').textContent = money(q.amount);
    $('#cartTc').textContent = (Number(q.totalTc) || 0) + ' TC';
    const down = downgraded(q);
    $('#cartAuto').innerHTML = (q.auto || []).map((c) => `<div class="auto-l">🕗 <b>${esc(c)}</b>: chưa có danh sách lớp – chủ dự án sẽ bổ sung trước ngày đăng ký; nếu tới giờ vẫn không có lớp, môn này được hoàn tiền</div>`).join('') +
      down.map((c) => `<div class="auto-l">⚠ <b>${esc(c)}</b>: ${G.meta && G.meta.source === 'ocr' ? 'CTĐT gửi bằng ảnh nên máy chưa xác nhận được là môn đã học' : 'máy chưa xác nhận được là môn đã học (cần lần Đọc CTĐT còn hiệu lực)'} nên tính giá môn thường</div>`).join('');
    $('#cartClash').hidden = !q.clash;
    const main = picks.map((x, i) => ({ x, i, ss: (Array.isArray(x.sessions) ? x.sessions : []).map(([d, st, l]) => [d, Number(st), Number(l) || 3]) }));
    const blocks = [];
    for (const { x, i, ss } of main) for (const [d, st, l] of ss) {
      const clash = main.some((o) => o.x !== x && o.ss.some(([d2, s2, l2]) => d2 === d && st < s2 + l2 && s2 < st + l));
      blocks.push({ day: d, start: st, len: l, label: String(x.code || '').replace(/IU$/, '') + '·' + x.group + (x.tth ? '-' + x.tth : ''), color: COLORS[i % COLORS.length], clash,
        title: `${x.code} nhóm ${x.group}${x.tth ? '-' + x.tth : ''}${x.room ? ' · ' + x.room : ''}${x.lecturer ? ' · ' + x.lecturer : ''}` });
    }
    timetable($('#cartGrid'), blocks, 16);
    $('#cartPicks').innerHTML = main.map(({ x, i, ss }) => `<span><i style="background:${COLORS[i % COLORS.length]}"></i><b>${esc(x.code)}</b> nhóm ${esc(x.group)}${x.tth ? '-' + esc(x.tth) : ''} · ${esc(iuFmtSessions(ss))}${x.room ? ' · ' + esc(x.room) : ''}${x.lecturer ? ' · ' + esc(x.lecturer) : ''}</span>`).join('');
    const rd = q.regDate, cap = Number(q.capLeft);
    $('#regCap').textContent = ''; $('#regCap').classList.remove('full'); $('#regDateErr').textContent = '';
    if (!G.date) confirmText('');
    else if (rd && rd.ok) {
      confirmText(rd.label);
      if (cap <= 0) { $('#regCap').textContent = 'Ngày này đã hết suất – vui lòng chọn ngày khác.'; $('#regCap').classList.add('full'); }
      else if (cap <= 5) $('#regCap').textContent = `Ngày này còn ${cap} suất`;
    } else { $('#regDateErr').textContent = (rd && rd.error) || 'Ngày đăng ký không hợp lệ.'; confirmText(''); }
    setPayable();
  }
  // Môn khách ghi cải thiện nhưng máy chủ tính như môn chính (không xác nhận được qua lần Đọc CTĐT)
  function downgraded(q) { const imp = improveCodes().codes; return (q && Array.isArray(q.items) ? q.items : []).filter((i) => i.kind === 'main' && imp.includes(i.code)).map((i) => i.code); }
  function confirmText(label) {
    const c = $('#confirmDate');
    if (!label) { c.checked = false; c.disabled = true; $('#confirmTx').textContent = G.date ? 'Chọn ngày khác để xác nhận.' : 'Chọn ngày đăng ký để xác nhận.'; return; }
    c.disabled = false; $('#confirmTx').textContent = 'Tôi xác nhận ngày đăng ký chính thức của tôi là ' + label;
  }
  function onDate() {
    const v = $('#regDate').value;
    if (v === G.date) return;
    G.date = v; persist();
    const c = $('#confirmDate'); c.checked = false; c.disabled = true;           // đổi ngày → tự bỏ tích
    $('#confirmTx').textContent = v ? 'Đang kiểm tra ngày…' : 'Chọn ngày đăng ký để xác nhận.';
    $('#regDateErr').textContent = ''; $('#regCap').textContent = '';
    requote();
  }
  $('#regDate').addEventListener('input', onDate); $('#regDate').addEventListener('change', onDate);
  function setPayable() {
    const okDate = !!(Q && Q.regDate && Q.regDate.ok && !(Number(Q.capLeft) <= 0));
    $('#toPay').disabled = !(okDate && $('#confirmDate').checked && Q.items && Q.items.length);
  }
  $('#confirmDate').addEventListener('change', setPayable);
  $('#backTable').onclick = () => go('table', true);
  $('#toPay').onclick = () => { setPayable(); if (!$('#toPay').disabled) go('pay', true); };

  // ----- Bước 4: thanh toán
  const payPwOk = pwPair('#pPass', '#pPass2', '#pPwNote');
  let payPoll = null, paySig = '';
  // CTĐT từ ảnh: MSSV khách tự gõ (chưa ai xác minh) → hỏi lại ở bước thanh toán, điền sẵn để khách kiểm
  const isOcr = () => !!(G.meta && G.meta.source === 'ocr');
  const sidOf = () => String((!isOcr() && G.meta && G.meta.studentCode) || $('#pSid').value || (G.meta && G.meta.studentCode) || '').trim().toUpperCase();
  function summary({ id, sid, label, items, amount }) {
    items = Array.isArray(items) ? items : [];
    $('#paySum').innerHTML = `${id ? `<span class="k">Mã đơn</span><b>${esc(id)}</b>` : ''}<span class="k">MSSV</span><span>${esc(sid || '–')}</span>
      <span class="k">Ngày đăng ký</span><span><b>${esc(label || '–')}</b></span>
      <span class="k">Môn</span><span>${items.map((i) => `<b>${esc(i.code)}</b> ${esc(i.name || '')}${i.kind === 'improve' ? ' <span class="tag">Cải thiện</span>' : ''}`).join('<br>')}</span>
      <span class="k">Tổng</span><span>${items.length} môn · ${items.reduce((s, i) => s + (Number(i.tc) || 0), 0)} TC</span>
      <span class="k">Số tiền</span><b class="amt">${money(amount)}</b>`;
  }
  function renderPay() {
    if (G.orderId) {
      const o = store.get('iu_orders', []).find((x) => x.id === G.orderId);
      if (o) return startPay(o.id, o.token);
      G.orderId = ''; persist();
    }
    if (!(Q && Q.regDate && Q.regDate.ok && $('#confirmDate').checked)) return go('cart');
    if (INFO && INFO.cartClosed) {        // chủ dự án chưa đặt giá / chưa có tài khoản nhận tiền → không cho thanh toán
      $('#payForm').hidden = true; $('#payBox').hidden = false; paySig = '';
      $('#payBox').innerHTML = '<div class="form-h">⏸ Chưa mở nhận đơn đăng ký</div><p class="hint" id="cartClosedTx">Chưa mở nhận đơn đăng ký – vui lòng quay lại sau. Giỏ hàng của bạn vẫn được giữ trên trình duyệt này.</p><button class="btn ghost wide" id="closedBack" type="button">← Quay lại giỏ</button>';
      return;
    }
    $('#payForm').hidden = false; $('#payBox').hidden = true; msg($('#pMsg'), '');
    const held = !!G.ctdtJobId;
    $('#pHeld').hidden = !held; $('#pPwBox').hidden = held;
    $('#pSidBox').hidden = !!(G.meta && G.meta.studentCode) && !isOcr();
    if (isOcr() && !$('#pSid').value) $('#pSid').value = G.meta.studentCode || '';
    $('#paySubmit').textContent = Q.amount > 0 ? `💳 Thanh toán ${money(Q.amount)}` : 'Đặt đơn (miễn phí)';
    summary({ sid: sidOf(), label: Q.regDate.label, items: Q.items, amount: Q.amount });
  }
  $('#backCart').onclick = () => go('cart', true);
  $('#pSid').addEventListener('input', () => { if (Q && Q.regDate && Q.regDate.ok && G.step === 'pay' && !G.orderId) summary({ sid: sidOf(), label: Q.regDate.label, items: Q.items, amount: Q.amount }); });
  $('#payForm').onsubmit = async (e) => {
    e.preventDefault();
    const m = $('#pMsg'), sid = sidOf(), needPw = !G.ctdtJobId;
    if (!SID_RE.test(sid)) return msg(m, 'MSSV chưa đúng dạng (vd ITITIU24001).', 'err');
    if (needPw && !$('#pPass').value) return msg(m, 'Nhập mật khẩu Edusoft để máy đăng ký hộ.', 'err');
    if (needPw && !payPwOk()) return msg(m, 'Hai lần nhập mật khẩu chưa khớp.', 'err');
    if (!$('#pConsent').checked) return msg(m, 'Bạn cần đọc và tích ô đồng ý.', 'err');
    if (INFO && INFO.turnstile && !tsToken('pTs')) return msg(m, 'Bấm xác minh “Tôi là người thật” phía trên nút.', 'err');
    if (!(Q && Q.regDate && Q.regDate.ok)) return go('cart', true);
    const btn = $('#paySubmit'); btn.disabled = true; msg(m, needPw ? '🔐 Đang mã hoá và gửi…' : 'Đang tạo đơn…');
    const body = { studentCode: sid, items: cartItems(), regDate: G.date, confirmDate: true, contact: $('#pContact').value.trim(), consent: true, turnstile: tsToken('pTs'), website: $('#pWeb').value, elapsed: Date.now() - T0 };
    try {
      if (needPw) { try { body.sealed = await seal(sid, $('#pPass').value); } finally { clearPw('#pPass', '#pPass2'); } }
      else { body.ctdtJobId = G.ctdtJobId; body.token = G.token; }
      const r = await api('/api/checkout', body);
      saved(r, 'register');
      G.orderId = r.id; G.ctdtJobId = ''; G.token = ''; persist();          // phiên đọc CTĐT chỉ dùng một lần
      msg(m, ''); startPay(r.id, r.token, r.order);
    } catch (err) {
      // Phiên đọc CTĐT hết hạn / app vừa khởi động lại → hỏi lại mật khẩu ngay tại đây
      if (!needPw && err.status === 400 && /Đọc CTĐT|mật khẩu Edusoft/i.test(err.message)) { G.ctdtJobId = ''; G.token = ''; persist(); $('#pHeld').hidden = true; $('#pPwBox').hidden = false; refreshPayQuote(); }
      msg(m, err.message, 'err');
    } finally { delete body.sealed; btn.disabled = false; tsReset('pTs'); }
  };
  // Mất phiên Đọc CTĐT ở bước thanh toán → hỏi lại máy chủ giá (môn cải thiện không xác nhận được tính giá môn chính) để số tiền hiện đúng số sẽ thu
  async function refreshPayQuote() {
    try {
      const q = await api('/api/cart/quote', { items: cartItems(), regDate: G.date });
      if (!(q.regDate && q.regDate.ok) || G.step !== 'pay' || G.orderId) return;
      Q = q; renderQuote();
      $('#paySubmit').textContent = `💳 Thanh toán ${money(q.amount)}`;
      summary({ sid: sidOf(), label: q.regDate.label, items: q.items, amount: q.amount });
    } catch {}
  }
  function startPay(id, token, first) {
    $('#payForm').hidden = true; $('#payBox').hidden = false; paySig = '';
    if (first) renderPayBox(first, token); else $('#payBox').innerHTML = '<div class="muted sm">Đang tải đơn…</div>';
    if (payPoll) payPoll.stop();
    payPoll = poller(async () => {
      try { const { order } = await api('/api/lookup', { id, token }); return renderPayBox(order, token); }
      catch (err) {
        if (err.status !== 404) return true;
        $('#payBox').innerHTML = `<div class="msg err">${esc(err.message)}</div><button class="btn ghost wide" id="newOrder" type="button">Đặt đơn khác</button>`; return false;
      }
    }, 3000);
  }
  function renderPayBox(o, token) {
    summary({ id: o.id, sid: o.studentCode, label: o.regLabel, items: o.cart, amount: o.price });
    const box = $('#payBox'), set = (sig, html) => { if (paySig !== sig) { paySig = sig; box.innerHTML = html; } };
    if (['paid', 'free'].includes(o.payStatus) && o.needPassword) {        // tiền về sau hạn → đơn mở lại, cần nhập lại mật khẩu
      set('repw', `<div class="form-h">✅ Đã nhận tiền – đơn ${esc(o.id)}</div><div class="warnbox"><b>Cần nhập lại mật khẩu Edusoft</b><div>${esc(o.errorReason || 'Vào mục Tra cứu để nhập lại mật khẩu.')}</div></div>
        <button class="btn pri wide" type="button" data-look="${esc(o.id)}">Nhập lại mật khẩu ở mục Tra cứu</button>`);
      return false;
    }
    if (['paid', 'free'].includes(o.payStatus) && o.status !== 'cancelled') {
      set('paid', `<div class="paid-card"><div class="form-h">✅ ${o.payStatus === 'free' ? 'Đã đặt đơn' : 'Đã thanh toán'} – đơn ${esc(o.id)}</div>
        <p>Máy sẽ đăng ký lúc <b>${esc(o.regLabel)}</b>. Ai đặt trước chạy trước; theo dõi tiến độ ở mục Tra cứu.</p>
        <div class="hint">Mật khẩu được giữ mã hoá tới khi đăng ký xong và tự xoá chậm nhất 3 ngày sau ngày đăng ký. Hãy đổi mật khẩu Edusoft sau khi xong.</div>
        <button class="btn pri wide" type="button" data-look="${esc(o.id)}">Xem đơn</button><button class="btn ghost wide" id="newOrder" type="button">Đặt đơn khác</button></div>`);
      if (G.popped !== o.id) { G.popped = o.id; persist(); openPopup(o, token); }
      return false;
    }
    if (o.status === 'cancelled') {
      set('cancelled', `<div class="form-h">⏰ Đơn đã hết hạn thanh toán</div><p class="hint">Đơn ${esc(o.id)} đã hết hạn thanh toán (hoặc đã bị huỷ); mật khẩu giữ cho đơn này được xoá tự động. Bấm “Đặt lại” để đặt lại với giỏ cũ.</p>
        ${o.paidAmount > 0 ? `<div class="warnbox">Bạn đã chuyển ${money(o.paidAmount)} cho đơn này – vui lòng liên hệ để được hoàn tiền.</div>` : '<div class="hint">Nếu bạn đã chuyển khoản mà tiền về sau hạn, máy tự mở lại đơn này (nếu ngày đó còn suất) – xem ở mục Tra cứu trước khi đặt lại.</div>'}
        <button class="btn pri wide" id="reorder" type="button">Đặt lại</button><button class="btn ghost wide" type="button" data-look="${esc(o.id)}">Xem đơn ở mục Tra cứu</button>`);
      return false;
    }
    if (o.status === 'awaiting_payment' && o.payment) { set(['pay', o.payment.qr, o.payment.received, o.payment.amount].join('|'), payHtml(o, true)); return true; }
    set('st:' + o.status, `<div class="form-h">Đơn ${esc(o.id)}: ${esc(o.statusVi)}</div><button class="btn ghost wide" type="button" data-look="${esc(o.id)}">Xem đơn</button>`);
    return false;
  }
  function resetGio() {
    if (payPoll) payPoll.stop();
    if (ctdtPoll) ctdtPoll.stop();
    Object.assign(G, { step: 'ctdt', rows: null, meta: null, sel: [], improve: '', date: '', ctdtJobId: '', token: '', orderId: '', popped: '', pre: false });
    Q = null; try { sessionStorage.removeItem(GIO_KEY); } catch {}
    $('#regDate').value = ''; $('#improve').value = ''; $('#confirmDate').checked = false; note(''); ctdtBusy(false); msg($('#cMsg'), '');
    $('#pSid').value = ''; OCRF.files = []; OCRF.render(); msg($('#oMsg'), '');
    go('ctdt', true);
  }
  $('#payBox').addEventListener('click', (e) => {
    if (e.target.closest('#reorder')) { if (payPoll) payPoll.stop(); G.orderId = ''; persist(); go('cart', true); }
    else if (e.target.closest('#closedBack')) go('cart', true);
    else if (e.target.closest('#newOrder')) resetGio();
  });

  // ----- Popup thanh toán thành công (kiểu MoMo)
  function openPopup(o, token) {
    const free = o.payStatus === 'free';
    $('#ppTitle').textContent = free ? 'Đặt đơn thành công' : 'Thanh toán thành công';
    $('#ppAmt').textContent = free ? 'Miễn phí' : money(o.paidAmount || o.price);
    $('#ppId').textContent = o.id; $('#ppTok').textContent = token;
    $('#ppTime').textContent = new Date().toLocaleString('vi-VN');
    $('#ppReg').textContent = o.regLabel || '';
    $('#ppSave').textContent = '📋 Lưu mã tra cứu';
    $('#paidPopup').hidden = false;
    setTimeout(() => $('#ppView').focus(), 60);
  }
  const closePop = () => { $('#paidPopup').hidden = true; };
  $('#ppClose').onclick = closePop;
  $('#paidPopup').addEventListener('click', (e) => { if (e.target.id === 'paidPopup') closePop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#paidPopup').hidden) closePop(); });
  $('#ppView').onclick = () => { const id = $('#ppId').textContent, tok = $('#ppTok').textContent; closePop(); tab('look', true); show(id, tok); };
  $('#ppSave').onclick = async () => {
    const text = `IU Helper – mã đơn: ${$('#ppId').textContent}\nMã tra cứu: ${$('#ppTok').textContent}\nTra cứu tại: ${location.origin}/#look`;
    try { await navigator.clipboard.writeText(text); $('#ppSave').textContent = '✓ Đã chép mã'; }
    catch { const r = document.createRange(); r.selectNodeContents($('#ppCodes')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); $('#ppSave').textContent = 'Đã chọn sẵn – bấm Ctrl+C'; }
  };
  function restoreGio() {        // sau F5: khôi phục từ sessionStorage (luôn phải tích xác nhận ngày lại)
    $('#confirmDate').checked = false; $('#regDate').value = G.date; $('#improve').value = G.improve;
    if (G.meta && typeof G.meta.studentCode === 'string' && !$('#cSid').value) $('#cSid').value = G.meta.studentCode;
    if (G.meta && typeof G.meta.studentCode === 'string' && !$('#oSid').value) $('#oSid').value = G.meta.studentCode;
    if (!G.rows && G.ctdtJobId) { go('ctdt'); return waitCtdt(); }
    if (G.step === 'pay' && !G.orderId) G.step = 'cart';
    go(G.rows ? (G.step === 'ctdt' ? 'table' : G.step) : 'ctdt');
  }
  function doneCard(r) {
    return `<div class="done-card"><b>✅ Đã nhận đơn ${esc(r.id)}</b><div class="hint">Lưu lại hai mã này để tra cứu (trình duyệt này cũng đã nhớ):</div>
      <div class="kv"><span class="k">Mã đơn</span><code>${esc(r.id)}</code><span class="k">Mã tra cứu</span><code>${esc(r.token)}</code></div>
      ${r.order && r.order.payment ? `<div class="hint">💳 Đơn sẽ chạy ngay khi nhận được chuyển khoản <b>${money(r.order.payment.amount)}</b>.</div><button class="btn pri wide" type="button" data-pay="${esc(r.id)}">Xem mã QR thanh toán</button>` : ''}
      <button class="btn ghost wide" type="button" data-look="${esc(r.id)}">Xem tiến độ đơn</button></div>`;
  }
  document.addEventListener('click', (e) => { const p = e.target.closest('[data-pay]'); if (p) { const o = store.get('iu_orders', []).find((x) => x.id === p.dataset.pay); if (o) api('/api/lookup', { id: o.id, token: o.token }).then((j) => j.order.payment && showPay(j.order)).catch(() => {}); return; } const b = e.target.closest('[data-look]'); if (b) { tab('look', true); const o = store.get('iu_orders', []).find((x) => x.id === b.dataset.look); if (o) show(o.id, o.token); } });
  function saved(r, kind) { const list = store.get('iu_orders', []).filter((x) => x.id !== r.id); list.unshift({ id: r.id, token: r.token, kind, at: Date.now(), sid: r.order && r.order.studentCode }); store.set('iu_orders', list.slice(0, 20)); }

  // ---------- KHẢO SÁT HỘ
  const freshYY = () => { const d = new Date(); return String((d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1) % 100).padStart(2, '0'); };
  $('#sSid').oninput = () => { const yy = ($('#sSid').value.toUpperCase().match(/^[A-Z]{4,8}(\d{2})\d{2,4}$/) || [])[1]; const f = yy === freshYY(); $('#skFirstHint').textContent = f ? `(MSSV khoá K${yy} – năm nhất)` : ''; if (f) $('#skFirst').checked = true; };
  $('#skCourse').onchange = () => { $('#sCourseBox').hidden = !$('#skCourse').checked; };
  $('#svyForm').onsubmit = async (e) => {
    e.preventDefault();
    const m = $('#sMsg'), kinds = [['skCourse', 'course'], ['skService', 'service'], ['skFirst', 'firstyear']].filter(([id]) => $('#' + id).checked).map(([, k]) => k);
    if (!/^[A-Za-z]{4,8}\d{4,6}$/.test($('#sSid').value.trim())) return msg(m, 'MSSV chưa đúng dạng (vd ITITIU24001).', 'err');
    if (!kinds.length) return msg(m, 'Chọn ít nhất một loại phiếu.', 'err');
    if (!INFO.payQr && !$('#sInvite').value.trim()) return msg(m, 'Nhập mã đơn (nhận sau khi thanh toán).', 'err');
    if (!$('#sConsent').checked) return msg(m, 'Bạn cần tick xác nhận.', 'err');
    if (INFO.turnstile && !tsToken('sTs')) return msg(m, 'Bấm xác minh “Tôi là người thật” phía trên nút gửi.', 'err');
    const btn = $('#sSubmit'); btn.disabled = true; msg(m, 'Đang gửi…');
    try {
      const r = await api('/api/orders', { kind: 'survey', invite: $('#sInvite').value.trim(), studentCode: $('#sSid').value.trim(), surveyKinds: kinds, surveyYear: $('#sYear').value.trim(), surveySem: $('#sSem').value,
        consent: true, website: $('#sWeb').value, elapsed: Date.now() - T0, turnstile: tsToken('sTs') });
      saved(r, 'survey'); msg(m, ''); $('#svyForm').insertAdjacentHTML('beforeend', doneCard(r));
      if (r.order.payment) showPay(r.order);
    } catch (err) { msg(m, err.message, 'err'); } finally { btn.disabled = false; tsReset('sTs'); }
  };

  // ---------- THANH TOÁN (VietQR)
  function qrSvg(text) { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch { return ''; } }
  // Đếm ngược tới hạn thanh toán (mọi ô .cd trên trang, cập nhật mỗi giây)
  function cdText(exp, part) {
    const left = Number(exp) - Date.now();
    if (!(left > 0)) return part ? 'đã quá hạn – phần còn thiếu vẫn được nhận' : 'đã hết hạn – nếu bạn đã chuyển khoản, vui lòng đợi vài phút';
    const t = Math.floor(left / 1000), h = Math.floor(t / 3600), mm = String(Math.floor(t / 60) % 60).padStart(2, '0'), ss = String(t % 60).padStart(2, '0');
    return 'còn ' + (h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`);
  }
  setInterval(() => document.querySelectorAll('.cd[data-exp]').forEach((el) => { el.textContent = cdText(el.dataset.exp, el.dataset.part === '1'); }), 1000);
  function payHtml(o, check) {      // check: có nút "Tôi đã chuyển tiền" (hỏi máy chủ ngay, không chờ lượt tự làm mới)
    const p = o.payment, part = Number(p.received) > 0;
    return `<div class="form-h">💳 Thanh toán đơn ${esc(o.id)}</div>
      ${part ? `<div class="part">Đã nhận <b>${money(p.received)}</b>, còn thiếu <b>${money(p.amount)}</b> – quét mã mới bên dưới để chuyển nốt.</div>` : ''}
      <div class="pay">${p.qr ? `<div class="qr" data-amount="${Number(p.amount) || 0}">${qrSvg(p.qr)}</div>` : ''}
        <div><div class="amount">${money(p.amount)}</div>
          <div class="codebox">
            <span class="k">Ngân hàng</span><b>${esc(p.bank || p.bankLabel || '')}</b><span></span>
            <span class="k">Số tài khoản</span><b>${esc(p.account)}</b><button class="copy" type="button" data-copy="${esc(p.account)}">Chép</button>
            <span class="k">Chủ tài khoản</span><b>${esc(p.holder || '')}</b><span></span>
            <span class="k">Nội dung CK</span><code>${esc(p.memo)}</code><button class="copy" type="button" data-copy="${esc(p.memo)}">Chép</button>
          </div>
          <div class="hint">Quét mã bằng app ngân hàng (đã điền sẵn số tiền và nội dung). Trang tự cập nhật khi tiền được xác nhận – nếu đã chuyển khoản, vui lòng đợi vài phút.</div>
          <div class="cdl">⏱ Hạn thanh toán: <b class="cd" data-exp="${Number(p.expiresAt) || 0}" data-part="${part ? 1 : 0}">${cdText(p.expiresAt, part)}</b></div>
          ${check ? '<button class="btn ghost wide" type="button" data-paycheck>✅ Tôi đã chuyển tiền – kiểm tra ngay</button>' : ''}</div></div>`;
  }
  // "Tôi đã chuyển tiền": hỏi lại máy chủ ngay (bước thanh toán hoặc trang tra cứu)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-paycheck]'); if (!b) return;
    b.disabled = true; b.textContent = 'Đang kiểm tra…';
    if (b.closest('#payBox') && G.orderId) { const o = store.get('iu_orders', []).find((x) => x.id === G.orderId); if (o) startPay(o.id, o.token); }
    else if (b.closest('#lookOut') && LOOK) show(LOOK.id, LOOK.token);
  });
  function showPay(o) { $('#payBody').innerHTML = payHtml(o); $('#payModal').hidden = false; }
  $('#payClose').onclick = () => { $('#payModal').hidden = true; };
  $('#payModal').onclick = (e) => { if (e.target.id === 'payModal') $('#payModal').hidden = true; };
  document.addEventListener('click', async (e) => { const c = e.target.closest('[data-copy]'); if (!c) return; try { await navigator.clipboard.writeText(c.dataset.copy); c.textContent = 'Đã chép ✓'; setTimeout(() => (c.textContent = 'Chép'), 1500); } catch { prompt('Chép:', c.dataset.copy); } });

  // ---------- TRA CỨU
  function renderMine() {
    const list = store.get('iu_orders', []);
    $('#mine').innerHTML = list.length ? list.map((o) => `<div class="mine-row"><span>${o.kind === 'survey' ? '⭐' : '📝'} <b>${esc(o.id)}</b> <span class="muted sm">${esc(o.sid || '')}</span></span><button class="btn ghost sm" data-look="${esc(o.id)}" type="button">Xem</button></div>`).join('') : '<span class="muted sm">Chưa có.</span>';
  }
  $('#lookForm').onsubmit = (e) => { e.preventDefault(); show($('#lId').value.trim().toUpperCase(), $('#lTok').value.trim()); };
  let lookTimer = null, evUrl = null, pending = null, lookHold = false, LOOK = null;     // lookHold: khách đang nhập ngày mới → không tự làm mới
  const dateForm = () => `<form class="datef" id="dateForm" novalidate><label>Ngày đăng ký chính thức mới<input type="date" id="lDate" min="${vnDate(0)}" max="${vnDate(60)}" required></label>
    <div class="hint">Xem ngày của khoá bạn trong thông báo đăng ký học phần trên Edusoft. Máy chạy lúc 08:00 sáng ngày đó.</div>
    <div class="field-err" id="lDateErr" role="alert"></div>
    <label class="chk confirm" id="lConfirmBox"><input type="checkbox" id="lConfirm" disabled><span id="lConfirmTx">Chọn ngày để xác nhận.</span></label>
    <button class="btn pri wide" id="lDateBtn" type="submit" disabled>Lưu ngày mới</button></form>`;
  function bindDateForm(id, token) {
    let seq = 0, label = '', last = '';
    const upd = () => { $('#lDateBtn').disabled = !(label && $('#lConfirm').checked); };
    const check = async () => {
      const v = $('#lDate').value, my = ++seq; label = '';
      $('#lConfirm').checked = false; $('#lConfirm').disabled = true; $('#lDateErr').textContent = ''; upd();
      $('#lConfirmTx').textContent = v ? 'Đang kiểm tra ngày…' : 'Chọn ngày để xác nhận.';
      if (!v) return;
      try {
        const q = await api('/api/cart/quote', { items: [], regDate: v });       // chỉ để máy chủ kiểm ngày và trả nhãn
        if (my !== seq) return;
        if (q.regDate && q.regDate.ok && !(Number(q.capLeft) <= 0)) { label = q.regDate.label; $('#lConfirm').disabled = false; $('#lConfirmTx').textContent = 'Tôi xác nhận ngày đăng ký chính thức của tôi là ' + label; }
        else { $('#lDateErr').textContent = q.regDate && q.regDate.ok ? 'Ngày này đã hết suất – vui lòng chọn ngày khác.' : (q.regDate && q.regDate.error) || 'Ngày không hợp lệ.'; $('#lConfirmTx').textContent = 'Chọn ngày khác để xác nhận.'; }
      } catch (err) { if (my === seq) $('#lDateErr').textContent = err.message; }
      upd();
    };
    const onDate = () => { if ($('#lDate').value === last) return; last = $('#lDate').value; lookHold = true; check(); };
    $('#lDate').addEventListener('input', onDate); $('#lDate').addEventListener('change', onDate);
    $('#lConfirm').onchange = upd;
    $('#dateForm').onsubmit = async (e) => {
      e.preventDefault(); if ($('#lDateBtn').disabled) return;
      $('#lDateBtn').disabled = true;
      try { await api('/api/lookup/date', { id, token, regDate: $('#lDate').value, confirmDate: true }); show(id, token); }
      catch (err) { $('#lDateErr').textContent = err.message; upd(); }
    };
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && pending) { const f = pending; pending = null; f(); } });
  async function show(id, token) {
    clearTimeout(lookTimer); pending = null; lookHold = false; LOOK = { id, token };
    const out = $('#lookOut');
    try {
      const { order: o } = await api('/api/lookup', { id, token });
      if (!store.get('iu_orders', []).some((x) => x.id === id)) saved({ id, token, order: o }, o.kind);
      const cartOrder = Array.isArray(o.cart) && o.cart.length > 0;
      const canDel = cartOrder && !['running', 'awaiting_review'].includes(o.status) && (!ENDED.includes(o.status) || o.passwordHeld);
      const pct = o.progress && o.progress.total ? Math.round(100 * o.progress.done / o.progress.total) : (o.status === 'done' ? 100 : 0);
      out.innerHTML = `<div class="sh" style="display:flex;gap:8px;align-items:center"><b>${esc(o.id)}</b><span class="st-b ${esc(o.status)}">${esc(o.statusVi)}</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="kv"><span class="k">Loại</span><span>${o.kind === 'survey' ? 'Khảo sát hộ' : 'Đăng ký học phần'}</span><span class="k">MSSV</span><span>${esc(o.studentCode)}</span>
        ${o.regDate ? `<span class="k">Ngày đăng ký</span><span><b>${esc(o.regLabel)}</b></span>` : o.scheduledAt ? `<span class="k">Giờ mở cổng</span><span>${new Date(o.scheduledAt).toLocaleString('vi-VN')}</span>` : ''}
        ${o.regDate && ['paid', 'free'].includes(o.payStatus) && ['queued', 'running', 'awaiting_review'].includes(o.status) ? `<span class="k">Thứ tự</span><span>Bạn đứng thứ ${(Number(o.ahead) || 0) + 1} trong ngày</span>` : ''}
        ${!o.regDate && o.status === 'queued' ? `<span class="k">Vị trí</span><span>${o.queueAhead ? 'còn ' + o.queueAhead + ' đơn trước bạn' : 'sắp tới lượt'}</span>` : ''}
        ${o.lastLog ? `<span class="k">Đang làm</span><span>${esc(o.lastLog)}</span>` : ''}
        ${cartOrder ? `<span class="k">Môn trong giỏ</span><span>${o.cart.map((c) => `<b>${esc(c.code)}</b> ${esc(c.name)} (${Number(c.tc) || 0} TC)${c.kind === 'improve' ? ' <span class="tag">Cải thiện</span>' : ''}`).join('<br>')}</span>`
          : o.kind === 'register' ? `<span class="k">Đăng ký</span><span>${o.plan.map((c) => esc(c.code) + ' (' + c.groups.map(esc).join(' / ') + ')').join(', ')}</span>` : `<span class="k">Phiếu</span><span>${o.surveyKinds.map((k) => KIND[k]).join(', ')}${o.surveyYear ? ' · ' + esc(o.surveyYear) + ' HK' + esc(o.surveySem) : ''}</span>`}
        ${o.savedCourses.length ? `<span class="k">Đã lưu</span><span>✅ ${o.savedCourses.map(esc).join(', ')}</span>` : ''}
        ${o.missingCourses.length ? `<span class="k">Chưa được</span><span>⚠ ${o.missingCourses.map(esc).join(', ')}</span>` : ''}
        ${o.surveyResult.length ? `<span class="k">Kết quả</span><span>${o.surveyResult.map((r) => `${KIND[r.kind] || r.kind}: ${r.n ? (r.kind === 'course' ? r.n + ' phiếu' : 'đã nộp ✅') : esc(r.note || 'không có phiếu')}`).join('<br>')}</span>` : ''}
        ${o.errorReason ? `<span class="k">Ghi chú</span><span>${esc(o.errorReason)}</span>` : ''}
        ${o.kind === 'register' ? `<span class="k">Mật khẩu</span><span>${o.passwordHeld ? '🔐 đang giữ (mã hoá)' : 'đã xoá'}</span>` : ''}
        ${o.price ? `<span class="k">Thanh toán</span><span>${money(o.price)} · ${{ unpaid: 'chưa thanh toán', paid: 'đã thanh toán ✅', free: 'miễn phí', refunded: 'đã hoàn tiền' }[o.payStatus] || ''}</span>` : ''}</div>
        ${o.wrongDate ? `<div class="errbox"><b>Edusoft báo ngoài thời gian đăng ký – hãy chọn lại ngày</b><div class="hint">Không phải trả tiền lại. Máy chạy lại lúc 08:00 ngày bạn chọn.</div>${dateForm()}</div>` : ''}
        ${o.payment ? payHtml(o, true) : ''}
        ${o.status === 'done' && o.kind === 'register' ? '<div class="warnbox"><b>Đơn đã xong – hãy đổi mật khẩu Edusoft của bạn ngay.</b></div>' : ''}
        ${o.needPassword ? `<form class="warnbox" id="pwForm"><b>Cần nhập lại mật khẩu Edusoft để chạy tiếp</b><span class="pw"><input id="pwAgain" type="password" maxlength="128" autocomplete="new-password" placeholder="Mật khẩu" required></span><span class="pw" style="margin-top:6px"><input id="pwAgain2" type="password" maxlength="128" autocomplete="new-password" placeholder="Nhập lại mật khẩu" required></span><button class="btn pri wide" type="submit">🔐 Mã hoá & chạy lại</button></form>` : ''}
        ${cartOrder && !o.wrongDate && ['awaiting_payment', 'queued', 'needs_attention'].includes(o.status) ? `<div id="chDateBox" hidden>${dateForm()}</div>` : ''}
        <div class="look-act">${cartOrder && !o.wrongDate && ['awaiting_payment', 'queued', 'needs_attention'].includes(o.status) ? '<button class="btn ghost sm" id="chDateBtn" type="button">📅 Đổi ngày</button>' : ''}
        ${canDel ? `<button class="btn ghost sm danger" id="delPwBtn" type="button">${ENDED.includes(o.status) ? '🗑 Xoá mật khẩu ngay' : '🗑 Xoá mật khẩu và huỷ đơn'}</button>` : ''}
        ${!cartOrder && ['awaiting_payment', 'queued', 'needs_attention'].includes(o.status) ? '<button class="btn ghost sm" id="cancelBtn" type="button">Huỷ đơn</button>' : ''}</div>
        ${o.evidenceAvailable ? '<div class="sel-h">Ảnh chụp kết quả</div><img class="evi" id="evi" alt="Ảnh chụp kết quả">' : ''}
        <div class="msg" id="lMsg"></div>`;
      if (o.evidenceAvailable) { try { const blob = await api('/api/lookup/evidence', { id, token }, true); if (evUrl) URL.revokeObjectURL(evUrl); evUrl = URL.createObjectURL(blob); $('#evi').src = evUrl; } catch {} }
      if ($('#pwForm')) { const ok = pwPair('#pwAgain', '#pwAgain2'); $('#pwForm').onsubmit = async (e) => { e.preventDefault(); if (!ok()) return msg($('#lMsg'), 'Hai lần nhập mật khẩu chưa khớp.', 'err'); try { const sealed = await seal(o.studentCode, $('#pwAgain').value); await api('/api/lookup/password', { id, token, sealed }); show(id, token); } catch (err) { msg($('#lMsg'), err.message, 'err'); } }; }
      if (o.wrongDate) { lookHold = true; bindDateForm(id, token); }
      if ($('#chDateBtn')) { bindDateForm(id, token); $('#chDateBtn').onclick = () => { lookHold = true; $('#chDateBox').hidden = false; $('#chDateBtn').hidden = true; $('#lDate').focus(); }; }
      if ($('#delPwBtn')) $('#delPwBtn').onclick = async () => {
        if (!confirm(ENDED.includes(o.status) ? 'Xoá ngay mật khẩu đang giữ cho đơn này?' : 'Xoá mật khẩu đang giữ và huỷ đơn này? Máy sẽ không đăng ký nữa. Nếu bạn đã chuyển tiền, chủ dự án sẽ liên hệ hoàn tiền.')) return;
        try { await api('/api/lookup/delete', { id, token }); show(id, token); } catch (err) { msg($('#lMsg'), err.message, 'err'); }
      };
      if ($('#cancelBtn')) $('#cancelBtn').onclick = async () => { if (!confirm('Huỷ đơn này?')) return; try { await api('/api/lookup/cancel', { id, token }); show(id, token); } catch (err) { msg($('#lMsg'), err.message, 'err'); } };
      if (['awaiting_payment', 'queued', 'running', 'awaiting_review'].includes(o.status)) {
        // Làm mới thưa khi còn lâu mới tới giờ mở cổng; nhanh khi đang chạy. Tab ẩn thì dừng, quay lại thì làm mới ngay.
        const far = o.status === 'queued' && o.scheduledAt && new Date(o.scheduledAt).getTime() - Date.now() > 10 * 60000;
        const ms = o.status === 'awaiting_payment' ? 10000 : far ? 30000 : 6000;
        lookTimer = setTimeout(function again() { if (lookHold) { lookTimer = setTimeout(again, ms); return; } if (document.hidden) { lookTimer = null; pending = () => show(id, token); return; } show(id, token); }, ms);
      }
    } catch (err) { out.innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  }

  // ---------- MSSV → ngành (bảng tiền tố đã đối chiếu; không có trong bảng thì ghi "chưa xác minh", không đoán)
  function sidHint(inp, out) {
    const show = () => {
      const v = $(inp).value.trim().toUpperCase(), el = $(out);
      if (!v) { el.textContent = ''; el.className = 'sidhint'; return; }
      const m = /^([A-Z]{4})([A-Z]{2})(\d{2})(\d{2,5})$/.exec(v);
      if (!m) { el.textContent = v.length >= 8 ? 'MSSV chưa đúng dạng (vd ITITIU24001).' : ''; el.className = 'sidhint bad'; return; }
      const major = INFO && INFO.majors ? INFO.majors[m[1] + m[2]] : '';
      el.textContent = major ? `🎓 ${major} · K${m[3]}` : `🎓 Khoá K${m[3]} · ngành chưa xác minh từ mã ${m[1] + m[2]} (vẫn đặt đơn bình thường)`;
      el.className = 'sidhint ' + (major ? 'ok' : 'unk');
    };
    $(inp).addEventListener('input', show); return show;
  }
  sidHint('#cSid', '#cSidHint'); sidHint('#sSid', '#sSidHint'); sidHint('#oSid', '#oSidHint');

  // ---------- khởi động
  restoreGio();
  (async () => {
    try {
      INFO = await api('/api/info');
      if (!INFO.open) { $('#notice').hidden = false; $('#notice').textContent = 'Hiện đang tạm ngưng nhận đơn.'; $('#seasonPill').classList.add('off'); $('#seasonTxt').textContent = 'Tạm ngưng nhận đơn'; }
      if (INFO.note) { $('#notice').hidden = false; $('#notice').textContent = INFO.note; }
      if (INFO.surveyYear) $('#sYear').value = INFO.surveyYear;
      if (INFO.surveySem) $('#sSem').value = INFO.surveySem;
      const st = INFO.stats || {}; if (st.done) $('#stDone').textContent = st.done.toLocaleString('vi-VN'); else $('#stDone').parentElement.hidden = true;
      $('#stSlots').textContent = st.slots || '—'; if (!st.slots) $('#stSlots').nextElementSibling.textContent = 'slot Chrome đang trực (bật khi tới giờ mở cổng)';
      const q = (st.queued || 0) + (st.running || 0); $('#stQueue').textContent = q; if (!q) $('#stQueue').nextElementSibling.textContent = 'đơn đang chờ – tới lượt bạn ngay';
      const pr = INFO.prices || {};
      if (pr.course > 0) {
        $('#pReg').textContent = money(pr.course); $('#pRegU').textContent = pr.improve > 0 ? `/ môn · cải thiện ${money(pr.improve)}/môn` : '/ môn';
        $('#gPrice').textContent = `${money(pr.course)}/môn` + (pr.improve > 0 ? ` · cải thiện ${money(pr.improve)}` : '');
      }
      const ctdtOn = INFO.ctdtRead !== false;
      $('#ctdtForm').hidden = !ctdtOn; $('#ctdtOff').hidden = ctdtOn;
      if (INFO.prices.survey) { $('#pSvy').textContent = money(INFO.prices.survey); $('#sPrice').textContent = money(INFO.prices.survey); }
      if (INFO.payQr) $('#sInvHint').textContent = '(không bắt buộc – bỏ trống để thanh toán bằng VietQR sau khi gửi)';
      else $('#payHow').textContent = 'Thanh toán chuyển khoản – liên hệ để được hướng dẫn; khảo sát hộ dùng mã đơn nhận sau khi thanh toán.';
      turnstileInit(INFO.turnstile);
      if (INFO.catalog) { CAT = await api('/api/catalog'); $('#catInfo').textContent = `${CAT.label} · ${Object.keys(CAT.pool).length} môn · cập nhật ${new Date(CAT.updatedAt).toLocaleDateString('vi-VN')}`; $('#seasonTxt').textContent = INFO.open ? `Đang nhận đơn · ${CAT.label}` : $('#seasonTxt').textContent; }
      else { $('#catInfo').textContent = 'Chưa có danh sách lớp sẵn – dùng “Dán bảng lớp từ Edusoft”.'; document.querySelector('#srcSeg [data-src=paste]').click(); }
      renderCat();
    } catch (e) { $('#catInfo').textContent = 'Không tải được dữ liệu – tải lại trang.'; }
    finally { document.documentElement.dataset.ready = '1'; }
  })();
})();
