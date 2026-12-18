// IU Helper 3.3 · Hộp đen: đọc chrome.storage.local.iu_blackbox (do edusoft.js ghi trong lúc chạy) và tóm tắt dễ hiểu.
// Chỉ đọc + xuất tệp JSON khi bạn bấm. Không gửi lệnh tới Edusoft. (Ý tưởng nút xuất Blob lấy từ bản T2 của GPT.)
(function () {
  "use strict";
  const KEY = "iu_blackbox";
  const MODE = { register: "Đăng ký", collect: "Lấy lớp" };
  const OUT = {
    done: ["✅ Xong", "good"], halted: ["⛔ Đã dừng an toàn", "bad"], stopped: ["⏹ Bạn đã dừng", ""],
    waiting: ["⏳ Đang chờ bạn duyệt", ""], running: ["▶ Đang chạy", ""], cut: ["⚠ Bị ngắt giữa chừng", "bad"]
  };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (t) => { const d = new Date(t); return isNaN(d) ? "" : d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) + " " + d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }); };
  // Lần chạy còn ghi "đang chạy" mà 5 phút không có tin mới → tab/trình duyệt đã bị đóng hoặc máy ngủ.
  function outcome(r, now) { return (r.outcome === "running" && now - (r.at || 0) > 300000) ? "cut" : r.outcome; }
  function todo(r, o) {
    const lostSaved = !!r.page && !(r.page.selected || []).length && (r.locked || []).length > 0;
    if (o === "halted") return [(r.halted || []).some((x) => /chữ Edusoft/.test(x))
      ? "Trên Edusoft chọn ô Font → Unicode, rồi bấm ▶ Đăng ký lại."
      : "Đừng bấm Lưu Đăng Ký. Mở lại trang Đăng ký môn học để Edusoft hiện lại đúng các môn đã lưu, kiểm tra rồi chạy lại.", "bad"];
    if (o === "cut") return ["Mở lại Edusoft → Đăng ký môn học. Môn nào đã ‘Đã lưu vào CSDL’ thì giữ; bấm ▶ Đăng ký để chạy tiếp các môn còn lại.", "bad"];
    if (o === "waiting") return ["Mở tab Edusoft, xem bảng của IU Helper rồi bấm 💾 Lưu đăng ký.", ""];
    if (o === "running") return ["Tiện ích đang chạy – cứ để tab Edusoft mở.", ""];
    if (o === "stopped") return ["Bạn đã dừng. Môn đã lưu không bị đụng tới.", ""];
    if (r.mode === "collect") return ["Đã lấy lớp – mở tab 🗓 Xếp lịch.", "good"];
    const miss = (r.plan || []).filter((c) => !r.chosen[c] && !(r.locked || []).some((l) => l.startsWith(c)));
    if (lostSaved) return ["Kiểm tra lại trang Đăng ký: không thấy danh sách môn đã chọn ở lần đọc cuối.", "bad"];
    return miss.length ? ["Chưa chọn được: " + miss.join(", ") + " – xem nhóm khác hoặc lớp còn chỗ, rồi chạy lại.", ""] : ["Không cần làm gì thêm.", "good"];
  }
  function summary(r) {
    const now = Date.now(), o = outcome(r, now), [label, cls] = OUT[o] || [o, ""];
    const chosen = Object.entries(r.chosen || {}).map(([c, g]) => c + "-" + g);
    const fx = r.fixes || {}, fixes = [];
    if (fx.reopen) fixes.push(`mở lại trang ${fx.reopen} lần`);
    if (fx.relogin) fixes.push(`đăng nhập lại ${fx.relogin} lần`);
    if (fx.font) fixes.push(`đổi chữ về Unicode ${fx.font} lần`);
    const failed = Object.entries(r.failed || {}).map(([c, g]) => c + " (" + g.join(", ") + ")");
    const [doText, doCls] = todo(r, o);
    const k = (name, v) => v ? `<div class="bb-k"><b>${name}:</b> ${esc(v)}</div>` : "";
    return `<div class="bb-h">${esc(MODE[r.mode] || r.mode)} · ${fmt(r.start)} <span class="${cls === "good" ? "ok" : cls === "bad" ? "bad" : ""}">${label}</span></div>`
      + k("Đã chọn", chosen.join(", ")) + k("Khoá giữ nguyên", (r.locked || []).join(", "))
      + k("Nhóm không vào được", failed.join("; ")) + k("Bỏ qua", (r.skipped || []).join(", "))
      + k("Tự xử lý", fixes.join(", ")) + k("Cảnh báo", [...(r.halted || []), ...(r.problems || [])].join("; "))
      + `<div class="bb-do ${doCls}">👉 ${esc(doText)}</div>`
      + `<details><summary class="sm">Nhật ký (${(r.log || []).length} dòng)</summary><div class="bb-log">${esc((r.log || []).slice(-40).join("\n"))}</div></details>`;
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { summary, outcome, todo }; return; }

  const el = (id) => document.getElementById(id);
  const box = el("bbLast"), btn = el("bbExport"), pick = el("bbPick"), badge = el("bbBadge");
  const storage = globalThis.chrome && chrome.storage && chrome.storage.local;
  if (!box || !btn || !storage) return;
  let runs = [];
  async function load() {
    const bb = (await storage.get(KEY))[KEY];
    runs = bb && bb.schema === "iu-bb-2" && Array.isArray(bb.runs) ? bb.runs.filter((r) => r && r.start).sort((a, b) => a.start - b.start) : [];
    render();
  }
  function render() {
    btn.disabled = !runs.length; pick.hidden = runs.length < 2;
    if (!runs.length) { box.innerHTML = '<div class="hint">Chưa có lần chạy nào được ghi.</div>'; badge.textContent = ""; return; }
    const keep = pick.value;
    pick.innerHTML = runs.slice().reverse().map((r) => `<option value="${r.id}">${esc(fmt(r.start))} · ${esc(MODE[r.mode] || r.mode)}</option>`).join("");
    if (keep && runs.some((r) => String(r.id) === keep)) pick.value = keep;
    const r = runs.find((x) => String(x.id) === pick.value) || runs[runs.length - 1];
    box.innerHTML = summary(r);
    const last = runs[runs.length - 1], o = outcome(last, Date.now());
    badge.textContent = (OUT[o] || [""])[0];
  }
  pick.addEventListener("change", render);
  btn.addEventListener("click", async () => {
    await load(); if (!runs.length) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ schema: "iu-bb-2", exportedAt: new Date().toISOString(), runs }, null, 1)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "IU-Helper-hop-den.json";
    try { a.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 10000); }
  });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch[KEY]) load(); });
  load().catch(() => { box.innerHTML = '<div class="hint">Không đọc được hộp đen.</div>'; });
})();
