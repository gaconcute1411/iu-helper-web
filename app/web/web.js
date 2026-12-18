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
    if (!r.ok) throw new Error(j.error || 'Có lỗi, thử lại sau.');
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
    window.__tsReady = () => { for (const id of ['rTs', 'sTs']) TS[id] = window.turnstile.render('#' + id, { sitekey: siteKey, theme: document.body.classList.contains('dark') ? 'dark' : 'light', callback: (t) => (TS[id + 'Tok'] = t), 'expired-callback': () => (TS[id + 'Tok'] = '') }); };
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
  function timetable(el, blocks) {
    let h = '<div class="hd"></div>' + GRID_DAYS.map((d) => `<div class="hd">${d}</div>`).join('');
    for (let p = 1; p <= 12; p++) {
      h += `<div class="pl" style="grid-row:${p + 1};grid-column:1">${p}</div>`;
      for (let c = 0; c < 6; c++) h += `<div class="cell" style="grid-row:${p + 1};grid-column:${c + 2}"></div>`;
    }
    for (const b of blocks) {
      const c = GRID_DAYS.indexOf(b.day); if (c < 0) continue;
      const len = Math.max(1, Math.min(b.len || 3, 13 - b.start));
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
  function choose(s) {
    const plan = iuScheduleToPlan(s, GEN.schedules, GEN.pool, 2);
    $('#rPlan').value = iuPlanToText(plan);
    if ($('#gReq').value.trim()) $('#rReq').value = $('#gReq').value.trim().toUpperCase();
    preview(); tab('reg', true); setTimeout(() => $('#rSid').focus(), 400);
  }

  // ---------- ĐẶT ĐĂNG KÝ
  $('#rWhen').onchange = () => { $('#rAtBox').hidden = $('#rWhen').value !== 'at'; };
  function preview() {
    const { plan, errors } = iuParseText($('#rPlan').value);
    $('#rPrevInfo').textContent = plan.length ? `${plan.length} môn` : '';
    $('#rPreview').innerHTML = (plan.length ? plan.map((c, i) => `<div class="pc"><b>${esc(c.code)}</b> ${esc(c.name || '')}${c.options.map((o, k) => `<div class="op${k ? ' bk' : ''}">${k ? 'Dự phòng' : 'Chính'}: nhóm ${esc(o.group)}${o.tth ? '-' + esc(o.tth) : ''} · ${esc(iuFmtSessions(o.sessions))}${o.classCode ? ' · ' + esc(o.classCode) : ''}</div>`).join('')}</div>`).join('') : '<span class="muted sm">Danh sách môn sẽ hiện ở đây.</span>')
      + errors.slice(0, 5).map((e) => `<div class="err">⚠ ${esc(e)}</div>`).join('');
    const main = plan.map((c) => [c, c.options[0]]).filter(([, o]) => o && o.sessions.length);
    const blocks = [];
    main.forEach(([c, o], i) => o.sessions.forEach(([d, st, l]) => {
      const clash = main.some(([c2, o2]) => c2 !== c && o2.sessions.some(([d2, s2, l2]) => d2 === d && st < s2 + (l2 || 3) && s2 < st + (l || 3)));
      blocks.push({ day: d, start: st, len: l || 3, label: c.code.replace(/IU$/, '') + '·' + o.group, color: COLORS[i % COLORS.length], clash });
    }));
    timetable($('#rGrid'), blocks);
    return { plan, errors };
  }
  $('#rPlan').oninput = preview; preview();
  const regPwOk = pwPair('#rPass', '#rPass2', '#rPwNote');
  $('#regForm').onsubmit = async (e) => {
    e.preventDefault();
    const m = $('#rMsg'), { plan, errors } = preview();
    const sid = $('#rSid').value.trim();
    if (!/^[A-Za-z]{4,8}\d{4,6}$/.test(sid)) return msg(m, 'MSSV chưa đúng dạng (vd ITITIU24001).', 'err');
    if (!$('#rPass').value) return msg(m, 'Nhập mật khẩu Edusoft.', 'err');
    if (!regPwOk()) return msg(m, 'Hai lần nhập mật khẩu chưa khớp.', 'err');
    if (!plan.length) return msg(m, 'Danh sách môn trống.', 'err');
    if (errors.length) return msg(m, 'Danh sách môn còn dòng chưa đọc được (xem ⚠ bên phải).', 'err');
    if (!INFO.payQr && !$('#rInvite').value.trim()) return msg(m, 'Nhập mã đơn (nhận sau khi thanh toán).', 'err');
    if (!$('#rConsent').checked) return msg(m, 'Bạn cần đọc và tick đồng ý.', 'err');
    if (INFO.turnstile && !tsToken('rTs')) return msg(m, 'Bấm xác minh “Tôi là người thật” phía trên nút gửi.', 'err');
    let scheduledAt = null;
    if ($('#rWhen').value === 'at') { scheduledAt = new Date($('#rAt').value).getTime(); if (!(scheduledAt > Date.now())) return msg(m, 'Chọn giờ mở cổng ở tương lai.', 'err'); }
    const btn = $('#rSubmit'); btn.disabled = true; msg(m, '🔐 Đang mã hoá và gửi…');
    try {
      const sealed = await seal(sid, $('#rPass').value);
      const r = await api('/api/orders', { kind: 'register', invite: $('#rInvite').value.trim(), studentCode: sid, sealed, website: $('#rWeb').value, elapsed: Date.now() - T0,
        contact: $('#rContact').value.trim(), rawPlanText: $('#rPlan').value, requireClass: $('#rReq').value.trim(), autoReplan: $('#rReplan').checked, scheduledAt, consent: true, turnstile: tsToken('rTs') });
      $('#rPass').value = ''; $('#rPass2').value = '';
      saved(r, 'register'); msg(m, '');
      $('#regForm').insertAdjacentHTML('beforeend', doneCard(r));
      if (r.order.payment) showPay(r.order);
    } catch (err) { msg(m, err.message, 'err'); } finally { btn.disabled = false; tsReset('rTs'); }
  };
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
  function payHtml(o) {
    const p = o.payment, left = Math.max(0, p.expiresAt - Date.now());
    return `<div class="form-h">💳 Thanh toán đơn ${esc(o.id)}</div>
      <div class="pay">${p.qr ? `<div class="qr">${qrSvg(p.qr)}</div>` : ''}
        <div><div class="amount">${money(p.amount)}</div>
          <div class="codebox">
            <span class="k">Ngân hàng</span><b>${esc(p.bank || p.bankLabel || '')}</b><span></span>
            <span class="k">Số tài khoản</span><b>${esc(p.account)}</b><button class="copy" type="button" data-copy="${esc(p.account)}">Chép</button>
            <span class="k">Chủ tài khoản</span><b>${esc(p.holder || '')}</b><span></span>
            <span class="k">Nội dung CK</span><code>${esc(p.memo)}</code><button class="copy" type="button" data-copy="${esc(p.memo)}">Chép</button>
          </div>
          <div class="hint">Quét mã bằng app ngân hàng (đã điền sẵn số tiền và nội dung). Đơn tự vào hàng đợi khi chủ máy xác nhận đã nhận tiền. Hết hạn sau ${Math.ceil(left / 60000)} phút.</div></div></div>`;
  }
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
  let lookTimer = null, evUrl = null;
  async function show(id, token) {
    clearTimeout(lookTimer);
    const out = $('#lookOut');
    try {
      const { order: o } = await api('/api/lookup', { id, token });
      if (!store.get('iu_orders', []).some((x) => x.id === id)) saved({ id, token, order: o }, o.kind);
      const pct = o.progress && o.progress.total ? Math.round(100 * o.progress.done / o.progress.total) : (o.status === 'done' ? 100 : 0);
      out.innerHTML = `<div class="sh" style="display:flex;gap:8px;align-items:center"><b>${esc(o.id)}</b><span class="st-b ${o.status}">${esc(o.statusVi)}</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="kv"><span class="k">Loại</span><span>${o.kind === 'survey' ? 'Khảo sát hộ' : 'Đăng ký học phần'}</span><span class="k">MSSV</span><span>${esc(o.studentCode)}</span>
        ${o.scheduledAt ? `<span class="k">Giờ mở cổng</span><span>${new Date(o.scheduledAt).toLocaleString('vi-VN')}</span>` : ''}
        ${o.status === 'queued' ? `<span class="k">Vị trí</span><span>${o.queueAhead ? 'còn ' + o.queueAhead + ' đơn trước bạn' : 'sắp tới lượt'}</span>` : ''}
        ${o.lastLog ? `<span class="k">Đang làm</span><span>${esc(o.lastLog)}</span>` : ''}
        ${o.kind === 'register' ? `<span class="k">Đăng ký</span><span>${o.plan.map((c) => esc(c.code) + ' (' + c.groups.map(esc).join(' / ') + ')').join(', ')}</span>` : `<span class="k">Phiếu</span><span>${o.surveyKinds.map((k) => KIND[k]).join(', ')}${o.surveyYear ? ' · ' + esc(o.surveyYear) + ' HK' + esc(o.surveySem) : ''}</span>`}
        ${o.savedCourses.length ? `<span class="k">Đã lưu</span><span>✅ ${o.savedCourses.map(esc).join(', ')}</span>` : ''}
        ${o.missingCourses.length ? `<span class="k">Chưa được</span><span>⚠ ${o.missingCourses.map(esc).join(', ')}</span>` : ''}
        ${o.surveyResult.length ? `<span class="k">Kết quả</span><span>${o.surveyResult.map((r) => `${KIND[r.kind] || r.kind}: ${r.n ? (r.kind === 'course' ? r.n + ' phiếu' : 'đã nộp ✅') : esc(r.note || 'không có phiếu')}`).join('<br>')}</span>` : ''}
        ${o.errorReason ? `<span class="k">Ghi chú</span><span>${esc(o.errorReason)}</span>` : ''}
        ${o.price ? `<span class="k">Thanh toán</span><span>${money(o.price)} · ${{ unpaid: 'chưa thanh toán', paid: 'đã thanh toán ✅', free: 'miễn phí', refunded: 'đã hoàn tiền' }[o.payStatus] || ''}</span>` : ''}</div>
        ${o.payment ? payHtml(o) : ''}
        ${o.status === 'done' && o.kind === 'register' ? '<div class="warnbox"><b>Đơn đã xong – hãy đổi mật khẩu Edusoft của bạn ngay.</b></div>' : ''}
        ${o.needPassword ? `<form class="warnbox" id="pwForm"><b>Cần nhập lại mật khẩu Edusoft để chạy tiếp</b><span class="pw"><input id="pwAgain" type="password" maxlength="128" autocomplete="new-password" placeholder="Mật khẩu" required></span><span class="pw" style="margin-top:6px"><input id="pwAgain2" type="password" maxlength="128" autocomplete="new-password" placeholder="Nhập lại mật khẩu" required></span><button class="btn pri wide" type="submit">🔐 Mã hoá & chạy lại</button></form>` : ''}
        ${['awaiting_payment', 'queued', 'needs_attention'].includes(o.status) ? '<button class="btn ghost sm" id="cancelBtn" type="button" style="margin-top:10px">Huỷ đơn</button>' : ''}
        ${o.evidenceAvailable ? '<div class="sel-h">Ảnh chụp kết quả</div><img class="evi" id="evi" alt="Ảnh chụp kết quả">' : ''}
        <div class="msg" id="lMsg"></div>`;
      if (o.evidenceAvailable) { try { const blob = await api('/api/lookup/evidence', { id, token }, true); if (evUrl) URL.revokeObjectURL(evUrl); evUrl = URL.createObjectURL(blob); $('#evi').src = evUrl; } catch {} }
      if ($('#pwForm')) { const ok = pwPair('#pwAgain', '#pwAgain2'); $('#pwForm').onsubmit = async (e) => { e.preventDefault(); if (!ok()) return msg($('#lMsg'), 'Hai lần nhập mật khẩu chưa khớp.', 'err'); try { const sealed = await seal(o.studentCode, $('#pwAgain').value); await api('/api/lookup/password', { id, token, sealed }); show(id, token); } catch (err) { msg($('#lMsg'), err.message, 'err'); } }; }
      if ($('#cancelBtn')) $('#cancelBtn').onclick = async () => { if (!confirm('Huỷ đơn này?')) return; try { await api('/api/lookup/cancel', { id, token }); show(id, token); } catch (err) { msg($('#lMsg'), err.message, 'err'); } };
      if (['awaiting_payment', 'queued', 'running', 'awaiting_review'].includes(o.status)) lookTimer = setTimeout(() => show(id, token), o.status === 'awaiting_payment' ? 15000 : 6000);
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
  sidHint('#rSid', '#rSidHint'); sidHint('#sSid', '#sSidHint');

  // ---------- khởi động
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
      if (INFO.prices.register) { $('#pReg').textContent = money(INFO.prices.register); $('#rPrice').textContent = money(INFO.prices.register); }
      if (INFO.prices.survey) { $('#pSvy').textContent = money(INFO.prices.survey); $('#sPrice').textContent = money(INFO.prices.survey); }
      if (INFO.payQr) { for (const k of ['r', 's']) { $('#' + k + 'InvHint').textContent = '(không bắt buộc – bỏ trống để thanh toán bằng VietQR sau khi gửi)'; } }
      else $('#payHow').textContent = 'Thanh toán trước để nhận mã đơn, rồi nhập mã đơn khi đặt.';
      turnstileInit(INFO.turnstile);
      if (INFO.catalog) { CAT = await api('/api/catalog'); $('#catInfo').textContent = `${CAT.label} · ${Object.keys(CAT.pool).length} môn · cập nhật ${new Date(CAT.updatedAt).toLocaleDateString('vi-VN')}`; $('#seasonTxt').textContent = INFO.open ? `Đang nhận đơn · ${CAT.label}` : $('#seasonTxt').textContent; }
      else { $('#catInfo').textContent = 'Chưa có danh sách lớp sẵn – dùng “Dán bảng lớp từ Edusoft”.'; document.querySelector('#srcSeg [data-src=paste]').click(); }
      renderCat();
    } catch (e) { $('#catInfo').textContent = 'Không tải được dữ liệu – tải lại trang.'; }
  })();
})();
