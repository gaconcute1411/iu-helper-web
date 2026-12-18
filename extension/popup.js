// IU Helper – popup
const $ = (s) => document.querySelector(s);
const hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
const store = {
  async get(k) { if (hasChrome) return (await chrome.storage.local.get(k))[k]; const v = localStorage.getItem(k); return v ? JSON.parse(v) : undefined; },
  async set(k, v) { if (hasChrome) return chrome.storage.local.set({ [k]: v }); localStorage.setItem(k, JSON.stringify(v)); },
  async del(k) { if (hasChrome) return chrome.storage.local.remove(k); localStorage.removeItem(k); }
};
const COLORS = ["#f97316", "#2563eb", "#16a34a", "#9333ea", "#db2777", "#0891b2", "#ca8a04", "#4f46e5", "#dc2626", "#0d9488"];
const GRID_DAYS = ["Hai", "Ba", "Tư", "Năm", "Sáu", "Bảy"];
let S = null;
let POOL = {};       // danh sách lớp đã lấy từ Edusoft        // cài đặt (gồm plan)
let lastGen = null;  // kết quả xếp lịch gần nhất
let REG = {}, REGSET = new Set(), AUTO_UNARMED = false, CLS = {};   // CLS: lớp đã đọc được (eds_cls_seen + eds_pool) để vẽ môn đã lưu ngoài kế hoạch   // môn đã lưu thật trên Edusoft (eds_registered)
let RM = null, CTDT = null;          // lộ trình + CTĐT (để biết môn kỳ tới)
const avoid = new Set();

