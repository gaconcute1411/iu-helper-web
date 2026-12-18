(function () {
  if (window.top !== window.self) return;

  // 3.4 – một lần chạy làm được nhiều LOẠI phiếu (kinds) cho từng MSSV trong hàng đợi:
  //   course = đánh giá môn học (từng giảng viên, chạy song song như 3.3.2), service = Chất lượng dịch vụ, firstyear = Sinh viên năm nhất.
  // Trạng thái: autoSurvey.{kinds, ki (loại đang làm), sid, queue, log[]}. Xong / không còn phiếu / bị bỏ qua → sang loại kế, hết loại → MSSV kế.
  const KURL = { course: '/Surveys/Course?surveyID=1', service: '/Surveys/StudentServiceQualitySurvey?surveyID=5', firstyear: '/Surveys/FirstYearSurvey' };
  const KNAME = { course: 'Môn học', service: 'Dịch vụ', firstyear: 'Năm nhất' };
  const kindsOf = (c) => (Array.isArray(c.kinds) && c.kinds.length ? c.kinds.filter((k) => KURL[k]) : ['course']);
  const legacy = (c) => { const k = kindsOf(c); return k.length === 1 && k[0] === 'course'; };   // chỉ phiếu môn học: giữ đúng cách cũ

  const showToast = (msg, color, ms) => {
    const old = document.getElementById('hcmiu-auto-toast');
    if (old) old.remove();
    const div = document.createElement('div');
    div.id = 'hcmiu-auto-toast';
    div.textContent = msg;
    div.style.cssText =
      'position:fixed;top:14px;right:14px;max-width:460px;white-space:pre-line;z-index:2147483647;padding:10px 14px;border-radius:6px;color:#fff;font:13px Segoe UI,Arial,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);background:' +
      (color || '#16a34a');
    document.body.appendChild(div);
    setTimeout(() => div.remove(), ms || 8000);
  };

  const sendToPage = (type, config) => {
    window.postMessage({ source: 'HCMIU_EXT_CMD', type, config }, '*');
  };

  const NOTE = { done: 'đã làm trước đó', closed: 'đợt đang đóng', user: 'bạn bỏ qua', msg: '' };
  const summary = (st) => {
    const by = {};
    (st.log || []).forEach((x) => {
      const s = (by[x.sid] = by[x.sid] || []);
      s.push(KNAME[x.kind] + ': ' + (x.n ? (x.kind === 'course' ? x.n + ' phiếu' : '✓ đã nộp') : (x.note || 'không có phiếu')));
    });
    return Object.keys(by).map((sid) => sid + ' – ' + by[sid].join(' · ')).join('\n');
  };

  // Chuyển bước: ghi kết quả loại phiếu hiện tại rồi đi tiếp (loại kế → MSSV kế → kết thúc)
  const step = (prev, n, note) => {
    const kinds = kindsOf(prev), ki = Math.min(Number(prev.ki) || 0, kinds.length - 1);
    const log = [...(prev.log || []), { sid: prev.sid, kind: kinds[ki], n, note: note || '' }].slice(-80);
    const doneTotal = (prev.doneTotal || 0) + n;
    if (ki + 1 < kinds.length) return { st: { ...prev, ki: ki + 1, log, doneTotal, active: true, justFinished: false }, url: KURL[kinds[ki + 1]] };
    const doneSids = [...(prev.doneSids || []), prev.sid];
    if (Array.isArray(prev.queue) && prev.queue.length) {
      const [sid, ...queue] = prev.queue;
      return { st: { ...prev, sid, queue, ki: 0, log, doneSids, doneTotal, active: true, justFinished: false }, url: KURL[kinds[0]], next: sid };
    }
    return { st: { ...prev, ki: 0, log, doneSids, doneTotal, active: false, justFinished: true }, url: null };
  };
  const go = (r, prev) => {
    chrome.storage.local.set({ autoSurvey: r.st }, () => {
      if (r.url) {
        showToast(r.next ? 'Xong ' + prev.sid + ' → chuyển sang ' + r.next + ' (còn ' + r.st.queue.length + ' MSSV sau).' : 'Sang phiếu ' + KNAME[kindsOf(r.st)[r.st.ki]] + ' cho ' + r.st.sid + '…', '#2563eb');
        setTimeout(() => { window.location.href = location.origin + r.url; }, 1200);
      } else if (location.pathname.toLowerCase().replace(/\/+$/, '') === '/surveys') window.location.reload();
      else window.location.href = location.origin + '/Surveys';
    });
  };
  // Phiếu một trang nộp xong thì qato tự chuyển trang ngay – dấu "đã nộp" trong localStorage giữ kết quả qua lần chuyển đó
  const takeMark = (cfg) => {
    try {
      const kinds = kindsOf(cfg), kind = kinds[Math.min(Number(cfg.ki) || 0, kinds.length - 1)];
      for (const key of ['iu_svy_ok', 'iu_svy_pending']) {
        const m = JSON.parse(localStorage.getItem(key) || 'null');
        if (m && m.sid === cfg.sid && m.kind === kind && Date.now() - m.t < 10 * 60 * 1000) return key;
      }
    } catch {}
    return null;
  };
  const clearMarks = () => { try { localStorage.removeItem('iu_svy_ok'); localStorage.removeItem('iu_svy_pending'); } catch {} };

  chrome.storage.local.get(['autoSurvey'], (res) => {
    const cfg = res.autoSurvey;
    if (!cfg) return;

    if (cfg.justFinished) {
      chrome.storage.local.set({
        autoSurvey: { ...cfg, active: false, justFinished: false }
      });
      if (legacy(cfg)) showToast('Da hoan tat tat ca giang vien va tai lai trang. Kiem tra cot Redo.', '#16a34a');
      else showToast('IU Helper – khảo sát xong:\n' + summary(cfg), '#16a34a', 20000);
      return;
    }

    if (cfg.active) {
      if (!legacy(cfg) && takeMark(cfg) === 'iu_svy_ok') { clearMarks(); return go(step(cfg, 1, ''), cfg); }
      setTimeout(() => sendToPage('RUN', cfg), 400);
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'START_AUTO') {
      chrome.storage.local.get(['autoSurvey'], (res) => sendToPage('RUN', msg.config || res.autoSurvey || {}));
    } else if (msg.type === 'STOP_AUTO') {
      sendToPage('STOP');
    }
  });

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'HCMIU_EXT_EVT') return;
    const type = ev.data.type;
    if (type === 'PAUSE') return;

    chrome.storage.local.get(['autoSurvey'], (res) => {
      const prev = res.autoSurvey || {};
      const n = type === 'DONE' ? (parseInt(ev.data.message, 10) || 0) : 0;
      if (!legacy(prev) && prev.active && (type === 'DONE' || type === 'NO_TASKS' || type === 'SKIP')) {
        let note = '', cnt = n;
        if (type === 'SKIP') {
          const [code, ...rest] = String(ev.data.message || '').split('|');
          // vừa bấm nộp rồi qato chuyển trang, lần mở lại báo "đã làm" → tính là đã nộp
          if (code === 'done' && takeMark(prev)) cnt = 1; else note = NOTE[code] || rest.join('|') || code;
          if (code === 'msg') note = rest.join('|');
        }
        if (type === 'NO_TASKS') note = 'không còn phiếu';
        clearMarks();
        return go(step(prev, cnt, note), prev);
      }
      const doneTotal = (prev.doneTotal || 0) + n;
      // Hàng đợi nhiều MSSV: xong (hoặc không còn phiếu) → tự tải lại trang khảo sát và điền MSSV kế tiếp
      if ((type === 'DONE' || type === 'NO_TASKS') && prev.active && Array.isArray(prev.queue) && prev.queue.length) {
        const [sid, ...queue] = prev.queue;
        const doneSids = [...(prev.doneSids || []), prev.sid];
        chrome.storage.local.set({ autoSurvey: { ...prev, sid, queue, doneSids, doneTotal, active: true, justFinished: false } }, () => {
          showToast('Xong ' + prev.sid + ' → chuyển sang ' + sid + ' (còn ' + queue.length + ' MSSV sau).', '#2563eb');
          setTimeout(() => { window.location.href = location.origin + '/Surveys/Course?surveyID=1'; }, 1500);
        });
        return;
      }
      if (type === 'DONE') {
        chrome.storage.local.set(
          { autoSurvey: { ...prev, doneTotal, doneSids: [...(prev.doneSids || []), prev.sid], active: false, justFinished: true } },
          () => window.location.reload()
        );
      } else if (type === 'NO_TASKS') {
        chrome.storage.local.set({
          autoSurvey: { ...prev, doneSids: [...(prev.doneSids || []), prev.sid], active: false, justFinished: false }
        });
        showToast('Tat ca cac mon da hoan thanh (khong con Go to survey).', '#2563eb');
      } else if (type === 'STOPPED' || type === 'ERROR') {
        chrome.storage.local.set({
          autoSurvey: { ...prev, active: false, justFinished: false, lastError: String(ev.data.message || type), lastErrorAt: Date.now() }
        });
        if (ev.data.message) showToast(ev.data.message, '#dc2626');
      }
    });
  });
})();
