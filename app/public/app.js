// IU Helper – bảng điều khiển 5 slot (chỉ chạy trên máy này)
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KIND = { course: 'Môn học', service: 'Dịch vụ', firstyear: 'Năm nhất' };
  const money = (n) => (Number(n) || 0).toLocaleString('vi-VN') + 'đ';
  const PAYVI = { unpaid: 'chưa thu', paid: 'đã thu', free: 'miễn phí', refunded: 'đã hoàn' };
  const ST = { awaiting_payment: 'Chờ thanh toán', queued: 'Đang chờ', running: 'Đang chạy', awaiting_review: 'Chờ duyệt', done: 'Hoàn tất', needs_attention: 'Cần xử lý', resolved: 'Đã xử lý', cancelled: 'Đã huỷ', idle: 'Rảnh', stopped: 'Đã tắt' };
  async function api(path, body, method) {
    const r = await fetch(path, body !== undefined ? { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    let j = {}; try { j = await r.json(); } catch {}
    if (!r.ok) throw new Error(j.error || 'Lỗi ' + r.status);
    return j;
  }
  const msg = (el, t, k) => { el.textContent = t || ''; el.className = 'msg ' + (k || ''); };
  let dark = false; try { dark = localStorage.getItem('iu_dash_dark') === '1'; } catch {}
  document.body.classList.toggle('dark', dark);
  $('#theme').onclick = () => { dark = !dark; document.body.classList.toggle('dark', dark); try { localStorage.setItem('iu_dash_dark', dark ? '1' : '0'); } catch {} };
  document.querySelectorAll('.tab').forEach((t) => (t.onclick = () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === t));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + t.dataset.tab));
    if (t.dataset.tab === 'inv') loadInv(); if (t.dataset.tab === 'cat') loadCat(); if (t.dataset.tab === 'cfg') loadCfg();
    if (t.dataset.tab === 'money') loadMoney(); if (t.dataset.tab === 'sec') loadSec(); if (t.dataset.tab === 'bb') loadBB();
  }));

  // ---------- slot + hàng đợi (cập nhật trực tiếp qua SSE)
  let SNAP = null, FILTER = 'active', ORDERS = [];
  function renderSlots() {
    if (!SNAP) return;
    const c = SNAP.counts;
    $('#bbBadge').hidden = !SNAP.bbUnseen; $('#bbBadge').textContent = SNAP.bbUnseen; $('#secBadge').hidden = !SNAP.bans; $('#secBadge').textContent = SNAP.bans;
    $('#stats').innerHTML = (c.awaiting_payment ? `<span class="warn">💳 Chờ TT ${c.awaiting_payment}</span>` : '') + `<span>Chờ ${c.queued}</span><span>Chạy ${c.running + c.awaiting_review}</span><span>Cần xử lý ${c.needs_attention}</span><span>Xong ${c.done}</span><span title="Mật khẩu đang giữ trong RAM">🔑 ${SNAP.passwordsHeld}</span>`;
    $('#pause').textContent = SNAP.paused ? 'Tiếp tục hàng đợi' : 'Tạm dừng hàng đợi';
    $('#pauseInfo').textContent = SNAP.paused ? 'Hàng đợi đang tạm dừng – slot không nhận đơn mới.' : '';
    $('#slots').innerHTML = SNAP.slots.map((s) => {
      const st = s.orderId ? s.status : s.running ? 'idle' : 'stopped', pct = s.progress && s.progress.total ? Math.round(100 * s.progress.done / s.progress.total) : 0;
      return `<div class="slot${s.running ? '' : ' off'}"><div class="sh">Slot ${s.slotId}<span class="st ${st}">${ST[st] || st}</span></div>
        <div class="who">${s.orderId ? (s.kind === 'survey' ? '⭐ ' : '📝 ') + esc(s.studentCode) : '<span class="muted">—</span>'}</div>
        ${s.orderId ? `<div class="muted sm">${esc(s.orderId)} · ${s.progress.done}/${s.progress.total}</div><div class="bar"><i style="width:${pct}%"></i></div>` : ''}
        <div class="log">${esc(s.lastLog || '')}</div>
        <div class="acts">${s.running ? `<button class="btn ghost sm" data-focus="${s.slotId}">Xem</button>` : `<button class="btn ghost sm" data-start="${s.slotId}">Mở</button>`}${s.orderId ? `<button class="btn ghost sm" data-release="${s.slotId}">Giải phóng</button>` : ''}</div></div>`;
    }).join('');
  }
  $('#slots').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.focus) await api(`/api/slots/${b.dataset.focus}/focus`, {});
      if (b.dataset.start) await api('/api/slots/start', { ids: [Number(b.dataset.start)] });
      if (b.dataset.release && confirm('Giải phóng slot này? Đơn đang chạy sẽ chuyển sang Cần xử lý.')) await api(`/api/slots/${b.dataset.release}/release`, {});
    } catch (err) { alert(err.message); }
  };
  $('#startAll').onclick = async () => { $('#startAll').disabled = true; try { await api('/api/slots/start', {}); } catch (e) { alert(e.message); } finally { $('#startAll').disabled = false; } };
  $('#stopAll').onclick = async () => { if (confirm('Tắt tất cả slot Chrome? Đơn đang chạy sẽ chuyển sang Cần xử lý.')) try { await api('/api/slots/stop', {}); } catch (e) { alert(e.message); } };
  $('#pause').onclick = async () => { try { await api(SNAP && SNAP.paused ? '/api/queue/resume' : '/api/queue/pause', {}); } catch (e) { alert(e.message); } };
  document.querySelectorAll('#otabs button').forEach((b) => (b.onclick = () => { FILTER = b.dataset.f; document.querySelectorAll('#otabs button').forEach((x) => x.classList.toggle('on', x === b)); renderOrders(); }));
  async function loadOrders() { try { ORDERS = (await api('/api/orders')).orders; renderOrders(); } catch {} }
  function renderOrders() {
    const q = ($('#oSearch').value || '').trim().toUpperCase();
    const list = ORDERS.filter((o) => FILTER === 'all' || (FILTER === 'active' ? ['queued', 'running', 'awaiting_review'].includes(o.status) : FILTER === 'done' ? ['done', 'resolved', 'cancelled'].includes(o.status) : o.status === FILTER))
      .filter((o) => !q || (o.id + ' ' + o.studentCode + ' ' + o.parsedPlan.map((c) => c.code).join(' ') + ' ' + (o.contact || '')).toUpperCase().includes(q));
    $('#orders').innerHTML = list.length ? list.slice(0, 200).map((o) => {
      const what = o.kind === 'survey' ? o.surveyKinds.map((k) => KIND[k]).join(' + ') + (o.surveyYear ? ` · ${o.surveyYear} HK${o.surveySem}` : '') : o.parsedPlan.map((c) => c.code + '(' + c.options.map((x) => x.group).join('/') + ')').join(' ');
      const res = o.kind === 'survey' ? o.surveyResult.map((r) => `${KIND[r.kind]}: ${r.n ? (r.kind === 'course' ? r.n + ' phiếu' : '✓') : r.note || '—'}`).join(' · ')
        : (o.savedCourses.length ? '✅ ' + o.savedCourses.join(', ') : '') + (o.missingCourses.length ? ' ⚠ thiếu ' + o.missingCourses.join(', ') : '');
      return `<div class="ord"><div class="t">${o.kind === 'survey' ? '⭐' : '📝'} <b>${esc(o.studentCode)}</b>${o.major ? ` <span class="muted sm">${esc(o.major)}</span>` : ''}<span class="st ${o.status}">${ST[o.status]}</span><span class="muted sm">${esc(o.id)} · lần ${o.attempt} · ${o.source === 'web' ? 'web' : 'tay'}${o.contact ? ' · ' + esc(o.contact) : ''}${o.scheduledAt ? ' · ⏰ ' + new Date(o.scheduledAt).toLocaleString('vi-VN') : ''}${o.kind === 'register' ? (o.passwordHeld ? ' · 🔑 có mật khẩu' : ' · 🔑 không có mật khẩu') : ''}</span><span class="pay ${o.payStatus}">${o.price || o.paidAmount ? money(o.paidAmount || o.price) + ' · ' : ''}${PAYVI[o.payStatus] || ''}</span></div>
        <div class="acts">${o.status === 'awaiting_review' ? `<button class="btn green sm" data-a="approve" data-id="${o.id}">Duyệt & Lưu</button>` : ''}
          ${o.status === 'needs_attention' ? `<button class="btn pri sm" data-a="retry" data-id="${o.id}" data-k="${o.kind}" data-pw="${o.passwordHeld ? 1 : 0}">Chạy lại</button><button class="btn ghost sm" data-a="resolve" data-id="${o.id}">Đã xử lý</button>` : ''}
          ${o.payStatus === 'unpaid' && o.status !== 'cancelled' ? `<button class="btn green sm" data-a="paid" data-id="${o.id}" data-p="${o.price}">💵 Đã nhận tiền</button><button class="btn ghost sm" data-a="free" data-id="${o.id}">Miễn phí</button>` : ''}
          ${o.payStatus === 'paid' && ['needs_attention', 'cancelled', 'resolved'].includes(o.status) ? `<button class="btn ghost sm" data-a="refund" data-id="${o.id}" data-p="${o.paidAmount}">↩ Hoàn tiền</button>` : ''}
          ${['awaiting_payment', 'queued', 'running', 'awaiting_review', 'needs_attention'].includes(o.status) ? `<button class="btn ghost sm" data-a="cancel" data-id="${o.id}">Huỷ</button>` : ''}
          ${o.evidenceFile ? `<button class="btn ghost sm" data-a="ev" data-id="${o.id}">Ảnh</button>` : ''}</div>
        <div class="d">${esc(what)}${res ? '<br>' + esc(res) : ''}${o.errorReason ? '<br>⚠ ' + esc(o.errorReason) : ''}</div>
        <details><summary>Nhật ký</summary><pre>${esc(o.logs.join('\n'))}</pre><div id="ev-${o.id}"></div></details></div>`;
    }).join('') : '<div class="hint">Không có đơn.</div>';
  }
  $('#oSearch').oninput = () => renderOrders();
  $('#orders').onclick = async (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const id = b.dataset.id, a = b.dataset.a;
    try {
      if (a === 'ev') { const d = document.getElementById('ev-' + id); d.innerHTML = `<img class="evi" src="/api/orders/${id}/evidence.png?t=${Date.now()}" alt="">`; d.closest('details').open = true; return; }
      if (a === 'cancel' && !confirm('Huỷ đơn ' + id + '?')) return;
      let body = {};
      if (a === 'retry' && b.dataset.k === 'register') {
        const pw = prompt(b.dataset.pw === '1' ? 'Mật khẩu còn trong RAM. Nhập mật khẩu mới nếu muốn đổi (để trống = dùng mật khẩu cũ):' : 'Nhập mật khẩu Edusoft của khách để chạy lại:');
        if (pw === null) return; if (pw) body.password = pw;
      }
      if (a === 'resolve') body.note = prompt('Ghi chú (không bắt buộc):') || '';
      if (a === 'paid') { const v = prompt('Số tiền đã nhận (đ):', b.dataset.p || '0'); if (v === null) return; body.amount = Number(v.replace(/\D/g, '')) || 0; body.method = prompt('Hình thức (Chuyển khoản / Tiền mặt / MoMo):', 'Chuyển khoản') || 'Chuyển khoản'; }
      if (a === 'refund') { const v = prompt('Số tiền hoàn (đ):', b.dataset.p || '0'); if (v === null) return; body.amount = Number(v.replace(/\D/g, '')) || 0; body.note = prompt('Lý do hoàn:', 'Không đăng ký được') || ''; if (!confirm(`Ghi hoàn ${money(body.amount)} cho đơn ${id}?`)) return; }
      await api(`/api/orders/${id}/${a}`, body);
      loadOrders();
    } catch (err) { alert(err.message); }
  };
  function sse() {
    const es = new EventSource('/api/events');
    es.onmessage = (e) => { SNAP = JSON.parse(e.data); renderSlots(); loadOrders(); };
    es.onerror = () => { es.close(); setTimeout(sse, 3000); };
  }
  sse(); loadOrders();

  // ---------- đơn tay
  $('#nPlan').oninput = async () => { try { const r = await api('/api/parse-preview', { rawPlanText: $('#nPlan').value }); $('#nPrev').textContent = `${r.courses.length} môn: ${r.courses.map((c) => c.code + '(' + c.options.map((o) => o.group).join('/') + ')').join(' ')}` + (r.errors.length ? ' · ⚠ ' + r.errors.join(' · ') : ''); } catch {} };
  $('#newReg').onsubmit = async (e) => {
    e.preventDefault(); const m = $('#nMsg');
    if ($('#nPass').value !== $('#nPass2').value) return msg(m, 'Hai lần nhập mật khẩu chưa khớp.', 'err');
    try {
      const at = $('#nAt').value ? new Date($('#nAt').value).getTime() : null;
      const r = await api('/api/orders', { kind: 'register', studentCode: $('#nSid').value, password: $('#nPass').value, rawPlanText: $('#nPlan').value, requireClass: $('#nReq').value, contact: $('#nContact').value, scheduledAt: at, saveMode: $('#nMode').value, price: Number($('#nPrice').value) || 0, paid: $('#nPaid').checked });
      $('#nPass').value = ''; $('#nPass2').value = ''; msg(m, `Đã thêm ${r.order.id}.`, 'ok'); loadOrders();
    } catch (err) { msg(m, err.message, 'err'); }
  };
  $('#newSvy').onsubmit = async (e) => {
    e.preventDefault(); const m = $('#vMsg');
    const kinds = [['vCourse', 'course'], ['vService', 'service'], ['vFirst', 'firstyear']].filter(([i]) => $('#' + i).checked).map(([, k]) => k);
    const sids = [...new Set($('#vSids').value.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
    let ok = 0, errs = [];
    for (const sid of sids) { try { await api('/api/orders', { kind: 'survey', studentCode: sid, surveyKinds: kinds, surveyYear: $('#vYear').value, surveySem: $('#vSem').value, price: Number($('#vPrice').value) || 0, paid: $('#vPaid').checked }); ok++; } catch (err) { errs.push(sid + ': ' + err.message); } }
    msg(m, `Đã thêm ${ok} đơn.` + (errs.length ? ' ' + errs.join(' · ') : ''), errs.length ? 'err' : 'ok'); loadOrders();
  };

  // ---------- mã đơn
  async function loadInv() {
    const { invites } = await api('/api/invites');
    $('#invList').innerHTML = invites.length ? invites.map((i) => `<div class="inv${i.usedAt ? ' used' : ''}"><code>${esc(i.code)}</code><span class="muted sm">${i.kind === 'register' ? 'Đăng ký' : i.kind === 'survey' ? 'Khảo sát' : 'Cả hai'}${i.note ? ' · ' + esc(i.note) : ''}${i.price ? ' · ' + money(i.price) + (i.paid ? ' đã thu' : ' chưa thu') : ''}${i.usedAt ? ' · đã dùng → ' + esc(i.orderId) : ''}</span>
      <span class="sp">${i.usedAt ? '' : `<button class="btn ghost sm" data-copy="${esc(i.code)}">Chép</button><button class="btn ghost sm" data-del="${esc(i.code)}">Xoá</button>`}</span></div>`).join('') : '<div class="hint">Chưa có mã.</div>';
  }
  $('#invList').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.copy) { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Đã chép'; } catch { prompt('Mã đơn:', b.dataset.copy); } }
    if (b.dataset.del && confirm('Xoá mã ' + b.dataset.del + '?')) { await api('/api/invites/delete', { code: b.dataset.del }); loadInv(); }
  };
  $('#invForm').onsubmit = async (e) => {
    e.preventDefault();
    try { const { invites } = await api('/api/invites', { n: Number($('#iN').value), kind: $('#iKind').value, note: $('#iNote').value, price: Number($('#iPrice').value) || 0, paid: $('#iPaid').checked, method: $('#iMethod').value }); $('#iNew').innerHTML = '<div class="hint">Mã mới:</div>' + invites.map((i) => `<div><code>${esc(i.code)}</code></div>`).join(''); loadInv(); }
    catch (err) { $('#iNew').textContent = err.message; }
  };

  // ---------- danh sách lớp
  async function loadCat() { const { catalog: c } = await api('/api/catalog'); $('#catNow').textContent = c ? `Đang có: ${c.label} · ${c.courses} môn · ${c.classes} lớp · cập nhật ${new Date(c.updatedAt).toLocaleString('vi-VN')}` : 'Chưa có danh sách lớp – khách sẽ phải tự dán bảng lớp.'; if (c && !$('#cLabel').value) $('#cLabel').value = c.label; }
  $('#catForm').onsubmit = async (e) => {
    e.preventDefault(); const m = $('#cMsg');
    try { const r = await api('/api/catalog', { label: $('#cLabel').value || 'Học kỳ', rawTable: $('#cTable').value, merge: $('#cMerge').checked }); msg(m, `Đã cập nhật: ${r.courses} môn (${r.classes} lớp vừa đọc).` + (r.errors.length ? ' ⚠ ' + r.errors.slice(0, 3).join(' · ') : ''), 'ok'); $('#cTable').value = ''; loadCat(); }
    catch (err) { msg(m, err.message, 'err'); }
  };

  // ---------- cài đặt
  let BANKS_LOADED = false;
  async function loadCfg() {
    const { config: c, banks } = await api('/api/config');
    if (!BANKS_LOADED) { $('#fBank').insertAdjacentHTML('beforeend', banks.map(([bin, n]) => `<option value="${bin}">${esc(n)} (${bin})</option>`).join('')); BANKS_LOADED = true; }
    $('#fOpen').checked = c.publicEnabled; $('#fNote').value = c.siteNote; $('#fYear').value = c.surveyYear; $('#fSem').value = c.surveySem;
    $('#fStagger').value = c.staggerMs; $('#fPre').value = Math.round(c.preArmMs / 60000); $('#fTo').value = Math.round(c.orderTimeoutMs / 60000); $('#fSto').value = Math.round(c.surveyTimeoutMs / 60000);
    $('#fRate').value = c.maxOrdersPerHourPerIp; $('#fHold').checked = c.holdSlotOnError; $('#fRestart').checked = c.autoRestartSlots;
    $('#fPriceReg').value = c.priceRegister; $('#fPriceSvy').value = c.priceSurvey; $('#fBank').value = c.bankBin; $('#fAcc').value = c.bankAccount; $('#fHolder').value = c.bankHolder;
    $('#fPayExp').value = c.payExpireMin; $('#fKeepPw').value = c.keepPasswordOnErrorMin; $('#fTsKey').value = c.turnstileSiteKey; $('#fTsSecret').value = ''; $('#fTsSecret').placeholder = c.turnstileSecretSet ? '•••••• đã lưu – để trống = giữ nguyên' : 'chưa có';
    $('#fTsClear').checked = false; $('#fHook').value = ''; $('#fHook').placeholder = c.payWebhookSecretSet ? '•••••• đã lưu – để trống = giữ nguyên' : 'chưa bật'; $('#fHookClear').checked = false; $('#fBanN').value = c.banAfterFails; $('#fBanMin').value = c.banMinutes; $('#fReqCf').checked = c.requireCloudflare;
  }
  $('#cfgForm').onsubmit = async (e) => {
    e.preventDefault(); const m = $('#fMsg');
    try {
      const bank = $('#fBank').selectedOptions[0];
      await api('/api/config', { publicEnabled: $('#fOpen').checked, siteNote: $('#fNote').value, surveyYear: $('#fYear').value, surveySem: $('#fSem').value, staggerMs: Number($('#fStagger').value),
        preArmMs: Number($('#fPre').value) * 60000, orderTimeoutMs: Number($('#fTo').value) * 60000, surveyTimeoutMs: Number($('#fSto').value) * 60000, maxOrdersPerHourPerIp: Number($('#fRate').value),
        holdSlotOnError: $('#fHold').checked, autoRestartSlots: $('#fRestart').checked, priceRegister: Number($('#fPriceReg').value) || 0, priceSurvey: Number($('#fPriceSvy').value) || 0,
        bankBin: $('#fBank').value, bankLabel: bank && bank.value ? bank.textContent.replace(/\s*\(\d+\)$/, '') : '', bankAccount: $('#fAcc').value.trim(), bankHolder: $('#fHolder').value.trim().toUpperCase(),
        payExpireMin: Number($('#fPayExp').value) || 360, keepPasswordOnErrorMin: Number($('#fKeepPw').value) || 0, turnstileSiteKey: $('#fTsKey').value.trim(), turnstileSecret: $('#fTsSecret').value.trim(),
        clearTurnstileSecret: $('#fTsClear').checked, payWebhookSecret: $('#fHook').value.trim(), clearPayWebhookSecret: $('#fHookClear').checked, banAfterFails: Number($('#fBanN').value) || 12, banMinutes: Number($('#fBanMin').value) || 60, requireCloudflare: $('#fReqCf').checked }, 'PATCH');
      msg(m, 'Đã lưu.', 'ok'); loadCfg();
    } catch (err) { msg(m, err.message, 'err'); }
  };

  $('#fHookGen').onclick = () => { const a = new Uint8Array(24); crypto.getRandomValues(a); const k = Array.from(a, (x) => x.toString(16).padStart(2, '0')).join(''); $('#fHook').type = 'text'; $('#fHook').value = k; msg($('#fMsg'), 'Đã tạo khoá – chép sang SePay/Casso rồi bấm Lưu.', 'ok'); };

  // ---------- giao dịch ngân hàng
  const TXVI = { matched: ['✅ Khớp', 'pos'], partial: ['⚠ Chuyển thiếu', 'warn'], over: ['⚠ Chuyển dư', 'warn'], late: ['⚠ Đơn đã huỷ', 'neg'], unmatched: ['❓ Chưa khớp đơn', 'neg'] };
  async function loadBankTx() {
    const [{ tx }, { config: c }] = await Promise.all([api('/api/banktx'), api('/api/config')]);
    $('#hookState').textContent = c.payWebhookSecretSet ? '● webhook đang bật' : '○ webhook chưa bật (Cài đặt → Khoá webhook)';
    $('#banktx').innerHTML = tx.length ? '<table class="tbl"><tr><th>Lúc</th><th>Số tiền</th><th>Nội dung CK</th><th>Kết quả</th><th></th></tr>' + tx.map((t) => {
      const [vi, cls] = TXVI[t.status] || [t.status, ''];
      const act = t.handledAt ? '<span class="muted sm">đã xử lý</span>' : t.status === 'unmatched' ? `<button class="btn ghost sm" data-tx="${esc(t.txId)}" data-act="assign">Gán vào đơn</button>` : t.status !== 'matched' ? `<button class="btn ghost sm" data-tx="${esc(t.txId)}" data-act="handled">Đã xử lý</button>` : '';
      return `<tr><td>${new Date(t.at).toLocaleString('vi-VN')}<br><span class="muted sm">${esc(t.provider)}</span></td><td class="pos">+${money(t.amount)}</td><td>${esc(t.content)}${t.orderId ? '<br><b>' + esc(t.orderId) + '</b>' : ''}</td><td class="${cls}">${vi}${t.note ? '<br><span class="muted sm">' + esc(t.note) + '</span>' : ''}</td><td>${act}</td></tr>`;
    }).join('') + '</table>' : '<div class="hint">Chưa có giao dịch nào báo về.</div>';
  }
  $('#banktx').onclick = async (e) => {
    const b = e.target.closest('[data-tx]'); if (!b) return;
    try {
      if (b.dataset.act === 'assign') { const id = prompt('Gán khoản tiền này vào mã đơn (ORD-YYYYMMDD-XXXX):'); if (!id) return; const r = await api('/api/banktx/assign', { txId: b.dataset.tx, orderId: id }); alert('Kết quả: ' + (TXVI[r.status] || [r.status])[0] + (r.note ? ' – ' + r.note : '')); }
      if (b.dataset.act === 'handled') { const n = prompt('Ghi chú cách đã xử lý (vd: đã hoàn 20.000đ):', ''); if (n === null) return; await api('/api/banktx/handled', { txId: b.dataset.tx, note: n }); }
      loadMoney(); loadOrders();
    } catch (err) { alert(err.message); }
  };

  // ---------- dòng tiền
  async function loadMoney() {
    loadBankTx().catch(() => {});
    const { ledger, summary: S } = await api('/api/ledger');
    const k = (t, v, sub, cls) => `<div class="kpi ${cls || ''}"><span>${t}</span><b>${v}</b><small>${sub || ''}</small></div>`;
    $('#kpis').innerHTML = k('Hôm nay', money(S.today.in - S.today.out), `thu ${money(S.today.in)} · chi ${money(S.today.out)}`, 'a')
      + k('Tuần này', money(S.week.in - S.week.out), `thu ${money(S.week.in)} · chi ${money(S.week.out)}`)
      + k('Tháng này – lãi', money(S.month.in - S.month.out), `thu ${money(S.month.in)} · chi ${money(S.month.out)}`, 'b')
      + k('Công nợ (chưa thu)', money(S.receivable.amount), `${S.receivable.n} đơn`, S.receivable.n ? 'warn' : '')
      + k('Tổng từ trước tới nay', money(S.all.in - S.all.out), `${S.ordersDone} đơn xong · TB ${money(S.avgTicket)}/đơn`);
    const max = Math.max(1, ...S.days.map((d) => Math.max(d.in, d.out)));
    $('#chartDays').innerHTML = S.days.map((d) => `<div class="bars" title="${new Date(d.d).toLocaleDateString('vi-VN')}: thu ${money(d.in)}, chi ${money(d.out)}"><i class="in" style="height:${Math.round(100 * d.in / max)}%"></i><i class="out" style="height:${Math.round(100 * d.out / max)}%"></i><span>${new Date(d.d).getDate()}</span></div>`).join('')
      + '<div class="legend"><i class="in"></i> Thu <i class="out"></i> Chi</div>';
    $('#tblMonths').innerHTML = '<table class="tbl"><tr><th>Tháng</th><th>Thu</th><th>Chi</th><th>Lãi</th></tr>' + S.months.map((x) => `<tr><td>${new Date(x.m).toLocaleDateString('vi-VN', { month: '2-digit', year: 'numeric' })}</td><td>${money(x.in)}</td><td>${money(x.out)}</td><td class="${x.net < 0 ? 'neg' : 'pos'}">${money(x.net)}</td></tr>`).join('') + '</table>';
    $('#todo').innerHTML = (S.receivable.n ? `<div class="todo warn">💳 ${S.receivable.n} đơn chưa thu ${money(S.receivable.amount)}: ${S.receivable.ids.map(esc).join(', ')}</div>` : '')
      + (S.bankIssues && S.bankIssues.n ? `<div class="todo red">🏦 ${S.bankIssues.n} khoản tiền về cần xử lý (${money(S.bankIssues.amount)}) – xem bảng Tiền về qua ngân hàng bên dưới</div>` : '')
      + (S.refundDue.n ? `<div class="todo red">↩ ${S.refundDue.n} đơn đã thu nhưng đang lỗi – xử lý lại hoặc hoàn tiền: ${S.refundDue.ids.map(esc).join(', ')}</div>` : '')
      || '<div class="hint">Không có việc tồn đọng. 🎉</div>';
    $('#cats').innerHTML = Object.keys(S.categories).length ? '<table class="tbl">' + Object.entries(S.categories).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<tr><td>${esc(c)}</td><td>${money(v)}</td></tr>`).join('') + '</table>' : '<div class="hint">Chưa có giao dịch tháng này.</div>';
    $('#ledger').innerHTML = ledger.length ? '<table class="tbl"><tr><th>Ngày</th><th>Khoản</th><th>Hạng mục / ghi chú</th><th></th></tr>' + ledger.slice(0, 300).map((e) => `<tr><td>${new Date(e.at).toLocaleDateString('vi-VN')}</td><td class="${e.type === 'in' ? 'pos' : 'neg'}">${e.type === 'in' ? '+' : '−'}${money(e.amount)}</td><td><b>${esc(e.category)}</b>${e.note ? '<br><span class="muted sm">' + esc(e.note) + '</span>' : ''}${e.method ? ' <span class="muted sm">· ' + esc(e.method) + '</span>' : ''}</td><td><button class="btn ghost sm" data-ldel="${e.id}" title="Xoá dòng">✕</button></td></tr>`).join('') + '</table>' : '<div class="hint">Sổ trống.</div>';
  }
  $('#ledger').onclick = async (e) => { const b = e.target.closest('[data-ldel]'); if (!b || !confirm('Xoá dòng này khỏi sổ?')) return; await api('/api/ledger/delete', { id: b.dataset.ldel }); loadMoney(); };
  $('#lAt').valueAsDate = new Date();
  $('#ledForm').onsubmit = async (e) => {
    e.preventDefault(); const m = $('#lMsg');
    try { await api('/api/ledger', { type: $('#lType').value, amount: Number($('#lAmt').value), category: $('#lCat').value, note: $('#lNote').value, method: $('#lMethod').value, at: $('#lAt').value ? new Date($('#lAt').value + 'T12:00').getTime() : null });
      msg(m, 'Đã ghi.', 'ok'); $('#lAmt').value = ''; $('#lNote').value = ''; loadMoney(); } catch (err) { msg(m, err.message, 'err'); }
  };

  // ---------- bảo vệ
  async function loadSec() {
    const [{ bans, events, stats }, { config: c }] = await Promise.all([api('/api/security'), api('/api/config')]);
    $('#bans').innerHTML = bans.length ? bans.map((b) => `<div class="inv"><code>${esc(b.ip)}</code><span class="muted sm">${esc(b.reason)} · tới ${new Date(b.until).toLocaleString('vi-VN')}</span><span class="sp"><button class="btn ghost sm" data-unban="${esc(b.ip)}">Gỡ chặn</button></span></div>`).join('') : '<div class="hint">Không có IP nào bị chặn.</div>';
    $('#secStats').textContent = Object.keys(stats).length ? Object.entries(stats).map(([k, v]) => `${k}: ${v}`).join(' · ') : 'Chưa chặn gì.';
    const on = (x, t) => `<li>${x ? '✅' : '⬜'} ${t}</li>`;
    $('#layers').innerHTML = on(true, 'Mật khẩu mã hoá RSA trên trình duyệt + AES trong RAM, xoá sau khi chạy') + on(true, 'Giới hạn tốc độ theo IP, bẫy bot (ô ẩn + thời gian điền form)')
      + on(true, `Tự chặn IP sau ${c.banAfterFails} lần đáng ngờ / 15 phút (${c.banMinutes} phút)`) + on(c.turnstileSiteKey && c.turnstileSecretSet, 'Cloudflare Turnstile (xác minh người thật) – dán khoá ở Cài đặt')
      + on(c.requireCloudflare, 'Chỉ nhận truy cập qua Cloudflare') + on(true, 'Bảng điều khiển chỉ mở trên máy này (không đưa ra tunnel)') + on(true, 'CSP chặn script lạ, không nhúng iframe, HSTS');
    $('#secEvents').innerHTML = events.length ? events.map(evRow).join('') : '<div class="hint">Chưa có sự kiện.</div>';
  }
  $('#bans').onclick = async (e) => { const b = e.target.closest('[data-unban]'); if (!b) return; await api('/api/security/unban', { ip: b.dataset.unban }); loadSec(); };
  $('#banForm').onsubmit = async (e) => { e.preventDefault(); try { await api('/api/security/ban', { ip: $('#banIp').value.trim(), minutes: Number($('#banMin').value) || 1440 }); $('#banIp').value = ''; loadSec(); } catch (err) { alert(err.message); } };

  // ---------- hộp đen
  const LV = { error: '❌', warn: '⚠', security: '🛡', info: '•' };
  const evRow = (e) => `<div class="ev ${e.lvl}"><span class="t">${new Date(e.t).toLocaleString('vi-VN')}</span><span class="l">${LV[e.lvl] || ''} ${esc(e.src)}</span><span class="m">${esc(e.msg)}</span>${e.data ? `<details><summary>chi tiết</summary><pre>${esc(JSON.stringify(e.data, null, 1)).slice(0, 4000)}</pre></details>` : ''}</div>`;
  let BB = [], BBL = '';
  async function loadBB() { const r = await api('/api/blackbox'); BB = r.events; if (r.dir) $('#bbDir').textContent = r.dir; renderBB(); }
  function renderBB() { const list = BB.filter((e) => !BBL || e.lvl === BBL); $('#bbEvents').innerHTML = list.length ? list.map(evRow).join('') : '<div class="hint">Không có sự kiện.</div>'; }
  document.querySelectorAll('#bbTabs button').forEach((b) => (b.onclick = () => { BBL = b.dataset.l; document.querySelectorAll('#bbTabs button').forEach((x) => x.classList.toggle('on', x === b)); renderBB(); }));
  $('#bbSeen').onclick = async () => { await api('/api/blackbox/seen', {}); };
  let LAST_EXPORT = null;
  $('#bbExport').onclick = async () => {
    const m = $('#bbMsg');
    try {
      const r = await api('/api/blackbox/export', {}); LAST_EXPORT = r;
      const url = URL.createObjectURL(new Blob([r.json], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = r.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      msg(m, 'Đã xuất: ' + r.file, 'ok');
    } catch (err) { msg(m, err.message, 'err'); }
  };
  $('#bbCopy').onclick = async () => {
    const m = $('#bbMsg');
    try {
      if (!LAST_EXPORT) LAST_EXPORT = await api('/api/blackbox/export', {});
      const errs = BB.filter((e) => e.lvl === 'error').slice(0, 5).map((e) => `- ${new Date(e.t).toLocaleString('vi-VN')} ${e.src}: ${e.msg}`).join('\n');
      const text = `Claude ơi, app Đăng ký hộ học phần (IU Helper slot) đang gặp lỗi. Đọc hộp đen giúp mình rồi sửa nhé.\nFile hộp đen: ${LAST_EXPORT.file}\nLỗi gần nhất:\n${errs || '(không có lỗi đỏ – xem phần cảnh báo)'}\nMô tả thêm: `;
      await navigator.clipboard.writeText(text); msg(m, 'Đã chép – dán vào chat với Claude và gửi kèm file hộp đen.', 'ok');
    } catch (err) { msg(m, 'Không chép được: ' + err.message, 'err'); }
  };
})();