let toastT = null;
function status(t, cls = "") {
  const e = $("#status"); e.textContent = t; e.className = "status " + cls;
  const T = $("#toast"); if (!T || !t) return;
  T.textContent = (cls === "ok" ? "✅ " : cls === "err" ? "⚠ " : "") + t; T.className = "toast show " + (cls || "info");
  clearTimeout(toastT); toastT = setTimeout(() => T.className = "toast " + (cls || "info"), cls === "err" ? 5000 : 3500);
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
async function save() { await store.set("eds_settings", S); }

// ---------------- thời khoá biểu ----------------
function timetable(el, blocks) {
  // blocks: [{label, color, day, start, len, clash}]
  let h = '<div class="hd"></div>' + GRID_DAYS.map((d) => `<div class="hd">${d}</div>`).join("");
  for (let p = 1; p <= 12; p++) {
    h += `<div class="pl" style="grid-row:${p + 1};grid-column:1">${p}</div>`;
    for (let c = 0; c < 6; c++) h += `<div class="cell" style="grid-row:${p + 1};grid-column:${c + 2}"></div>`;
  }
  for (const b of blocks) {
    const c = GRID_DAYS.indexOf(b.day); if (c < 0) continue;
    const len = Math.max(1, Math.min(b.len || 3, 13 - b.start));
    h += `<div class="blk${b.clash ? " clash" : ""}" title="${esc(b.title || b.label)}" style="grid-column:${c + 2};grid-row:${b.start + 1}/span ${len};background:${b.color}">${esc(b.label)}</div>`;
  }
  el.innerHTML = h;
}


// Bảng giống bảng lớp Edusoft: Mã MH | NMH | TTH | Mã lớp | CL | Thứ | Tiết BD | ST
function sessCells(ss) {
  if (!ss || !ss.length) return '<td colspan="3"><i>không kiểm tra lịch</i></td>';
  const col = (f) => `<td class="ss">${ss.map((x) => `<div>${esc(f(x))}</div>`).join("")}</td>`;
  return col((x) => x[0]) + col((x) => x[1]) + col((x) => x[2]);
}
function etTable(plan, editable) {
  let h = `<table class="et"><tr><th></th><th>Mã MH</th><th>NMH</th><th>TTH</th><th>Mã lớp</th><th>CL</th><th>Thứ</th><th>Tiết BD</th><th>ST</th>${editable ? "<th></th>" : ""}</tr>`;
  plan.forEach((c, i) => {
    if (c._hide) return;
    h += `<tr class="ct"><td colspan="${editable ? 10 : 9}"><span class="dot" style="display:inline-block;background:${COLORS[i % COLORS.length]}"></span> ${esc(c.code)} <span class="nm">${esc(c.name || "")}</span>${editable ? `<span class="acts"><button class="mini-btn" data-act="up" data-i="${i}" title="Lên">▲</button><button class="mini-btn" data-act="down" data-i="${i}" title="Xuống">▼</button><button class="mini-btn" data-act="del" data-i="${i}" title="Xoá môn">✕</button></span>` : ""}</td></tr>`;
    (c.options || []).forEach((o, k) => {
      const full = /^(hết|full)$/i.test(String(o.liveCl || o.cl || "").trim());
      h += `<tr class="${k ? "bk" : "main"}${o.warn ? " w" : ""}" title="${esc(o.warn || "")}"><td><span class="role">${k ? "DP" + k : "Chính"}</span>${o.verified === true ? '<span class="vok" title="Khớp bảng lớp trên Edusoft">✓</span>' : o.verified === false ? '<span class="vno" title="Khác bảng lớp trên Edusoft">!</span>' : ""}</td><td>${esc(c.code)}</td><td>${esc(o.group)}</td><td>${esc(o.tth || "")}</td><td>${esc(o.classCode || "")}</td><td class="${full ? "full" : ""}">${esc(o.liveCl || o.cl || "")}</td>${sessCells(o.sessions)}`
        + (editable ? `<td>${k ? `<button class="mini-btn" data-act="prim" data-i="${i}" data-k="${k}" title="Đưa lên làm nhóm chính">⇧</button>` : ""}<button class="mini-btn" data-act="delopt" data-i="${i}" data-k="${k}" title="Xoá nhóm">✕</button></td>` : "") + "</tr>";
    });
  });
  return h + "</table>";
}

// ---------------- tab Đăng ký ----------------
async function renderChosen() {
  const c = S.chosen, el = $("#chosenBox");
  if (!c) { el.innerHTML = ""; return; }
  const pool = (await store.get("eds_pool")) || {};
  const nPool = S.plan.filter((p) => pool[p.code]).length;
  el.innerHTML = `<div class="chosen"><div class="h">✅ Lịch đã chốt (#${c.n}) <button class="link" id="unchoose">bỏ chốt</button></div>
    <div class="s">${esc(c.summary)}</div>
    <div class="s">${c.days} ngày: ${esc(c.dayList.join(", "))} · trống ${c.gaps} tiết · chốt lúc ${new Date(c.at).toLocaleString("vi-VN")}</div>
    <div class="s">Nhóm nào hỏng → thử dự phòng, rồi tự xếp lại từ lớp đã lấy (${nPool}/${S.plan.length} môn).</div></div>`;
  $("#unchoose").onclick = async () => { S.chosen = null; await save(); renderChosen(); };
}
function regGroupOf(code) { return (REG.groups || {})[code] || ""; }
function renderPlan() {
  const list = $("#courseList"), plan = S.plan || [];
  const pend = plan.filter((c) => !REGSET.has(c.code)), donePlan = plan.filter((c) => REGSET.has(c.code));
  const extraReg = [...REGSET].filter((c) => !plan.some((p) => p.code === c));
  const doneHtml = (donePlan.length || extraReg.length) ? `<details class="donebox"${pend.length ? "" : " open"}><summary>✅ Đã đăng ký trên Edusoft: ${donePlan.length + extraReg.length} môn</summary>
      ${[...donePlan.map((c) => c.code), ...extraReg].map((c) => `<div>• ${esc(c)}${regGroupOf(c) ? " – nhóm " + esc(regGroupOf(c)) : ""}${(plan.find((p) => p.code === c) || {}).name ? " · " + esc(plan.find((p) => p.code === c).name) : ""}</div>`).join("")}
      <div class="muted sm">Đọc lúc ${REG.at ? new Date(REG.at).toLocaleString("vi-VN") : "—"}. Môn đã lưu không nằm trong hàng chờ tự đăng ký.</div></details>` : "";
  if (!plan.length) list.innerHTML = doneHtml + '<div class="hint">Chưa có môn nào. Chốt một lịch ở tab Xếp lịch, hoặc dán dòng lớp từ Edusoft ở mục bên dưới.</div>';
  else if (!pend.length) list.innerHTML = `<div class="alldone">🎉 Đã đăng ký xong kỳ này – ${donePlan.length} môn trong kế hoạch đều đã lưu trên Edusoft.</div>` + doneHtml;
  else {
    const marked = markWarnings(plan).map((c) => REGSET.has(c.code) ? Object.assign({}, c, { _hide: true }) : c);
    list.innerHTML = etTable(marked, true) + doneHtml;
    const all = pend.flatMap((c) => c.options.map((o) => [c.code, o]));
    const checked = all.filter(([, o]) => o.verified !== null);
    if (checked.length) {
      const bad = all.filter(([, o]) => o.warn);
      const miss = all.length - checked.length;
      list.innerHTML += `<div class="vsum ${bad.length ? "no" : "ok"}">${bad.length ? "⚠" : "✅"} Đối chiếu với lớp đã lấy từ Edusoft: ${checked.filter(([, o]) => o.verified).length}/${checked.length} nhóm khớp`
        + (miss ? ` · ${miss} nhóm chưa đối chiếu (môn chưa lấy lớp)` : "")
        + (bad.length ? "<br>" + bad.map(([code, o]) => `• ${esc(code)} nhóm ${esc(o.group + (o.tth ? "-" + o.tth : ""))}: ${esc(o.warn)}`).join("<br>") : "") + "</div>";
    }
  }
  // tín chỉ không có trong dữ liệu nhập → chỉ đếm số môn
  $("#credits").textContent = plan.length ? (pend.length ? `${pend.length} môn chờ · ${pend.reduce((n, c) => n + (c.options || []).length, 0)} phương án` : "") + (donePlan.length ? `${pend.length ? " · " : ""}${donePlan.length} đã lưu` : "") : "";
  const allDone = plan.length && !pend.length;
  ["#arm", "#runNow"].forEach((id) => { const b = $(id); if (b) b.disabled = !!allDone; });
  if (allDone && S.startTime && hasChrome && !AUTO_UNARMED) {   // xong hết → tự huỷ hẹn giờ (một lần)
    AUTO_UNARMED = true; chrome.alarms.clear("iu-register"); chrome.runtime.sendMessage({ type: "iu-unarmed" }).catch(() => {});
    S.startTime = ""; save(); $("#startTime").value = ""; status("Mọi môn đã lưu trên Edusoft – đã tự huỷ hẹn giờ.", "ok");
  }

  // thời khoá biểu của nhóm chính + kiểm tra trùng
  const blocks = [], mains = plan.map((c) => (c.options || [])[0]).filter(Boolean);
  const clashes = [];
  plan.forEach((c, i) => {
    const o = (c.options || [])[0]; if (!o) return;
    plan.forEach((d, j) => { const p = (d.options || [])[0]; if (j > i && p && iuClash(o.sessions || [], p.sessions || [])) clashes.push(c.code + " ↔ " + d.code); });
  });
  const mainOf = (c) => { const g = regGroupOf(c.code); return (REGSET.has(c.code) && g && (c.options || []).find((o) => o.group === g)) || (c.options || [])[0]; };
  plan.forEach((c, i) => {
    const o = mainOf(c); if (!o) return;
    if (REGSET.has(c.code) && regGroupOf(c.code) && o.group !== regGroupOf(c.code)) return;   // đã lưu nhóm khác kế hoạch → vẽ theo giờ thật ở dưới
    const isClash = clashes.some((x) => x.includes(c.code));
    (o.sessions || []).forEach(([d, s, l]) => blocks.push({ label: c.code.replace(/IU$/, "") + "·" + o.group + (o.tth ? "-" + o.tth : ""), title: `${c.code} ${c.name || ""} nhóm ${o.group}`, color: COLORS[i % COLORS.length], day: d, start: s, len: l, clash: isClash }));
  });
  // 3.4.1: môn đã lưu trên Edusoft nhưng không có trong kế hoạch (hoặc nhóm đã lưu không có trong kế hoạch) – vẫn phải hiện trên lịch
  const drawn = new Set(plan.filter((c) => { const o = mainOf(c); return o && (o.sessions || []).length && (!REGSET.has(c.code) || !regGroupOf(c.code) || o.group === regGroupOf(c.code)); }).map((c) => c.code));
  const noTime = [];
  [...REGSET].filter((c) => !drawn.has(c)).forEach((code, k) => {
    const g = regGroupOf(code), list = CLS[code] || [];
    const x = list.find((o) => o.group === g && !o.tth) || list.find((o) => o.group === g) || (!g && list.length === 1 ? list[0] : null);
    if (!x || !(x.sessions || []).length) { noTime.push(code + (g ? "-" + g : "")); return; }
    const isClash = blocks.some((b) => (x.sessions || []).some(([d, s0, l]) => b.day === d && s0 < b.start + (b.len || 3) && b.start < s0 + (l || 3)));
    const pc = plan.find((p) => p.code === code);
    (x.sessions || []).forEach(([d, s0, l]) => blocks.push({ label: code.replace(/IU$/, "") + "·" + x.group + (x.tth ? "-" + x.tth : ""), title: `${code} ${(pc && pc.name) || x.name || ""} nhóm ${x.group} – đã lưu trên Edusoft`, color: COLORS[(plan.length + k) % COLORS.length], day: d, start: s0, len: l, clash: isClash }));
  });
  timetable($("#grid"), blocks);
  const nt = $("#noTime");
  if (nt) nt.innerHTML = noTime.length ? `⚠ Đã lưu trên Edusoft nhưng chưa có giờ học nên chưa vẽ lên lịch: <b>${noTime.map(esc).join(", ")}</b> <button class="btn ghost sm" id="fetchRegTime" title="Mở Edusoft, lọc từng môn và chỉ ĐỌC giờ học – không tick, không lưu, không đụng môn đã lưu">⬇ Lấy giờ học</button>` : "";
  if (noTime.length && $("#fetchRegTime")) $("#fetchRegTime").onclick = async () => {
    if (!hasChrome) return status("(chạy thử ngoài Chrome)", "");
    const run = await store.get("eds_run");
    if (run && run.active) return status("IU Helper đang chạy trên Edusoft – lấy giờ học sau khi xong.", "err");
    const codes = noTime.map((x) => x.split("-")[0]);
    const r = await chrome.runtime.sendMessage({ type: "iu-arm", mode: "collect", codes, only: true });
    status(r && r.ok ? `Đang đọc giờ học của ${codes.join(", ")} trên Edusoft (chỉ lọc + đọc).` : (r && r.error) || "Không chạy được.", r && r.ok ? "ok" : "err");
  };
  if ($("#codeChips")) renderChips();
  $("#clashMsg").textContent = clashes.length ? "⚠ Nhóm chính bị trùng giờ: " + clashes.join(", ") : "";
  if (S) renderReady();
  void mains;
}
$("#courseList").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const i = +b.dataset.i, k = +b.dataset.k, plan = S.plan;
  if (b.dataset.act === "del") plan.splice(i, 1);
  if (b.dataset.act === "up" && i > 0) [plan[i - 1], plan[i]] = [plan[i], plan[i - 1]];
  if (b.dataset.act === "down" && i < plan.length - 1) [plan[i + 1], plan[i]] = [plan[i], plan[i + 1]];
  if (b.dataset.act === "delopt") { plan[i].options.splice(k, 1); if (!plan[i].options.length) plan.splice(i, 1); }
  if (b.dataset.act === "prim") { const [o] = plan[i].options.splice(k, 1); plan[i].options.unshift(o); }
  await save(); renderPlan();
});

