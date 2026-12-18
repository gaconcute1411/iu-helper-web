(function () {
  if (window.top !== window.self) return;

  let running = false;
  let stopFlag = false;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (d, s) => Array.from(d.querySelectorAll(s));
  const fire = (w, el, evs) => evs.forEach((n) => el.dispatchEvent(new w.Event(n, { bubbles: true })));
  const notify = (type, message) => window.postMessage({ source: 'HCMIU_EXT_EVT', type, message }, '*');

  const setSelectValue = (sel, target) => {
    if (!sel || !target) return;
    const opts = Array.from(sel.options);
    const hit =
      opts.find((o) => o.value.trim() === target || o.text.trim() === target) ||
      opts.find((o) => o.text.includes(target) || o.value.includes(target));
    if (hit) {
      sel.value = hit.value;
      fire(window, sel, ['input', 'change']);
      if (window.jQuery) window.jQuery(sel).val(hit.value).trigger('change');
    }
  };

  const handleEntryPage = async (cfg) => {
    const selects = $(document, 'select').filter((el) => el.offsetParent !== null);
    const sidInput = $(document, 'input[type="text"], input:not([type])').find(
      (el) => el.offsetParent !== null && !el.disabled
    );
    const continueBtn = $(document, 'button, input, a').find(
      (el) => el.offsetParent !== null && /^(continue|tiếp tục|next)$/i.test((el.value || el.innerText || '').trim())
    );

    if (!sidInput || !continueBtn) {
      running = false;
      notify('ERROR', 'Khong tim thay o nhap Student ID hoac nut Continue.');
      return;
    }

    if (selects[0] && cfg.year) setSelectValue(selects[0], cfg.year);
    await sleep(250);
    if (selects[1] && cfg.sem) setSelectValue(selects[1], cfg.sem);
    await sleep(250);

    sidInput.focus();
    sidInput.value = cfg.sid;
    fire(window, sidInput, ['input', 'change', 'keyup', 'blur']);
    if (window.jQuery) window.jQuery(sidInput).val(cfg.sid).trigger('input').trigger('change');

    await sleep(300);
    continueBtn.click();

    const startHref = window.location.href;
    await sleep(5000);
    if (window.location.href === startHref) {
      running = false;
      notify('ERROR', 'Trang khong chuyen sau khi bam Continue. Kiem tra lai hoc ky hoac MSSV.');
    }
  };

  const createPanel = (total, par) => {
    const old = document.getElementById('hcmiu-auto-panel');
    if (old) old.remove();
    par = Math.max(1, par || 1);
    const panel = document.createElement('div');
    panel.id = 'hcmiu-auto-panel';
    panel.style.cssText =
      'position:fixed;right:12px;bottom:12px;width:' + (par > 1 ? 960 : 740) + 'px;max-width:calc(100vw - 24px);height:540px;z-index:2147483646;background:#fff;border:2px solid #1e3a8a;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.28);display:flex;flex-direction:column;font-family:Segoe UI,Arial,sans-serif;overflow:hidden;';
    panel.innerHTML =
      '<div style="background:#1e3a8a;color:#fff;padding:8px 10px;display:flex;align-items:center;gap:8px;font-size:13px">' +
      '<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">IU Helper · ' + total + ' giảng viên · ' + (par > 1 ? par + ' khung chạy song song' : 'chạy lần lượt') + '</span>' +
      '<button id="hap-stop" style="background:#dc2626;color:#fff;border:0;padding:4px 10px;border-radius:4px;cursor:pointer">Dừng</button>' +
      '</div>' +
      '<div id="hap-lanes" style="flex:1;display:grid;grid-template-columns:repeat(' + par + ',1fr);gap:4px;background:#e5e7eb;min-height:0"></div>' +
      '<div id="hap-log" style="height:95px;overflow:auto;background:#0f172a;color:#e2e8f0;padding:6px 8px;font:12px Consolas,monospace"></div>';
    document.body.appendChild(panel);
    const box = panel.querySelector('#hap-lanes'), logEl = panel.querySelector('#hap-log');
    const lanes = [];
    for (let k = 0; k < par; k++) {
      const col = document.createElement('div');
      col.style.cssText = 'display:flex;flex-direction:column;min-width:0;background:#fff';
      col.innerHTML = '<div style="padding:3px 6px;font-size:12px;background:#eff6ff;color:#1e3a8a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div><iframe style="flex:1;width:100%;border:0"></iframe>';
      box.appendChild(col);
      lanes.push({ titleEl: col.firstChild, frame: col.querySelector('iframe') });
    }
    panel.querySelector('#hap-stop').onclick = () => {
      stopFlag = true;
      notify('STOPPED', 'Đã dừng theo yêu cầu.');
    };
    const addLog = (msg) => {
      const line = document.createElement('div');
      line.textContent = msg;
      logEl.appendChild(line);
      logEl.scrollTop = logEl.scrollHeight;
    };
    return { panel, lanes, addLog };
  };

  const runSurveyFill = (w, d, onlyMiss, forceAll, rating, agreement) => {
    const J = w.jQuery;
    const Q = 'input[type="radio"]';
    const headers = $(d, 'tr, div, p, h1, h2, h3, h4').filter((e) => {
      if (e.offsetParent === null) return false;
      const t = (e.innerText || '').trim();
      return /^\[\d+\]/.test(t) && t.length >= 10 && t.length < 250;
    });

    const getQNum = (el) => {
      let p = el.offsetParent ? el : el.parentElement;
      while (p && p !== d.body) {
        const m = (p.innerText || '').match(/(?:Question|Câu)\s+\d+/gi);
        if (m) {
          if (m.length === 1) return parseInt(m[0].replace(/\D+/g, ''), 10);
          return 0;
        }
        p = p.parentElement;
      }
      return 0;
    };

    const isOptional = (el, force) => {
      if (force) return false;
      const qn = getQNum(el);
      if (qn >= 1 && qn <= 17) return false;
      const p = el.offsetParent ? el : el.parentElement;
      if (!p) return false;
      const y = p.getBoundingClientRect().top;
      const above = headers
        .map((h) => ({ h, b: h.getBoundingClientRect().bottom }))
        .filter((x) => x.b <= y + 10)
        .sort((a, b) => b.b - a.b);
      if (!above.length) return false;
      const nearestBottom = above[0].b;
      const closestGroup = above.filter((x) => Math.abs(x.b - nearestBottom) <= 15);
      return closestGroup.some((x) => /optional|if any|nếu có|không bắt buộc/i.test(x.h.innerText || ''));
    };

    const setSlider = (el, val) => {
      try {
        if (el.tagName === 'INPUT') {
          el.value = String(val);
          fire(w, el, ['input', 'change']);
          if (J) J(el).val(String(val)).trigger('input').trigger('change');
        } else if (J) {
          const $e = J(el);
          $e.slider('value', val);
          const opt = $e.slider('option');
          if (opt && typeof opt.slide === 'function') opt.slide(null, { value: val });
          if (opt && typeof opt.change === 'function') opt.change(null, { value: val });
        }
      } catch {}
    };

    const getSlider = (el) => {
      try {
        return el.tagName === 'INPUT' ? Number(el.value || 0) : Number(J(el).slider('value') || 0);
      } catch {
        return 0;
      }
    };

    const sliders = [...$(d, 'input[type="range"]'), ...(J ? $(d, '.ui-slider') : [])].filter(
      (e) => !isOptional(e, forceAll)
    );
    let unmatched = 0;
    sliders.forEach((el) => {
      if (onlyMiss && getSlider(el) === rating) return;
      setSlider(el, rating);
      if (getSlider(el) !== rating) unmatched++;
    });

    const groupMap = new Map();
    $(d, Q).forEach((el) => {
      let p = el.parentElement;
      while (p && p !== d.body && $(p, Q).length < 2) p = p.parentElement;
      if (p) groupMap.set(p, [...(groupMap.get(p) || []), el]);
    });

    const groups = Array.from(groupMap.values()).filter((arr) => !isOptional(arr[0], forceAll));
    groups.forEach((arr) => {
      const labels = arr.map((el) => el.value.trim());
      let idx = iuSurveyRatings.optionIndex(labels, rating, agreement);
      if (idx < 0 && !labels.every((v) => /^\d+$/.test(v))) {
        idx = iuSurveyRatings.optionIndex(arr.map((el) => [...(el.labels || [])].map((l) => l.textContent.trim()).join(' ')), rating, agreement);
      }
      const target = arr[idx];
      if (!target) { if (!arr.some((el) => el.checked)) unmatched++; return; }
      if (!target.checked) {
        target.click();
        if (!target.checked) { target.checked = true; fire(w, target, ['change']); }
        if (J) J(target).trigger('change');
      }
      if (!target.checked) unmatched++;
    });

    // Không tự tạo ý kiến hoặc câu trả lời thông tin.
    const texts = $(d, 'textarea').filter(
      (e) => e.offsetParent !== null && !e.disabled && !e.readOnly && !isOptional(e, false)
    );
    const mSl = sliders.filter((e) => getSlider(e) < 1).length;
    const mRd = groups.filter((a) => !a.some((k) => k.checked)).length;
    const mTx = texts.filter((e) => !e.value.trim()).length;
    return { sl: sliders.length, rd: groups.length, tx: texts.length, miss: mSl + mRd + mTx + unmatched };
  };

  const findButton = (w, d, regex, exclude, fallbackSubmit) => {
    const isVis = (e) => {
      if (!e || e === exclude) return false;
      const cs = w.getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      const rc = e.getBoundingClientRect();
      return rc.width > 0 && rc.height > 0;
    };
    const list = $(d, 'input, button, a, [role="button"]').filter(isVis);
    const exact = list.find((e) => regex.test((e.value || e.innerText || e.textContent || '').trim()));
    if (exact || !fallbackSubmit) return exact || null;
    return list.find((e) => /submit|gửi|nộp/i.test((e.value || e.innerText || e.id || e.name || '').trim())) || null;
  };

  const handleListPage = async (cfg) => {
    const cfgPar = cfg && cfg.par;
    const tasks = $(document, 'a')
      .filter((a) => /^go to survey$/i.test((a.innerText || '').trim()) && a.href && !a.href.startsWith('javascript:'))
      .map((a) => {
        const cells = Array.from(a.closest('tr')?.cells || []);
        const name = (cells[0]?.innerText || a.href).trim();
        const codes = [...new Set(cells.flatMap((c) => (c.innerText || '').toUpperCase().match(/\b[A-Z]{2,8}\d{2,5}IU\b/g) || []))];
        return { name, url: a.href, code: codes.length === 1 ? codes[0] : '' };
      });
    const { rating, agreement, byCourse } = cfg.surveyRatings;
    if (Object.keys(byCourse).length && tasks.some((task) => !task.code)) {
      running = false;
      return notify('ERROR', 'Không xác định được mã môn để áp dụng mức đánh giá riêng; chưa điền phiếu.');
    }

    if (!tasks.length) {
      running = false;
      notify('NO_TASKS');
      return;
    }

    const par = Math.max(1, Math.min(3, Number(cfgPar) || 1));
    const { panel, lanes, addLog } = createPanel(tasks.length, Math.min(par, tasks.length));
    let next = 0, doneCount = 0, failed = false, lastSubmitAt = 0, serial = par === 1, guarded = false;
    // 3.3.2 – qato thật: nút Submit gửi CHỈ câu trả lời (không có mã môn/giảng viên); máy chủ ghi cho "phiếu mở gần nhất"
    // trong phiên. Vì vậy 3 khung vẫn mở + điền song song, nhưng mọi lần MỞ trang phiếu và mọi lần [mở lại đúng phiếu → Nộp]
    // đi qua MỘT hàng đợi, để không khung nào chen vào giữa lúc khung khác đang nộp.
    // Khoá đọc/ghi: mở trang phiếu = "đọc" (nhiều khung cùng mở được), [mở lại + Nộp] = "ghi" (một mình, không ai mở trang chen vào).
    const rw = { r: 0, w: false, rq: [], wq: [] };
    const pump = () => {
      if (rw.w) return;
      if (rw.wq.length) { if (rw.r === 0) { rw.w = true; rw.wq.shift()(); } return; }   // ưu tiên lượt nộp đang chờ
      while (rw.rq.length) { rw.r++; rw.rq.shift()(); }
    };
    const shared = async (fn) => { await new Promise((res) => { rw.rq.push(res); pump(); }); try { return await fn(); } finally { rw.r--; pump(); } };
    const locked = async (fn) => { await new Promise((res) => { rw.wq.push(res); pump(); }); try { return await fn(); } finally { rw.w = false; pump(); } };
    // An toàn: chỉ chạy song song khi phiếu tự mang mã khảo sát của nó (ô ẩn / action của form).
    // Nếu qato giữ "phiếu đang làm" trong phiên đăng nhập thì mở 2 phiếu cùng lúc có thể ghi nhầm → tự về chạy lần lượt.
    let probeDone; const probe = new Promise((r) => (probeDone = r));
    const selfContained = (d, url) => {
      try {
        const ids = [...new URL(url, location.href).searchParams.values()].filter((v) => v && v.length >= 1);
        if (!ids.length) return false;
        const forms = $(d, 'form');
        const vals = $(d, 'form input[type="hidden"]').map((e) => e.value);
        return ids.every((v) => vals.includes(v) || forms.some((f) => (f.getAttribute('action') || '').includes(v)));
      } catch { return false; }
    };
    const fail = (msg) => { if (!failed) { failed = true; stopFlag = true; notify('ERROR', msg); } return false; };
    // Giãn cách: không gửi 2 phiếu trong vòng 1,5 giây (dù chạy song song)
    const submitGap = async () => { for (;;) { const wait = lastSubmitAt + 1500 - Date.now(); if (wait <= 0) break; await sleep(wait + Math.random() * 200); } lastSubmitAt = Date.now(); };
    const doTask = async (frame, titleEl, tk, i, lane) => {
      if (stopFlag) return null;
      titleEl.textContent = (lane + 1) + ' · (' + (i + 1) + '/' + tasks.length + ') ' + tk.name;
      addLog('Mo (' + (i + 1) + '/' + tasks.length + '): ' + tk.name);

      const load = () => new Promise((res) => {
        let done = false;
        const finish = () => {
          if (!done) {
            done = true;
            res();
          }
        };
        frame.onload = finish;
        frame.src = tk.url;
        setTimeout(finish, 12000);
      });
      if (par > 1) await shared(load); else await load();

      let ready = false;
      for (let k = 0; k < 40 && !ready; k++) {
        if (stopFlag) return null;
        try {
          const d = frame.contentDocument;
          if (d && d.readyState === 'complete' && d.querySelector('.ui-slider, input[type="range"], input[type="radio"]')) {
            ready = true;
          }
        } catch {}
        if (!ready) await sleep(300);
      }

      if (stopFlag) return null;
      if (!ready) {
        if (lane === 0 && i === 0) { serial = true; probeDone(); }
        addLog('Loi: khong tai duoc form cua ' + tk.name);
        return fail('Dung tai ' + tk.name + ' do khong tai duoc form.');
      }

      const w = frame.contentWindow;
      const d = frame.contentDocument;
      if (lane === 0 && i === 0 && !serial) {
        if (!selfContained(d, tk.url)) { guarded = true; addLog('qato nhớ phiếu theo phiên → ' + par + ' khung vẫn mở + điền cùng lúc; bước Nộp xếp hàng, mở lại đúng phiếu ngay trước khi nộp.'); }
        probeDone();
      }
      await sleep(1000);
      let lastAlert = '';
      let navigated = false;

      try {
        w.alert = (m) => {
          lastAlert = String(m);
          addLog('Alert: ' + lastAlert);
        };
        w.confirm = () => true;
      } catch {}

      const score = Object.hasOwn(byCourse, tk.code) ? byCourse[tk.code] : rating;
      let st = runSurveyFill(w, d, false, false, score, agreement);
      for (let r = 1; r <= 3 && st.miss > 0; r++) {
        addLog('Thieu ' + st.miss + ' cau, kiem tra bu lan ' + r + '...');
        await sleep(400);
        st = runSurveyFill(w, d, true, false, score, agreement);
      }

      // qato tự kiểm tra (getCurrentSolutionObjectCourseEval): câu 1–17 bắt buộc, kể cả câu trợ giảng đầu tiên dù ghi "if any".
      const pageCheck = () => {
        try {
          if (typeof w.getCurrentSolutionObjectCourseEval === 'function' && typeof w.getCurrentJsFormObject === 'function') {
            const a = w.getCurrentSolutionObjectCourseEval(w.getCurrentJsFormObject());
            return typeof a === 'string' ? a : 'ok';
          }
        } catch {}
        return null;
      };
      if (pageCheck() === 'unanswerRadianQuestion') {
        addLog('qato con cau bat buoc (vd tro giang) → dien not truoc khi nop');
        st = runSurveyFill(w, d, true, true, score, agreement);
        await sleep(300);
      }
      addLog('Kiem tra: ' + st.sl + ' truot, ' + st.rd + ' chon, ' + st.tx + ' o chu, thieu ' + st.miss + (pageCheck() ? ' · qato: ' + pageCheck() : ''));
      if (st.miss > 0) {
        return fail('Van thieu cau bat buoc o ' + tk.name);
      }

      for (let subTry = 1; subTry <= 2 && !navigated; subTry++) {
        if (stopFlag) return null;
        lastAlert = '';
        w.scrollTo(0, d.body.scrollHeight);

        let submitBtn = null;
        for (let k = 0; k < 10 && !submitBtn; k++) {
          submitBtn = findButton(w, d, /^(submit|gửi|nộp|nộp bài|hoàn thành)$/i, null, true);
          if (!submitBtn) await sleep(300);
        }

        if (!submitBtn) {
          addLog('Khong tim thay nut Submit.');
          return fail('Khong tim thay nut Submit o ' + tk.name);
        }

        const thanked = () => /thank/i.test(lastAlert);
        const submitOnce = async () => {
          frame.onload = () => {
            navigated = true;
          };
          if (guarded) {
            // Mở lại ĐÚNG phiếu này để phiên qato trỏ về nó (không đụng gì tới phiếu đang điền trong khung)
            const r = await fetch(tk.url, { credentials: 'include', cache: 'no-store' });
            if (!r.ok) throw new Error('mo lai phieu loi ' + r.status);
          }
          addLog('Bam Submit lan ' + subTry + ' (' + submitBtn.tagName + ')...');
          await submitGap();
          submitBtn.click();
          if (!guarded) await sleep(1200);

          if (!navigated && !thanked() && !lastAlert) {
            await sleep(300);
            const okBtn = findButton(w, d, /^(ok|yes|confirm|đồng ý|xác nhận)$/i, submitBtn, false);
            if (okBtn) okBtn.click();
          }

          for (let k = 0; k < 25 && !navigated; k++) {
            try {
              const href = frame.contentWindow.location.href;
              if (href && !href.includes('Student')) navigated = true;
            } catch {}
            if (lastAlert && !thanked()) break;       // qato báo thiếu câu → ra khỏi hàng đợi, điền bù rồi nộp lại
            if (!navigated) await sleep(300);
          }
          if (thanked() && !navigated) for (let k = 0; k < 14 && !navigated; k++) await sleep(300);   // chờ trang chuyển xong rồi mới nhả hàng đợi
          if (thanked()) navigated = true;
        };
        try {
          if (guarded) await locked(submitOnce); else await submitOnce();
        } catch (e) {
          addLog('Loi khi nop: ' + (e && e.message));
        }

        if (!navigated && lastAlert) {
          addLog('Bi chan boi Alert, quet bu tat ca cau con trong...');
          st = runSurveyFill(w, d, true, true, score, agreement);
          if (st.miss) return fail('Còn câu chưa có lựa chọn phù hợp ở ' + tk.name);
          await sleep(400);
        }
      }

      if (stopFlag) return null;
      if (!navigated) {
        addLog('Dung: chua nop duoc ' + tk.name);
        return fail('Chua nop duoc ' + tk.name + '. Kiem tra khung duoi.');
      }

      addLog('Da nop xong: ' + tk.name);
      doneCount++;
      await sleep(700);
      return true;
    };
    if (serial) probeDone();
    await Promise.all(lanes.map(async ({ frame, titleEl }, lane) => {
      if (lane > 0) {
        await probe;
        if (serial) { titleEl.textContent = (lane + 1) + ' · nghỉ (chạy lần lượt)'; return; }
        await sleep(lane * 1500);   // các khung bắt đầu lệch nhau
      }
      while (!stopFlag && next < tasks.length) {
        const i = next++;
        const r = await doTask(frame, titleEl, tasks[i], i, lane);
        if (lane === 0) probeDone();
        if (r !== true) break;
      }
      if (lane === 0) probeDone();
      titleEl.textContent = (lane + 1) + ' · ' + (stopFlag ? 'dừng' : 'xong');
    }));


    if (guarded && !stopFlag && !failed) {
      let left = [];
      try {
        left = await locked(async () => {
          const r = await fetch(location.href, { credentials: 'include', cache: 'no-store' });
          const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
          return [...doc.querySelectorAll('a')].filter((a) => /^go to survey$/i.test((a.textContent || '').trim()) && a.getAttribute('href'))
            .map((a) => ({ name: (a.closest('tr')?.cells?.[0]?.textContent || a.getAttribute('href')).trim(), url: new URL(a.getAttribute('href'), location.href).href }));
        });
      } catch { left = []; }
      if (left.length) {
        addLog('Kiem tra lai danh sach: con ' + left.length + ' phieu chua duoc ghi nhan → lam bu tung phieu.');
        const L = lanes[0];
        doneCount = Math.max(0, doneCount - left.length);   // các phiếu này trước đó tưởng đã nộp – đếm lại khi làm bù xong
        for (let k = 0; k < left.length && !stopFlag; k++) { const r = await doTask(L.frame, L.titleEl, left[k], k, 0); if (r !== true) break; }
      } else addLog('Kiem tra lai danh sach: da ghi nhan du ' + tasks.length + ' phieu.');
    }
    running = false;
    if (!stopFlag && !failed) {
      panel.remove();
      notify('DONE', String(doneCount));
    }
  };

  // ---------------- 3.4: phiếu MỘT TRANG (Chất lượng dịch vụ, Sinh viên năm nhất và phiếu qato cùng khuôn) ----------------
  // qato 17/12/2026: trang nhập = form POST (studentID + Year + nút submit "Go to Survey"); lỗi hiện ở dòng chữ đỏ.
  // Phiếu = Knockout (biến toàn cục `form`): câu đánh giá bmatrix1 (radio 1–5, value "[, k]"), câu chọn bmatrix3, ô chọn nhiều
  // bcheckbox, ô chữ bparagraph. Nút Submit gọi Submit…Survey() → tự kiểm (getCurrentSolutionObject…) → confirm → AJAX đồng bộ
  // → alert cảm ơn → chuyển về /Surveys.
  // Nguyên tắc: câu ĐÁNH GIÁ (thang điểm / đồng ý) dùng mức khách xác nhận; câu THÔNG TIN về bản thân (kênh biết trường,
  // hiểu ngành, khó khăn, thu nhập, …) KHÔNG tự bịa — chỉ điền theo câu trả lời bạn đặt sẵn (chạy 1 MSSV), còn lại để trống
  // nếu qato không bắt buộc, hoặc dừng lại tô đỏ để bạn tự chọn rồi bấm Tiếp tục.
  const KIND = {
    course: { url: '/Surveys/Course?surveyID=1', label: 'Đánh giá môn học' },
    service: { url: '/Surveys/StudentServiceQualitySurvey?surveyID=5', path: /studentservicequalitysurvey/, label: 'Chất lượng dịch vụ', fn: /service|quality/i },
    firstyear: { url: '/Surveys/FirstYearSurvey', path: /firstyearsurvey/, label: 'Sinh viên năm nhất', fn: /firstyear/i }
  };
  const U = (v) => { try { return typeof v === 'function' ? v() : v; } catch { return v; } };
  const pageText = (d) => ((d.body && d.body.innerText) || '').replace(/\s+/g, ' ');
  const koQs = (w) => {
    try {
      const ko = w.ko, f = w.form;
      if (!ko || !f || !f.pages) return null;
      const qs = [];
      ko.unwrap(f.pages).forEach((p) => ko.unwrap(p.questions).forEach((q) => qs.push(q)));
      return qs.length ? qs : null;
    } catch { return null; }
  };
  const qOf = (w, el) => { try { const c = w.ko && w.ko.contextFor(el); return (c && c.question) || null; } catch { return null; } };
  const qTitle = (q) => String(U(q.title) || '');
  const qCols = (q) => (U(q.column) || []).map((c) => String(U(c && c.svalue) == null ? '' : U(c.svalue)).trim());
  const AGREE = /agree|đồng ý|satisf|hài lòng|excellent|xuất sắc|very good|rất tốt|\bgood\b|\btốt\b|poor|\bkém\b|neutral|trung lập|bình thường|average|trung bình/i;
  // Kiểu câu radio: 'rate' (thang số), 'likert' (đồng ý / hài lòng bằng chữ), 'fact' (thông tin – không tự điền)
  const radioKind = (cols) => {
    if (cols.length >= 3 && cols.every((c) => /^\d+$/.test(c))) return 'rate';
    if (cols.length >= 3 && cols.filter((c) => AGREE.test(c)).length >= 3) return 'likert';
    return 'fact';
  };
  // Câu trả lời đặt sẵn cho phiếu năm nhất (khớp theo nội dung lựa chọn, không theo thứ tự)
  const FY_RX = {
    search: /internet|search|tìm kiếm/i, social: /social|facebook|youtube|tiktok|mạng xã hội/i, family: /friend|family|bạn bè|người thân/i,
    teacher: /high school|teacher|THPT/i, fair: /counsel|fair|tư vấn|ngày hội/i, alumni: /alumni|cựu sinh viên/i, pub: /publication|ấn phẩm|brochure|tài liệu tuyển sinh/i,
    m0: /no knowledge|không biết gì/i, m1: /very little|rất ít/i, m2: /basic|cơ bản/i, m3: /fairly|khá/i, m4: /very good understanding|rất rõ|rất tốt/i,
    academic: /academic|học vụ|học tập/i, research: /research|nghiên cứu/i, dorm: /accommodation|dormitory|ký túc|chỗ ở/i,
    money: /financ|tuition|học phí|tài chính/i, transport: /transport|đi lại|giao thông/i, other: /^\s*other|khác/i
  };
  const fyKeysFor = (title, fy) => {
    if (!fy) return null;
    if (/channel|learn about|biết đến/i.test(title)) return (fy.ch || []).slice(0, 3);
    if (/understand|hiểu/i.test(title)) return fy.mj ? [fy.mj] : [];
    if (/difficult|khó khăn/i.test(title)) return fy.df || [];
    return null;
  };
  const markOk = (cfg, kind) => { try { localStorage.setItem('iu_svy_ok', JSON.stringify({ sid: cfg.sid, kind, t: Date.now() })); } catch {} };

  const singleBanner = () => {
    let el = document.getElementById('iu-svy-one');
    if (!el) {
      el = document.createElement('div');
      el.id = 'iu-svy-one';
      el.style.cssText = 'position:fixed;right:12px;top:12px;width:380px;max-width:calc(100vw - 24px);z-index:2147483646;background:#fff;border:2px solid #1e3a8a;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.28);font:13px Segoe UI,Arial,sans-serif;overflow:hidden';
      el.innerHTML = '<div style="background:#1e3a8a;color:#fff;padding:7px 10px;display:flex;gap:8px;align-items:center"><b style="flex:1" id="iu-svy-h"></b><button id="iu-svy-stop" style="background:#dc2626;color:#fff;border:0;padding:3px 9px;border-radius:4px;cursor:pointer">Dừng</button></div>' +
        '<div id="iu-svy-msg" style="padding:8px 10px;color:#0f172a"></div><div id="iu-svy-btns" style="padding:0 10px 8px;display:none;gap:6px"></div>' +
        '<div id="iu-svy-log" style="max-height:120px;overflow:auto;background:#0f172a;color:#e2e8f0;padding:5px 8px;font:12px Consolas,monospace"></div>';
      document.body.appendChild(el);
      el.querySelector('#iu-svy-stop').onclick = () => { stopFlag = true; notify('STOPPED', 'Đã dừng theo yêu cầu.'); };
    }
    const log = (m) => { const l = document.createElement('div'); l.textContent = m; const b = el.querySelector('#iu-svy-log'); b.appendChild(l); b.scrollTop = b.scrollHeight; };
    return { el, log, head: (t) => (el.querySelector('#iu-svy-h').textContent = t), msg: (t) => (el.querySelector('#iu-svy-msg').textContent = t) };
  };

  // Điền phiếu Knockout. Trả về danh sách câu bắt buộc còn trống mà tiện ích KHÔNG tự trả lời (câu thông tin).
  const fillSingle = (w, d, kind, cfg, log) => {
    const qs = koQs(w);
    const radios = $(d, 'input[type="radio"]'), boxes = $(d, 'input[type="checkbox"]');
    const byQ = new Map();
    radios.forEach((el) => { const q = qOf(w, el) || el.name || el.parentElement; byQ.set(q, [...(byQ.get(q) || []), el]); });
    let rated = 0, liked = 0, preset = 0, unsupported = 0;
    const factQs = [];
    const { rating, agreement } = cfg.surveyRatings;
    byQ.forEach((els, q) => {
      const model = q && typeof q === 'object' && 'answer' in q ? q : null;
      const btype = model ? String(U(model.btype) || '') : '';
      if (btype && !/^bmatrix/.test(btype)) return;
      const cols = model ? qCols(model) : els.map((e) => (e.value.match(/,\s*(.*?)\]$/) || [0, e.value])[1].trim());
      const already = model ? String(U(model.answer) || '') !== '' : els.some((e) => e.checked);
      const k = radioKind(cols);
      if (k === 'fact') { factQs.push({ q: model, els, title: model ? qTitle(model) : '' }); return; }
      const idx = iuSurveyRatings.optionIndex(cols, rating, agreement);
      if (idx < 0) { if (!already) unsupported++; return; }
      const target = els.find((e) => (e.value.match(/,\s*(.*?)\]$/) || [0, e.value])[1].trim() === cols[idx]);
      if (!target) { unsupported++; return; }
      if (target.checked && already) return;
      if (target) { target.click(); if (!target.checked) { target.checked = true; fire(w, target, ['click', 'change']); } }
      if (model && String(U(model.answer) || '') === '' && target) { try { model.answer(target.value); } catch {} }
      if (k === 'rate') rated++; else liked++;
    });
    // Ô chọn nhiều (thông tin về bạn): chỉ theo câu trả lời đặt sẵn
    const boxQ = new Map();
    boxes.forEach((el) => { const q = qOf(w, el); if (q) boxQ.set(q, [...(boxQ.get(q) || []), el]); });
    boxQ.forEach((els, q) => {
      const keys = kind === 'firstyear' && cfg.fyApply ? fyKeysFor(qTitle(q), cfg.fy) : null;
      if (!keys || !keys.length) return;
      keys.forEach((key) => {
        const rx = FY_RX[key]; if (!rx) return;
        const el = els.find((e) => rx.test(e.value)); if (el && !el.checked) { el.click(); preset++; }
      });
    });
    // Câu chọn một là thông tin (vd "Có/Không", số giờ) – theo đặt sẵn nếu khớp, còn lại để bạn chọn
    factQs.forEach((f) => {
      const keys = kind === 'firstyear' && cfg.fyApply ? fyKeysFor(f.title, cfg.fy) : null;
      if (!keys || !keys.length || (f.q && String(U(f.q.answer) || ''))) return;
      const rx = FY_RX[keys[0]]; const el = rx && f.els.find((e) => rx.test(e.value) || rx.test((e.parentElement && e.parentElement.textContent) || ''));
      if (el) { el.click(); preset++; }
    });
    log('Điền: ' + rated + ' câu theo mức đánh giá đã chọn' + (liked ? ', ' + liked + ' câu đồng ý' : '') + (preset ? ', ' + preset + ' lựa chọn đặt sẵn' : '') + (factQs.length ? ', ' + factQs.length + ' câu thông tin để bạn chọn' : ''));
    // Câu còn thiếu mà qato bắt buộc (theo đúng luật tu-Form.js: mọi bmatrix1, bmatrix3 trừ "special learning needs")
    const miss = [];
    if (qs) qs.forEach((q) => {
      const bt = String(U(q.btype) || '');
      if (!/^bmatrix[13]$/.test(bt) || String(U(q.answer) || '') !== '') return;
      if (bt === 'bmatrix3' && /special learning needs/i.test(qTitle(q))) return;
      miss.push(q);
    });
    else byQ.forEach((els, q) => { if (!els.some((e) => e.checked)) miss.push(q); });
    return { miss, rated, liked, preset, unsupported, facts: factQs.length, total: qs ? qs.length : byQ.size };
  };
  const pageCheckFor = (w, kind) => {
    try {
      const names = Object.keys(w).filter((k) => /^getCurrentSolutionObject/.test(k) && typeof w[k] === 'function');
      const name = names.find((k) => KIND[kind].fn.test(k));
      if (!name || typeof w.getCurrentJsFormObject !== 'function') return null;
      const a = w[name](w.getCurrentJsFormObject());
      return typeof a === 'string' ? a : 'ok';
    } catch { return null; }
  };
  const highlightMiss = (w, d, miss) => {
    let first = null;
    $(d, 'input[type="radio"],select,textarea').forEach((el) => {
      const q = qOf(w, el); if (!q || !miss.includes(q)) return;
      const box = el.closest('.question-content') || el.closest('td') || el.parentElement;
      if (box) { box.style.outline = '3px solid #dc2626'; box.style.outlineOffset = '2px'; if (!first) first = box; }
    });
    if (first) first.scrollIntoView({ block: 'center' });
  };
  const handleSingle = async (cfg, kind) => {
    const K = KIND[kind], ui = singleBanner();
    ui.head('IU Helper · ' + K.label + ' · ' + (cfg.sid || ''));
    for (let k = 0; k < 20 && document.readyState !== 'complete'; k++) await sleep(150);
    await sleep(400);
    const w = window, d = document;
    const text = pageText(d);
    const hasForm = !!(koQs(w) || $(d, 'input[type="radio"]').length >= 3);
    const sidInput = $(d, 'input[name="studentID"], input[name="StudentID"], input[type="text"]').find((e) => e.offsetParent !== null && !e.disabled);
    const goBtn = $(d, 'input[type="submit"], button').find((e) => /go to survey|vào khảo sát|bắt đầu/i.test((e.value || e.innerText || '').trim()));
    const redMsg = $(d, 'tr, td, p, span, div, label').filter((e) => /red/i.test(e.getAttribute('style') || '') || /text-danger|error/i.test(e.className || ''))
      .map((e) => (e.innerText || '').trim()).find((t) => t && t.length < 200) || '';
    const tryKey = 'iu_svy_try_' + kind + '_' + (cfg.sid || '');
    const tries = Number(sessionStorage.getItem(tryKey) || 0);
    const skip = (code, note) => { running = false; ui.msg('Bỏ qua: ' + note); ui.log('Bỏ qua: ' + note); sessionStorage.removeItem(tryKey); setTimeout(() => notify('SKIP', code + '|' + note), 900); };

    if (!hasForm) {
      if (/done the survey|already (done|submitted)|đã (làm|thực hiện|hoàn thành) (phiếu|khảo sát)/i.test(text)) return skip('done', 'MSSV này đã làm phiếu ' + K.label + ' năm nay');
      if (!sidInput && /closed|đã đóng|chưa mở|not (yet )?open|hết hạn|expired/i.test(text)) return skip('closed', 'qato đang đóng đợt ' + K.label);
      if (sidInput && goBtn) {
        if (tries >= 1 && redMsg) return skip('msg', 'qato báo: ' + redMsg.slice(0, 140));
        if (tries >= 2) return skip('msg', 'đã gửi MSSV 2 lần mà không mở được phiếu');
        sessionStorage.setItem(tryKey, String(tries + 1));
        const yr = $(d, 'select').find((s) => /year|năm/i.test((s.name || '') + (s.id || '')));
        if (yr) { const best = Array.from(yr.options).map((o) => o.value).filter((v) => /^\d{4}$/.test(v)).sort().pop(); if (best) setSelectValue(yr, best); }
        sidInput.value = cfg.sid; fire(w, sidInput, ['input', 'change']);
        ui.msg('Mở phiếu cho ' + cfg.sid + '…'); ui.log('Nhập MSSV ' + cfg.sid + ' → Go to Survey');
        await sleep(500);
        if (stopFlag) { running = false; return; }
        goBtn.click();                                    // form POST → trang tải lại, IU Helper tự chạy tiếp
        await sleep(15000);
        if (location.pathname.toLowerCase().match(K.path) && !koQs(w)) { running = false; notify('ERROR', 'Trang ' + K.label + ' không phản hồi sau khi gửi MSSV.'); }
        return;
      }
      if (/closed|đã đóng|chưa mở/i.test(text)) return skip('closed', 'qato đang đóng đợt ' + K.label);
      running = false;
      return notify('ERROR', 'Không nhận ra trang ' + K.label + ' (không thấy ô MSSV hay phiếu).');
    }

    sessionStorage.removeItem(tryKey);
    ui.msg('Đang điền phiếu…');
    let st = fillSingle(w, d, kind, cfg, ui.log);
    await sleep(500);
    if (st.miss.length) { st = fillSingle(w, d, kind, cfg, () => {}); }
    if (st.unsupported) { running = false; return notify('ERROR', 'Có câu đánh giá không khớp thang 1–5 hoặc mức đồng ý đã chọn; chưa nộp phiếu.'); }
    // Câu bắt buộc là câu thông tin → chờ bạn chọn
    while (st.miss.length && !stopFlag) {
      highlightMiss(w, d, st.miss);
      ui.msg('Còn ' + st.miss.length + ' câu bắt buộc hỏi thông tin về bạn (tô đỏ). IU Helper không tự bịa câu trả lời — bạn chọn rồi bấm ▶ Tiếp tục.');
      notify('PAUSE', String(st.miss.length));
      const b = ui.el.querySelector('#iu-svy-btns'); b.style.display = 'flex';
      b.innerHTML = '<button id="iu-svy-go" style="background:#16a34a;color:#fff;border:0;padding:5px 12px;border-radius:4px;cursor:pointer">▶ Tiếp tục nộp</button><button id="iu-svy-skip" style="background:#e5e7eb;border:0;padding:5px 12px;border-radius:4px;cursor:pointer">⏭ Bỏ qua phiếu này</button>';
      const ans = await new Promise((r) => { b.querySelector('#iu-svy-go').onclick = () => r('go'); b.querySelector('#iu-svy-skip').onclick = () => r('skip'); });
      b.style.display = 'none';
      if (ans === 'skip') return skip('user', 'bạn chọn bỏ qua phiếu ' + K.label);
      st = fillSingle(w, d, kind, cfg, () => {});
      if (st.unsupported) { running = false; return notify('ERROR', 'Không đối chiếu được mức đánh giá; chưa nộp phiếu.'); }
    }
    if (stopFlag) { running = false; return; }
    const chk = pageCheckFor(w, kind);
    ui.log('Kiểm tra của qato: ' + (chk || 'không có hàm kiểm') + ' · ' + st.total + ' câu');
    if (chk && chk !== 'ok') { running = false; return notify('ERROR', 'qato chưa chấp nhận phiếu ' + K.label + ' (' + chk + ') – xem các câu tô đỏ.'); }

    let lastAlert = '', refused = '';
    w.alert = (m) => { lastAlert = String(m); ui.log('qato: ' + lastAlert); };
    w.confirm = (m) => {
      m = String(m);
      if (/not filled|have not|chưa (điền|trả lời)|bỏ trống|missing/i.test(m)) { refused = m; ui.log('qato hỏi có nộp khi còn câu trống → KHÔNG'); return false; }
      return true;
    };
    w.scrollTo(0, d.body.scrollHeight);
    const btn = findButton(w, d, /^(submit|gửi|nộp|nộp bài|hoàn thành)$/i, null, true) || $(d, '[onclick*="Submit"]').find((e) => e.offsetParent !== null);
    if (!btn) { running = false; return notify('ERROR', 'Không thấy nút Submit trên phiếu ' + K.label + '.'); }
    ui.msg('Nộp phiếu…');
    try { localStorage.setItem('iu_svy_pending', JSON.stringify({ sid: cfg.sid, kind, t: Date.now() })); } catch {}
    btn.click();                                           // qato nộp bằng AJAX đồng bộ: alert cảm ơn đến ngay trong lần bấm
    for (let k = 0; k < 40 && !lastAlert && !refused; k++) await sleep(200);
    if (/thank|cảm ơn/i.test(lastAlert)) {
      markOk(cfg, kind);
      ui.msg('Đã nộp phiếu ' + K.label + ' cho ' + cfg.sid + '.');
      running = false;
      return notify('DONE', '1|' + kind);
    }
    running = false;
    notify('ERROR', 'Chưa nộp được phiếu ' + K.label + (lastAlert ? ': ' + lastAlert : refused ? ' (qato báo còn câu trống)' : '') + '.');
  };

  const start = async (cfg) => {
    if (running) return;
    try { cfg = { ...cfg, surveyRatings: iuSurveyRatings.validate(cfg.surveyRatings) }; }
    catch (err) { return notify('ERROR', err.message); }
    if (cfg.queue?.length) return notify('ERROR', 'Mỗi lần chỉ dùng đánh giá của một MSSV.');
    running = true;
    stopFlag = false;

    const kinds = Array.isArray(cfg.kinds) && cfg.kinds.length ? cfg.kinds : ['course'];
    const kind = kinds[Math.min(Number(cfg.ki) || 0, kinds.length - 1)];
    const path = window.location.pathname.toLowerCase();
    if (kind !== 'course' && KIND[kind]) {
      if (KIND[kind].path.test(path)) await handleSingle(cfg, kind);
      else window.location.href = location.origin + KIND[kind].url;
      return;
    }
    if (path.includes('coursesurvey')) {
      await handleListPage(cfg);
    } else if (path.includes('/surveys/course')) {
      await handleEntryPage(cfg);
    } else {
      window.location.href = location.origin + KIND.course.url;
    }
  };

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'HCMIU_EXT_CMD') return;
    if (ev.data.type === 'RUN') {
      start(ev.data.config || {});
    } else if (ev.data.type === 'STOP') {
      stopFlag = true;
      running = false;
    }
  });
})();