"use strict";
(() => {
  const byId = id => document.getElementById(id);
  const element = (tag, cls, content) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content) node.textContent = content;
    return node;
  };
  const tools = document.querySelector(".tools");
  if (!tools) return;

  // Quy tắc mùa (Tết, Trung thu theo âm lịch…) nằm ở theme/season.js (dùng chung với Edusoft).
  const seasons = globalThis.IUSeason;
  // Chỉ đổi mùa hiển thị. Không ghi đè đồng hồ hệ thống hay giờ đăng ký.
  const dates = new URLSearchParams(location.search).getAll("date");
  const previewDay = dates.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(dates[0])
    && Number.isFinite(Date.parse(dates[0])) && new Date(dates[0]).toISOString().startsWith(dates[0])
    ? dates[0] : null;
  let preview = globalThis.__IU_DEV__ === true || location.protocol === "file:";
  let checkingPreview = Boolean(previewDay && !preview && location.protocol === "chrome-extension:"
    && location.pathname === "/popup.html" && location.hostname && globalThis.chrome?.runtime?.id === location.hostname);
  function currentDate() {
    if (preview && previewDay) return previewDay;
    return seasons ? seasons.today() : new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  }
  const season = date => seasons ? seasons.of(date) : "none";
  const shapes = {
    reg:"M6 5h12v16H4V5h2 M9 3h6v4H9z M8 14l2 2 5-5",
    gen:"M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M8 14h2 M14 14h2 M8 17h2",
    road:"M2 9l10-5 10 5-10 5z M6 12v5q6 5 12 0v-5 M22 9v7",
    svy:"M4 4h16v13h-9l-5 4v-4H4z M8 9h8 M8 12h5",
    light:"M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M19 5l-1.5 1.5 M5 19l1.5-1.5",
    dark:"M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12z",
    pet:"M8 11l-2-3V5h3l2 4h2l2-4h3v3l-2 3 M6 11h12l2 3v4l-3 2H7l-3-2v-4z M9 15v1 M15 15v1",
    about:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 11v5 M12 8v.1"
  };
  function icon(key) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
    for (const [name,value] of Object.entries({viewBox:"0 0 24 24","aria-hidden":"true",
      fill:"none",stroke:"currentColor","stroke-width":"1.9","stroke-linecap":"round","stroke-linejoin":"round"}))
      svg.setAttribute(name,value);
    const path = document.createElementNS(svg.namespaceURI,"path");
    path.setAttribute("d",shapes[key]); svg.append(path);
    return svg;
  }
  for (const b of document.querySelectorAll(".tabs .tab")) b.prepend(icon(b.dataset.tab));
  byId("iu-about-open").replaceChildren(icon("about"));
  const choose = element("button","ico");
  choose.type="button"; choose.id="iu-pet-open"; choose.title="Bạn đồng hành và mùa";
  choose.setAttribute("aria-label",choose.title); choose.append(icon("pet"));
  tools.prepend(choose);
  const main = byId("iu-content"), positions = new Map();
  let selected="reg", last=0;
  main.addEventListener("scroll",()=>{ last=main.scrollTop; },{passive:true});
  document.addEventListener("iu:tab-change", e=>{
    if (selected === e.detail.tab) return;
    positions.set(selected,last); selected=e.detail.tab;
    main.scrollTop=positions.get(selected)||0; last=main.scrollTop;
  });

  const footer = byId("iu-footer"), author = element("b","","Quyền Nguyễn");
  const link = element("a","","IUGen");
  link.href="https://github.com/Khoa-bit/IUGen2"; link.target="_blank"; link.rel="noopener noreferrer";
  footer.replaceChildren("Thiết kế bởi ",author," · Trợ lý IU của bạn 💙",element("br"),
    "Dữ liệu lưu trên máy bạn · Cảm ơn ý tưởng xếp lịch từ ",link);
  const about = byId("iu-about");
  const version = globalThis.chrome?.runtime?.getManifest?.().version || "3.0.0";
  about.setAttribute("aria-labelledby","iu-about-title");
  const title = about.querySelector("h2"); title.id="iu-about-title"; title.textContent="IU Helper "+version;
  const close = byId("iu-about-close"); close.classList.add("primary","wide");
  close.before(element("p","muted","Các lựa chọn, lịch và tùy chỉnh nằm trong bộ nhớ cục bộ. Gỡ tiện ích sẽ xóa dữ liệu đó."),
    element("p","","Liên hệ: gửi phản hồi cho Quyền Nguyễn qua kênh bạn nhận tiện ích. Không gửi mật khẩu hoặc mã sinh viên."));
  // Nút ⓘ mở hộp Giới thiệu (3.1 chưa nối sự kiện nên bấm không có gì xảy ra).
  byId("iu-about-open").addEventListener("click",()=>{ if(!about.open) about.showModal(); });
  close.addEventListener("click",()=>about.close());
  about.addEventListener("click",e=>{ // bấm ra nền mờ (ngoài khung) để đóng
    const r=about.getBoundingClientRect();
    if(e.target===about && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)) about.close();
  });
  const stored = key => { try {return localStorage.getItem(key);}catch {return null;} };
  const save = (key,value)=>{try{localStorage.setItem(key,value);} catch { /* available for this popup only */ }};
  const theme = byId("theme"), darkMedia = matchMedia("(prefers-color-scheme: dark)");
  let picked=stored("iu_theme_mode"), decorate=stored("iu_theme_seasons") !== "off";
  function apply() {
    const dark = picked ? picked === "dark" : darkMedia.matches;
    document.body.classList.toggle("dark",dark);
    theme.replaceChildren(icon(dark?"light":"dark"));
    theme.setAttribute("aria-pressed",String(dark));
    theme.title=dark?"Chuyển sang giao diện sáng":"Chuyển sang giao diện tối";
    const name = decorate && !checkingPreview ? season(currentDate()) : "none";
    document.body.dataset.season=name;
    document.dispatchEvent(new CustomEvent("iu:theme",{detail:{dark,season:name}}));
    share();
  }
  // Cho Edusoft (content script) biết người dùng bật/tắt cảnh mùa: chrome.storage.local.iu_theme.
  // preview chỉ có khi đang xem thử ?date= ở bản cài dạng thư mục (dev); mở popup thường sẽ xoá nó.
  const area = globalThis.chrome?.storage?.local;
  let shared = "";
  function share() {
    if (!area || checkingPreview) return;
    const next = {seasons: decorate ? "on" : "off"};
    if (preview && previewDay) next.preview = previewDay;
    const text = JSON.stringify(next);
    if (text === shared) return;
    shared = text;
    area.get("iu_theme").then(data => {
      if (JSON.stringify(data?.iu_theme || null) !== text) return area.set({iu_theme: next});
    }).catch(() => { shared = ""; });
  }
  theme.addEventListener("click",()=>{
    picked=document.body.classList.contains("dark")?"light":"dark";
    save("iu_theme_mode",picked); apply();
  });
  darkMedia.addEventListener("change",()=>{if(!picked)apply();});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)apply();});
  apply();
  // Load unpacked không tự đặt __IU_DEV__. getSelf không cần quyền management.
  if (checkingPreview) {
    void (async () => {
      try {
        const self = await chrome.management?.getSelf?.();
        preview = self?.id === location.hostname && self.installType === "development";
      } catch { /* Không xác minh được: giữ ngày thật tại Việt Nam. */ }
      finally { checkingPreview = false; apply(); }
    })();
  }
  // Trang khác (Edusoft) bật/tắt cảnh mùa → popup theo.
  globalThis.chrome?.storage?.onChanged?.addListener((changes, where) => {
    const value = where === "local" && changes.iu_theme?.newValue;
    if (!value || !["on","off"].includes(value.seasons)) return;
    const on = value.seasons === "on";
    if (on === decorate) return;
    decorate = on; save("iu_theme_seasons", on ? "on" : "off"); apply();
  });
  // Migrate only the prior appearance choice. Do not write to registration settings.
  if (!picked && globalThis.chrome?.storage?.local) chrome.storage.local.get("eds_settings").then(data=>{
    const old=data?.eds_settings?.theme;
    if(!picked && ["dark","light"].includes(old)) { picked=old; save("iu_theme_mode",old); apply(); }
  }).catch(()=>{});
  globalThis.IUTheme=Object.freeze({season, currentDate, element, stored, save,
    get decorate(){return decorate;},
    setSeasons(on){decorate=!!on;save("iu_theme_seasons",decorate?"on":"off");apply();}
  });
})();