// dán: ưu tiên dòng bảng lớp Edusoft, không được thì đọc kiểu chữ
function poolToPlan(pool) {
  return Object.entries(pool).map(([code, list]) => ({
    code, name: (list[0] || {}).name || "",
    options: list.map((x) => ({ group: x.group, tth: x.tth || "", sessions: x.sessions, classCode: x.classCode || "", cl: x.cl || "" }))
  }));
}
function readPaste() {
  const txt = $("#pasteBox").value;
  if (!txt.trim()) return null;
  const t = iuParseClassTable(txt);
  if (t.count) return { plan: poolToPlan(t.pool), errors: t.errors, kind: "bảng Edusoft" };
  const r = iuParseText(txt); return { plan: r.plan, errors: r.errors || [], kind: "danh sách chữ" };
}
function markWarnings(plan) {
  const req = S.requireClass || "";
  const mains = plan.map((c) => [c.code, (c.options || [])[0]]).filter((x) => x[1]);
  for (const c of plan) for (const [k, o] of (c.options || []).entries()) {
    const w = [];
    if (/^(hết|full)$/i.test(String(o.cl || "").trim())) w.push("lớp đã HẾT chỗ lúc chép");
    if (req && o.classCode && !o.classCode.includes(req)) w.push(`mã lớp không chứa "${req}" – sẽ bị bỏ qua`);
    if (!k) for (const [code, m] of mains) if (code !== c.code && iuClash(o.sessions || [], m.sessions || [])) w.push("trùng giờ nhóm chính " + code);
    // đối chiếu với danh sách lớp đã lấy từ Edusoft (nếu có)
    o.verified = null;
    const live = POOL[c.code];
    if (live && live.length) {
      const x = live.find((y) => y.group === o.group && (!o.tth || y.tth === o.tth));
      if (!x) w.push("Edusoft không có nhóm này");
      else {
        const key = (ss) => (ss || []).map(([d, st]) => d + st).sort().join(",");
        if ((o.sessions || []).length && key(o.sessions) !== key(x.sessions)) w.push("Edusoft ghi lịch khác: " + iuFmtSessions(x.sessions));
        if (o.classCode && x.classCode && o.classCode.toUpperCase() !== x.classCode.toUpperCase()) w.push("mã lớp trên Edusoft là " + x.classCode);
        if (req && x.classCode && !x.classCode.includes(req)) w.push(`mã lớp ${x.classCode} không chứa "${req}"`);
        if (/^(hết|full)$/i.test(String(x.cl || "").trim())) w.push("Edusoft báo HẾT chỗ lúc lấy lớp");
        o.verified = !w.length; o.liveCl = x.cl; o.liveCode = x.classCode;
      }
    }
    o.warn = w.join("; ");
  }
  return plan;
}
function pastePreview() {
  const el = $("#pastePreview"), r = readPaste();
  if (!r) { el.innerHTML = ""; return null; }
  if (!r.plan.length) { el.innerHTML = '<div class="e">✖ Chưa đọc được lớp nào. Chép cả dòng lớp trên Edusoft (từ cột Mã MH tới cột ST).</div>'; return r; }
  // xem trước như sau khi gộp vào kế hoạch hiện tại
  const merged = JSON.parse(JSON.stringify(S.plan));
  for (const c of r.plan) { const old = merged.find((x) => x.code === c.code); if (!old) merged.push(c); else c.options.forEach((o) => { if (!old.options.some((p) => p.group === o.group && p.tth === o.tth)) old.options.push(o); }); }
  const show = markWarnings(merged.filter((c) => r.plan.some((p) => p.code === c.code)));
  el.innerHTML = `<div class="muted sm">Đọc được ${r.plan.length} môn (${r.kind}). Xem trước sau khi thêm:</div>` + etTable(show, false)
    + show.flatMap((c) => c.options.filter((o) => o.warn).map((o) => `<div class="e">⚠ ${esc(c.code)} nhóm ${esc(o.group + (o.tth ? "-" + o.tth : ""))}: ${esc(o.warn)}</div>`)).join("")
    + r.errors.map((e) => `<div class="e">✖ ${esc(e)}</div>`).join("");
  return r;
}
$("#pasteBox").addEventListener("input", pastePreview);
async function applyPaste(replace) {
  const r = readPaste(); if (!r || !r.plan.length) return status("Không đọc được môn nào từ nội dung dán.", "err");
  if (replace) S.plan = r.plan;
  else for (const c of r.plan) {
    const old = S.plan.find((x) => x.code === c.code);
    if (!old) S.plan.push(c);
    else { if (!old.name && c.name) old.name = c.name; c.options.forEach((o) => { if (!old.options.some((p) => p.group === o.group && p.tth === o.tth)) old.options.push(o); }); }
  }
  S.plan.forEach((c) => c.options.forEach((o) => delete o.warn));
  await save(); renderPlan(); $("#pasteBox").value = ""; $("#pastePreview").innerHTML = "";
  status(`Đã ${replace ? "thay bằng" : "thêm"} ${r.plan.length} môn (${r.kind}).`, "ok");
}
$("#pasteAdd").onclick = () => applyPaste(false);
$("#pasteReplace").onclick = () => applyPaste(true);
$("#copyTable").onclick = async () => {
  const rows = [["Vai trò", "Mã MH", "Tên môn", "NMH", "TTH", "Mã lớp", "Thứ", "Tiết BD", "ST"].join("\t")];
  S.plan.forEach((c) => c.options.forEach((o, k) => (o.sessions.length ? o.sessions : [["", "", ""]]).forEach((s, n) =>
    rows.push([n ? "" : (k ? "DP" + k : "Chính"), n ? "" : c.code, n ? "" : c.name || "", n ? "" : o.group, n ? "" : o.tth || "", n ? "" : o.classCode || "", ...s].join("\t")))));
  try { await navigator.clipboard.writeText(rows.join("\n")); status("Đã chép bảng – dán vào Excel/Sheets.", "ok"); } catch (e) { status("Không chép được vào clipboard.", "err"); }
};
$("#copyText").onclick = async () => { try { await navigator.clipboard.writeText(iuPlanToText(S.plan)); status("Đã chép kế hoạch.", "ok"); } catch (e) { $("#pasteBox").value = iuPlanToText(S.plan); status("Kế hoạch đã đưa vào ô dán.", "ok"); } };

// tuỳ chọn
["requireClass", "allowedExtra"].forEach((id) => $("#" + id).addEventListener("change", async (e) => { S[id] = e.target.value.trim(); await save(); }));
$("#saveEach").addEventListener("change", async (e) => { S.saveEach = e.target.checked; await save(); status(S.saveEach ? "Đã bật Lưu ngay sau mỗi môn." : "Đã tắt Lưu ngay sau mỗi môn – chỉ lưu một lần ở cuối.", "ok"); });
$("#autoSave").addEventListener("change", async (e) => { S.autoSave = e.target.checked; await save(); renderReady(); status(S.autoSave ? "Đã bật Tự bấm Lưu Đăng Ký." : "Đã tắt Tự bấm Lưu – tiện ích sẽ chờ bạn duyệt.", "ok"); });

// hẹn giờ / chạy
$("#arm").onclick = async () => {
  const v = $("#startTime").value; if (!v) return status("Chọn ngày giờ đăng ký.", "err");
  const when = new Date(v).getTime(); if (when < Date.now()) return status("Thời điểm đã qua.", "err");
  if (!S.plan.length) return status("Chưa có môn trong kế hoạch.", "err");
  S.startTime = v; await save();
  if (hasChrome) {
    await chrome.alarms.create("iu-register", { when });
    chrome.runtime.sendMessage({ type: "iu-armed", when }).catch(() => {});
    const a = await chrome.alarms.get("iu-register");
    if (!a) return status("Chrome không nhận hẹn giờ – thử lại.", "err");
  }
  status(`Đã hẹn ${new Date(when).toLocaleString("vi-VN")}. Giữ Chrome mở, máy không ngủ.`, "ok");
  renderReady();
};
$("#unarm").onclick = async () => { if (hasChrome) { await chrome.alarms.clear("iu-register"); chrome.runtime.sendMessage({ type: "iu-unarmed" }).catch(() => {}); } S.startTime = ""; await save(); $("#startTime").value = ""; status("Đã huỷ hẹn giờ.", "ok"); renderReady(); };
$("#runNow").onclick = async () => {
  if (!S.plan.length) return status("Chưa có môn trong kế hoạch.", "err");
  if (!hasChrome) return status("(chạy thử ngoài Chrome)", "");
  const r = await chrome.runtime.sendMessage({ type: "iu-arm", mode: "register" });
  status(r && r.ok ? "Đã mở Edusoft – theo dõi bảng IU Helper ở góc phải trang." : (r && r.error) || "Không chạy được.", r && r.ok ? "ok" : "err");
};
$("#openEdu").onclick = () => hasChrome ? chrome.tabs.create({ url: "https://edusoftweb.hcmiu.edu.vn/Default.aspx?page=dkmonhoc" }) : null;



