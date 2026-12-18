// IU Helper – chạy trên Edusoft. Hai chế độ:
//   register: đăng ký theo kế hoạch (lọc → kiểm tra → tick → duyệt → lưu)
//   collect : lấy toàn bộ lớp của các môn để xếp lịch (chỉ đọc, không tick)
// Trạng thái lưu trong chrome.storage.local nên chạy tiếp được khi Edusoft tải lại trang (postback).
// Không bao giờ tự tải lại trang để thử lại – chỉ đọc lại DOM.

(() => {
  if (window.__iuLoaded || window.top !== window.self) return;
  window.__iuLoaded = true;

  const DK_URL = location.origin + "/Default.aspx?page=dkmonhoc";
  const SEL_HEADER = "DANH SÁCH MÔN HỌC ĐÃ CHỌN";
  const FILTER_WAIT_MS = 90000, PICK_WAIT_MS = 90000, SAVE_WAIT_MS = 90000, NAV_HANG_MS = 150000;
  const DAY_WORDS = new Set(["hai", "ba", "tư", "năm", "sáu", "bảy", "cn", "mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
  // Vị trí cột mặc định (đối chiếu trang thật): [ô tick, MHBĐ, MH, Tên, NMH, TTH, STC, STCHP, Mã lớp, Sĩ số, CL, TH, Thứ, Tiết BD, ST, Phòng, GV, TG học]
  const DEF_COL = { code: 2, name: 3, nmh: 4, tth: 5, stc: 6, lop: 8, size: 9, cl: 10, day: 12, start: 13, len: 14, room: 15, gv: 16 };

  const hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  const store = {
    async get(k) { if (hasChrome) return (await chrome.storage.local.get(k))[k]; const v = localStorage.getItem(k); return v ? JSON.parse(v) : undefined; },
    async set(k, v) { if (hasChrome) return chrome.storage.local.set({ [k]: v }); localStorage.setItem(k, JSON.stringify(v)); }
  };

  // ---------------- đọc trang ----------------
  // Chữ của trang Edusoft, KHÔNG tính bảng IU Helper (bảng có thể chứa chữ "ngoài thời gian đăng ký" hay mã môn).
  const bodyText = () => {
    if (!document.body) return "";
    const t = document.body.innerText, p = document.getElementById("iu-panel");
    if (!p || p.style.display === "none") return t;
    const pt = p.innerText, i = t.lastIndexOf(pt);
    return i >= 0 ? t.slice(0, i) + t.slice(i + pt.length) : t;
  };
  const isDkPage = () => /page=dkmonhoc/i.test(location.href);
  // "Thoát" theo 4 kiểu chữ Edusoft: Unicode · không dấu · ABC (TCVN3) · VNI
  const isLoggedIn = () => /Thoát|Thoat\b|Tho¸t|Thoaùt/.test(bodyText());
  // Ô chọn font của Edusoft (uni = Unicode, abc, vni, not = không dấu). Tiện ích chỉ đọc đúng chữ ở Unicode.
  const fontSel = () => document.getElementById("selectFont");
  // Kiểu chữ THẬT đang hiện (đọc từ chữ "Thoát" trên trang), không tin giá trị ô chọn – ô có thể đã đổi mà trang chưa đổi.
  const fontMode = () => {
    const t = bodyText();
    if (/Thoát/.test(t)) return "uni";
    if (/Tho¸t/.test(t)) return "abc";
    if (/Thoaùt/.test(t)) return "vni";
    if (/Thoat\b/.test(t)) return "not";
    const f = fontSel(); return f && f.value ? f.value : "uni";
  };
  const FONT_NAME = { abc: "ABC (TCVN3)", vni: "VNI", not: "không dấu" };
  const outOfTime = () => /ngoài thời gian đăng ký/i.test(bodyText());
  const headPart = () => bodyText().split(SEL_HEADER)[0];
  const lines = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);

  function headerEl() {
    const byId = document.querySelector("[id$='lblDaChon']");          // nhãn thật của Edusoft (có khi hiện chữ "lblDaChon")
    if (byId) return byId;
    for (const e of document.querySelectorAll("td,th,div,span,b,strong,h1,h2,h3,h4,p,font")) { const t = e.textContent.trim(); if (t === SEL_HEADER || t === "lblDaChon") return e; }
    return null;
  }
  function colMap() {
    // Tìm hàng tiêu đề có "Tiết BD" để biết thứ tự cột; không thấy thì dùng vị trí mặc định.
    for (const tr of document.querySelectorAll("tr")) {
      const cells = [...tr.children].map((c) => c.innerText.replace(/\s+/g, " ").trim().toLowerCase());
      const iStart = cells.findIndex((c) => c === "tiết bd" || c === "tiet bd" || c === "start");
      if (iStart < 0) continue;
      const find = (...names) => cells.findIndex((c) => names.includes(c));
      const m = {
        code: find("mã mh", "sub code"), name: find("tên môn học", "subject name"), nmh: find("nmh", "gp"),
        tth: find("tth", "pra"), stc: find("stc", "cret"), lop: find("mã lớp", "class code"), size: find("sĩ số", "size"),
        cl: find("cl", "re"), day: find("thứ", "day"), start: iStart, len: find("st"), room: find("phòng", "room"), gv: find("giảng viên", "instructor")
      };
      // Hàng tiêu đề có thể thiếu cột ô tick đầu tiên → bù 1 nếu cần
      const firstData = document.querySelector("input[type=checkbox][id^='chk_']");
      const n = firstData && firstData.closest("tr") ? firstData.closest("tr").children.length : cells.length;
      const shift = n - cells.length === 1 ? 1 : 0;
      for (const k in m) m[k] = m[k] < 0 ? DEF_COL[k] : m[k] + shift;
      return m;
    }
    return DEF_COL;
  }
  function sessionsFromCells(cells, M) {
    const days = lines(cells[M.day]), st = lines(cells[M.start]), ln = lines(cells[M.len]);
    if (!days.length || !days.every((d) => DAY_WORDS.has(d.toLowerCase()))) {
      // dự phòng: dò cột thứ
      for (let i = 0; i < cells.length - 2; i++) {
        const L = lines(cells[i]);
        if (L.length && L.every((x) => DAY_WORDS.has(x.toLowerCase()))) return sessionsFromCells(cells, { day: i, start: i + 1, len: i + 2 });
      }
      return [];
    }
    return days.map((d, k) => [iuNormDay(d), parseInt(st[k] ?? st[st.length - 1], 10), parseInt(ln[k] ?? ln[ln.length - 1], 10)])
      .filter(([d, s, l]) => d && !isNaN(s) && !isNaN(l));
  }
  // Đọc 1 lớp từ dòng có ô tick; gộp thêm các dòng ngay dưới không có ô tick (buổi thứ 2, 3…)
  function classInfo(cb, M) {
    const tr = cb.closest("tr");
    if (!tr) return null;
    const cells = [...tr.children].map((td) => td.innerText);
    const sessions = sessionsFromCells(cells, M);
    let nx = tr.nextElementSibling;
    while (nx && !nx.querySelector("input[type=checkbox]")) {
      const c2 = [...nx.children].map((td) => td.innerText);
      const extra = (() => { for (let i = 0; i < c2.length - 2; i++) { const L = lines(c2[i]); if (L.length && L.every((x) => DAY_WORDS.has(x.toLowerCase()))) return sessionsFromCells(c2, { day: i, start: i + 1, len: i + 2 }); } return []; })();
      if (!extra.length) break;
      sessions.push(...extra);
      nx = nx.nextElementSibling;
    }
    const get = (k) => (cells[M[k]] || "").trim();
    return {
      cb, cells, code: (get("code") || "").toUpperCase(), name: get("name"), group: lines(get("nmh"))[0] || "",
      tth: lines(get("tth"))[0] || "", classCode: get("lop"), cl: get("cl"), size: get("size"),
      room: lines(get("room")).join(" / "), lecturer: lines(get("gv")).join(" / "),
      sessions: dedupe(sessions)
    };
  }
  // Cùng thứ + tiết bắt đầu nhưng khác số tiết (vd tuần cuối học 5 tiết thay vì 4) → gộp, giữ số tiết lớn nhất
  function dedupe(ss) { return iuMergeSessions(ss); }
  // 3.4.1: nhớ giờ học của mọi lớp đã đọc được (lấy lớp / lọc khi đăng ký / mở trang có môn đang lọc)
  // → tab Đăng ký vẽ được cả môn đã lưu ngoài kế hoạch (vd đăng ký thêm EE049). Chỉ đọc, không thao tác trang.
  async function rememberClasses(code, cls) {
    if (!code || !cls || !cls.length) return;
    const seen = (await store.get("eds_cls_seen")) || {}, next = cls.map(({ cb, cells, ...x }) => x);
    if (seen[code] && JSON.stringify(seen[code].cls) === JSON.stringify(next)) return;   // không đổi → không ghi lại (trang tự đọc 5 giây/lần)
    seen[code] = { at: Date.now(), cls: next };
    await store.set("eds_cls_seen", seen);
  }
  function classesOf(code) {
    const hdr = headerEl(), M = colMap();
    return [...document.querySelectorAll("input[type=checkbox]")]
      .filter((c) => c.id && c.id.startsWith("chk_" + code))
      .filter((c) => !isSelRow(c.closest("tr")))                       // bỏ ô tick ở danh sách đã chọn
      .filter((c) => !/Đã lưu vào CSDL|vừa chọn|Bắt buộc phải học|statusDaLuu/i.test((c.closest("tr") || {}).innerText || ""))   // ô tick cuối dòng đã chọn = ô HUỶ môn – không bao giờ đụng
      .filter((c) => !hdr || (c.compareDocumentPosition(hdr) & Node.DOCUMENT_POSITION_FOLLOWING))
      .map((c) => classInfo(c, M)).filter(Boolean)
      .map((x) => ({ ...x, code: x.code || code }));
  }
  // Danh sách môn đã chọn: nhận theo CẤU TRÚC dòng (STT | Mã MH | Tên | NMH ...), KHÔNG dựa vào dòng tiêu đề,
  // vì sau khi Edusoft cập nhật bằng AJAX, tiêu đề có thể hiện thành "lblDaChon" (lỗi sáng 16/12).
  const CODE_RE = /^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/;
  // Trang thật 17/12/2026: STT | Regis ID (ẩn, vd "IS026IU01") | Mã MH | Tên | NMH | TTH | STC | ... | Trạng thái | ô tick huỷ (chk_IS026IU01)
  function isSelRow(tr) {
    if (!tr || !tr.children || tr.children.length < 8) return 0;
    const txt = (k) => ((tr.children[k] || {}).innerText || "").trim();
    for (let i = 0; i < 3; i++) {                // STT ở cột 1–3 (có bản cột đầu là ô tick)
      if (!/^\d+$/.test(txt(i))) continue;
      for (let j = i + 1; j <= i + 3 && j < tr.children.length; j++) if (CODE_RE.test(txt(j))) return j;   // bỏ qua cột Regis ID ẩn
    }
    return 0;
  }
  function selectedTable() {
    const out = {};
    for (const tr of document.querySelectorAll("tr")) {
      const ci = isSelRow(tr);
      if (!ci || tr.closest("#iu-panel")) continue;
      const code = tr.children[ci].innerText.trim();
      const txt = [...tr.children].map((td) => td.innerText.trim()).join("\t")
        .replace(/statusDaLuu/g, "Đã lưu vào CSDL").replace(/statusBatBuoc/g, "Bắt buộc phải học");
      out[code] = txt;
    }
    return out;
  }
  const groupIn = (status, gp) => new RegExp("(^|\\s)" + gp + "(\\s|$)").test(status || "");
  // ===== KHOÁ MÔN ĐÃ LƯU (yêu cầu của người dùng: KHÔNG BAO GIỜ đụng môn đã đăng ký – huỷ là mất tín chỉ) =====
  // Danh sách đã chọn theo cột: [ô xoá?] STT | Mã MH | Tên | NMH | TTH | ...
  function selectedRows() {
    const out = {};
    for (const tr of document.querySelectorAll("tr")) {
      const ci = isSelRow(tr);
      if (!ci || tr.closest("#iu-panel")) continue;
      const cell = (k) => ((tr.children[ci + k] || {}).innerText || "").trim();
      const code = cell(0), txt = [...tr.children].map((td) => td.innerText.trim()).join("\t");
      out[code] = { group: cell(2), tth: /^\d{1,2}$/.test(cell(3)) ? cell(3) : "", saved: /đã lưu|statusDaLuu/i.test(txt), text: txt };
    }
    return out;
  }
  // Chụp lại các môn ĐÃ LƯU lúc bắt đầu chạy (và các môn tiện ích từng đọc được là đã lưu).
  function snapshotLocked(run, regSaved) {
    const rows = selectedRows(), locked = {};
    for (const [code, r] of Object.entries(rows)) if (r.saved) locked[code] = { group: r.group, tth: r.tth, onPage: true };
    for (const [code, g] of Object.entries((regSaved && regSaved.groups) || {})) if (!locked[code] && (regSaved.codes || []).includes(code)) locked[code] = { group: g, tth: "", onPage: false };
    for (const code of (regSaved && regSaved.codes) || []) if (!locked[code]) locked[code] = { group: "", tth: "", onPage: false };
    run.locked = locked;
    return locked;
  }
  // Trước MỌI lần bấm Lưu: môn đã lưu nào biến mất hoặc đổi nhóm → không lưu.
  function lockViolations(run) {
    const rows = selectedRows(), bad = [];
    for (const [code, l] of Object.entries(run.locked || {})) {
      if (!l.onPage) continue;
      const r = rows[code];
      if (!r) bad.push(`${code} (nhóm ${l.group}) không còn trong danh sách đã chọn`);
      else if (l.group && r.group !== l.group) bad.push(`${code} đổi nhóm ${l.group} → ${r.group}`);
    }
    return { bad, empty: !Object.keys(rows).length };
  }
  const isLocked = (run, code) => !!(run && run.locked && run.locked[code]);
  async function guardBeforeSave(run) {     // true = được phép bấm Lưu
    if (run.mode !== "register") return false;
    const { bad, empty } = lockViolations(run);
    const needPage = Object.values(run.locked || {}).some((l) => l.onPage);
    if (empty && needPage) {
      run.lockWait = run.lockWait || Date.now();
      if (Date.now() - run.lockWait < 20000) { await putRun(run); render(run, "Đang chờ danh sách môn đã chọn hiện ra để kiểm tra môn đã lưu (chưa bấm Lưu)..."); return null; }
      bad.push("không đọc được danh sách môn đã chọn");
    }
    run.lockWait = 0;
    if (!bad.length) return true;
    run.active = false; run.phase = "halted"; run.halted = bad;
    addLog(run, "⛔ DỪNG – KHÔNG bấm Lưu vì môn đã đăng ký bị ảnh hưởng: " + bad.join("; "));
    addLog(run, "   Đừng bấm Lưu Đăng Ký. Mở lại trang Đăng ký môn học (không lưu) để Edusoft hiện lại đúng các môn đã lưu.");
    await putRun(run); document.documentElement.dataset.edsAuto = "0";
    render(run, "⛔ Đã dừng, KHÔNG lưu: " + bad.join("; ") + ". Đừng bấm Lưu Đăng Ký – mở lại trang Đăng ký để kiểm tra.");
    if (hasChrome) chrome.runtime.sendMessage({ type: "iu-done", text: "⛔ IU Helper dừng, không lưu: " + bad.join("; ") }).catch(() => {});
    return false;
  }
  function filterControls() {
    const btn = [...document.querySelectorAll("input[type=button],input[type=submit],button")].find((b) => /Lọc/.test(b.value || b.textContent || ""));
    if (!btn) return {};
    const box = [...document.querySelectorAll("input[type=text]")].filter((i) => i.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
    return { btn, box };
  }
  const saveButton = () => [...document.querySelectorAll("input[type=button],input[type=submit],button")].find((b) => /Lưu Đăng Ký|Save/i.test(b.value || b.textContent || ""));
  const sameSchedule = (ss, want) => {
    const g = new Set(ss.map(([d, s]) => d + "|" + s)), w = new Set(want.map(([d, s]) => d + "|" + s));
    return g.size === w.size && [...w].every((x) => g.has(x));
  };
  const fmt = (ss) => (typeof iuFmtSessions === "function" ? iuFmtSessions(ss) : JSON.stringify(ss));
  const dialogs = () => { try { return JSON.parse(sessionStorage.getItem("eds_dialogs") || "[]"); } catch (e) { return []; } };
  const clearDialogs = () => sessionStorage.setItem("eds_dialogs", "[]");


  // Xếp lại tại chỗ: môn đã chọn giữ cố định, môn hiện tại dùng dữ liệu lớp vừa đọc trên trang,
  // các môn sau dùng danh sách lớp đã lấy; loại các lớp đã thử hỏng.
  function replan(run, it) {
    if (run.settings && run.settings.autoReplan === false) return null;
    const pool = Object.assign({}, run.pool0 || {}, run.livePool || {});   // lớp đã lấy trước + lớp vừa đọc khi lọc
    const bad = (code, x) => (run.failed[code] || []).includes(x.group + "-" + (x.tth || ""));
    const sub = {};
    for (const [code, c] of Object.entries(run.chosen)) sub[code] = [{ group: c.gp, tth: c.tth || "", sessions: c.sessions, cl: "", classCode: c.classCode || "" }];
    sub[it.code] = classesOf(it.code).map(({ cb, cells, ...x }) => x).filter((x) => !bad(it.code, x));
    run.planList.slice(run.idx + 1).forEach((p) => { if (pool[p.code]) sub[p.code] = pool[p.code].filter((x) => !bad(p.code, x)); });
    const base = Object.assign({}, run.genOpts || {}, { limit: 300 });
    let r = iuGenerate(sub, base);
    if (!r.schedules.length) r = iuGenerate(sub, { onlyOpen: true, requireClass: base.requireClass || "", limit: 300 }); // nới điều kiện phụ
    if (!r.schedules.length) { // không đủ cho cả kế hoạch → ít nhất chọn được môn hiện tại
      const fixed = Object.fromEntries(Object.entries(sub).filter(([c]) => run.chosen[c] || c === it.code));
      r = iuGenerate(fixed, { onlyOpen: true, requireClass: base.requireClass || "", limit: 50 });
    }
    return r.schedules.length ? r.schedules[0].picks[it.code] || null : null;
  }


  // ---------------- tự đăng nhập ----------------
  // Mật khẩu nằm trong bộ nhớ phiên của Chrome (chrome.storage.session, mất khi tắt Chrome),
  // chỉ background trả cho trang edusoftweb.hcmiu.edu.vn; không ghi ra ổ đĩa, không gửi đi đâu khác.
  const RELOG_GAP_MS = 30000, RELOG_MAX = 20, LOGIN_GAP_MS = 60000, LOGIN_MAX = 4, NAV_GAP_MS = 30000, NAV_MAX = 20, FILTER_TRIES = 3;
  // Chế độ Lấy lớp: hai lần lọc cách nhau run.settings.collectGapMs (mặc định 5 giây, không dưới 4 giây),
  // cộng 250 ms bù chênh lệch đường truyền để chính Edusoft thấy hai yêu cầu cách nhau đủ giãn cách.
  const COLLECT_GAP_MS = 5000, COLLECT_GAP_MIN_MS = 4000, COLLECT_GAP_SLACK_MS = 250;
  const collectGap = (run) => Math.max(COLLECT_GAP_MIN_MS, Number(run.settings && run.settings.collectGapMs) || COLLECT_GAP_MS) + COLLECT_GAP_SLACK_MS;
  async function getCred() {
    try {
      if (hasChrome && chrome.runtime && chrome.runtime.sendMessage) return await chrome.runtime.sendMessage({ type: "iu-cred-get" });
      const t = localStorage.getItem("iu_cred_test"); return t ? JSON.parse(t) : null;   // chỉ dùng khi chạy thử ngoài Chrome
    } catch (e) { return null; }
  }
  const loginBox = () => ({
    u: document.getElementById("ContentPlaceHolder1_ctl00_txtTaiKhoa"),
    p: document.getElementById("ContentPlaceHolder1_ctl00_txtMatKhau"),
    b: document.getElementById("ContentPlaceHolder1_ctl00_btnDangNhap")
  });
  function setVal(el, v) {
    const proto = Object.getPrototypeOf(el), d = Object.getOwnPropertyDescriptor(proto, "value");
    el.focus(); d && d.set ? d.set.call(el, v) : (el.value = v);
    el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  async function tryAutoLogin(run) {
    if (run.loginFailed) return false;
    const L = loginBox();
    if (!L.u || !L.p || !L.b) {
      // không ở trang đăng nhập → mở trang đăng nhập một lần
      if (!run.toLogin && (await getCred())) { run.toLogin = true; await putRun(run); location.href = location.origin + "/Default.aspx?page=dangnhap"; return true; }
      return false;
    }
    if (/Sai thông tin đăng nhập/i.test(bodyText()) && run.loginAttempts) {
      run.loginFailed = true; addLog(run, "❌ Edusoft báo sai thông tin đăng nhập – dừng tự đăng nhập."); await putRun(run); return false;
    }
    const cred = await getCred();
    if (!cred || !cred.user || !cred.pass) return false;
    if ((run.loginAttempts || 0) >= LOGIN_MAX) return false;
    if (Date.now() - (run.lastLogin || 0) < LOGIN_GAP_MS) { render(run, "Đang chờ Edusoft đăng nhập..."); return true; }
    run.loginAttempts = (run.loginAttempts || 0) + 1; run.lastLogin = Date.now(); run.toLogin = false; run.navigated = false;
    addLog(run, `Tự đăng nhập ${cred.user} (lần ${run.loginAttempts}).`);
    await putRun(run); render(run, "Đang tự đăng nhập...");
    setVal(L.u, cred.user); setVal(L.p, cred.pass);
    if (L.u.value !== cred.user || L.p.value.length !== cred.pass.length) { addLog(run, "  Ô đăng nhập không nhận đủ chữ – dừng, hãy tự đăng nhập."); run.loginFailed = true; await putRun(run); return false; }
    L.b.click();
    return true;
  }

  // ---------------- bảng điều khiển ----------------
  let panel;
  function ensurePanel() {
    if (panel && document.body.contains(panel)) return panel;
    panel = document.createElement("div");
    panel.id = "iu-panel";
    const F = (f) => (hasChrome && chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL("fonts/" + f) : "");
    const FACES = [[400, "be-vietnam-pro-vietnamese-400-normal.woff2", "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB"], [400, "be-vietnam-pro-latin-400-normal.woff2", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"], [600, "be-vietnam-pro-vietnamese-600-normal.woff2", "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB"], [600, "be-vietnam-pro-latin-600-normal.woff2", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"], [700, "be-vietnam-pro-vietnamese-700-normal.woff2", "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB"], [700, "be-vietnam-pro-latin-700-normal.woff2", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"], [800, "be-vietnam-pro-vietnamese-800-normal.woff2", "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB"], [800, "be-vietnam-pro-latin-800-normal.woff2", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"]];
    const fontCss = FACES.map(([w, f, r]) => `@font-face{font-family:'IU Be Vietnam Pro';font-weight:${w};font-display:swap;src:url(${F(f)}) format('woff2');unicode-range:${r};}`).join("");
    panel.innerHTML = `
      <style>${fontCss}
        #iu-panel{position:fixed;right:14px;bottom:14px;width:440px;max-height:72vh;z-index:2147483647;background:#fffaf3;border-radius:16px;
          box-shadow:0 10px 30px rgba(124,45,18,.28);font:13px/1.5 "IU Be Vietnam Pro","Segoe UI",Arial,sans-serif;color:#1c1917;display:flex;flex-direction:column;overflow:hidden;border:1px solid #fed7aa}
        #iu-panel .hd{background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;padding:10px 14px;display:flex;align-items:center;gap:10px}
        #iu-panel .logo{width:30px;height:30px;border-radius:9px;background:#fff;color:#ea580c;font-weight:800;display:grid;place-items:center;font-size:13px}
        #iu-panel .ttl{font-weight:700;font-size:14px;line-height:1.1}#iu-panel .sub{font-size:11px;opacity:.9}
        #iu-panel .st{margin-left:auto;font-size:11px;background:rgba(255,255,255,.2);padding:3px 8px;border-radius:99px}
        #iu-panel .msg{padding:10px 14px;font-weight:600;color:#9a3412}
        #iu-panel table{width:calc(100% - 28px);margin:0 14px;border-collapse:collapse;font-size:12px;background:#fff;border-radius:10px;overflow:hidden}
        #iu-panel td{padding:4px 8px;border-bottom:1px solid #ffedd5}
        #iu-panel .log{margin:8px 14px;padding:8px 10px;background:#1c1917;color:#fde68a;border-radius:10px;font:11.5px/1.45 Consolas,monospace;overflow:auto;flex:1;min-height:70px;white-space:pre-wrap}
        #iu-panel .bt{display:flex;gap:8px;padding:0 14px 12px}
        #iu-panel button{border:0;border-radius:10px;padding:8px 10px;font-weight:600;cursor:pointer;font-size:12.5px}
        #iu-panel .pri{flex:1;background:linear-gradient(135deg,#f97316,#ea580c);color:#fff}
        #iu-panel .ok{flex:1;background:#16a34a;color:#fff}#iu-panel .ok:disabled,#iu-panel .pri:disabled{opacity:.45;cursor:not-allowed}
        #iu-panel .gh{background:#ffedd5;color:#9a3412}
      </style>
      <div class="hd"><div class="logo">IU</div><div><div class="ttl">IU Helper</div><div class="sub">Đăng ký môn theo kế hoạch</div></div><div class="st" id="iu-state">chờ</div></div>
      <div class="msg" id="iu-msg"></div>
      <div id="iu-sum"></div>
      <div class="log" id="iu-log"></div>
      <div class="bt"><button class="pri" id="iu-start">▶ Đăng ký</button><button class="gh" id="iu-collect" title="Lấy danh sách lớp để xếp lịch">📥 Lấy lớp</button>
        <button class="ok" id="iu-save" disabled>💾 Lưu đăng ký</button><button class="gh" id="iu-stop">⏹</button><button class="gh" id="iu-hide">–</button></div>`;
    document.body.appendChild(panel);
    panel.querySelector("#iu-start").onclick = () => startRun("register");
    panel.querySelector("#iu-collect").onclick = () => startRun("collect");
    panel.querySelector("#iu-save").onclick = approveSave;
    panel.querySelector("#iu-stop").onclick = stopRun;
    panel.querySelector("#iu-hide").onclick = () => { panel.style.display = "none"; };
    return panel;
  }
  function render(run, msg) {
    ensurePanel();
    const active = run && run.active;
    panel.querySelector("#iu-state").textContent = active ? (run.mode === "collect" ? "đang lấy lớp" : "đang chạy") + " · " + run.phase : (run && run.phase === "done" ? "xong" : "chờ");
    if (msg !== undefined) panel.querySelector("#iu-msg").textContent = msg;
    const logEl = panel.querySelector("#iu-log");
    logEl.textContent = ((run && run.log) || []).slice(-60).join("\n"); logEl.scrollTop = logEl.scrollHeight;
    panel.querySelector("#iu-save").disabled = !(active && run.phase === "review");
    panel.querySelector("#iu-start").disabled = !!active;
    panel.querySelector("#iu-collect").disabled = !!active;
    const sum = panel.querySelector("#iu-sum");
    if (run && run.mode === "register" && run.planList) {
      sum.innerHTML = "<table>" + run.planList.map((it) => {
        const c = run.chosen[it.code];
        return `<tr><td><b>${it.code}</b></td><td>${c ? "✔ nhóm " + c.gp + (c.tth ? "-" + c.tth : "") + " · " + c.sched : (run.skipped[it.code] ? "✖ chưa chọn được" : "…")}</td></tr>`;
      }).join("") + "</table>";
    } else sum.innerHTML = "";
  }

  // ---------------- trạng thái ----------------
  const getRun = async () => (await store.get("eds_run")) || null;
  const putRun = async (run) => { await store.set("eds_run", run); bbNote(run); };
  // ---------------- HỘP ĐEN: ghi lại từng lần chạy (kể cả khi bạn không ngồi máy) ----------------
  // Lưu trong máy (chrome.storage.local.iu_blackbox), tối đa 15 lần chạy. Không lưu mật khẩu; MSSV được che.
  const bbMask = (t) => String(t).replace(/\b[a-z]{2,6}\d{4,}\b/gi, "•••");
  let bbChain = Promise.resolve(), bbSig = "", bbAt = 0;
  function bbEntry(run) {
    const out = run.active ? (run.phase === "review" ? "waiting" : "running")
      : run.phase === "done" ? "done" : run.phase === "halted" ? "halted" : "stopped";
    const e = {
      id: run.startedAt, start: run.startedAt, at: Date.now(), mode: run.mode, outcome: out, phase: run.phase,
      plan: (run.planList || []).map((x) => x.code),
      chosen: Object.fromEntries(Object.entries(run.chosen || {}).map(([c, v]) => [c, v.gp + (v.tth ? "-" + v.tth : "")])),
      skipped: Object.keys(run.skipped || {}), failed: run.failed || {},
      locked: Object.entries(run.locked || {}).map(([c, l]) => c + (l.group ? "-" + l.group : "")),
      problems: (run.problems || []).map(bbMask), halted: run.halted || null,
      fixes: { reopen: run.navs || 0, relogin: run.relogs || 0, login: run.loginAttempts || 0, font: run.fontFix || 0 },
      log: (run.log || []).slice(-120).map(bbMask)
    };
    if (isDkPage() && isLoggedIn()) e.page = { font: fontMode(), classRows: document.querySelectorAll("input[type=checkbox][id^='chk_']").length,
      selected: Object.entries(selectedRows()).map(([c, r]) => ({ code: c, group: r.group, saved: r.saved })) };
    return e;
  }
  function bbNote(run) {
    if (!run || !run.startedAt) return;
    const sig = [run.startedAt, run.phase, run.active, run.idx, (run.log || []).length].join("|"), now = Date.now();
    if (sig === bbSig && now - bbAt < 4000) return;
    bbSig = sig; bbAt = now;
    let e; try { e = bbEntry(run); } catch (err) { return; }
    bbChain = bbChain.then(async () => {
      const bb = (await store.get("iu_blackbox")) || {};
      const runs = bb.schema === "iu-bb-2" && Array.isArray(bb.runs) ? bb.runs.filter((r) => r && r.id !== e.id) : [];
      runs.push(e);
      await store.set("iu_blackbox", { schema: "iu-bb-2", runs: runs.slice(-15) });
    }).catch(() => {});
  }
  function addLog(run, s) { run.log = (run.log || []).concat(`[${new Date().toTimeString().slice(0, 8)}] ${s}`).slice(-300); }
  async function loadSettings() { return Object.assign({}, IU_DEFAULT_SETTINGS, (await store.get("eds_settings")) || {}); }

  async function startRun(mode, extraCodes) {
    const settings = await loadSettings();
    const regSet = iuRegisteredSet(await store.get("eds_registered"));
    const plan = (settings.plan || []).filter((c) => c.options && c.options.length && !(mode === "register" && regSet.has(c.code)));
    let codes = plan.map((c) => c.code);
    if (mode === "collect") {
      const pend = (await store.get("eds_collect_codes")) || [];
      codes = [...new Set([...(extraCodes || []), ...pend, ...codes])];
    }
    if (!codes.length) {
      const allDone = mode === "register" && (settings.plan || []).some((c) => regSet.has(c.code));
      render(await getRun(), allDone ? "🎉 Mọi môn trong kế hoạch đã đăng ký xong trên Edusoft – không cần chạy nữa." : "Chưa có môn nào – mở biểu tượng tiện ích, chọn môn ở tab Xếp lịch.");
      return;
    }
    const run = {
      mode, active: true, phase: "course", idx: 0, optIdx: 0, settings, startedAt: Date.now(),
      planList: mode === "register" ? plan : codes.map((code) => ({ code, options: [] })),
      plan: Object.fromEntries(plan.map((p) => [p.code, p])), chosen: {}, skipped: {}, pool: {}, navigated: false, log: [],
      failed: {}, replans: {}, pool0: mode === "register" ? (await store.get("eds_pool")) || null : null,
      genOpts: settings.genOpts || { onlyOpen: true, requireClass: settings.requireClass || "" }
    };
    addLog(run, mode === "collect" ? `Lấy danh sách lớp cho ${codes.length} môn: ${codes.join(", ")}` : `Bắt đầu đăng ký ${plan.length} môn.`);
    await putRun(run); loop();
  }
  async function stopRun() {
    const run = await getRun();
    if (run) { run.active = false; addLog(run, "Đã dừng theo yêu cầu."); await putRun(run); }
    document.documentElement.dataset.edsAuto = "0";
    render(run, "Đã dừng. Có thể thao tác tay tiếp trên trang.");
  }
  async function approveSave() {
    const run = await getRun();
    if (!run || run.phase !== "review") return;
    run.phase = "save"; addLog(run, "Bạn đã duyệt – bấm Lưu Đăng Ký."); await putRun(run); loop();
  }

  // Trang đang chuyển (postback đã gửi đi): ghi lại để không bấm thêm gì, tránh huỷ yêu cầu đang chạy
  let navStart = 0;
  window.addEventListener("beforeunload", () => { navStart = navStart || Date.now(); });
  try { if (window.navigation) window.navigation.addEventListener("navigate", () => { navStart = navStart || Date.now(); }); } catch (e) {}
  let busy = false, timer = null;
  const schedule = (ms = 1000) => { clearTimeout(timer); timer = setTimeout(loop, ms); };
  async function loop() {
    if (busy) return; busy = true;
    try { await store.set("eds_beat", Date.now()); } catch (e) {}
    try { await step(); } catch (e) { const run = await getRun(); if (run) { addLog(run, "Lỗi: " + e.message); await putRun(run); render(run); } }
    busy = false;
  }

  // ---------------- tự đăng nhập mọi lúc (không chỉ khi đăng ký) ----------------
  // Bật mặc định: mở Edusoft (tay hay từ nút của IU Helper) mà chưa đăng nhập → tự đăng nhập bằng mật khẩu đã lưu,
  // rồi quay về trang IU Helper định mở (eds_goto). Giãn cách 45 giây/lần, tối đa 3 lần/30 phút; sai mật khẩu thì dừng.
  // Bạn vừa tự bấm "Thoát" thì 10 phút không tự đăng nhập lại (trừ khi bấm nút của IU Helper).
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a");
    if (a && e.isTrusted && a.textContent.trim() === "Thoát") store.set("eds_login", Object.assign({}, { userLogoutAt: Date.now() }));
  }, true);
  async function generalLogin() {
    if ((await store.get("iu_autologin")) === false) return false;
    const now = Date.now();
    const goto = await store.get("eds_goto");
    const hasGoto = goto && goto.until > now;
    if (isLoggedIn()) {
      if (hasGoto && location.href !== goto.url && !location.href.startsWith(goto.url.split("#")[0])) {
        await store.set("eds_goto", null); location.href = goto.url; return true;
      }
      if (hasGoto && location.href.startsWith(goto.url.split("#")[0])) await store.set("eds_goto", null);
      const st = (await store.get("eds_login")) || {};
      if (st.attempts) await store.set("eds_login", { lastOk: now });
      return false;
    }
    const st = (await store.get("eds_login")) || {};
    if (!hasGoto && st.userLogoutAt && now - st.userLogoutAt < 600000) return false;
    if (st.failed) return false;
    const L = loginBox();
    if (L.u && L.p && L.b && /Sai thông tin đăng nhập/i.test(bodyText()) && st.attempts) {
      await store.set("eds_login", Object.assign(st, { failed: true }));
      showToast("IU Helper: Edusoft báo sai mật khẩu – đã dừng tự đăng nhập. Mở IU Helper → 🔐 Tự đăng nhập để nhập lại.");
      return false;
    }
    if (now - (st.last || 0) < 45000) return true;
    const recent = (st.history || []).filter((t) => now - t < 1800000);
    if (recent.length >= 3) return false;
    const cred = await getCred();
    if (!cred || !cred.user || !cred.pass) return false;
    if (!L.u || !L.p || !L.b) {
      if (!/page=dangnhap/i.test(location.href)) { await store.set("eds_login", Object.assign(st, { last: now - 40000 })); location.href = location.origin + "/Default.aspx?page=dangnhap"; return true; }
      return false;
    }
    await store.set("eds_login", Object.assign(st, { last: now, attempts: (st.attempts || 0) + 1, history: recent.concat(now) }));
    setVal(L.u, cred.user); setVal(L.p, cred.pass);
    if (L.u.value !== cred.user || L.p.value.length !== cred.pass.length) return false;
    showToast("IU Helper: đang tự đăng nhập " + cred.user + "...");
    L.b.click();
    return true;
  }
  function showToast(t) {
    let el = document.getElementById("iu-toast");
    if (!el) { el = document.createElement("div"); el.id = "iu-toast"; el.style.cssText = "position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483001;background:#ea580c;color:#fff;padding:8px 14px;border-radius:10px;font:600 13px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.2)"; document.body.appendChild(el); }
    el.textContent = t; clearTimeout(el._t); el._t = setTimeout(() => el.remove(), 6000);
  }

  async function step() {
    const run = await getRun();
    if (!run || !run.active) { if (await generalLogin()) return schedule(3000); }
    if (navStart && run && run.active) {
      const waited = Date.now() - navStart;
      if (waited < NAV_HANG_MS) { render(run, `Đang chờ Edusoft trả trang (${Math.round(waited / 1000)} giây) – không bấm gì thêm để khỏi huỷ yêu cầu...`); return schedule(1500); }
      navStart = 0; addLog(run, "Edusoft không trả trang sau 150 giây → mở lại trang Đăng ký."); run.lastNav = Date.now(); await putRun(run); location.href = DK_URL; return;
    }
    if (!run || !run.active) { document.documentElement.dataset.edsAuto = "0"; if (isDkPage()) render(run, run && run.phase === "done" ? undefined : "Sẵn sàng. ▶ Đăng ký theo kế hoạch, hoặc 📥 Lấy lớp để xếp lịch."); return; }
    document.documentElement.dataset.edsAuto = run.mode === "register" ? "1" : "0";

    if (!isLoggedIn()) {
      // Trang lỗi (web sập) không có ô đăng nhập: trước đó đã đăng nhập → mở lại trang Đăng ký (có giãn cách)
      const L0 = loginBox();
      if (run.wasIn && !(L0.u && L0.p)) {
        if (Date.now() - (run.lastNav || 0) >= NAV_GAP_MS / 3 && (run.navs || 0) < NAV_MAX) {
          run.navs = (run.navs || 0) + 1; run.lastNav = Date.now();
          addLog(run, `Trang lỗi/không tải được (web sập?) → mở lại trang Đăng ký (lần ${run.navs}/${NAV_MAX}).`);
          await putRun(run); location.href = DK_URL; return;
        }
        render(run, "Web đang lỗi – chờ rồi mở lại trang Đăng ký (không F5 liên tục)..."); return schedule(2000);
      }
      if (await tryAutoLogin(run)) return schedule(3000);
      render(run, run.loginFailed ? "❌ Tự đăng nhập bị Edusoft từ chối (sai MSSV/mật khẩu). Mở tiện ích → 🔐 Tự đăng nhập để nhập lại, hoặc tự đăng nhập. Tiện ích không thử lại để tránh khoá tài khoản."
        : "Hãy ĐĂNG NHẬP Edusoft (tự bấm) – hoặc lưu mật khẩu ở mục 🔐 Tự đăng nhập. Tiện ích sẽ chạy tiếp sau khi đăng nhập.");
      return schedule(2000);
    }
    if (!run.wasIn) { run.wasIn = true; await putRun(run); }
    // Edusoft đang hiện chữ kiểu ABC/VNI/không dấu → tiện ích đọc sai chữ ("Đã lưu", "Lưu Đăng Ký"...).
    // Chuyển ô Font về Unicode bằng chính ô chọn của trang (chỉ đổi cách hiển thị, không đụng đăng ký), tối đa 2 lần.
    // Chưa về Unicode thì KHÔNG làm gì trên trang.
    if (fontMode() !== "uni") {
      const f = fontSel(), cur = fontMode(), name = FONT_NAME[cur] || cur, now = Date.now();
      if (now - (run.fontAt || 0) < 8000) { render(run, `Đang chờ Edusoft đổi chữ về Unicode...`); return schedule(1500); }
      if ((run.fontFix || 0) < 2 && f) {
        run.fontFix = (run.fontFix || 0) + 1; run.fontAt = now;
        addLog(run, `Edusoft đang hiện chữ kiểu ${name} → chuyển ô Font về Unicode (lần ${run.fontFix}/2) để đọc đúng chữ.`);
        await putRun(run); render(run, "Đang chuyển chữ Edusoft về Unicode...");
        f.value = "uni"; f.dispatchEvent(new Event("change", { bubbles: true }));
        return schedule(4000);
      }
      run.active = false; run.phase = "halted"; run.halted = ["chữ Edusoft vẫn ở kiểu " + name];
      addLog(run, `⛔ DỪNG – Edusoft vẫn hiện chữ kiểu ${name} sau 2 lần chuyển. Không làm gì trên trang.`);
      await putRun(run); document.documentElement.dataset.edsAuto = "0";
      const msg = `⛔ IU Helper dừng: Edusoft đang hiện chữ kiểu ${name}. Chọn ô Font (góc trên trang) → Unicode rồi bấm ▶ Đăng ký lại.`;
      render(run, msg);
      if (hasChrome) chrome.runtime.sendMessage({ type: "iu-done", text: msg }).catch(() => {});
      return;
    }
    if (!isDkPage()) {
      if (!run.navigated) { run.navigated = true; run.lastNav = Date.now(); addLog(run, "Mở trang Đăng ký môn học (một lần)."); await putRun(run); location.href = DK_URL; return; }
      // Web sập / trang lỗi: mở lại trang Đăng ký, cách nhau ít nhất 30 giây, tối đa 20 lần
      if (Date.now() - (run.lastNav || 0) >= NAV_GAP_MS && (run.navs || 0) < NAV_MAX) {
        run.navs = (run.navs || 0) + 1; run.lastNav = Date.now();
        addLog(run, `Không ở trang Đăng ký môn học (web chậm/sập?) → mở lại (lần ${run.navs}/${NAV_MAX}).`);
        await putRun(run); location.href = DK_URL; return;
      }
      render(run, "Đang chờ để mở lại trang Đăng ký môn học (không F5 liên tục)..."); return schedule(2000);
    }
    if (outOfTime() && run.mode === "register") {   // chế độ Lấy lớp chỉ đọc nên vẫn chạy được ngoài giờ
      // Theo hướng dẫn của trường: đúng giờ mà vẫn báo ngoài giờ → đăng xuất rồi đăng nhập lại.
      // Có mật khẩu đã lưu thì tự làm, cách nhau ít nhất 30 giây, tối đa maxRelog lần (không spam).
      const maxRelog = Math.max(1, Number(run.settings && run.settings.outOfTimeMaxRetries) || RELOG_MAX);
      run.outOfTime = true;
      const cred = await getCred();
      const now = Date.now();
      if (cred && !run.loginFailed && (run.relogs || 0) < maxRelog && now - (run.lastRelog || 0) >= RELOG_GAP_MS) {
        const out = [...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Thoát");
        if (out) {
          run.relogs = (run.relogs || 0) + 1; run.lastRelog = now; run.navigated = false; run.loginAttempts = 0; run.lastLogin = 0; run.wasIn = false;
          addLog(run, `Edusoft báo ngoài giờ đăng ký → đăng xuất và đăng nhập lại (lần ${run.relogs}/${maxRelog}).`);
          await putRun(run); render(run, "Ngoài giờ đăng ký – đang đăng xuất để đăng nhập lại..."); out.click(); return schedule(4000);
        }
      }
      if ((run.relogs || 0) >= maxRelog) {
        run.outOfTimeExceeded = true; run.active = false; run.phase = "done";
        addLog(run, `⛔ Ngoài thời gian đăng ký vượt quá ${maxRelog} lần thử – dừng an toàn.`);
        await putRun(run); render(run, "⛔ Ngoài thời gian đăng ký – đã dừng.");
        return;
      }
      const wait = cred && (run.relogs || 0) < maxRelog ? ` Thử lại sau ${Math.max(0, Math.ceil((RELOG_GAP_MS - (now - (run.lastRelog || 0))) / 1000))} giây.` : "";
      render(run, "Edusoft báo NGOÀI THỜI GIAN ĐĂNG KÝ." + (wait || " Theo hướng dẫn của trường: đăng xuất, đóng các tab Edusoft, đăng nhập lại đúng giờ rồi mở lại Đăng ký môn học."));
      run.navigated = false; await putRun(run); return schedule(3000);
    }

    if (run.mode === "register" && !run.locked) {
      const lk = snapshotLocked(run, await store.get("eds_registered"));
      const names = Object.entries(lk).map(([c, l]) => c + (l.group ? "-" + l.group : ""));
      addLog(run, names.length ? `🔒 Khoá ${names.length} môn đã lưu (không bao giờ tick/bỏ tick/đổi nhóm): ${names.join(", ")}` : "🔒 Chưa có môn nào đã lưu trên trang.");
      await putRun(run);
    }
    const it = run.planList[run.idx];
    switch (run.phase) {
      case "course": {
        if (!it) { run.phase = run.mode === "collect" ? "collected" : "audit"; await putRun(run); return schedule(10); }
        if (run.mode === "register" && isLocked(run, it.code)) {
          addLog(run, `  🔒 ${it.code} đã lưu trên Edusoft – bỏ qua, không đụng tới.`);
          run.skipped[it.code] = true; run.idx++; await putRun(run); render(run); return schedule(10);
        }
        if (classesOf(it.code).length) { run.phase = "pick"; run.optIdx = 0; await putRun(run); return schedule(10); }
        const { btn, box } = filterControls();
        if (!btn || !box) { render(run, "Chưa thấy ô 'Lọc theo môn học' – chờ trang tải."); return schedule(1500); }
        if (run.mode === "collect") {          // lấy lớp: giãn cách giữa hai lần lọc, không dồn yêu cầu lên Edusoft
          const wait = (run.lastFilterAt || 0) + collectGap(run) - Date.now();
          if (wait > 0) { render(run, `Giãn cách giữa hai lần lọc – ${Math.ceil(wait / 1000)} giây nữa lọc ${it.code}.`); return schedule(Math.min(wait, 1000)); }
        }
        run.phase = "filtering"; run.deadline = Date.now() + FILTER_WAIT_MS; run.lastFilterAt = Date.now();
        addLog(run, `Lọc ${it.code}...`); await putRun(run); render(run, `Đang lọc ${it.code}`);
        box.value = it.code; box.dispatchEvent(new Event("input", { bubbles: true })); box.dispatchEvent(new Event("change", { bubbles: true }));
        btn.click();
        return schedule(1000);
      }
      case "filtering": {
        if (classesOf(it.code).length) { run.phase = "pick"; run.optIdx = 0; await putRun(run); return schedule(10); }
        if (Date.now() > run.deadline) {
          run.ftries = run.ftries || {}; run.ftries[it.code] = (run.ftries[it.code] || 0) + 1;
          if (run.ftries[it.code] < FILTER_TRIES) {
            addLog(run, `  Hết 60s chưa thấy lớp ${it.code} (server chậm) → bấm Lọc lại (lần ${run.ftries[it.code] + 1}/${FILTER_TRIES}).`);
            run.phase = "course"; await putRun(run); return schedule(500);
          }
          addLog(run, `  Lọc ${it.code} ${FILTER_TRIES} lần không ra lớp (server chậm / môn không mở). Bỏ qua – không tải lại trang.`);
          run.skipped[it.code] = true; run.idx++; run.phase = "course"; await putRun(run); render(run); return schedule(10);
        }
        render(run, `Đang chờ kết quả lọc ${it.code}...`); return schedule(1000);
      }
      case "pick": {
        if (run.mode === "collect") {
          const cls = classesOf(it.code).map(({ cb, cells, ...x }) => x);
          run.pool[it.code] = cls; await rememberClasses(it.code, cls);
          addLog(run, `  ${it.code}: lấy ${cls.length} lớp (${cls.map((x) => x.group + (x.tth ? "-" + x.tth : "")).join(", ")}).`);
          run.idx++; run.phase = "course"; await putRun(run); render(run); return schedule(10);
        }
        const s = run.settings;
        if (!classesOf(it.code).length) {        // trang vừa tải lại (web sập) mất kết quả lọc → lọc lại
          addLog(run, `  Không còn thấy lớp ${it.code} trên trang → lọc lại.`); run.phase = "course"; await putRun(run); return schedule(500);
        }
        run.livePool = run.livePool || {};
        run.livePool[it.code] = classesOf(it.code).map(({ cb, cells, ...x }) => x);
        await rememberClasses(it.code, run.livePool[it.code]);
        while (run.optIdx < it.options.length) {
          const opt = it.options[run.optIdx];
          const tag = `  ${it.code} nhóm ${opt.group}${opt.tth ? "-" + opt.tth : ""}`;
          const fail = () => { (run.failed[it.code] = run.failed[it.code] || []).push(opt.group + "-" + (opt.tth || "")); run.optIdx++; };
          const x = classesOf(it.code).find((c) => c.group === opt.group && (!opt.tth || c.tth === opt.tth));
          if (!x) { addLog(run, `${tag}: không có trong danh sách lớp.`); fail(); continue; }
          if (s.requireClass && !String(x.classCode).includes(s.requireClass)) { addLog(run, `${tag}: mã lớp ${x.classCode} không chứa "${s.requireClass}" → bỏ qua.`); fail(); continue; }
          if (opt.classCode && x.classCode && x.classCode.toUpperCase() !== opt.classCode.toUpperCase()) { addLog(run, `${tag}: mã lớp ${x.classCode} khác kế hoạch (${opt.classCode}) → bỏ qua.`); fail(); continue; }
          if (/^(hết|full)$/i.test(String(x.cl).trim())) { addLog(run, `${tag}: HẾT CHỖ → thử nhóm khác.`); fail(); continue; }
          if (opt.sessions && opt.sessions.length && !sameSchedule(x.sessions, opt.sessions)) { addLog(run, `${tag}: LỊCH KHÁC KẾ HOẠCH (thực tế: ${fmt(x.sessions)}) → bỏ qua.`); fail(); continue; }
          const cl = Object.entries(run.chosen).filter(([, c]) => iuClash(x.sessions, c.sessions)).map(([k]) => k);
          if (cl.length) { addLog(run, `${tag}: trùng giờ với ${cl.join(", ")} → thử nhóm khác.`); fail(); continue; }
          // Chỉ tin "Danh sách môn học đã chọn" – ô tick đã bật KHÔNG có nghĩa Edusoft đã nhận (lỗi sáng 16/12)
          const st0 = selectedTable()[it.code] || "";
          if (st0 && groupIn(st0, opt.group) && /vừa chọn|đã lưu/i.test(st0)) {
            run.chosen[it.code] = { gp: opt.group, tth: opt.tth || "", classCode: x.classCode, sessions: x.sessions, sched: fmt(x.sessions) };
            addLog(run, `  ĐÃ CÓ trong danh sách: ${it.code} nhóm ${opt.group}.`);
            if (run.settings.saveEach && !/đã lưu/i.test(st0)) { run.phase = "saveOne"; run.stries = 0; await putRun(run); render(run); return schedule(10); }
            run.idx++; run.phase = "course"; await putRun(run); render(run); return schedule(10);
          }
          if (x.cb.checked) {      // đã tick mà danh sách chưa có → yêu cầu đang chạy, KHÔNG bấm lại (bấm lại = bỏ tick)
            run.phase = "picking"; run.pending = { gp: opt.group, tth: opt.tth || "", classCode: x.classCode, sessions: x.sessions }; run.deadline = Date.now() + PICK_WAIT_MS;
            addLog(run, `  ${it.code} nhóm ${opt.group} đã tick, đang chờ Edusoft đưa vào danh sách...`); await putRun(run); return schedule(1500);
          }
          run.phase = "picking"; run.pending = { gp: opt.group, tth: opt.tth || "", classCode: x.classCode, sessions: x.sessions }; run.deadline = Date.now() + PICK_WAIT_MS;
          if (isLocked(run, it.code) || isLocked(run, x.code)) { addLog(run, `  🔒 ${it.code} đã lưu – không tick.`); run.skipped[it.code] = true; run.idx++; run.phase = "course"; await putRun(run); return schedule(10); }
          await putRun(run); clearDialogs();
          x.cb.click();
          return schedule(1500);
        }
        // Hết phương án đã chốt → xếp lại từ danh sách lớp đã lấy, giữ nguyên các môn đã chọn
        if ((run.replans[it.code] || 0) < 6) {
          run.replans[it.code] = (run.replans[it.code] || 0) + 1;
          const x = replan(run, it);
          if (x) {
            addLog(run, `  ↻ Xếp lại: thử ${it.code} nhóm ${x.group}${x.tth ? "-" + x.tth : ""} (${fmt(x.sessions)}) – vẫn khớp các môn còn lại.`);
            it.options.push({ group: x.group, tth: x.tth || "", sessions: x.sessions, classCode: x.classCode || "", auto: true });
            await putRun(run); return schedule(10);
          }
        }
        addLog(run, `  ✖ ${it.code}: không phương án nào dùng được.`);
        run.skipped[it.code] = true; run.idx++; run.phase = "course"; await putRun(run); render(run); return schedule(10);
      }
      case "picking": {
        const st = selectedTable()[it.code] || "", gp = run.pending.gp;
        if (st && groupIn(st, gp) && /vừa chọn|đã lưu/i.test(st)) {
          run.chosen[it.code] = { gp, tth: run.pending.tth, classCode: run.pending.classCode, sessions: run.pending.sessions, sched: fmt(run.pending.sessions) };
          addLog(run, `  ✔ ĐÃ CHỌN ${it.code} nhóm ${gp}${run.pending.tth ? "-" + run.pending.tth : ""} – ${fmt(run.pending.sessions)}`);
          if (run.settings.saveEach && !/đã lưu/i.test(st)) { run.phase = "saveOne"; run.stries = 0; await putRun(run); render(run); return schedule(10); }
          run.idx++; run.phase = "course"; await putRun(run); render(run); return schedule(10);
        }
        const d = dialogs();
        if (!d.length && Date.now() > run.deadline) {
          // không có thông báo lỗi mà hết giờ chờ (web sập/chậm) → thử lại đúng nhóm này 1 lần trước khi bỏ
          const key = it.code + "|" + gp + "|" + (run.pending.tth || "");
          run.pretry = run.pretry || {};
          if (!run.pretry[key]) {
            run.pretry[key] = 1; run.lastNav = Date.now();
            addLog(run, `  ${it.code} nhóm ${gp}: ${Math.round(PICK_WAIT_MS / 1000)} giây chưa vào danh sách (web chậm) → mở lại trang Đăng ký một lần rồi kiểm tra/chọn lại nhóm này.`);
            run.phase = "course"; await putRun(run); location.href = DK_URL; return;
          }
        }
        if (d.length || Date.now() > run.deadline) {
          addLog(run, `  ${it.code} nhóm ${gp} không chọn được: ${d.length ? d[d.length - 1] : "hết thời gian chờ"} → thử nhóm tiếp.`);
          (run.failed[it.code] = run.failed[it.code] || []).push(gp + "-" + (run.pending.tth || ""));
          run.optIdx++; run.phase = "pick"; await putRun(run); render(run); return schedule(300);
        }
        render(run, `Đang chọn ${it.code} nhóm ${gp}...`); return schedule(1000);
      }
      case "collected": {
        const await0 = (await store.get("eds_registered")) || {};
        const pool = Object.assign((await store.get("eds_pool")) || {}, run.pool);
        await store.set("eds_pool", pool); await store.set("eds_collect_codes", []);
        // lấy giờ học cho môn ĐÃ LƯU (nút "⬇ Lấy giờ học" ở tab Đăng ký) → báo đúng chỗ xem kết quả
        const regNow = iuRegisteredSet(await store.get("eds_registered")), got = Object.keys(run.pool);
        const fmtS = (c) => { const g = ((await0.groups || {})[c]) || ""; const x = (run.pool[c] || []).find((o) => o.group === g) || (run.pool[c] || [])[0]; return x ? c + "-" + x.group + " " + fmt(x.sessions) : c; };
        run.active = false; run.phase = "done";
        if (got.length && got.every((c) => regNow.has(c))) {
          addLog(run, `Xong: đã có giờ học ${got.map(fmtS).join("; ")}. Mở biểu tượng IU Helper → tab 📝 Đăng ký: môn đã hiện trên lịch.`);
          await putRun(run); render(run, "✅ Đã lấy giờ học môn đã lưu. Mở biểu tượng IU Helper → tab Đăng ký để xem trên lịch."); return;
        }
        addLog(run, `Xong: đã lưu lớp của ${got.length} môn. Mở tiện ích → tab 🗓 Xếp lịch.`);
        await putRun(run); render(run, "✅ Đã lấy xong danh sách lớp. Mở biểu tượng tiện ích → tab Xếp lịch."); return;
      }
      case "audit": {
        const table = selectedTable(), problems = [];
        for (const p of run.planList) {
          const c = run.chosen[p.code], st = table[p.code];
          if (c && !st) problems.push(`${p.code}: không có trong danh sách đã chọn`);
          else if (c && !groupIn(st, c.gp)) problems.push(`${p.code}: danh sách ghi nhóm khác ${c.gp}`);
        }
        const allowed = new Set(String(run.settings.allowedExtra || "").split(/[,\s]+/).filter(Boolean));
        for (const code of Object.keys(table)) if (!run.plan[code] && !allowed.has(code) && !isLocked(run, code)) problems.push(`${code}: môn ngoài kế hoạch đang có trong danh sách (chưa lưu)`);
        { const { bad } = lockViolations(run); bad.forEach((b) => problems.push("⛔ MÔN ĐÃ LƯU BỊ ẢNH HƯỞNG: " + b)); }
        const n = Object.keys(run.chosen).length;
        const mismatches = [];
        let alreadySavedMatch = 0; const savedOk = [];
        for (const p of run.planList) {
          if (run.chosen[p.code]) continue;
          const st = table[p.code] || "";
          if (isLocked(run, p.code) && /đã lưu/i.test(st)) {
            const wanted = (p.options || []).map((o) => o.group).filter(Boolean);
            const okGroup = !wanted.length || wanted.some((g) => groupIn(st, g));
            if (okGroup) { alreadySavedMatch++; savedOk.push(p.code); }
            else mismatches.push({ code: p.code, savedLine: st, wantedGroups: wanted });
          }
        }
        run.lockedGroupMismatches = mismatches; run.alreadySavedCodes = savedOk;
        addLog(run, `Tổng kết: chọn được ${n}/${run.planList.length} môn${alreadySavedMatch ? ` (+${alreadySavedMatch} môn đã lưu sẵn)` : ""}.`);
        problems.forEach((p) => addLog(run, "  ⚠ " + p));
        run.problems = problems;
        mismatches.forEach((m) => addLog(run, `  ⚠ ${m.code}: đã lưu sẵn ở nhóm khác (yêu cầu: ${m.wantedGroups.join("/")}).`));
        if (n === 0 && !problems.length && !mismatches.length && alreadySavedMatch === run.planList.length && run.planList.length > 0) {
          run.active = false; run.phase = "done"; run.allAlreadySaved = true;
          await putRun(run);
          render(run, `✅ Toàn bộ ${alreadySavedMatch} môn đã lưu sẵn đúng nhóm trong CSDL.`);
          return;
        }
        if (run.settings.autoSave && !problems.length && !mismatches.length && n) { run.phase = "save"; await putRun(run); return schedule(10); }
        run.phase = "review"; await putRun(run);
        if (hasChrome) chrome.runtime.sendMessage({ type: "iu-done", review: true, text: `Đã chọn ${n}/${run.planList.length} môn – đang chờ bạn duyệt rồi bấm Lưu đăng ký.` + (problems.length ? " Cảnh báo: " + problems.join("; ") : "") }).catch(() => {});
        render(run, problems.length ? "⚠ Danh sách khác kế hoạch – xem cảnh báo. Môn đã lưu (🔒) được giữ nguyên; chỉ bỏ tick môn VỪA chọn nếu không muốn." : "Kiểm tra bảng bên dưới, đúng thì bấm 💾 Lưu đăng ký. Môn đã lưu (🔒) được giữ nguyên.");
        return;
      }
      case "review": { render(run); return; }
      case "saveOne": {          // lưu ngay môn vừa chọn – web sập sau đó cũng không mất
        const b = saveButton();
        if (!b) { render(run, "Chưa thấy nút Lưu Đăng Ký."); return schedule(1500); }
        { const g = await guardBeforeSave(run); if (g === null) return schedule(1500); if (!g) return; }
        run.stries = (run.stries || 0) + 1; run.phase = "savingOne"; run.deadline = Date.now() + SAVE_WAIT_MS;
        addLog(run, `  💾 Lưu ngay ${it.code}${run.stries > 1 ? " (lần " + run.stries + ")" : ""}...`);
        await putRun(run); clearDialogs(); b.click(); return schedule(2000);
      }
      case "savingOne": {
        const c = run.chosen[it.code], st = selectedTable()[it.code] || "";
        if (c && st && groupIn(st, c.gp) && /đã lưu/i.test(st)) {
          addLog(run, `  ✅ ${it.code} đã lưu vào CSDL.`);
          run.idx++; run.phase = "course"; await putRun(run); render(run); return schedule(10);
        }
        if (Date.now() < run.deadline) { render(run, `Đang chờ Edusoft lưu ${it.code}...`); return schedule(1500); }
        if (!st && isDkPage()) {        // trang tải lại mà môn mất khỏi danh sách → chọn lại
          addLog(run, `  ${it.code} không còn trong danh sách đã chọn (web sập?) → chọn lại.`);
          delete run.chosen[it.code]; run.optIdx = 0; run.phase = "course"; await putRun(run); return schedule(500);
        }
        if (run.stries < 3) { run.phase = "saveOne"; await putRun(run); return schedule(500); }
        addLog(run, `  ⚠ Lưu ${it.code} chưa xác nhận được – sẽ lưu chung ở cuối.`);
        run.idx++; run.phase = "course"; await putRun(run); render(run); return schedule(10);
      }
      case "save": {
        const b = saveButton();
        if (!b) { render(run, "Chưa thấy nút Lưu Đăng Ký."); return schedule(1500); }
        { const g = await guardBeforeSave(run); if (g === null) return schedule(1500); if (!g) return; }
        run.phase = "verifying"; run.deadline = Date.now() + SAVE_WAIT_MS; await putRun(run); clearDialogs();
        b.click(); return schedule(2000);
      }
      case "verifying": {
        const table = selectedTable(), codes = Object.keys(run.chosen);
        const ok = codes.filter((c) => /đã lưu/i.test(table[c] || "") && groupIn(table[c], run.chosen[c].gp));
        if (ok.length === codes.length || Date.now() > run.deadline) {
          codes.forEach((c) => addLog(run, `  ${ok.includes(c) ? "OK" : "!!"} ${c}: ${table[c] || "không thấy trong danh sách"}`));
          const d = dialogs(); if (d.length) addLog(run, "Thông báo khi lưu: " + d.join(" | "));
          run.active = false; run.phase = "done"; await putRun(run);
          document.documentElement.dataset.edsAuto = "0";
          const msgDone = ok.length === codes.length ? `✅ Đã lưu ${ok.length} môn vào CSDL.` : `⚠ Mới lưu ${ok.length}/${codes.length} môn – kiểm tra lại trên trang.`;
          render(run, msgDone);
          if (hasChrome) chrome.runtime.sendMessage({ type: "iu-done", text: msgDone + " " + codes.map((c) => c + "-" + run.chosen[c].gp).join(", ") }).catch(() => {});
          return;
        }
        render(run, "Đang chờ Edusoft lưu..."); return schedule(1500);
      }
    }
  }

  if (hasChrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (msg && msg.type === "iu-slot-approve-save") {       // bảng điều khiển 5 slot bấm "Duyệt & Lưu"
        (async () => {
          const r = await getRun();
          if (!r || !r.active || r.phase !== "review") return { ok: false, error: "Không ở trạng thái chờ duyệt." };
          r.phase = "save"; await putRun(r); loop();
          return { ok: true };
        })().then(reply);
        return true;
      }
      if (msg && msg.type === "iu-register") startRun("register");
      if (msg && msg.type === "iu-collect") startRun("collect", msg.codes || []);
    });
  }
  // ---------------- đồng bộ cho tab Lộ trình (chỉ đọc) ----------------
  // Trang Xem CTĐT: STT | Mã môn | Tên | Số TC | Số TCHP | Năm | Học kỳ | BB tự chọn | Đã học
  // mã môn ở ô CTĐT (bỏ nhãn IU Helper gắn thêm)
  const ctCode = (t) => { const m = String(t || "").trim().match(/^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}(?![a-z])/); return m ? m[0] : String(t || "").trim(); };
  const ctText = td => (td?.innerText || td?.textContent || "").replace(/\s+/g," ").trim();
  const ctFold = t => String(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase().trim();
  const ctPass = s => !!s && !/^(?:0|[-–—]|x?chua\b|no\b|false|rot\b|truot\b|khong\b|fail|f$)/.test(ctFold(s));
  function ctGroup(text, header=false) {
    const raw=(text||"").replace(/\s+/g," ").trim(), t=ctFold(raw);
    if(!t || /^(?:bb|bat buoc|compulsory|mandatory|khong|-|0)$/.test(t))return {};
    const free=/tu do|free elective/.test(t);
    const prefix=/^(?:(?:nhom|khoi|hoc phan|group)\s*)?(?:tu chon|electives?)?\s*(?:nhom|group)?\s*(?:so|ma)?\s*[:#-]?\s*/i;
    const rest=t.replace(prefix,"");
    const code=rest.match(/^(?:[a-z]{0,8}[-_.]?\d{1,12}[a-z]*|[a-z]{1,10})(?=\s|[-:.,()/]|$)/i)?.[0];
    let id=code && /\d/.test(code) && !/^\d+\s+(?:mon|tc|tin chi)/.test(rest) ? code.toUpperCase():
      free ? "FREE":code && !/^(?:tu|chon|to[i]|can|yeu|tich|mon|hoc|select|choose)$/.test(code) && (raw.slice(t.length-rest.length,t.length-rest.length+code.length)===code.toUpperCase()||code.length===1)?code.toUpperCase():"";
    // 3.4: tiêu đề nhóm có tên đứng trước mã ("Nhóm tự chọn chuyên ngành DSE – chọn 3 môn") hoặc không có mã
    if(!id && header && /nhom|tu chon|elective|group|concentration|chuyen nganh/.test(t)) {
      const tok=(raw.match(/(?:^|[\s(:–—-])([A-Z][A-Z0-9]{1,7}|\d{2,6})(?=$|[\s):,.;–—-])/g)||[]).map(x=>x.replace(/^[\s(:–—-]+/,"")).find(x=>!/^(?:TC|BB|HK|IU|AE|TCHP|STT)$/.test(x));
      if(tok) id=tok.toUpperCase();
      else {
        const words=rest.split(/\s*(?:[-–—:(]|\bchon\b|\btoi thieu\b|\bit nhat\b|\byeu cau\b|\bminimum\b|\bat least\b|\bchoose\b|\bselect\b|\d)/)[0].trim().split(/\s+/).filter(Boolean).slice(0,3);
        id=words.length?words.join("_").toUpperCase():"TUCHON";
      }
    }
    const limit=t.match(/(?:chon|toi thieu|it nhat|phai hoc|yeu cau|can|tich luy|dat|choose|select|minimum|at least)\s*(?:(?:toi thieu|it nhat|du|dat|chon|la|phai|hoc)\s*)*[:=≥>-]?\s*(\d{1,2})\s*(tin chi|tc|credits?|mon(?: hoc)?|hoc phan|courses?)\b/) ||
      t.match(/(?:^|[-:(\s])(\d{1,2})\s*(tin chi|tc|credits?|mon(?: hoc)?|hoc phan|courses?)\b/);
    const result={};
    if(id)result.group=id;
    if(free)result.groupFree=true;
    if(limit && +limit[1]>0)result[/^(mon|hoc|course)/.test(limit[2])?"groupCount":"groupReq"]=+limit[1];
    if(free)result.groupName="Tự chọn tự do";
    else if(id && (t.includes("nhom") || header || raw.includes(":") || /[-–—]/.test(raw))) {
      let title=raw.split(/\s*(?:(?<!tự )chọn\s+(?:tối thiểu\s*)?\d{1,2}\s+(?:tc|tín chỉ|môn|học phần)|tối thiểu|ít nhất|yêu cầu|cần\s+\d|(?:^|[\s(])\d{1,2}\s*(?:tc\b|tín chỉ|môn|học phần))/i)[0];
      title=title.replace(/^[\s:()–—-]+|[\s:()–—-]+$/g,"");
      const label=ctFold(title).replace(prefix,"").replace(id.toLowerCase(),"").replace(/^[\s:()–—-]+|[\s:()–—-]+$/g,"");
      if(label && /[a-z]/.test(label))result.groupName=title;
    }
    return result;
  }
  function parseCtdt() {
    const rows=[],groups=new Map();
    let current={}, table=null, preColumn=-1;
    for (const tr of document.querySelectorAll("tr")) {
      if(tr.closest("table")!==table) {table=tr.closest("table");current={};preColumn=-1;}
      const c=[...tr.children].map(ctText);
      if(c.length>=2)c[1]=ctCode(c[1]);
      if(c.length<9 || !/^\d+$/.test(c[0]) || !CODE_RE.test(c[1])) {
        const text=c.join(" ").trim(), norm=ctFold(text);
        if(norm.includes("ma mon") || norm.includes("ma mh")){preColumn=c.findIndex(t=>/tien quyet|prereq/.test(ctFold(t)));current={};continue;}
        if(/^(?:bat buoc|nhom bat buoc|hoc ky|nam hoc|cac mon bat buoc|khoi kien thuc bat buoc|tong)/.test(norm)){current={};continue;}
        if(text.length>220 || !/nhom|tu chon|elective|group|^\d{3,8}\s/.test(norm))continue;
        const info=ctGroup(text,true);
        if(info.group){current=info; groups.set(info.group,info);}
        else if(current.group && (info.groupReq||info.groupCount))Object.assign(current,info);
        continue;
      }
      const raw=c[7], mark=ctGroup(raw);
      const optional=/^(?:tc|tu chon|elective|x)$/i.test(ctFold(raw));
      const group=(optional?current.group||"FREE":mark.group) || (!raw?current.group:"") || "";
      const extra=c.slice(9).join(" ");
      const note=ctGroup(extra);
      if(group){
        const meta=groups.get(group)||{};
        if(group===current.group)Object.assign(meta,current);
        if(mark.group && !optional)Object.assign(meta,mark);
        if(note.groupReq)meta.groupReq=note.groupReq;
        if(note.groupCount)meta.groupCount=note.groupCount;
        if(group==="FREE")meta.groupFree=true;
        meta.group=group;
        groups.set(group,meta);
      }
      const row={code:c[1],name:c[2],tc:+c[3].replace(",",".")||0,year:+c[5]||0,term:+c[6]||0,group,done:ctPass(c[8])};
      if(/^(?:rot\b|truot\b|khong dat|fail|f$)/.test(ctFold(c[8])))row.failed=true;
      const pre=preColumn>=9?c[preColumn]:extra.match(/(?:tiên quyết|học trước|prerequisites?)\s*[:=]?\s*([^;]+)/i)?.[1];
      if(pre)row.prereq=[...new Set(pre.toUpperCase().match(/\b[A-Z]{2,5}\d{3,4}[A-Z]{0,3}\b/g)||[])];
      rows.push(row);
    }
    for(const row of rows) if(row.group) Object.assign(row,groups.get(row.group));
    const m=bodyText().match(/Học kỳ\s*([123])\s*[-–]\s*Năm học\s*(\d{4})/i);
    // chrome.storage sắp xếp lại khóa; giữ so sánh của passiveCapture ổn định.
    const stable=rows.map(r=>Object.fromEntries(Object.entries(r).sort(([a],[b])=>a<b?-1:a>b?1:0)));
    return {rows:stable,sem:m ? m[2]+"-"+m[1]:""};
  }
  // ---------------- tô màu kế hoạch trên trang Xem CTĐT (chỉ đổi giao diện, không gửi gì lên Edusoft) ----------------
  const CT_COL = { done: "#16a34a", reg: "#f59e0b", plan: "#ea580c", pick: "#ea580c", free: "", x: "" };
  async function decorateCtdt() {
    if (!/page=ctdtkhoisv/i.test(location.href) || !isLoggedIn() || typeof rmSemLabel !== "function") return;
    const rm = (await store.get("iu_roadmap")) || {}, reg = (await store.get("eds_registered")) || {};
    const current = parseCtdt().rows;
    const ctRows = new Map(current.map(r=>[r.code,r]));
    const stale = rm.catalog && typeof rmCatalog === "function" && rm.catalog!==rmCatalog(current);
    const regSet = new Set(reg.codes || []), plan = stale?{}:rm.plan || {}, picks = new Set(Object.values(stale?{}:rm.picks || {}).flat());
    const semOf = {}; for (const [s, cs] of Object.entries(plan)) for (const c of cs) semOf[c] = s;
    const rowsByCode = {};
    for (const tr of document.querySelectorAll("tr")) {
      const td = [...tr.children]; if (td.length < 9) continue;
      const code = ctCode(td[1].innerText); if (!/^\d+$/.test((td[0].innerText || "").trim()) || !CODE_RE.test(code)) continue;
      rowsByCode[code] = tr;
      const row = ctRows.get(code) || {}, done = row.done, group = row.group;
      const k = done ? "done" : regSet.has(code) ? "reg" : semOf[code] ? "plan" : group && picks.has(code) ? "pick" : "";
      let b = tr.querySelector(".iu-badge"); if (b) b.remove();
      tr.style.boxShadow = k ? `inset 4px 0 0 ${CT_COL[k]}` : ""; tr.style.fontWeight = k === "plan" || k === "pick" || k === "reg" ? "700" : "";
      tr.style.background = k === "plan" || k === "pick" ? "rgba(234,88,12,.08)" : k === "reg" ? "rgba(245,158,11,.12)" : "";
      const txt = k === "done" ? "✓ đã học" : k === "reg" ? "● đã đăng ký" : k === "plan" ? "◆ " + rmSemLabel(semOf[code]) : k === "pick" ? "◆ đã chọn" : "";
      const tag = typeof rmTag === "function" && !stale ? rmTag(code,rm.profile,row.name) : "";
      const mark = (tag === 1 ? "★" : tag === 2 ? "☆" : tag === "x" && group ? "⛔" : "");
      if (group) td[7].title = [row.groupName || "Nhóm tự chọn "+group, row.groupCount?row.groupCount+" môn":row.groupReq?row.groupReq+" TC":"Xem ước lượng ở Lộ trình"].join(" · ");
      if (txt || mark) { b = document.createElement("span"); b.className = "iu-badge";
        b.style.cssText = `margin-left:6px;font-size:11px;font-weight:700;white-space:nowrap;color:${CT_COL[k] || "#6b7280"}`;
        b.textContent = [mark, txt].filter(Boolean).join(" "); td[1].appendChild(b); }
    }
    findInCtdt(rowsByCode);
    if (!document.getElementById("iu-ctdt-box")) {
      const box = document.createElement("div"); box.id = "iu-ctdt-box";
      box.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483000;background:#fff;border:1px solid #fdba74;border-radius:12px;padding:8px 10px;box-shadow:0 6px 24px rgba(0,0,0,.18);font:12px/1.4 system-ui,sans-serif;color:#111;width:250px";
      box.innerHTML = `<div style="font-weight:800;color:#ea580c;margin-bottom:4px">IU Helper · Lộ trình</div>
        <input id="iu-ctdt-q" placeholder="Tìm môn: mã hoặc tên, Enter = tiếp" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #d1d5db;border-radius:8px">
        <div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:3px 8px;font-size:11px">
        <span><b style="color:#16a34a">▌</b>đã học</span><span><b style="color:#f59e0b">▌</b>đã đăng ký</span><span><b style="color:#ea580c">▌</b>kế hoạch / đã chọn</span></div>
        <div id="iu-ctdt-n" style="font-size:11px;color:#6b7280;margin-top:3px"></div>`;
      document.body.appendChild(box);
      let hits = [], i = -1;
      const nm = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
      const q = box.querySelector("#iu-ctdt-q");
      q.addEventListener("input", () => {
        const v = nm(q.value.trim()); document.querySelectorAll("tr[data-iu-hit]").forEach((t) => { t.removeAttribute("data-iu-hit"); t.style.outline = ""; });
        hits = v ? Object.values(rowsByCode).filter((t) => nm(t.innerText).includes(v)) : []; i = -1;
        hits.forEach((t) => { t.setAttribute("data-iu-hit", "1"); t.style.outline = "2px solid #2563eb"; });
        box.querySelector("#iu-ctdt-n").textContent = v ? `${hits.length} dòng khớp` : "";
        if (hits[0]) { i = 0; hits[0].scrollIntoView({ block: "center" }); }
      });
      q.addEventListener("keydown", (e) => { if (e.key === "Enter" && hits.length) { i = (i + 1) % hits.length; hits[i].scrollIntoView({ block: "center" }); } });
    }
  }
  function findInCtdt(rowsByCode) {
    const m = location.hash.match(/iu-find=([^&]+)/); if (!m) return;
    const code = decodeURIComponent(m[1]); if (code === "all") return;
    const tr = rowsByCode[code]; if (!tr) return;
    tr.scrollIntoView({ block: "center" });
    let n = 0; const old = tr.style.outline;
    const t = setInterval(() => { tr.style.outline = n % 2 ? old : "3px solid #2563eb"; if (++n > 7) { clearInterval(t); tr.style.outline = "3px solid #2563eb"; } }, 350);
  }
  let ctdtDecorated = false;
  window.addEventListener("hashchange", () => decorateCtdt());
  if (hasChrome) chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && (ch.iu_roadmap || ch.eds_registered)) decorateCtdt(); });

  let fontToast = false, fontNoted = false;
  async function passiveCapture() {
    try {
      if (isLoggedIn() && fontMode() !== "uni") {      // chữ ABC/VNI/không dấu: không ghi gì (đọc sai "Đã lưu" = mất khoá môn)
        const onCtdt = /page=ctdtkhoisv/i.test(location.href);
        if (!fontToast && (isDkPage() || onCtdt)) { fontToast = true; showToast("IU Helper: Edusoft đang để font " + (FONT_NAME[fontMode()] || fontMode()) + " – chọn ô Font → Unicode để tiện ích đọc đúng."); }
        // ghi lại (mỗi lần tải trang một lần) để slot đọc CTĐT báo ngay lỗi font cho khách thay vì chờ hết giờ
        if (onCtdt && !fontNoted) { fontNoted = true; await store.set("eds_font", { at: Date.now(), mode: fontMode() }); }
        return;
      }
      if (/page=ctdtkhoisv/i.test(location.href) && isLoggedIn()) {
        const { rows, sem } = parseCtdt();
        if (rows.length >= 10) {
          if (!ctdtDecorated) { ctdtDecorated = true; decorateCtdt(); }
          const prev = await store.get("eds_ctdt");
          if (!prev || prev.sem !== sem || JSON.stringify(prev.rows) !== JSON.stringify(rows) || Date.now() - prev.at > 3600e3)
            await store.set("eds_ctdt", { at: Date.now(), sem, rows });
          const sync = await store.get("eds_sync");
          if (sync && sync.pending && hasChrome) { await store.set("eds_sync", { pending: false, at: Date.now(), n: rows.length }); chrome.runtime.sendMessage({ type: "iu-sync-done", n: rows.length }); }
          return;
        }
      }
      if (isDkPage() && isLoggedIn()) {
        const t = selectedTable(), codes = [], pending = [], groups = {};
        for (const [code, line] of Object.entries(t)) {
          if (code === "MP001IU") continue;
          // nhóm = ô đầu tiên sau mã môn có dạng 2 chữ số (NMH)
          const cells = line.split("\t"), ci = cells.indexOf(code), g = cells.slice(ci + 1).find((x) => /^\d{2}$/.test(x.trim()));
          if (/đã lưu/i.test(line)) { codes.push(code); if (g) groups[code] = g.trim(); } else if (/vừa chọn/i.test(line)) pending.push(code);
        }
        if (Object.keys(t).length) {
          const ct = await store.get("eds_ctdt");
          const old = (await store.get("eds_registered")) || {};
          const fresh = !old.at || Date.now() - old.at > 6 * 3600e3;
          if (fresh || JSON.stringify(old.codes) !== JSON.stringify(codes) || JSON.stringify(old.pending) !== JSON.stringify(pending) || JSON.stringify(old.groups || {}) !== JSON.stringify(groups))
            await store.set("eds_registered", { at: Date.now(), sem: (ct && ct.sem) || old.sem || "", codes, pending, groups });
          for (const c of codes) { const cls = classesOf(c); if (cls.length) await rememberClasses(c, cls); }   // môn đã lưu đang hiện ở bảng lọc
        }
      }
      // đang đồng bộ mà đã đăng nhập ở trang khác → mở trang CTĐT (một lần)
      const sync = await store.get("eds_sync");
      if (sync && sync.pending && isLoggedIn() && !/page=ctdtkhoisv/i.test(location.href) && !sync.navigated && !(await getRun() || {}).active) {
        await store.set("eds_sync", Object.assign(sync, { navigated: true }));
        location.href = location.origin + "/Default.aspx?page=ctdtkhoisv";
      }
    } catch (e) {}
  }
  passiveCapture(); setInterval(passiveCapture, 5000);

  window.__iuStart = startRun; // test
  loop();
})();
