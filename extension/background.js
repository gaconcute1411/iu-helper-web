// IU Helper – nền: hẹn giờ đăng ký, mở trang Edusoft một lần, khởi động chế độ lấy lớp.
importScripts("common.js", "roadmap.js");
const DK_URL = "https://edusoftweb.hcmiu.edu.vn/Default.aspx?page=dkmonhoc";

async function arm(mode, codes, only, over) {
  // over: cài đặt chỉ cho lần chạy này (vd collectGapMs của slot lấy lớp), không ghi vào eds_settings
  const settings = Object.assign({}, IU_DEFAULT_SETTINGS, (await chrome.storage.local.get("eds_settings")).eds_settings || {}, over || {});
  const regSet = iuRegisteredSet((await chrome.storage.local.get("eds_registered")).eds_registered);
  // Môn đã lưu trên Edusoft thì không đăng ký lại (Edusoft là sự thật cuối cùng)
  const plan = (settings.plan || []).filter((c) => c.options && c.options.length && !(mode === "register" && regSet.has(c.code)));
  let list = plan.map((c) => c.code);
  if (mode === "collect") list = only ? [...new Set(codes || [])] : [...new Set([...(codes || []), ...list])];
  if (!list.length) return { ok: false, error: mode === "register" && (settings.plan || []).length ? "Mọi môn trong kế hoạch đã đăng ký xong trên Edusoft." : "Chưa có môn nào." };
  const run = {
    mode, active: true, phase: "course", idx: 0, optIdx: 0, settings, startedAt: Date.now(),
    planList: mode === "register" ? plan : list.map((code) => ({ code, options: [] })),
    plan: Object.fromEntries(plan.map((p) => [p.code, p])), chosen: {}, skipped: {}, pool: {}, navigated: false,
    failed: {}, replans: {}, pool0: mode === "register" ? (await chrome.storage.local.get("eds_pool")).eds_pool || null : null,
    genOpts: settings.genOpts || { onlyOpen: true, requireClass: settings.requireClass || "" },
    log: ["[" + new Date().toTimeString().slice(0, 8) + "] " + (mode === "collect" ? "Lấy danh sách lớp: " + list.join(", ") : "Bắt đầu đăng ký " + plan.length + " môn.")]
  };
  await chrome.storage.local.set({ eds_run: run, eds_beat: Date.now(), eds_watch_n: 0 });
  chrome.alarms.create("iu-watch", { periodInMinutes: 0.5 });
  const tabs = await chrome.tabs.query({ url: "https://edusoftweb.hcmiu.edu.vn/*" });
  let tab;
  if (tabs.length) tab = await chrome.tabs.update(tabs[0].id, { url: DK_URL, active: true });   // dùng lại tab có sẵn
  else tab = await chrome.tabs.create({ url: DK_URL, active: true });
  try { await chrome.tabs.update(tab.id, { autoDiscardable: false }); } catch (e) {}           // Chrome không được đóng băng tab này
  try { const w = await chrome.windows.get(tab.windowId); await chrome.windows.update(tab.windowId, w.state === "minimized" ? { state: "normal", focused: true } : { focused: true }); } catch (e) {}
  return { ok: true };
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "iu-register") { notify("Đến giờ – IU Helper bắt đầu đăng ký môn."); arm("register"); }
  if (a.name === "iu-watch") watchdog();
  if (a.name === "iu-timesync") timeSync();
  if (a.name === "iu-weg") wegPull().then(() => wegPush(false));
});