// ---------------- bảng "sẵn sàng" dưới ô hẹn giờ ----------------
let readyTimer = null, credCache = null, TIME = null;
function fmtLeft(ms) {
  if (ms <= 0) return "đang tới giờ";
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + " giờ " : "") + (h || m ? m + " phút " : "") + x + " giây";
}
async function renderReady() {
  const el = $("#ready");
  const alarm = hasChrome ? await chrome.alarms.get("iu-register") : null;
  TIME = (await store.get("iu_time")) || null;
  if (hasChrome && credCache === null) { try { credCache = await chrome.runtime.sendMessage({ type: "iu-cred-status" }); } catch (e) { credCache = { has: false }; } }
  const cred = credCache || { has: false };
  const n = S.plan.length, opts = S.plan.reduce((a, c) => a + c.options.length, 0);
  const items = [
    [!!alarm, alarm ? `Đã hẹn lúc <b>${new Date(alarm.scheduledTime).toLocaleTimeString("vi-VN")} ${new Date(alarm.scheduledTime).toLocaleDateString("vi-VN")}</b> · còn <span id="left">${fmtLeft(alarm.scheduledTime - Date.now())}</span>`
      + (TIME && TIME.offset != null ? ` · theo giờ máy chủ (máy bạn lệch ${(TIME.offset / 1000).toFixed(1)} giây)` : "") : "Chưa hẹn giờ – chọn ngày giờ rồi bấm Đặt hẹn"],
    [!!cred.has, cred.has ? `Mật khẩu đang lưu cho <b>${esc(cred.user)}</b> (${cred.len} ký tự)` : "Chưa lưu mật khẩu – phải tự đăng nhập lúc chạy"],
    [!!S.autoSave, S.autoSave ? "Tự bấm “Lưu Đăng Ký” khi mọi thứ khớp" : "Chưa bật Tự bấm Lưu – tiện ích sẽ dừng chờ bạn duyệt"],
    [n > 0, n ? `${n} môn · ${opts} phương án` : "Chưa có môn trong kế hoạch"]
  ];
  const allOk = items.every((x) => x[0]);
  el.className = "ready " + (allOk ? "ok" : alarm ? "pend" : "");
  el.innerHTML = `<div class="rt">${allOk ? "✅ Sẵn sàng tự đăng ký khi bạn không ngồi máy" : alarm ? "⏰ Đã hẹn giờ – còn thiếu:" : "Chưa sẵn sàng"}</div>`
    + items.map(([ok, t]) => `<div class="ck"><b class="${ok ? "y" : "n"}">${ok ? "✓" : "✗"}</b><span>${t}</span></div>`).join("")
    + (alarm ? '<div class="ck m"><b></b><span>Giữ Chrome mở và máy không ngủ tới giờ hẹn.</span></div>' : "");
  clearInterval(readyTimer);
  if (alarm) readyTimer = setInterval(() => { const l = document.getElementById("left"); if (l) l.textContent = fmtLeft(alarm.scheduledTime - Date.now()); }, 1000);
}

// ---------------- tự đăng nhập ----------------
async function credStatus() {
  if (!hasChrome) { $("#credState").textContent = ""; return; }
  let r; try { r = await chrome.runtime.sendMessage({ type: "iu-cred-status" }); } catch (e) { r = { has: false }; }
  credCache = r || { has: false };
  $("#credState").className = "badge " + (r && r.has ? "ok" : "no");
  $("#credState").textContent = r && r.has ? `✓ ${r.persist ? "đã lưu lâu dài" : "lưu tạm"} · ${r.user}` : "✗ chưa lưu";
  $("#credInfo").className = "credinfo " + (r && r.has ? "ok" : "no");
  $("#credInfo").textContent = r && r.has
    ? `✅ Mật khẩu ${r.persist ? "đã lưu lâu dài (mã hoá)" : "lưu tạm đến khi tắt Chrome"} cho ${r.user} – ${r.len} ký tự, lưu lúc ${new Date(r.at).toLocaleString("vi-VN")}${r.hasPin ? " · có PIN" : ""}.`
    : r && r.broken ? "⚠ Không giải mã được mật khẩu đã lưu (tiện ích bị cài lại?) – hãy lưu lại." : "Chưa có mật khẩu nào được lưu.";
  $("#pinOld").style.display = r && r.hasPin ? "" : "none";
  $("#pinNew").querySelector("label").firstChild.textContent = r && r.hasPin ? "PIN mới (để trống = giữ PIN cũ)" : "Mã PIN (4–8 số, để đổi/xoá sau này)";
  if (r && r.has && !$("#cUser").value) $("#cUser").value = r.user;
  renderReady();
  return r;
}
$("#cCheck").onclick = async () => { const r = await credStatus(); status(r && r.has ? `Mật khẩu còn lưu cho ${r.user} (${r.len} ký tự${r.persist ? ", lâu dài" : ", tạm"}).` : "Không còn mật khẩu nào được lưu – nhập lại.", r && r.has ? "ok" : "err"); };
$("#cPersist").addEventListener("change", (e) => { $("#pinNew").style.display = e.target.checked ? "" : "none"; });
$("#cSave").onclick = async () => {
  const user = $("#cUser").value.trim().toLowerCase(), p1 = $("#cPass").value, p2 = $("#cPass2").value;
  const persist = $("#cPersist").checked, pin = $("#cPin").value.trim(), pin2 = $("#cPin2").value.trim(), oldPin = $("#cPinOld").value.trim();
  if (!user) return status("Nhập tên đăng nhập (MSSV).", "err");
  if (!p1) return status("Nhập mật khẩu.", "err");
  if (p1 !== p2) { $("#cPass2").value = ""; return status("Hai lần nhập mật khẩu không khớp – nhập lại ô thứ hai.", "err"); }
  const hadPin = credCache && credCache.hasPin;
  if (persist && (pin || !hadPin)) {
    if (!/^\d{4,8}$/.test(pin)) return status("Đặt mã PIN 4–8 chữ số để bảo vệ mật khẩu lưu lâu dài.", "err");
    if (pin !== pin2) { $("#cPin2").value = ""; return status("Hai lần nhập PIN không khớp.", "err"); }
  }
  if (!hasChrome) return status("(chạy thử ngoài Chrome)", "");
  const r = await chrome.runtime.sendMessage({ type: "iu-cred-save", user, pass: p1, persist, pin: persist ? pin : "", oldPin });
  if (!r || !r.ok) return status((r && r.error) || "Không lưu được.", "err");
  ["#cPass", "#cPass2", "#cPin", "#cPin2", "#cPinOld"].forEach((x) => ($(x).value = ""));
  S.loginUser = user; await save();
  status(`Đã lưu mật khẩu (${r.len} ký tự) cho ${user} – ${r.persist ? "lâu dài, mã hoá" + (r.hasPin ? ", có PIN" : "") : "tạm đến khi tắt Chrome"}.`, "ok");
  credStatus();
};
$("#cClear").onclick = async () => {
  if (!hasChrome) return;
  const r = await chrome.runtime.sendMessage({ type: "iu-cred-clear", pin: $("#cPinOld").value.trim() });
  if (!r || !r.ok) return status((r && r.error) || "Không xoá được.", "err");
  $("#cPinOld").value = ""; status("Đã xoá mật khẩu đã lưu.", "ok"); credStatus();
};
document.querySelectorAll(".eye").forEach((b) => b.onclick = (e) => { e.preventDefault(); const i = document.getElementById(b.dataset.for); i.type = i.type === "password" ? "text" : "password"; });


// ---------------- tự xếp lại khi hết chỗ ----------------
function genOptsFromUI() {
  return {
    onlyOpen: true, requireClass: S.requireClass || "",
    prefer: (document.querySelector('input[name="rpPref"]:checked') || {}).value || "few",
    noAdjacent: $("#rpAdj").checked, avoidMorning: $("#rpMorning").checked, avoidAfternoon: $("#rpAfternoon").checked,
    avoidDays: [...document.querySelectorAll("#rpDays button.on")].map((b) => b.dataset.d)
  };
}
function renderReplan() {
  const g = S.genOpts || {};
  $("#rpOn").checked = S.autoReplan !== false;
  $("#rpState").textContent = S.autoReplan !== false ? "bật" : "tắt"; $("#rpState").className = "badge " + (S.autoReplan !== false ? "ok" : "no");
  const r = document.querySelector(`input[name="rpPref"][value="${g.prefer || "few"}"]`); if (r) r.checked = true;
  $("#rpAdj").checked = !!g.noAdjacent; $("#rpMorning").checked = !!g.avoidMorning; $("#rpAfternoon").checked = !!g.avoidAfternoon;
  $("#rpDays").innerHTML = '<span class="muted sm" style="align-self:center">Nghỉ:</span>' + GRID_DAYS.map((d) => `<button data-d="${d}" class="${(g.avoidDays || []).includes(d) ? "on" : ""}">${d}</button>`).join("");
}
async function saveReplan(msg) { S.autoReplan = $("#rpOn").checked; S.genOpts = genOptsFromUI(); await save(); renderReplan(); if (msg) status(msg, "ok"); }
$("#rpDays").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; b.classList.toggle("on"); saveReplan(`Ngày nghỉ khi xếp lại: ${[...document.querySelectorAll("#rpDays button.on")].map((x) => x.dataset.d).join(", ") || "không"}.`); });
["#rpOn", "#rpAdj", "#rpMorning", "#rpAfternoon"].forEach((id) => $(id).addEventListener("change", () => saveReplan("Đã lưu tuỳ chọn xếp lại.")));
document.querySelectorAll('input[name="rpPref"]').forEach((r) => r.addEventListener("change", () => saveReplan("Đã lưu ưu tiên xếp lại.")));

