"use strict";
// IU Helper – mùa hiển thị. Thuần: không đụng DOM, chạy được ở popup lẫn content script.
// API: globalThis.IUSeason = { today(), of(dateStr), current(), list, lunar }
(() => {
  if (globalThis.IUSeason && globalThis.IUSeason.version) return;

  // Ngày dân sự VN (UTC+7). Mùng 1 Tết và 15/8 âm lịch.
  // Đối chiếu thời điểm sóc: eclipse.gsfc.nasa.gov/phase/phases2001.html.
  // Không dùng lịch Trung Quốc thay thế: ranh giới ngày có thể lệch một giờ.
  const lunar = Object.freeze({
    2025:["01-29","10-06"], 2026:["02-17","09-25"], 2027:["02-06","09-15"],
    2028:["01-26","10-03"], 2029:["02-13","09-22"], 2030:["02-02","09-12"],
    2031:["01-23","10-01"], 2032:["02-11","09-19"], 2033:["01-31","09-08"],
    2034:["02-19","09-26"], 2035:["02-08","09-16"]
  });
  const list = Object.freeze(["newyear","tet","moon","christmas","halloween","autumn","summer","spring","winter"]);
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  function today() {
    return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  }
  // "YYYY-MM-DD" có thật (không nhận 2027-02-30).
  function valid(date) {
    return typeof date === "string" && DAY.test(date) && Number.isFinite(Date.parse(date))
      && new Date(date).toISOString().startsWith(date);
  }
  // Giữ nguyên quy tắc của theme.js 3.1 (kiểm bằng so sánh từng ngày 2025–2035).
  function of(date) {
    if (!valid(date)) date = today();
    const year = date.slice(0, 4), md = date.slice(5);
    const [tet, moon] = lunar[year] || [];
    const diff = day => (Date.parse(date) - Date.parse(year + "-" + day)) / 86400000;
    if (md === "01-01") return "newyear";
    if (tet && Math.abs(diff(tet)) <= 10) return "tet";
    if (moon && Math.abs(diff(moon)) <= 2) return "moon";
    if (md >= "12-01") return "christmas";
    if (md >= "10-15" && md <= "11-02") return "halloween";
    if (md >= "09-01") return "autumn";
    if (md >= "05-01") return "summer";
    if (tet ? diff(tet) > 10 : md >= "03-01") return "spring";
    return "winter";
  }
  // Đọc lựa chọn của popup: chrome.storage.local.iu_theme = {seasons:"on"|"off", preview?:"YYYY-MM-DD"}.
  async function current() {
    let pref = null;
    try {
      const area = globalThis.chrome?.storage?.local;
      if (area) pref = (await area.get("iu_theme"))?.iu_theme || null;
    } catch { pref = null; }
    if (pref && pref.seasons === "off") return "none";
    return of(pref && valid(pref.preview) ? pref.preview : today());
  }

  globalThis.IUSeason = Object.freeze({ version: "3.2", today, of, current, valid, list, lunar });
})();