// ---- Lộ trình: tự cân lại khi đăng ký / CTĐT đổi, (chạy nền) ----
async function roadmapState() {
  const g = await chrome.storage.local.get(["eds_ctdt", "eds_registered", "iu_roadmap"]);
  const state = rmReadState(g.eds_ctdt, g.eds_registered, g.iu_roadmap);
  const { ct, reg, rm, changed } = state;
  if (changed) {
    // Bỏ lần ghi cũ nếu người dùng vừa chỉnh lựa chọn trong khi đọc.
    const latest = await chrome.storage.local.get(["eds_ctdt", "eds_registered", "iu_roadmap"]);
    if (["eds_ctdt","eds_registered","iu_roadmap"].every(k => JSON.stringify(latest[k]) === JSON.stringify(g[k]))) {
      await chrome.storage.local.set({ iu_roadmap: rm });
      if (rm.lastChange && rm.lastChange.at !== g.iu_roadmap?.lastChange?.at)
        notify("Lộ trình đã tự cân lại: " + rm.lastChange.changes.slice(0,3).join(" "));
    }
  }
  return { ct, reg, rm, ctAt:g.eds_ctdt?.at || 0, regAt:g.eds_registered?.at || 0 };
}
async function wegPush() { await roadmapState(); return { ok: false }; }   // bản không Wegweiser: chỉ tự cân lại kế hoạch
let wegTimer = null;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !(ch.eds_ctdt || ch.eds_registered || ch.iu_roadmap)) return;
  clearTimeout(wegTimer); wegTimer = setTimeout(() => wegPush(false), 2500);
});
chrome.alarms.create("iu-weg", { periodInMinutes: 1 });
async function wegPull() {}