// ---------------- tab Xếp lịch ----------------
const ckey = (x) => x.group + "-" + (x.tth || "");
async function renderPool() {
  const pool = (await store.get("eds_pool")) || {};
  const changed = JSON.stringify(pool) !== JSON.stringify(POOL);
  POOL = pool; if (changed && S) renderPlan();
  const codes = Object.keys(pool), ex = S.excluded || {};
  const el = $("#poolSum");
  if (!codes.length) { el.innerHTML = '<span class="hint">Chưa có. Khi cổng đăng ký (kể cả đăng ký thử) mở, bấm “Lấy danh sách lớp” – hoặc dán bảng lớp ở mục trên.</span>'; return pool; }
  el.innerHTML = codes.map((c) => {
    const off = ex[c] || [], on = pool[c].filter((x) => !off.includes(ckey(x))).length;
    return `<details class="pc"><summary>${esc(c)} <span class="nm" style="font-weight:600;color:var(--mute)">${esc((pool[c][0] || {}).name || "")}</span><span class="muted">${on}/${pool[c].length} lớp</span><button class="x" data-del="${esc(c)}" title="Bỏ môn này">✕</button></summary>
      ${pool[c].map((x) => { const k = ckey(x), isOff = off.includes(k), full = /^(hết|full)$/i.test(String(x.cl).trim());
        return `<label class="cl${isOff ? " off" : ""}"><input type="checkbox" data-c="${esc(c)}" data-k="${esc(k)}" ${isOff ? "" : "checked"}><span class="g">${esc(x.group)}${x.tth ? "-" + esc(x.tth) : ""}</span><span>${esc(iuFmtSessions(x.sessions))}${x.lecturer ? " · " + esc(x.lecturer) : ""}</span><span class="r">${esc(x.classCode)} ${full ? '<span class="full">Hết</span>' : esc(x.cl ? "còn " + x.cl : "")}</span></label>`; }).join("")}</details>`;
  }).join("");
  return pool;
}
$("#poolSum").addEventListener("change", async (e) => {
  const cb = e.target.closest("input[data-k]"); if (!cb) return;
  const ex = (S.excluded = S.excluded || {}), list = (ex[cb.dataset.c] = ex[cb.dataset.c] || []);
  if (cb.checked) ex[cb.dataset.c] = list.filter((k) => k !== cb.dataset.k); else if (!list.includes(cb.dataset.k)) list.push(cb.dataset.k);
  cb.closest(".cl").classList.toggle("off", !cb.checked);
  await save();
});
$("#poolSum").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-del]"); if (!b) return;
  e.preventDefault();
  const pool = (await store.get("eds_pool")) || {}; delete pool[b.dataset.del]; await store.set("eds_pool", pool); renderPool();
  syncPlanAfterPoolDelete([b.dataset.del]);
});
// ---- Môn cần xếp: kế hoạch + lộ trình kỳ tới + mã dán/ảnh (không nhập tay) ----
function doneSet() { return new Set(((CTDT && CTDT.rows) || []).filter((r) => r.done).map((r) => r.code)); }
function roadSemCodes() {
  const plan = (RM && RM.plan) || {}, done = doneSet(), keys = Object.keys(plan).sort();
  const left = (k) => (plan[k] || []).filter((c) => !done.has(c) && !REGSET.has(c));
  const sem = S.genSem && plan[S.genSem] ? S.genSem : keys.find((k) => left(k).length);
  return { sem, codes: sem ? left(sem) : [] };
}
function genChips() {
  const off = new Set(S.genOff || []), done = doneSet(), seen = new Set(), out = [];
  const add = (code, src) => { if (!code || seen.has(code) || REGSET.has(code) || done.has(code)) return; seen.add(code); out.push({ code, src, on: !off.has(code) }); };
  (S.plan || []).forEach((c) => add(c.code, "plan"));
  const r = roadSemCodes(); r.codes.forEach((c) => add(c, "road"));
  (S.genExtra || []).forEach((c) => add(c, "paste"));
  return { chips: out, sem: r.sem };
}
function renderChips() {
  const { chips, sem } = genChips(), SRC = { plan: "kế hoạch", road: "lộ trình", paste: "dán/ảnh" };
  $("#codeSem").textContent = sem && typeof rmSemLabel === "function" ? "Lộ trình: " + rmSemLabel(sem) : "";
  $("#codeChips").innerHTML = chips.length ? chips.map((c) => `<label class="src-${c.src}" title="Nguồn: ${SRC[c.src]}"><input type="checkbox" data-code="${esc(c.code)}" ${c.on ? "checked" : ""}>${esc(c.code)} <small>${SRC[c.src]}</small>${c.src === "paste" ? `<button class="x" data-unpaste="${esc(c.code)}" title="Bỏ mã này">✕</button>` : ""}</label>`).join("")
    : '<span class="hint">Chưa có môn nào – dán bảng/ảnh có mã môn, hoặc chọn kỳ ở tab Lộ trình.</span>';
  const n = REGSET.size; $("#keepRegN").textContent = n ? `(${n} môn)` : "(chưa đọc được từ Edusoft)";
  return chips;
}
$("#codeChips").addEventListener("change", async (e) => {
  const cb = e.target.closest("input[data-code]"); if (!cb) return;
  const off = new Set(S.genOff || []); cb.checked ? off.delete(cb.dataset.code) : off.add(cb.dataset.code);
  S.genOff = [...off]; await save();
});
$("#codeChips").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-unpaste]"); if (!b) return; e.preventDefault();
  S.genExtra = (S.genExtra || []).filter((c) => c !== b.dataset.unpaste); await save(); renderChips();
});
window.IUGen = {   // gọi từ tab Lộ trình: "Xếp lịch kỳ này"
  async useSemester(sem) { S.genSem = sem || ""; S.genOff = []; await save(); renderChips(); document.querySelector('.tab[data-tab="gen"]').click(); status("Đã nạp các môn của " + (typeof rmSemLabel === "function" && sem ? rmSemLabel(sem) : "kỳ tới") + " – bấm “Lấy danh sách lớp” rồi “Xếp lịch”.", "ok"); }
};

