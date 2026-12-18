"use strict";
// IU Helper 3.3.1 – công tắc chuyển động chung cho popup và trang Edusoft.
// Windows tắt "Hiệu ứng động" (Cài đặt → Trợ năng → Hiệu ứng hình ảnh) thì trình duyệt báo prefers-reduced-motion,
// trước đây tiện ích theo đó cho thú, tuyết, điệu nhảy đứng yên hết. Nay chọn được trong bảng thú:
//   "on"   = luôn chuyển động (mặc định bản cá nhân) · "auto" = theo Windows · "off" = luôn đứng yên.
// Giả lập đúng giao diện MediaQueryList (matches + sự kiện "change") để fx.js, pets.js, edusoft-fun.js dùng thay matchMedia.
(() => {
  if (globalThis.IUMotionQuery) return;
  const DEFAULT = "off";    // slot chạy đơn: tắt hiệu ứng cho nhẹ máy khi 5 Chrome cùng chạy
  const KEY = "iu_motion";
  const os = globalThis.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false, addEventListener() {} };
  const ext = typeof location !== "undefined" && location.protocol === "chrome-extension:";
  const ok = (p) => p === "on" || p === "off" || p === "auto";
  const subs = new Set();
  let pref = DEFAULT;
  try { if (ext) { const c = localStorage.getItem(KEY); if (ok(c)) pref = c; } } catch (e) {}   // popup: đọc ngay, khỏi nhấp nháy
  const calc = () => pref === "off" || (pref === "auto" && !!os.matches);
  let last = calc();
  const mark = () => { try { document.documentElement.classList.toggle("iu-still", last); } catch (e) {} };
  function emit() {
    const now = calc(); if (now === last) return;
    last = now; mark();
    for (const f of [...subs]) { try { f({ matches: now, media: q.media }); } catch (e) {} }
  }
  function adopt(p) {
    pref = ok(p) ? p : DEFAULT;
    try { if (ext) localStorage.setItem(KEY, pref); } catch (e) {}
    emit();
  }
  const q = {
    media: "(prefers-reduced-motion: reduce)",
    get matches() { return calc(); },
    get os() { return !!os.matches; },          // Windows/trình duyệt đang yêu cầu giảm chuyển động?
    get pref() { return pref; },
    addEventListener(t, f) { if (t === "change" && typeof f === "function") subs.add(f); },
    removeEventListener(t, f) { subs.delete(f); },
    async set(p) {
      adopt(p);
      try { await chrome.storage.local.set({ [KEY]: pref }); } catch (e) {}
      return pref;
    }
  };
  try { os.addEventListener("change", emit); } catch (e) {}
  mark();
  try {
    const st = globalThis.chrome && chrome.storage && chrome.storage.local;
    if (st) {
      Promise.resolve(st.get(KEY)).then((g) => adopt(g && g[KEY])).catch(() => {});
      chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch[KEY]) adopt(ch[KEY].newValue); });
    }
  } catch (e) {}
  globalThis.IUMotionQuery = q;
})();