// ---- Ý tưởng học từ "Canh đăng ký môn": canh theo GIỜ MÁY CHỦ trường, giữ máy thức, không để Chrome đóng băng tab ----
function notify(message) {
  try { chrome.notifications.create({ type: "basic", iconUrl: "icons/icon128.png", title: "IU Helper", message, priority: 2, requireInteraction: true }); } catch (e) {}
}
// Lệch giờ = giờ máy chủ – giờ máy. Header Date chỉ chính xác tới giây → đo nhiều lần, lấy giao các khoảng.
async function serverOffset() {
  let lo = -Infinity, hi = Infinity;
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now();
    try {
      const r = await fetch(EDU, { method: "HEAD", cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(5000) });
      const t1 = Date.now(), d = Date.parse(r.headers.get("date"));
      const l = d - t1, h = d + 1000 - t0;
      if (d && l < hi && h > lo) { lo = Math.max(lo, l); hi = Math.min(hi, h); }
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 400));
  }
  return Number.isFinite(lo) && Number.isFinite(hi) ? Math.round((lo + hi) / 2) : null;
}
async function timeSync() {
  const { iu_target } = await chrome.storage.local.get("iu_target");
  if (!iu_target || iu_target < Date.now()) return;
  const off = await serverOffset();
  if (off === null) return;
  const when = iu_target - off + 300;                 // +0,3 giây cho chắc là cổng đã mở theo giờ máy chủ
  if (when > Date.now() + 1000) await chrome.alarms.create("iu-register", { when });
  await chrome.storage.local.set({ iu_time: { offset: off, at: Date.now(), when } });
}
async function armTarget(when) {
  await chrome.storage.local.set({ iu_target: when });
  try { chrome.power.requestKeepAwake("system"); } catch (e) {}   // máy không ngủ tới giờ hẹn (màn hình vẫn được tắt)
  const pre = when - 3 * 60000;                                   // đo lại giờ máy chủ 3 phút trước giờ mở
  if (pre > Date.now() + 5000) await chrome.alarms.create("iu-timesync", { when: pre });
  timeSync();
}
async function disarmTarget() {
  await chrome.alarms.clear("iu-timesync"); await chrome.storage.local.remove(["iu_target", "iu_time"]);
  try { chrome.power.releaseKeepAwake(); } catch (e) {}
}
// Canh chừng: trang Edusoft sập hẳn (trang lỗi của Chrome, không chạy được tiện ích) quá 60 giây
// → mở lại trang Đăng ký môn học, tối đa 20 lần. Không đụng vào khi đang chờ bạn duyệt.
async function watchdog() {
  const { eds_run: run, eds_beat: beat = 0, eds_watch_n: n = 0 } = await chrome.storage.local.get(["eds_run", "eds_beat", "eds_watch_n"]);
  if (!run || !run.active || run.phase === "review") { chrome.alarms.clear("iu-watch"); return; }
  if (Date.now() - beat < 60000 || n >= 20) return;
  const tabs = await chrome.tabs.query({ url: "https://edusoftweb.hcmiu.edu.vn/*" });
  const all = tabs.length ? tabs : (await chrome.tabs.query({})).filter((t) => String(t.url || t.pendingUrl || "").startsWith("chrome-error://") || /edusoftweb/.test(String(t.title || "")));
  await chrome.storage.local.set({ eds_watch_n: n + 1, eds_beat: Date.now() });
  if (all.length) await chrome.tabs.update(all[0].id, { url: DK_URL });
  else await chrome.tabs.create({ url: DK_URL, active: true });
}
// ---- mật khẩu tự đăng nhập ----
// Hai chế độ: (1) "lâu dài": mã hoá AES-GCM bằng khoá sinh ngẫu nhiên, không xuất ra được, cất trong IndexedDB
// của tiện ích; bản mã nằm trong chrome.storage.local → còn sau khi tắt Chrome / tải lại tiện ích;
// (2) "tạm": chỉ trong bộ nhớ phiên, mất khi tắt Chrome.
// Mã PIN (băm PBKDF2) bảo vệ việc đổi/xoá mật khẩu. Mật khẩu chỉ được trả cho trang edusoftweb.hcmiu.edu.vn.
const EDU = "https://edusoftweb.hcmiu.edu.vn/";
try { chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }); } catch (e) {}

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("iu-vault", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("keys");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function vaultKey(create) {
  const db = await idb();
  const get = () => new Promise((res) => { const q = db.transaction("keys").objectStore("keys").get("k1"); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
  let k = await get();
  if (!k && create) {
    k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);   // không xuất ra được
    await new Promise((res) => { const t = db.transaction("keys", "readwrite"); t.objectStore("keys").put(k, "k1"); t.oncomplete = res; t.onerror = res; });
  }
  return k;
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function pinHash(pin, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 150000 }, base, 256));
}
async function checkPin(v, pin) {
  if (!v || !v.pinHash) return { ok: true };
  const lock = (await chrome.storage.local.get("iu_pin_lock")).iu_pin_lock || { fails: 0, until: 0 };
  if (Date.now() < lock.until) return { ok: false, error: `Nhập sai PIN nhiều lần – thử lại sau ${Math.ceil((lock.until - Date.now()) / 60000)} phút.` };
  if (!pin || (await pinHash(String(pin), unb64(v.pinSalt))) !== v.pinHash) {
    lock.fails++; if (lock.fails >= 5) { lock.until = Date.now() + 5 * 60000; lock.fails = 0; }
    await chrome.storage.local.set({ iu_pin_lock: lock });
    return { ok: false, error: "Sai mã PIN." };
  }
  await chrome.storage.local.set({ iu_pin_lock: { fails: 0, until: 0 } });
  return { ok: true };
}
async function readVault() { return (await chrome.storage.local.get("iu_vault")).iu_vault || null; }
async function getCred() {
  const s = (await chrome.storage.session.get("iu_cred")).iu_cred;
  if (s) return s;
  const v = await readVault();
  if (!v) return null;
  try {
    const k = await vaultKey(false); if (!k) return null;
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(v.iv) }, k, unb64(v.ct));
    const c = JSON.parse(new TextDecoder().decode(pt));
    await chrome.storage.session.set({ iu_cred: c });
    return c;
  } catch (e) { return null; }
}
async function saveCred(msg) {
  await chrome.storage.local.remove("eds_login");   // mật khẩu mới → cho phép tự đăng nhập lại
  const user = String(msg.user || "").trim(), pass = String(msg.pass || "");
  if (!user || !pass) return { ok: false, error: "Thiếu MSSV hoặc mật khẩu." };
  const old = await readVault();
  const chk = await checkPin(old, msg.oldPin); if (!chk.ok) return chk;
  const cred = { user, pass, at: Date.now() };
  await chrome.storage.session.set({ iu_cred: cred });
  if (!msg.persist) { await chrome.storage.local.remove("iu_vault"); return { ok: true, len: pass.length, persist: false }; }
  const k = await vaultKey(true), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(cred)));
  const v = { user, len: pass.length, at: cred.at, iv: b64(iv), ct: b64(ct) };
  const pin = msg.pin ? String(msg.pin) : "";
  if (pin) { const salt = crypto.getRandomValues(new Uint8Array(16)); v.pinSalt = b64(salt); v.pinHash = await pinHash(pin, salt); }
  else if (old && old.pinHash) { v.pinSalt = old.pinSalt; v.pinHash = old.pinHash; }     // giữ PIN cũ
  await chrome.storage.local.set({ iu_vault: v });
  return { ok: true, len: pass.length, persist: true, hasPin: !!v.pinHash };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg) return;
  const fromPopup = !sender.tab && sender.id === chrome.runtime.id;
  const fromEdusoft = !!sender.tab && sender.id === chrome.runtime.id && String(sender.url || "").startsWith(EDU);
  if (msg.type === "iu-arm") { arm(msg.mode, msg.codes, !!msg.only).then(reply); return true; }
  if (msg.type === "iu-sync-ctdt" && fromPopup) { syncCtdt().then(reply); return true; }
  if (msg.type === "iu-sync-done" && fromEdusoft) {
    chrome.storage.local.get("eds_sync_tab").then(({ eds_sync_tab }) => { if (eds_sync_tab && sender.tab && sender.tab.id === eds_sync_tab) chrome.tabs.remove(eds_sync_tab).catch(() => {}); chrome.storage.local.remove("eds_sync_tab"); });
    return;
  }
  if (msg.type === "iu-armed" && fromPopup) { armTarget(msg.when).then(() => reply({ ok: true })); return true; }
  if (msg.type === "iu-unarmed" && fromPopup) { disarmTarget().then(() => reply({ ok: true })); return true; }
  if (msg.type === "iu-done" && fromEdusoft) {
    notify(msg.text || "IU Helper đã chạy xong.");
    if (!msg.review) { try { chrome.power.releaseKeepAwake(); } catch (e) {} }
    if (sender.tab) chrome.tabs.update(sender.tab.id, { active: true }).catch(() => {});
    return;
  }
  if (msg.type === "iu-cred-save" && fromPopup) { saveCred(msg).then(reply); return true; }
  if (msg.type === "iu-cred-clear" && fromPopup) {
    (async () => { const chk = await checkPin(await readVault(), msg.pin); if (!chk.ok) return chk;
      await chrome.storage.session.remove("iu_cred"); await chrome.storage.local.remove("iu_vault"); return { ok: true }; })().then(reply);
    return true;
  }
  if (msg.type === "iu-cred-status" && fromPopup) {
    (async () => { const v = await readVault(), c = v ? null : (await chrome.storage.session.get("iu_cred")).iu_cred;
      if (v) { const ok = !!(await getCred()); return { has: ok, broken: !ok, user: v.user, len: v.len, at: v.at, persist: true, hasPin: !!v.pinHash }; }
      return c ? { has: true, user: c.user, len: c.pass.length, at: c.at, persist: false, hasPin: false } : { has: false }; })().then(reply);
    return true;
  }
  if (msg.type === "iu-cred-get") {
    if (!fromEdusoft) { reply(null); return; }          // chỉ trả cho trang Edusoft
    getCred().then((c) => reply(c ? { user: c.user, pass: c.pass } : null));
    return true;
  }
});