// ---- Ô dán: bảng lớp Edusoft → danh sách lớp; chữ/ảnh có mã môn → Môn cần xếp ----
let PASTED_CODES = [];
function showCodes(codes, from) {
  PASTED_CODES = codes;
  $("#codesAdd").hidden = !codes.length;
  $("#codesAdd").textContent = `➕ Thêm ${codes.length} mã vào Môn cần xếp`;
  return codes.length ? `<div>${from}: ${codes.map((c) => "<b>" + esc(c) + "</b>").join(", ")}</div>` : "";
}
function tablePreview() {
  const t = $("#tableBox").value; $("#tableAdd").hidden = true; $("#codesAdd").hidden = true; PASTED_CODES = [];
  if (!t.trim()) { $("#tablePreview").innerHTML = ""; return null; }
  const r = iuParseClassTable(t);
  if (r.count) {
    $("#tableAdd").hidden = false;
    $("#tablePreview").innerHTML = Object.entries(r.pool).map(([c, v]) => `✔ <b>${esc(c)}</b>: ${v.map((x) => esc(x.group + (x.tth ? "-" + x.tth : "") + " " + iuFmtSessions(x.sessions))).join(" | ")}`).join("<br>")
      + r.errors.map((e) => `<div class="e">✖ ${esc(e)}</div>`).join("");
    return r;
  }
  const codes = (globalThis.IUSchedule ? IUSchedule.extractCodes(t) : []).filter(Boolean);
  $("#tablePreview").innerHTML = showCodes(codes, "Mã môn tìm thấy") || '<div class="e">Chưa thấy dòng lớp hay mã môn nào – chép cả dòng lớp (từ cột Mã MH tới cột ST) hoặc dán ảnh chụp.</div>';
  return r;
}
$("#tableBox").addEventListener("input", tablePreview);
$("#tableAdd").onclick = async () => {
  const r = tablePreview(); if (!r || !r.count) return status("Không đọc được lớp nào.", "err");
  const pool = Object.assign((await store.get("eds_pool")) || {}, r.pool);
  await store.set("eds_pool", pool);
  S.genExtra = [...new Set([...(S.genExtra || []), ...Object.keys(r.pool)])]; await save();
  $("#tableBox").value = ""; tablePreview();
  renderPool(); renderChips(); status(`Đã thêm ${r.count} lớp của ${Object.keys(r.pool).length} môn.`, "ok");
};
$("#codesAdd").onclick = async () => {
  if (!PASTED_CODES.length) return;
  S.genExtra = [...new Set([...(S.genExtra || []), ...PASTED_CODES])];
  S.genOff = (S.genOff || []).filter((c) => !PASTED_CODES.includes(c)); await save();
  const n = PASTED_CODES.length; $("#tableBox").value = ""; tablePreview(); renderChips();
  status(`Đã thêm ${n} mã. Bấm “Lấy danh sách lớp” để tìm lớp còn chỗ, rồi “Xếp lịch” – môn đã đăng ký được giữ nguyên.`, "ok");
};
function knownCodes() {   // mã có thật: CTĐT, kế hoạch, danh sách lớp, đã đăng ký
  const k = new Set([...REGSET, ...(S.plan || []).map((c) => c.code), ...Object.keys(POOL || {})]);
  ((CTDT && CTDT.rows) || []).forEach((r) => k.add(r.code));
  if (typeof RM_SEED_CTDT !== "undefined") RM_SEED_CTDT.forEach((r) => k.add(r[0]));
  Object.values((RM && RM.plan) || {}).forEach((l) => (l || []).forEach((c) => k.add(c)));
  return k;
}
async function readImage(file) {
  if (!globalThis.IUOCR) return status("Thiếu bộ đọc ảnh.", "err");
  const bar = $("#ocrBar"), fill = bar.querySelector("i"); bar.hidden = false; fill.style.width = "8%";
  $("#tablePreview").innerHTML = '<div class="muted">Đang đọc ảnh trên máy bạn (không gửi đi đâu)…</div>';
  document.dispatchEvent(new CustomEvent("iu:activity", { detail: { kind: "schedule", active: true } }));
  try {
    const r = await IUOCR.readCodes(file, (p) => { fill.style.width = Math.max(8, Math.min(100, p)) + "%"; }, knownCodes());
    const codes = r.sure;
    $("#tablePreview").innerHTML = (showCodes(codes, "Mã đọc từ ảnh – kiểm tra lại") || '<div class="e">Không đọc ra mã môn chắc chắn. Cắt ảnh gọn phần bảng môn học (hoặc dán chữ) rồi thử lại.</div>')
      + (r.unsure.length ? `<div class="muted sm">Đọc chưa chắc (không thêm): ${r.unsure.map(esc).join(", ")} – nếu đúng, chụp rõ hơn hoặc chép chữ dán vào.</div>` : "");
    document.dispatchEvent(new CustomEvent("iu:activity", { detail: { kind: "schedule", active: false, hint: !!codes.length } }));
  } catch (e) {
    $("#tablePreview").innerHTML = `<div class="e">${esc(e.message || String(e))}</div>`;
    document.dispatchEvent(new CustomEvent("iu:activity", { detail: { kind: "schedule", active: false, error: true } }));
  } finally { bar.hidden = true; fill.style.width = "0"; }
}
const imageOf = (items) => [...(items || [])].map((it) => it.kind === "file" ? it.getAsFile() : it).find((f) => f && /^image\//.test(f.type));
$("#dropZone").addEventListener("paste", (e) => { const f = imageOf(e.clipboardData && e.clipboardData.items); if (f) { e.preventDefault(); readImage(f); } });
$("#dropZone").addEventListener("dragover", (e) => { e.preventDefault(); $("#dropZone").classList.add("over"); });
$("#dropZone").addEventListener("dragleave", () => $("#dropZone").classList.remove("over"));
$("#dropZone").addEventListener("drop", (e) => { e.preventDefault(); $("#dropZone").classList.remove("over"); const f = imageOf(e.dataTransfer && e.dataTransfer.files); if (f) readImage(f); else { const t = e.dataTransfer.getData("text"); if (t) { $("#tableBox").value = t; tablePreview(); } } });
$("#pickImg").onclick = () => $("#imgFile").click();
$("#imgFile").onchange = () => { const f = $("#imgFile").files[0]; if (f) readImage(f); $("#imgFile").value = ""; };

$("#avoidDays").innerHTML = '<span class="muted sm" style="align-self:center">Nghỉ:</span>' + GRID_DAYS.map((d) => `<button data-d="${d}">${d}</button>`).join("");
$("#avoidDays").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset.d; avoid.has(d) ? avoid.delete(d) : avoid.add(d); b.classList.toggle("on"); });
$("#collect").onclick = async () => {
  const codes = renderChips().filter((c) => c.on).map((c) => c.code);
  if (!codes.length) return status("Chưa có môn nào được chọn trong “Môn cần xếp”.", "err");
  if (!hasChrome) return status("(chạy thử ngoài Chrome)", "");
  const r = await chrome.runtime.sendMessage({ type: "iu-arm", mode: "collect", codes, only: true });
  status(r && r.ok ? `Đang lấy lớp của ${codes.length} môn trên Edusoft – xong quay lại đây bấm Xếp lịch.` : (r && r.error) || "Không chạy được.", r && r.ok ? "ok" : "err");
};
// Xoá lớp ở Xếp lịch → đồng bộ kế hoạch đăng ký
async function syncPlanAfterPoolDelete(codes) {
  const hit = codes.filter((c) => (S.plan || []).some((p) => p.code === c) && !REGSET.has(c));
  if (!hit.length) return;
  if ($("#oSyncDel").checked || confirm(`Bỏ luôn ${hit.join(", ")} khỏi kế hoạch đăng ký?\n(OK = bỏ · Cancel = giữ trong kế hoạch)`)) {
    S.plan = S.plan.filter((p) => !hit.includes(p.code)); S.chosen = null; await save(); renderPlan(); renderChosen();
    status(`Đã bỏ ${hit.join(", ")} khỏi kế hoạch đăng ký.`, "ok");
  }
}
$("#clearPool").onclick = async () => { const codes = Object.keys((await store.get("eds_pool")) || {}); await store.del("eds_pool"); renderPool(); $("#genResult").innerHTML = ""; syncPlanAfterPoolDelete(codes); };
$("#generate").onclick = async () => {
  const full = await renderPool();
  if (!Object.keys(full).length) return status("Chưa có danh sách lớp – bấm “Lấy danh sách lớp” hoặc dán bảng lớp trước.", "err");
  const ex = S.excluded || {}, pool = {}, off = new Set(S.genOff || []), notes = [];
  for (const [c, v] of Object.entries(full)) if (!off.has(c) && !doneSet().has(c)) pool[c] = v.filter((x) => !(ex[c] || []).includes(ckey(x)));
  if ($("#oKeepReg").checked) for (const c of REGSET) {   // môn đã lưu trên Edusoft: cố định đúng nhóm đã đăng ký
    const g = regGroupOf(c), live = (full[c] || []).filter((x) => !g || x.group === g);
    const fromPlan = ((S.plan || []).find((p) => p.code === c) || {}).options || [];
    const o = (g && fromPlan.find((x) => x.group === g)) || (!g && fromPlan[0]);
    if (live.length && g) pool[c] = live.map((x) => Object.assign({}, x, { locked: true }));
    else if (o && (o.sessions || []).length) pool[c] = [{ group: o.group, tth: o.tth || "", sessions: o.sessions, classCode: o.classCode || "", cl: "", locked: true }];
    else { delete pool[c]; notes.push(c); }
  }
  const opts = {
    onlyOpen: $("#oOpen").checked, noAdjacent: $("#oAdj").checked, avoidMorning: $("#oMorning").checked, avoidAfternoon: $("#oAfternoon").checked,
    requireClass: $("#oClass").checked ? $("#oClassVal").value.trim() : "", avoidDays: [...avoid], limit: 3000
  };
  const t0 = performance.now();
  lastGen = iuGenerate(pool, opts); lastGen.opts = opts;
  const ms = Math.round(performance.now() - t0), R = lastGen;
  const out = $("#genResult");
  if (R.empty.length) { out.innerHTML = `<div class="warn">Không còn lớp hợp lệ cho: ${R.empty.join(", ")} – nới bớt điều kiện.</div>`; return; }
  if (!R.schedules.length) { out.innerHTML = '<div class="warn">Không có lịch nào không trùng giờ với điều kiện này.</div>'; return; }
  const lockedN = Object.values(pool).filter((v) => v.some((x) => x.locked)).length;
  out.innerHTML = `<div class="sumline">${R.schedules.length}${R.truncated ? "+" : ""} lịch hợp lệ (${ms} ms) · ít ngày học nhất trước${lockedN ? ` · giữ nguyên ${lockedN} môn đã đăng ký` : ""}</div>`
    + (notes.length ? `<div class="warn">Chưa có lịch học của ${notes.map(esc).join(", ")} (đã đăng ký) để kiểm tra trùng – bấm “Lấy danh sách lớp” để lấy.</div>` : "");
  R.schedules.slice(0, 8).forEach((s, idx) => {
    const box = document.createElement("div"); box.className = "res";
    box.innerHTML = `<div class="rh">#${idx + 1} <span class="tag">${s.days} ngày: ${s.dayList.join(", ")}</span><span class="tag">trống ${s.gaps} tiết</span><button class="btn choose sm">✅ Chốt lịch này</button></div>
      <div class="tt"></div><div class="pk">${R.codes.map((c) => `${esc(c)} <b>${esc(s.picks[c].group)}${s.picks[c].tth ? "-" + esc(s.picks[c].tth) : ""}</b>`).join(" · ")}</div>`;
    const blocks = [];
    R.codes.forEach((c, i) => s.picks[c].sessions.forEach(([d, st, l]) => blocks.push({ label: c.replace(/IU$/, "") + "·" + s.picks[c].group + (s.picks[c].tth ? "-" + s.picks[c].tth : ""), title: `${c} nhóm ${s.picks[c].group} ${s.picks[c].lecturer || ""}`, color: COLORS[i % COLORS.length], day: d, start: st, len: l })));
    timetable(box.querySelector(".tt"), blocks);
    box.querySelector("button").onclick = async () => {
      const newPlan = iuScheduleToPlan(s, R.schedules, pool, 2);
      S.plan = newPlan;   // kế hoạch = đúng lịch đã chốt (môn không có trong lịch bị bỏ để tránh trùng giờ)
      S.genOpts = R.opts;
      S.chosen = { n: idx + 1, at: Date.now(), days: s.days, dayList: s.dayList, gaps: s.gaps, codes: R.codes.length,
        summary: R.codes.map((c) => c + " " + s.picks[c].group + (s.picks[c].tth ? "-" + s.picks[c].tth : "")).join(" · ") };
      await save(); renderPlan(); renderChosen();
      document.querySelector('.tab[data-tab="reg"]').click();
      status(`Đã chốt lịch #${idx + 1}. Giờ hẹn giờ đăng ký hoặc bấm Chạy ngay.`, "ok");
    };
    out.appendChild(box);
  });
};