// Hẹn giờ bị Chrome xoá khi tải lại tiện ích / khởi động lại → tự đặt lại từ giờ đã lưu (nếu còn ở tương lai).
async function restoreAlarm() {
  const st = (await chrome.storage.local.get("eds_settings")).eds_settings || {};
  if (!st.startTime) return;
  const when = new Date(st.startTime).getTime();
  if (!(when > Date.now())) return;
  const a = await chrome.alarms.get("iu-register");
  if (!a) await chrome.alarms.create("iu-register", { when });
  armTarget(when);
}
chrome.runtime.onInstalled.addListener(restoreAlarm);
chrome.runtime.onStartup.addListener(restoreAlarm);
chrome.runtime.onStartup.addListener(() => wegPush(false));
chrome.runtime.onInstalled.addListener(() => wegPush(false));
restoreAlarm();

// Đồng bộ CTĐT cho tab Lộ trình: mở trang Xem CTĐT ở tab nền, đọc xong tự đóng.
// Chưa đăng nhập thì tab hiện lên để bạn đăng nhập; đăng nhập xong tiện ích tự mở trang CTĐT.
async function syncCtdt() {
  const url = "https://edusoftweb.hcmiu.edu.vn/Default.aspx?page=ctdtkhoisv";
  await chrome.storage.local.set({ eds_goto: { url, until: Date.now() + 300000 } });
  await chrome.storage.local.set({ eds_sync: { pending: true, at: Date.now() } });
  const tab = await chrome.tabs.create({ url, active: false });
  await chrome.storage.local.set({ eds_sync_tab: tab.id });
  setTimeout(async () => {          // sau 25 giây vẫn chưa xong (chưa đăng nhập?) → cho tab hiện lên
    const { eds_sync } = await chrome.storage.local.get("eds_sync");
    if (eds_sync && eds_sync.pending) chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  }, 25000);
  return { ok: true };
}