// ---------------- tab Khảo sát (giữ nguyên cách tiện ích qato của bạn) ----------------
const SURVEY_URL = "https://qato.hcmiu.edu.vn/Surveys/Course?surveyID=1";
const SVY_KIND_NAME = { course: "Môn học", service: "Dịch vụ", firstyear: "Năm nhất" };
const svyKinds = () => [["skCourse", "course"], ["skService", "service"], ["skFirst", "firstyear"]].filter(([id]) => $("#" + id).checked).map(([, k]) => k);
// Khoá tân sinh viên hiện tại: năm học bắt đầu tháng 8 → MSSV có 2 số năm = khoá năm nhất (vd ITDSIU26021 → K26)
const freshYY = () => { const d = new Date(); return String((d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1) % 100).padStart(2, "0"); };
const sidYY = (s) => (String(s).toUpperCase().match(/^[A-Z]{4,8}(\d{2})\d{2,4}$/) || [])[1] || "";
let skFirstTouched = false;
function svyUi() {
  const sids = $("#sSid").value.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const fresh = sids.filter((s) => sidYY(s) === freshYY());
  $("#skFirstHint").textContent = fresh.length ? `(${fresh.length === sids.length ? "" : fresh.length + "/" + sids.length + " "}MSSV khoá K${freshYY()} – năm nhất)` : "";
  if (!skFirstTouched && fresh.length) $("#skFirst").checked = true;
  $("#sCourseBox").style.display = $("#skCourse").checked ? "" : "none";
  $("#sParBox").style.display = $("#skCourse").checked ? "" : "none";
  $("#fyFold").style.display = $("#skFirst").checked ? "" : "none";
  const n = [...document.querySelectorAll("#fyCh input:checked")].length;
  $("#fyChN").textContent = `(tối đa 3 · đã chọn ${n})`;
  document.querySelectorAll("#fyCh input").forEach((i) => { i.disabled = !i.checked && n >= 3; });
}
const fyRead = () => ({ ch: [...document.querySelectorAll("#fyCh input:checked")].map((i) => i.value).slice(0, 3), mj: $("#fyMj").value, df: [...document.querySelectorAll("#fyDf input:checked")].map((i) => i.value) });
const fyWrite = (fy) => {
  fy = fy || {};
  document.querySelectorAll("#fyCh input").forEach((i) => { i.checked = (fy.ch || []).includes(i.value); });
  document.querySelectorAll("#fyDf input").forEach((i) => { i.checked = (fy.df || []).includes(i.value); });
  $("#fyMj").value = fy.mj || "";
};
["skCourse", "skService", "skFirst"].forEach((id) => $("#" + id).addEventListener("change", () => { if (id === "skFirst") skFirstTouched = true; svyUi(); }));
$("#sSid").addEventListener("input", svyUi);
document.querySelectorAll("#fyCh input, #fyDf input, #fyMj").forEach((i) => i.addEventListener("change", () => { svyUi(); store.set("iu_svy_fy", fyRead()); }));
async function loadSurvey() {
  const a = (await store.get("autoSurvey")) || {};
  $("#sYear").value = a.year || ""; $("#sSem").value = a.sem || "1";
  $("#sSid").value = [a.sid || IU_DEFAULT_SID, ...((a.active && a.queue) || [])].filter(Boolean).join("\n");
  $("#sPar").value = String(a.par || 2);
  if (Array.isArray(a.kinds) && a.kinds.length) {
    $("#skCourse").checked = a.kinds.includes("course"); $("#skService").checked = a.kinds.includes("service"); $("#skFirst").checked = a.kinds.includes("firstyear"); skFirstTouched = true;
  }
  fyWrite(await store.get("iu_svy_fy"));
  svyUi();
  surveyProgress(a);
}
function svyLogText(a) {
  const by = {};
  (a.log || []).forEach((x) => { (by[x.sid] = by[x.sid] || []).push(`${SVY_KIND_NAME[x.kind] || x.kind}: ${x.n ? (x.kind === "course" ? x.n + " phiếu" : "✓") : (x.note || "không có phiếu")}`); });
  return Object.keys(by).map((s) => `${s} – ${by[s].join(" · ")}`).join("\n");
}
function surveyProgress(a) {
  const el = $("#sProg"); if (!el) return;
  const kinds = Array.isArray(a.kinds) && a.kinds.length ? a.kinds : ["course"];
  const now = a.active && kinds.length > 1 ? ` · phiếu ${SVY_KIND_NAME[kinds[Math.min(a.ki || 0, kinds.length - 1)]]} (${(a.ki || 0) + 1}/${kinds.length})` : "";
  const log = svyLogText(a);
  el.style.whiteSpace = "pre-line";
  el.textContent = a.active ? `Đang chạy: ${a.sid}${now}${(a.queue || []).length ? ` · còn ${a.queue.length} MSSV` : ""}${(a.doneSids || []).length ? ` · đã xong ${a.doneSids.length} MSSV` : ""}${log ? "\n" + log : ""}`
    : (a.doneSids || []).length ? `Lần chạy trước: xong ${a.doneSids.length} MSSV · ${a.doneTotal || 0} phiếu.${log ? "\n" + log : ""}` : "";
  try {   // Cua IU nhận xu cho mỗi phiếu khảo sát xong
    const seen = Number(localStorage.getItem("iu_seen_svy") || "-1"), tot = a.doneTotal || 0;
    if (seen >= 0 && tot > seen) document.dispatchEvent(new CustomEvent("iu:pet-reward", { detail: { kind: "survey", confirmed: true, count: tot - seen } }));
    localStorage.setItem("iu_seen_svy", String(tot));
  } catch (e) {}
}
if (hasChrome) chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.autoSurvey) surveyProgress(ch.autoSurvey.newValue || {}); });
  function surveyByCourse(raw) {
    const entries = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (entries.length > 30) throw new Error('Chỉ nhập tối đa 30 mã môn.');
    const out = {};
    for (const line of entries) {
      const m = /^([a-z]{2,8}\d{2,5}[a-z]{0,4})\s*=\s*([1-5])$/i.exec(line);
      if (!m || Object.hasOwn(out, m[1].toUpperCase())) throw new Error('Mã môn trùng hoặc sai dạng, ví dụ IT079IU = 3.');
      out[m[1].toUpperCase()] = Number(m[2]);
    }
    return out;
  }
$("#sStart").onclick = async () => {
  const year = $("#sYear").value.trim(), sem = $("#sSem").value, par = +$("#sPar").value || 1;
  const sids = [...new Set($("#sSid").value.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
  const kinds = svyKinds();
  if (!kinds.length) return status("Chọn ít nhất một loại phiếu.", "err");
  if (kinds.includes("course") && !/^\d{4}-\d{4}$/.test(year)) return status("Năm học dạng 2026-2027.", "err");
  if (!sids.length) return status("Nhập mã số sinh viên.", "err");
  const bad = sids.filter((x) => !/^[A-Z]{4,8}\d{4,6}$/.test(x));
  if (bad.length) return status("MSSV chưa đúng dạng: " + bad.join(", "), "err");
  if (sids.length !== 1) return status("Mỗi lần chỉ dùng đánh giá của một MSSV.", "err");
  const [sid] = sids, queue = [];
  let surveyRatings;
  try {
    surveyRatings = iuSurveyRatings.validate({ rating: Number($("#sRating").value), agreement: Number($("#sAgreement").value), byCourse: surveyByCourse($("#sByCourse").value), confirmed: $("#sRatingConfirmed").checked });
  } catch (err) { return status(err.message, "err"); }
  const fy = fyRead(), fyApply = kinds.includes("firstyear") && sids.length === 1 && (fy.ch.length || fy.mj || fy.df.length) ? true : false;
  await store.set("iu_svy_fy", fy);
  await store.set("autoSurvey", { surveyRatings, active: true, justFinished: false, year, sem, sid, queue, par, kinds, ki: 0, log: [], fy: fyApply ? fy : null, fyApply, doneSids: [], doneTotal: 0 });
  for (const id of ["sRating", "sAgreement", "sByCourse"]) $("#" + id).value = "";
  $("#sRatingConfirmed").checked = false;
  if (!hasChrome) return;
  const url = kinds[0] === "course" ? SURVEY_URL : "https://qato.hcmiu.edu.vn" + ({ service: "/Surveys/StudentServiceQualitySurvey?surveyID=5", firstyear: "/Surveys/FirstYearSurvey" })[kinds[0]];
  const tabs = await chrome.tabs.query({ url: "https://qato.hcmiu.edu.vn/*" });
  if (tabs.length) { await chrome.tabs.update(tabs[0].id, { active: true }); chrome.tabs.sendMessage(tabs[0].id, { type: "START_AUTO" }).catch(() => chrome.tabs.update(tabs[0].id, { url })); }
  else await chrome.tabs.create({ url });
  const fyNote = kinds.includes("firstyear") && sids.length > 1 && (fy.ch.length || fy.mj || fy.df.length) ? " Câu thông tin năm nhất để trống vì chạy nhiều MSSV." : "";
  status(`Đã bắt đầu trên qato: ${sids.length} MSSV · ${kinds.map((k) => SVY_KIND_NAME[k]).join(" + ")}${kinds.includes("course") ? `, ${par} khung song song` : ""}.${fyNote}`, "ok");
};
$("#sStop").onclick = async () => {
  const a = (await store.get("autoSurvey")) || {}; a.active = false; await store.set("autoSurvey", a);
  if (hasChrome) { const tabs = await chrome.tabs.query({ url: "https://qato.hcmiu.edu.vn/*" }); tabs.forEach((t) => chrome.tabs.sendMessage(t.id, { type: "STOP_AUTO" }).catch(() => {})); }
  status("Đã dừng khảo sát.", "ok");
};

// ---------------- dữ liệu học vụ (đăng ký thật, lộ trình, CTĐT) ----------------
async function loadAcademic() {
  REG = (await store.get("eds_registered")) || {}; REGSET = iuRegisteredSet(REG);
  const seen = (await store.get("eds_cls_seen")) || {}, pool = (await store.get("eds_pool")) || {};
  CLS = {}; for (const [c, v] of Object.entries(seen)) CLS[c] = (v && v.cls) || []; for (const [c, v] of Object.entries(pool)) if (!(CLS[c] || []).length) CLS[c] = v || [];
  RM = (await store.get("iu_roadmap")) || null; CTDT = (await store.get("eds_ctdt")) || null;
}
if (hasChrome) chrome.storage.onChanged.addListener(async (ch, area) => {
  if (area !== "local" || !S) return;
  if (ch.eds_registered || ch.iu_roadmap || ch.eds_ctdt) { await loadAcademic(); renderPlan(); renderChips(); if (ch.eds_registered) rewardCheck(); }
  if (ch.eds_pool) renderPool();
  if (ch.eds_cls_seen || ch.eds_pool) { await loadAcademic(); renderPlan(); }
});
// Cua IU nhận xu khi có môn mới lưu thành công trên Edusoft
function rewardCheck() {
  try {
    const key = "iu_seen_reg_" + (REG.sem || ""), seen = new Set(JSON.parse(localStorage.getItem(key) || "[]"));
    const fresh = [...REGSET].filter((c) => !seen.has(c));
    if (fresh.length && localStorage.getItem(key) !== null) document.dispatchEvent(new CustomEvent("iu:pet-reward", { detail: { kind: "registered", confirmed: true, count: fresh.length } }));
    localStorage.setItem(key, JSON.stringify([...REGSET]));
  } catch (e) {}
}
$("#oSyncDel").addEventListener("change", async () => { S.syncDel = $("#oSyncDel").checked; await save(); });
$("#syncReg").onclick = async () => {
  if (!hasChrome) return status("(chạy thử ngoài Chrome)", "");
  const run = await store.get("eds_run");
  if (run && run.active) return status("IU Helper đang chạy trên Edusoft – đồng bộ sau khi xong.", "err");
  const url = "https://edusoftweb.hcmiu.edu.vn/Default.aspx?page=dkmonhoc";
  await store.set("eds_goto", { url, until: Date.now() + 300000 });   // chưa đăng nhập thì tự đăng nhập rồi quay lại
  const tabs = await chrome.tabs.query({ url: "https://edusoftweb.hcmiu.edu.vn/*" });
  if (tabs.length) await chrome.tabs.update(tabs[0].id, { url, active: true }); else await chrome.tabs.create({ url });
  status("Đã mở trang Đăng ký môn học một lần – IU Helper đọc môn đã lưu rồi tự cập nhật ở đây.", "ok");
};

// ---------------- chung ----------------
document.querySelectorAll(".tab").forEach((t) => t.onclick = async () => {
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === t));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.id === "pane-" + t.dataset.tab));
  document.dispatchEvent(new CustomEvent("iu:tab-change", { detail: { tab: t.dataset.tab } }));
  await store.set("iu_tab", t.dataset.tab);
});
// Sáng/tối, mùa, thú cưng: theme/theme.js + pets/pets.js (IU Helper 3.1)

(async function init() {
  S = Object.assign({}, IU_DEFAULT_SETTINGS, (await store.get("eds_settings")) || {});
  if (!Array.isArray(S.plan)) S.plan = JSON.parse(JSON.stringify(IU_DEFAULT_PLAN));
  $("#requireClass").value = S.requireClass || ""; $("#allowedExtra").value = S.allowedExtra || ""; $("#autoSave").checked = !!S.autoSave; $("#saveEach").checked = S.saveEach !== false;
  $("#startTime").value = S.startTime || "";
  await loadAcademic();
  $("#oSyncDel").checked = !!S.syncDel;
  renderPlan(); renderPool(); renderChosen(); loadSurvey(); renderChips(); rewardCheck();
  if (S.loginUser) $("#cUser").value = S.loginUser; credStatus(); renderReady(); renderReplan();
  const tab = await store.get("iu_tab"); if (tab) { const b = document.querySelector(`.tab[data-tab="${tab}"]`); if (b) b.click(); }
})();

// Tự đăng nhập mọi lúc (mặc định bật)
(async () => {
  const el = document.getElementById("cAlways"); if (!el) return;
  el.checked = (await store.get("iu_autologin")) !== false;
  el.addEventListener("change", async () => { await store.set("iu_autologin", el.checked); status(el.checked ? "Đã bật tự đăng nhập mỗi khi mở Edusoft." : "Đã tắt – chỉ tự đăng nhập khi đăng ký theo hẹn.", "ok"); });
})();