// ======================= Cầu nối với app điều phối 5 slot (gọi qua CDP vào service worker) =======================
// Mỗi slot chạy LẦN LƯỢT từng đơn: reset sạch → nạp đơn (kế hoạch + mật khẩu chỉ trong bộ nhớ phiên) → chạy → app đọc kết quả
// → reset sạch (xoá toàn bộ dữ liệu tiện ích + app xoá cookie Edusoft/qato) → đơn kế tiếp.
// Mật khẩu chỉ nằm trong chrome.storage.session (RAM, mất khi tắt Chrome) và bị xoá ở bước reset.
const SLOT_QATO_START = { course: "https://qato.hcmiu.edu.vn/Surveys/Course?surveyID=1", service: "https://qato.hcmiu.edu.vn/Surveys/StudentServiceQualitySurvey?surveyID=5", firstyear: "https://qato.hcmiu.edu.vn/Surveys/FirstYearSurvey" };
async function slotReset() {
  try { await chrome.alarms.clearAll(); } catch (e) {}
  try { await chrome.storage.session.clear(); } catch (e) {}
  await chrome.storage.local.clear();                    // không giữ gì của khách trước: kế hoạch, kết quả, giờ học, khảo sát, két…
  await chrome.storage.local.set({ iu_motion: "off" });
  try { chrome.power.releaseKeepAwake(); } catch (e) {}
  return { ok: true };
}
async function slotDispatch(payload = {}) {
  const settings = Object.assign(
    { plan: [], requireClass: "", allowedExtra: "MP001IU", autoSave: true, saveEach: true, autoReplan: false, outOfTimeMaxRetries: 3, startTime: "", theme: "light" },
    payload.settings || {}
  );
  if (!Array.isArray(settings.plan) || !settings.plan.length) return { ok: false, error: "Danh sách môn trống." };
  const cred = payload.cred || null;
  if (!cred || !cred.user || !cred.pass) return { ok: false, error: "Thiếu MSSV hoặc mật khẩu." };
  await chrome.storage.local.remove(["eds_login", "iu_vault"]);
  await chrome.storage.session.set({ iu_cred: { user: String(cred.user), pass: String(cred.pass), at: Date.now() } });
  await chrome.storage.local.set({ eds_settings: settings });
  const when = settings.startTime ? new Date(settings.startTime).getTime() : 0;
  if (when > Date.now() + 1500) {                       // đơn có giờ mở cổng: hẹn giờ theo đồng hồ máy chủ Edusoft (như IU Helper)
    await chrome.alarms.create("iu-register", { when });
    await armTarget(when);
    return { ok: true, armed: true, when };
  }
  if (payload.openEdusoft === false) return { ok: true, armed: false, count: settings.plan.length };
  return arm("register");
}
async function slotDispatchSurvey(payload = {}) {
  const kinds = (payload.kinds || []).filter((k) => SLOT_QATO_START[k]);
  const sid = String(payload.sid || "").toUpperCase();
  if (!kinds.length || !/^[A-Z]{4,8}\d{4,6}$/.test(sid)) return { ok: false, error: "Đơn khảo sát thiếu MSSV hoặc loại phiếu." };
  const cfg = { active: true, justFinished: false, year: String(payload.year || ""), sem: String(payload.sem || "1"), sid, queue: [],
    par: Math.min(3, Math.max(1, Number(payload.par) || 2)), kinds, ki: 0, log: [], fy: null, fyApply: false, doneSids: [], doneTotal: 0, slotJob: payload.jobId || "" };
  await chrome.storage.local.set({ autoSurvey: cfg });
  const url = SLOT_QATO_START[kinds[0]];
  const tabs = await chrome.tabs.query({ url: "https://qato.hcmiu.edu.vn/*" });
  if (tabs.length) await chrome.tabs.update(tabs[0].id, { url, active: true });
  else await chrome.tabs.create({ url, active: true });
  return { ok: true };
}
// Mở (hoặc dùng lại) tab Edusoft ở url; tab không bị Chrome đóng băng.
async function slotOpenEdusoft(url) {
  const tabs = await chrome.tabs.query({ url: "https://edusoftweb.hcmiu.edu.vn/*" });
  const tab = tabs.length ? await chrome.tabs.update(tabs[0].id, { url, active: true }) : await chrome.tabs.create({ url, active: true });
  try { await chrome.tabs.update(tab.id, { autoDiscardable: false }); } catch (e) {}
  return tab;
}
const SLOT_CODE_RE = /^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/;
// Đọc CTĐT của khách: mật khẩu chỉ vào bộ nhớ phiên, tự đăng nhập (generalLogin) rồi chuyển sang trang Xem CTĐT (eds_goto);
// edusoft.js tự đọc bảng (passiveCapture → eds_ctdt). Sai mật khẩu: generalLogin dừng sau 1 lần (eds_login.failed).
async function slotReadCtdt(payload = {}) {
  const cred = payload.cred || null;
  if (!cred || !cred.user || !cred.pass) return { ok: false, error: "Thiếu MSSV hoặc mật khẩu." };
  const { eds_run: cur } = await chrome.storage.local.get("eds_run");
  if (cur && cur.active) return { ok: false, error: "Slot đang chạy việc khác – cần làm sạch slot trước." };
  const at = Date.now();
  await chrome.storage.local.remove(["eds_ctdt", "eds_font", "iu_vault"]);     // CTĐT cũ không được tính là vừa đọc
  await chrome.storage.session.set({ iu_cred: { user: String(cred.user), pass: String(cred.pass), at } });
  await chrome.storage.local.set({ eds_goto: { url: EDU + "Default.aspx?page=ctdtkhoisv", until: at + 300000 }, eds_login: {}, slot_ctdt: { at } });
  await slotOpenEdusoft(EDU + "Default.aspx?page=dangnhap");
  return { ok: true, at };
}
// Kiểm tra mật khẩu tối hôm trước: CHỈ đăng nhập (generalLogin) rồi dừng – không mở trang đăng ký/CTĐT, không lọc, không lưu gì.
// Kết quả: eds_login.failed (sai mật khẩu, generalLogin dừng sau 1 lần) hoặc eds_login.lastOk (vào được). Orchestrator reset slot sau đó.
async function slotCheckLogin(payload = {}) {
  const cred = payload.cred || null;
  if (!cred || !cred.user || !cred.pass) return { ok: false, error: "Thiếu MSSV hoặc mật khẩu." };
  const { eds_run: cur } = await chrome.storage.local.get("eds_run");
  if (cur && cur.active) return { ok: false, error: "Slot đang chạy việc khác – cần làm sạch slot trước." };
  const at = Date.now();
  await chrome.storage.local.remove(["eds_goto", "eds_ctdt", "eds_font", "iu_vault", "slot_ctdt"]);
  await chrome.storage.session.set({ iu_cred: { user: String(cred.user), pass: String(cred.pass), at } });
  await chrome.storage.local.set({ eds_login: {}, slot_login: { at } });
  await slotOpenEdusoft(EDU + "Default.aspx?page=dangnhap");
  return { ok: true, at };
}
// Lấy danh sách lớp của kỳ (slot đã đăng nhập sẵn tài khoản chủ dự án): chế độ collect của IU Helper, chỉ đọc,
// lọc từng mã cách nhau gapMs (4–6 giây, mặc định 5 giây – edusoft.js giữ giãn cách).
async function slotCollect(payload = {}) {
  const codes = [...new Set((Array.isArray(payload.codes) ? payload.codes : []).map((c) => String(c || "").trim().toUpperCase()).filter((c) => SLOT_CODE_RE.test(c)))];
  if (!codes.length) return { ok: false, error: "Chưa có mã môn hợp lệ nào để lấy lớp." };
  const { eds_run: cur } = await chrome.storage.local.get("eds_run");
  if (cur && cur.active && cur.mode !== "collect") return { ok: false, error: "Slot đang chạy đơn đăng ký – không lấy lớp được." };
  const gapMs = Math.min(6000, Math.max(4000, Number(payload.gapMs) || 5000)), at = Date.now();   // giữ trong 4–6 giây
  await chrome.storage.local.set({ slot_collect: { at, codes, gapMs } });
  const r = await arm("collect", codes, true, { collectGapMs: gapMs });
  return r && r.ok ? { ok: true, at, codes, gapMs } : (r || { ok: false, error: "Không bắt đầu lấy lớp được." });
}
async function slotStatus() {
  const g = await chrome.storage.local.get(["eds_run", "iu_blackbox", "eds_registered", "eds_settings", "autoSurvey",
    "eds_ctdt", "eds_font", "eds_login", "eds_pool", "slot_ctdt", "slot_collect", "slot_login"]);
  const sess = await chrome.storage.session.get("iu_cred").catch(() => ({}));
  const alarm = await chrome.alarms.get("iu-register").catch(() => null);
  const ct = g.eds_ctdt || null;
  return {
    run: g.eds_run || null, blackbox: g.iu_blackbox || null, registered: g.eds_registered || null, settings: g.eds_settings || null,
    survey: g.autoSurvey || null, credSet: !!(sess && sess.iu_cred && sess.iu_cred.user), armedAt: alarm ? alarm.scheduledTime : null, now: Date.now(),
    // việc đọc CTĐT: startedAt = lúc slot nhận việc; at/sem/rows = CTĐT edusoft.js đọc được; font = trang CTĐT không ở Unicode
    ctdt: g.slot_ctdt || ct ? { startedAt: g.slot_ctdt ? g.slot_ctdt.at : 0, at: ct ? ct.at : 0, sem: ct ? ct.sem : "", rows: ct ? ct.rows : [], font: g.eds_font || null } : null,
    login: g.eds_login || null,            // trạng thái tự đăng nhập (không có mật khẩu): failed = Edusoft báo sai mật khẩu
    pool: g.eds_pool || null, collect: g.slot_collect || null, loginCheck: g.slot_login || null
  };
}
async function slotApproveSave() {
  const tabs = await chrome.tabs.query({ url: "https://edusoftweb.hcmiu.edu.vn/*" });
  for (const t of tabs) {
    try { const r = await chrome.tabs.sendMessage(t.id, { type: "iu-slot-approve-save" }); if (r && r.ok) return r; } catch (e) {}
  }
  return { ok: false, error: "Slot không ở trạng thái chờ duyệt." };
}
globalThis.__iuSlotBridge = { reset: slotReset, dispatch: slotDispatch, dispatchSurvey: slotDispatchSurvey, status: slotStatus, approveSave: slotApproveSave,
  readCtdt: slotReadCtdt, collect: slotCollect, checkLogin: slotCheckLogin };
