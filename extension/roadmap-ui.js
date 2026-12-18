// IU Helper – tab 🎓 Lộ trình (dùng roadmap.js + các hàm chung trong popup.js)
(() => {
  let CT = [], REG = { sem: "2026-2", codes: [] }, RM = null, CTAT = 0, REGAT = 0;
  const TAGI = { 1: "★", 2: "☆", x: "⛔" };
  const tcOf = (c) => (CT.find((r) => r.code === c) || {}).tc || 0;
  const nameOf = (c) => (CT.find((r) => r.code === c) || {}).name || c;
  const fmtT = (t) => new Date(t).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

  let targets={},version=0,FROM="";
  // 3.4: thẻ "Gợi ý kỳ sau" (mọi ngành – theo CTĐT đọc từ Edusoft; ẩn với kế hoạch LSCM cố định)
  const KB={retake:"Học lại",late:"Trễ CTĐT",must:"Bắt buộc",el:"Tự chọn",early:"Học sớm"};
  function renderNext(){
    const box=$("#rmNextBox"); box.hidden=legacy()||!CT.length; if(box.hidden)return;
    const A=rmNextAdvice(CT,REG,RM);
    $("#rmNextInfo").textContent=rmSemLabel(A.sem)+" · "+A.tc+"/"+A.cap+" TC";
    $("#rmNext").innerHTML=(A.items.length||A.slots.length)?
      A.items.map(x=>`<div class="nx"><span class="nx-k ${x.kind}">${KB[x.kind]}</span><div><b>${esc(x.code)}</b> ${esc(x.name)} <span class="muted">${x.tc} TC</span><div class="sm muted">${esc(x.why.join(" · "))}</div></div></div>`).join("")+
      A.slots.map(x=>`<div class="nx"><span class="nx-k el">Tự chọn</span><div><b>Nhóm ${esc(x.group)}</b> · ~${x.tc} TC chưa chọn môn<div class="sm">${x.top.length?"Gợi ý: "+x.top.map(o=>`<button class="cc mini2" data-sugone="${esc(x.group)}|${esc(o.code)}" title="${esc(o.why.join(" · "))}">${esc(o.code.replace(/IU$/,""))}</button> ${esc(o.name)}`).join(" · "):"chọn môn ở mục Tự chọn bên dưới"}</div></div></div>`).join("")+
      A.warn.map(w=>`<div class="warn">⚠ ${esc(w)}</div>`).join("")+
      (A.early.length?`<div class="sm" style="margin-top:6px;font-weight:700">Có thể học sớm (nếu trường mở lớp kỳ này):</div>`+A.early.map(x=>`<div class="nx"><span class="nx-k early">Học sớm</span><div style="flex:1"><b>${esc(x.code)}</b> ${esc(x.name)} <span class="muted">${x.tc} TC</span><div class="sm muted">${esc(x.why.join(" · "))}</div></div><button class="btn ghost sm" data-early="${esc(x.code)}" data-s="${esc(A.sem)}">＋ Thêm</button></div>`).join(""):"")+
      `<div class="row"><button class="btn ghost sm" data-gen2="${esc(A.sem)}" title="Nạp các môn gợi ý sang tab Xếp lịch để lấy lớp và xếp lịch">🗓 Xếp lịch ${esc(rmSemLabel(A.sem))}</button></div>`
      :'<div class="hint">Chưa có môn nào để gợi ý cho kỳ sau – mọi môn còn lại đã học, đã đăng ký hoặc chưa đến kỳ.</div>';
  }
  const legacy=()=>rmLegacy(CT,RM);
  const tagOf=c=>rmTag(c,RM.profile,nameOf(c));
  const careers=()=>rmCareers(CT,RM.profile);
  const careerOf=c=>careers().filter(a=>a.courses.includes(c)).map(a=>a.name);
  async function load() {
    const ticket=++version;
    const [ct,reg,old]=await Promise.all(["eds_ctdt","eds_registered","iu_roadmap"].map(k=>store.get(k)));
    if(ticket!==version)return;
    const state=rmReadState(ct,reg,old);
    CT=state.ct; REG=state.reg; RM=state.rm; CTAT=ct?.at||0;REGAT=reg?.at||0;
    if(state.changed && JSON.stringify(old)===JSON.stringify(await store.get("iu_roadmap")) && ticket===version)await saveRM();
  }
  const saveRM=()=>store.set("iu_roadmap",RM);
  const nextSem=s=>s?rmNextSem(s):rmBounds(CT,REG).from;
  const T=()=>targets[RM.target]||targets.normal||targets["2029-09"];
  const capOf=s=>legacy()?RM.caps[s]??T().caps[s]??24:rmCap(RM,s);
  const isDone=c=>!!rmPass(CT.find(r=>r.code===c)||{});
  const isReg=c=>REG.codes.includes(c);
  function align(reset=false) {
    const x=rmRebalance(CT,REG,reset?{...RM,plan:{}}:RM);
    Object.assign(RM,{plan:x.plan,picks:x.picks,notes:x.notes,basis:x.basis});
    if(!legacy())Object.assign(RM,{target:x.target,slots:x.slots});
    return x;
  }
  function renderProfile() {
    $("#rmQ").placeholder=legacy()?"🔎 Tìm môn: mã hoặc tên (vd IS024, data, lean)…":"🔎 Tìm môn theo mã hoặc tên…";
    const old=legacy(),choice=RM.profile!=="none",prof=$("#rmProfileBox");
    if(old)$("#rmSettingsProfile").appendChild(prof);else $("#pane-road .prog").after(prof);
    prof.hidden=false;
    // 3.4: ngoài hồ sơ LSCM cũ, danh sách hướng đi lấy từ chính CTĐT (đếm môn tự chọn khớp từng hướng)
    const dirs=old?[]:rmDirections(CT), hasL=rmOwn(RM_PROFILES,"lscm");
    const opts=old?Object.entries(RM_PROFILES).map(([id,p])=>[id,p.label]):
      [["none","Không gợi ý"],...dirs.filter(d=>d.n||d.id===RM.profile).map(d=>[d.id,d.label+" · "+d.n+" môn tự chọn"]),...(hasL?[["lscm",RM_PROFILES.lscm.label]]:[])];
    $("#rmProfileLabel").textContent=old?"HỒ SƠ MỤC TIÊU":"🧭 HƯỚNG ĐI (xếp hạng môn tự chọn)";
    $("#rmProfile").innerHTML=opts.map(([id,l])=>'<option value="'+esc(id)+'">'+esc(l)+'</option>').join("");
    $("#rmProfile").value=RM.profile;
    const top=dirs.filter(d=>d.n).slice(0,3).map(d=>d.label+" ("+d.n+")").join(", ");
    $("#rmSuggest").textContent=hasL && !choice && rmSeedMatch(CT).ratio>=.6?"CTĐT gần với LSCM. Bạn có thể chọn hồ sơ LSCM → Master kỹ thuật Đức.":
      choice&&RM.profile!=="lscm"?"Gợi ý theo tên môn trong CTĐT của bạn, không thay đổi quy định CTĐT.":!old&&top?"Chọn hướng bạn muốn theo để IU Helper xếp hạng môn tự chọn. Nhiều môn nhất trong CTĐT của bạn: "+top+".":"";
    $("#rmLegacyHelp").hidden=!old;
    $("#rmGeneralHelp").hidden=old;
    $("#rmGeneralHelp").textContent="Bấm môn để lập kế hoạch trên máy. Xanh lá: đã học. Vàng: đã đăng ký. Cam: dự kiến. Hai trạng thái đầu được khóa."+(choice?" ★ ưu tiên · ☆ liên quan.":"");
    $("#groups").classList.toggle("rm-generic",!old);
    $("#rmCareerBox").hidden=!choice;
    $("#rmCareerHint").hidden=!old;
    $("#rmCareerLabel").textContent=old?"🎯 ĐỊNH HƯỚNG NGHỀ 2030–2031":"🎯 ĐỊNH HƯỚNG NGHỀ";
    $("#agreedPlan").hidden=!old;
    $("#rmSummerBox").hidden=old;
    $("#rmSummer").checked=!!RM.summer;
    $("#rmTotal").min=old?100:1;
    $("#rmTotal").max=old?200:500;
    targets=rmTargets(CT,REG,RM);
    if(!rmOwn(targets,RM.target))RM.target=old?"2029-09":"normal";
  }
  function render() {
    $("#pane-road").classList.toggle("rm-empty",!CT.length);
    $("#rmWelcome").hidden=!!CT.length;
    if(!CT.length) { $("#syncInfo").textContent="";return; }
    renderProfile();
    $("#rmRestoreBox").hidden=!RM.pendingRestore;
    const P = rmProgress(CT, REG, RM.plan, RM);
    FROM = rmBounds(CT, REG).from;
    renderNext();
    const pct = (x) => Math.max(0, Math.min(100, (x / (P.total || 1)) * 100));
    $("#pgDone").textContent = P.done + P.reg; $("#pgTotal").textContent = P.total;
    $("#pgPct").textContent = Math.round(pct(P.done + P.reg)) + "%"; $("#pgRing").style.setProperty("--p", pct(P.done + P.reg));
    $("#pgSub").textContent = `Đã học ${P.done} + đăng ký ${REG.sem ? rmSemLabel(REG.sem) : ""} ${P.reg} · còn ${P.left} TC`;
    $("#bDone").style.width = pct(P.done) + "%"; $("#bReg").style.width = pct(P.reg) + "%"; $("#bPlan").style.width = pct(P.plan) + "%";
    $("#lgDone").textContent = P.done; $("#lgReg").textContent = P.reg; $("#lgPlan").textContent = P.plan; $("#lgLeft").textContent = P.unplanned;
    $("#syncInfo").textContent = CTAT ? `CTĐT cập nhật ${fmtT(CTAT)}` + (REGAT ? ` · đăng ký ${fmtT(REGAT)}` : "") : legacy()?"đang dùng dữ liệu mẫu ngày 16/12/2026":"CTĐT trên máy · "+CT.length+" môn";

    // bắt buộc
    const m = P.mand;
    $("#mandInfo").textContent = `${m.done + m.reg}/${m.total} TC (đã học ${m.done}, đăng ký ${m.reg}, kế hoạch ${m.plan})`;
    $("#mandBar").style.width = (((m.done + m.reg) / (m.total || 1)) * 100) + "%";
    $("#mandMissing").innerHTML = P.missingMand.length ? "⚠ Môn bắt buộc chưa xếp: " + P.missingMand.map((r) => `<b>${esc(r.code)}</b>`).join(", ") : "✓ Mọi môn bắt buộc còn lại đều đã có trong kế hoạch.";

    // tự chọn
    $("#elInfo").textContent = `cần ${P.electiveReq} TC`;
    $("#groups").innerHTML = Object.entries(P.groups).map(([g, G]) => {
      const byCount=!!G.count;
      const have=G.done+G.reg+G.plan, ok=byCount?G.haveCount>=G.count:have>=G.req, extra=have-G.req;
      const opts=G.options.slice().sort((a,b)=>({1:0,2:1,"":2,x:3}[tagOf(a.code)] - {1:0,2:1,"":2,x:3}[tagOf(b.code)]));
      const label=byCount?G.haveCount+"/"+G.count+" môn · "+have+" TC"+(ok?" ✓":""):have+"/"+G.req+" TC "+(ok?"✓":"– thiếu "+(G.req-have))+
        (extra>0?'<span class="extra" title="Chọn dư so với yêu cầu nhóm"> +'+extra+' dư</span>':"");
      const src=G.estimated?"Ước lượng – hỏi cố vấn":byCount?"Chọn "+G.count+" môn · TC tạm tính":G.source==="manual"?"Đã chỉnh · xóa số để đặt lại":"Theo CTĐT";
      const title=legacy()?g+" · "+(RM_GROUP_NAMES[g]||""):G.name.includes(g)?G.name:g+" · "+G.name;
      const sug=legacy()||ok?[]:rmElectiveRank(CT,REG,RM,g,FROM).filter(o=>!o.picked&&o.plannable).slice(0,3);
      const sugHtml=sug.length?`<div class="rm-sug"><div class="rm-sug-h"><span>💡 Gợi ý${RM.profile!=="none"&&RM_PROFILES[RM.profile]?" · hướng "+esc(RM_PROFILES[RM.profile].label):""}</span><button class="btn ghost sm" data-sug="${esc(g)}">Chọn theo gợi ý</button></div>${
        sug.map(o=>`<div class="rm-sug-i"><b>${esc(o.code.replace(/IU$/,""))}</b> ${esc(o.name)} · ${o.tc} TC <span class="muted">${esc(o.why.slice(0,3).join(" · "))}</span></div>`).join("")}</div>`:"";
      return `<div class="grp"><div class="grp-h"><span>${esc(title)}</span><span class="${ok?"ok":"need"}">${label}</span></div>
        ${legacy()?"":`<div class="rm-meta"><span class="${G.estimated?"rm-estimate":""}">${esc(src)}</span><label>TC cần <input type="number" min="0" max="999" value="${byCount?"":G.req}" placeholder="${G.req}" data-req="${esc(g)}" aria-label="TC cần nhóm ${esc(g)}"></label></div>`}
        <div class="chips2">${opts.map((r) => { const st = P.status(r), tag = tagOf(r.code), picked = (RM.picks[g] || []).includes(r.code);
          return `<button class="cc ${st === "done" ? "done" : st === "reg" ? "reg" : picked ? "on" : ""} ${tag === "x" ? "x" : ""}" data-g="${esc(g)}" data-c="${esc(r.code)}" title="${esc(r.name)} · ${r.tc} TC${st === "done" ? " · đã học" : st === "reg" ? " · đã đăng ký" : ""}${careerOf(r.code).length ? " · 🎯 " + esc(careerOf(r.code).join(", ")) : ""}">${TAGI[tag] || ""} ${esc(r.code.replace(/IU$/, ""))}</button>`; }).join("")}</div>${sugHtml}</div>`;
    }).join("");

    // định hướng nghề 2030–2031
    const inPlan = new Set(Object.values(RM.plan).flat()), pk = new Set(Object.values(RM.picks).flat());
    const stC = (c) => { const r = CT.find((x) => x.code === c); if (!r) return ""; const s = P.status(r); return s === "done" || s === "reg" ? s : inPlan.has(c) || (r.group && pk.has(c)) ? "plan" : ""; };
    const swap = legacy() && !pk.has("EE049IU") && !inPlan.has("EE049IU") && CT.some((r) => r.code === "EE049IU" && !r.done && !isReg("EE049IU"));
    $("#career").innerHTML = careers().map((a) => { const n = a.courses.filter((c) => stC(c)).length;
      return `<div class="car"><div class="car-h"><b>${esc(a.full)}</b><span class="${n >= a.courses.length - 1 ? "ok" : "need"}">${n}/${a.courses.length} môn</span></div>
        <div class="chips2">${a.courses.map((c) => `<span class="cc ${stC(c) === "done" ? "done" : stC(c) === "reg" ? "reg" : stC(c) ? "on" : ""}" title="${esc(nameOf(c))}">${esc(c.replace(/IU$/, ""))}</span>`).join("")}</div>
        <div class="hint">+ ${esc(a.add)}</div></div>`; }).join("") +
      (swap ? `<div class="warn">💡 Gợi ý: ở nhóm 0505 đổi <b>IT011</b> (Functional Programming) sang <b>EE049</b> (Nhập môn Kỹ thuật điện) – hợp hướng tự động hóa kho hơn. Bấm EE049 ở mục Tự chọn để chọn.</div>` : "");

    // mục tiêu
    $("#target").innerHTML = Object.entries(targets).map(([k, t]) => `<option value="${k}" ${k === RM.target ? "selected" : ""}>${esc(t.label)}</option>`).join("");
    const tg = T(); const sems = rmSemRange(legacy()?nextSem(REG.sem):rmBounds(CT,REG).from, tg.last).filter((s) => !(s.endsWith("-3") && !(tg.caps[s] || (RM.plan[s] || []).length)));
    $("#targetInfo").innerHTML = !legacy() ? "HK1/HK2: tối đa 24 TC mặc định. "+(RM.summer?"Có xếp hè.":"Không xếp hè.")+" Mốc sớm chỉ hiện khi đủ chỗ cho môn bắt buộc và chỗ dự kiến tự chọn. Cần kiểm tra lịch mở lớp." : `Trần tín chỉ gợi ý: ` + sems.map((s) => `${rmSemLabel(s)} <b>${capOf(s)}</b>`).join(" · ") + (tg.thesisAlone ? ` · Thesis học riêng ở ${rmSemLabel(tg.thesis)}` : ` · Thesis học cùng môn khác ở ${rmSemLabel(tg.thesis)}`);

    // kế hoạch từng kỳ
    const allSems = legacy()?(REG.sem?[REG.sem]:[]).concat(rmSemRange(nextSem(REG.sem), [tg.last, ...Object.keys(RM.plan)].sort().pop())):
      [...new Set([...(REG.sem?[REG.sem]:[]), ...Object.keys(RM.plan), ...sems])].sort();
    const planned = new Set(Object.values(RM.plan).flat());
    const pickSet = new Set(Object.values(RM.picks).flat());
    const pool = CT.filter((r) => !rmPass(r) && !isReg(r.code) && (!legacy() || !/^PT\d/.test(r.code) && r.code !== "MP001IU") && !planned.has(r.code) && (!r.group || pickSet.has(r.code)));
    const load = rmPlanLoad(RM.plan, CT);
    let totalPlanned = 0;
    $("#sems").innerHTML = allSems.map((s) => {
      if (s === REG.sem) {
        const tc = REG.codes.reduce((a, c) => a + tcOf(c), 0);
        return `<div class="sem reg"><div class="sem-h">${rmSemLabel(s)} <span class="muted sm">đã đăng ký</span><span class="tc ok">${tc} TC</span></div>
          ${REG.codes.map((c) => `<span class="pc2" title="${esc(nameOf(c))}"><b>${esc(c.replace(/IU$/, ""))}</b><span class="t">${tcOf(c)}</span></span>`).join("")}</div>`;
      }
      const codes = (RM.plan[s] || []).filter((c) => !isDone(c) && !isReg(c));
      const tc = codes.reduce((a, c) => a + tcOf(c), 0); totalPlanned += tc;
      const cap = capOf(s), cls = tc > cap ? "over" : tc && tc >= cap - 3 ? "ok" : "";
      if (s.endsWith("-3") && !codes.length && !(legacy()?T().caps[s]:RM.summer)) return "";
      const slots=legacy()?"":(RM.slots?.[s]||[]).filter(x=>P.missingEl.some(m=>m.group===x.group))
        .map(x=>'<span class="rm-slot">Chọn môn · '+esc(x.group)+' · ~'+esc(x.tc)+' TC</span>').join("");
      return `<div class="sem"><div class="sem-h">${rmSemLabel(s)}${s === tg.thesis ? ' <span class="muted sm">· kỳ Thesis</span>' : ""}<span class="tc ${cls}">${tc} / <input class="cap" type="number" min="0" max="30" value="${cap}" data-s="${s}" title="Trần tín chỉ kỳ này"> TC</span></div>
        ${codes.map((c) => { const r = CT.find((x) => x.code === c) || {}; const n = RM.notes[c];
          return `<span class="pc2 ${r.group ? "el" : ""} ${c === "IS071IU" ? "th" : ""}" title="${esc(r.name || c)}${r.year ? " · CTĐT: " + rmSemLabel(r.year + "-" + r.term) : ""}"><b>${esc(c.replace(/IU$/, ""))}</b><span class="t">${tcOf(c)}</span>${n ? `<span class="n">${esc(n)}</span>` : ""}<button data-rm="${esc(c)}" data-s="${s}" title="Bỏ khỏi kỳ này">✕</button></span>`; }).join("")}
        ${slots}${pool.length ? `<select data-add="${s}"><option value="">＋ thêm môn vào ${rmSemLabel(s)}…</option>${pool.map((r) => `<option value="${esc(r.code)}">${esc(r.code)} · ${esc(r.name)} (${r.tc} TC, CTĐT ${rmSemLabel(r.year + "-" + r.term)})</option>`).join("")}</select>` : ""}
        ${tc > cap ? `<div class="warn">Vượt trần ${tc - cap} TC – chuyển bớt môn sang kỳ khác.</div>` : ""}
        ${codes.length ? `<button class="btn ghost sm semgen" data-gen="${s}" title="Nạp các môn của kỳ này sang tab Xếp lịch để lấy lớp và xếp lịch">🗓 Xếp lịch kỳ này</button>` : ""}</div>`;
    }).join("");
    $("#planSum").textContent = `${totalPlanned} TC trong kế hoạch`;
    const thesisAt = Object.entries(RM.plan).find(([, c]) => c.includes("IS071IU"));
    const warns = [];
    if(!legacy() && Object.entries(RM.plan).some(([s,c])=>s>tg.last && c.length))warns.push("Có kỳ học bù sau mốc dự kiến. Hãy kiểm tra trần, tiên quyết và thời gian mở lớp.");
    if(!legacy() && Object.values(P.groups).some(g=>g.estimated || g.count))warns.push("Tổng TC là dự kiến. Xác nhận các nhóm tự chọn với cố vấn.");
    if (pool.length) warns.push(`Chưa xếp vào kỳ nào: ${pool.map((r) => `<b>${esc(r.code)}</b> (${r.tc})`).join(", ")}`);
    if (P.missingEl.length) warns.push("Thiếu tự chọn: " + P.missingEl.map((x) => `nhóm ${esc(x.group)} còn ${x.count?x.count+" môn":x.need+" TC"} – bấm chọn môn ở mục Tự chọn`).join("; "));
    if (legacy() && thesisAt && Object.entries(RM.plan).some(([s, c]) => s > thesisAt[0] && c.length)) warns.push("Thesis nên ở kỳ cuối cùng.");
    const ip = (RM.plan["2027-3"] || []).includes("IS070IU") && !(isDone("IS069IU") || Object.entries(RM.plan).some(([s, c]) => s < "2027-3" && c.includes("IS069IU")));
    if (legacy() && ip) warns.push("Internship 2 cần làm sau Internship 1.");
    $("#unplanned").innerHTML = warns.map((w) => `<div class="warn">⚠ ${w}</div>`).join("") || `<div class="hint" style="color:var(--green);font-weight:700">${legacy()?"✓ Kế hoạch đủ tín chỉ để tốt nghiệp.":"✓ Đã xếp các môn theo CTĐT. Xác nhận với cố vấn trước khi chốt."}</div>`;

    // thông báo thay đổi
    const lc = RM.lastChange;
    $("#rmChange").innerHTML = lc && !lc.seen ? `<div class="chg"><b>🔄 Kế hoạch đã tự cân lại (${fmtT(lc.at)})</b><ul>${lc.changes.map((x) => `<li>${esc(x)}</li>`).join("") || "<li>Dữ liệu thay đổi nhưng kế hoạch không cần sửa.</li>"}</ul>
      <div class="row"><button class="btn ghost sm" id="rmUndo">↶ Hoàn tác</button><button class="btn pri sm" id="rmSeen">Đã hiểu</button></div></div>` : "";
    search();

    // cài đặt
    $("#rmAuto").checked = RM.auto !== false;
    $("#rmTotal").value = RM.total || "";
    const req=legacy()?Object.assign({},RM_DEFAULT_GROUP_REQ,RM.groupReq||{}):Object.fromEntries(Object.entries(P.groups).map(([g,G])=>[g,G.req]));
    $("#groupReq").innerHTML = Object.keys(req).map((g) => `<label>${esc(g)}<input type="number" min="0" max="30" value="${req[g]}" data-req="${esc(g)}"></label>`).join("");
  }

  // ---- sự kiện ----
  $("#rmRestore").onclick=async()=>{
    if(!RM.pendingRestore||!RM.beforeT1||!confirm("Tôi xác nhận lựa chọn từ lần trước thuộc về tôi. Chỉ phục hồi các môn có trong CTĐT hiện tại."))return;
    const previous=RM.beforeT1;
    RM=rmClean(CT,{...RM,...previous,pendingRestore:false,beforeT1:undefined});
    if(legacy() && !rmOwn(RM_TARGETS,RM.target))RM.target="2029-09";
    align();await saveRM();render();
  };
  $("#rmFresh").onclick=async()=>{RM.pendingRestore=false;delete RM.beforeT1;await saveRM();render();};
  $("#rmProfile").addEventListener("change",async e=>{
    const profile=e.target.value;
    if(!rmOwn(RM_PROFILES,profile))return;
    const was=legacy();
    RM.profile=profile;
    if(!was && legacy()){
      const init=rmDefaultRM(CT,"lscm"), prior={picks:RM.picks,notes:RM.notes,caps:RM.caps,plan:RM.plan,groupReq:RM.groupReq};
      const chosen=Object.values(RM.picks||{}).some(p=>p.length);
      Object.assign(RM,{...init,notes:prior.notes,caps:prior.caps,groupReq:prior.groupReq,beforeLSCM:prior});
      if(chosen){RM.picks=prior.picks;RM.plan=prior.plan;}
      RM.basis=rmBasis(CT,REG);
    } else if(was && !legacy()) {
      Object.assign(RM,RM.beforeLSCM||{picks:{},plan:{},notes:{},caps:{}});
      RM.target="normal";align();
    }
    await saveRM();render();
  });
  $("#rmSummer").addEventListener("change",async e=>{
    if(legacy())return;
    RM.summer=e.target.checked;
    align(true);await saveRM();render();
  });
  async function editRequirement(e) {
    const i=e.target.closest("input[data-req]"); if(!i)return;
    const key=i.dataset.req;
    if(i.value==="")delete RM.groupReq[key];
    else if(i.checkValidity())RM.groupReq[key]=+i.value;
    else {render();return;}
    if(!legacy())align();
    await saveRM();render();
  }
  $("#groups").addEventListener("change",editRequirement);
  $("#groupReq").addEventListener("change",editRequirement);

  $("#groups").addEventListener("click", async (e) => {
    const b = e.target.closest("button.cc"); if (!b || b.classList.contains("done") || b.classList.contains("reg")) return;
    const g = b.dataset.g, c = b.dataset.c, list = (RM.picks[g] = RM.picks[g] || []);
    if (list.includes(c)) { RM.picks[g] = list.filter((x) => x !== c); for (const s of Object.keys(RM.plan)) RM.plan[s] = RM.plan[s].filter((x) => x !== c); }
    else { if (tagOf(c) === "x" && !confirm(`${c} không hợp hướng đi đã chọn. Vẫn chọn?`)) return; list.push(c); }
    if(!legacy())align();
    await saveRM(); render();
  });
  // 3.4: chọn môn tự chọn theo gợi ý (đủ yêu cầu nhóm: số môn hoặc số TC) / chọn một môn gợi ý ở thẻ Kỳ sau
  async function pickSuggested(g, only) {
    const P=rmProgress(CT,REG,RM.plan,RM), G=P.groups[g]; if(!G)return;
    const list=(RM.picks[g]=RM.picks[g]||[]);
    const rank=rmElectiveRank(CT,REG,RM,g,rmBounds(CT,REG).from).filter(o=>!o.picked&&(only?o.ready&&o.code===only:o.plannable));
    let need=G.count?G.needCount:G.req-(G.done+G.reg+G.plan), n=0;
    for(const o of rank){ if(!only&&need<=0)break; list.push(o.code); n++; need-=G.count?1:+o.tc||0; if(only)break; }
    if(!n)return status("Không còn môn đủ điều kiện để gợi ý trong nhóm này.","err");
    align(); await saveRM(); render();
    status(`Đã chọn ${n} môn cho nhóm ${g} và xếp lại kế hoạch. Bấm lại môn ở mục Tự chọn để bỏ.`,"ok");
  }
  $("#groups").addEventListener("click",(e)=>{ const b=e.target.closest("button[data-sug]"); if(b)pickSuggested(b.dataset.sug); });
  $("#rmNext").addEventListener("click",(e)=>{
    const one=e.target.closest("button[data-sugone]");
    if(one){ const [g,c]=one.dataset.sugone.split("|"); return pickSuggested(g,c); }
    const ea=e.target.closest("button[data-early]");
    if(ea){ const c=ea.dataset.early, s0=ea.dataset.s;
      for(const k of Object.keys(RM.plan)) RM.plan[k]=RM.plan[k].filter(x=>x!==c);
      (RM.plan[s0]=RM.plan[s0]||[]).push(c); align(); saveRM().then(render);
      return status(`Đã đưa ${c} vào ${rmSemLabel(s0)}. Bấm ✕ ở thẻ kỳ để bỏ.`,"ok"); }
    const gen=e.target.closest("button[data-gen2]");
    if(gen && window.IUGen){ document.dispatchEvent(new CustomEvent("iu:roadmap-semester")); window.IUGen.useSemester(gen.dataset.gen2); }
  });
  $("#sems").addEventListener("click", async (e) => {
    const g = e.target.closest("button[data-gen]");
    if (g) { if (window.IUGen) { document.dispatchEvent(new CustomEvent("iu:roadmap-semester")); window.IUGen.useSemester(g.dataset.gen); } return; }
    const b = e.target.closest("button[data-rm]"); if (!b) return;
    if(isDone(b.dataset.rm)||isReg(b.dataset.rm))return;
    RM.plan[b.dataset.s] = (RM.plan[b.dataset.s] || []).filter((x) => x !== b.dataset.rm); delete RM.notes[b.dataset.rm];
    await saveRM(); render();
  });
  $("#sems").addEventListener("change", async (e) => {
    const sel = e.target.closest("select[data-add]"), cap = e.target.closest("input.cap");
    if (sel && sel.value) {
      const s = sel.dataset.add;
      if(isDone(sel.value)||isReg(sel.value))return;
      if(!legacy()) {
        const row=CT.find(r=>r.code===sel.value);
        const ready=c=>isDone(c)||isReg(c)||Object.entries(RM.plan).some(([key,codes])=>key<s && codes.includes(c));
        if(!row || (rmPlanLoad(RM.plan,CT)[s]||0)+row.tc>capOf(s) || !rmPre(row,RM).every(ready)){
          render();status("Kỳ này vượt trần hoặc thiếu môn tiên quyết.","err");return;
        }
      } for (const k of Object.keys(RM.plan)) RM.plan[k] = RM.plan[k].filter((x) => x !== sel.value); (RM.plan[s] = RM.plan[s] || []).push(sel.value); delete RM.notes[sel.value]; }
    if (cap) { const v = parseInt(cap.value, 10); if (cap.checkValidity() && !isNaN(v)) { RM.caps[cap.dataset.s] = v; if(!legacy())align(); } }
    await saveRM(); render();
  });
  $("#target").addEventListener("change", async (e) => { RM.target = e.target.value; if(legacy())RM.caps = {};else align(true); await saveRM(); render(); status(`Mục tiêu: ${T().label}. Bấm "Tự xếp lại kế hoạch" để xếp theo mục tiêu này.`, "ok"); });
  $("#autoPlan").onclick = async () => {
    const r = legacy()?rmAutoPlan(CT, REG, RM.picks, RM.target, { ...RM, fromSem: nextSem(REG.sem) }):align(true);
    RM.plan = r.plan; RM.notes = r.notes; RM.basis = rmBasis(CT, REG); await saveRM(); render();
    status(r.unplaced.length ? `Đã xếp, còn ${r.unplaced.length} môn không đủ chỗ: ${r.unplaced.join(", ")} – nâng trần tín chỉ hoặc đổi mục tiêu.` : `Đã xếp lại theo mục tiêu "${T().label}".`, r.unplaced.length ? "err" : "ok");
  };
  $("#agreedPlan").onclick = async () => {
    if(!legacy())return;
    if (!confirm("Thay kế hoạch hiện tại bằng kế hoạch mẫu 4 năm (Thesis riêng HK2 2028–29)?")) return;
    RM.target = "2029-09"; RM.plan = JSON.parse(JSON.stringify(RM_AGREED_PLAN)); RM.picks = JSON.parse(JSON.stringify(RM_DEFAULT_PICKS)); RM.caps = {}; RM.notes = {}; RM.basis = rmBasis(CT, REG);
    await saveRM(); render(); status("Đã đưa về kế hoạch mẫu.", "ok");
  };
  $("#syncCtdt").onclick = async () => {
    if (!hasChrome) return status("(chạy thử ngoài Chrome)", "");
    await chrome.runtime.sendMessage({ type: "iu-sync-ctdt" });
    status("Đang đọc CTĐT trên Edusoft (tab nền, tự đóng khi xong). Chưa đăng nhập thì tab sẽ hiện ra để bạn đăng nhập.", "ok");
    const t0 = Date.now(), timer = setInterval(async () => {
      const ct = await store.get("eds_ctdt");
      if (ct && ct.at > t0) { clearInterval(timer); await load(); render(); status(`Đã cập nhật CTĐT: ${ct.rows.length} môn.`, "ok"); }
      if (Date.now() - t0 > 120000) clearInterval(timer);
    }, 1500);
  };
  $("#rmTotal").addEventListener("change", async (e) => { const v = parseInt(e.target.value, 10); RM.total = isNaN(v) ? undefined : v; await saveRM(); render(); });
  $("#rmExport").onclick = () => {
    const blob = new Blob([JSON.stringify({ roadmap: { ...RM, beforeT1:undefined, pendingRestore:undefined, beforeLSCM:undefined }, ctdt: CT, registered: REG, at: Date.now() }, null, 1)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "iu-helper-lo-trinh.json"; a.click();
  };
  $("#rmImportBtn").onclick = () => $("#rmImport").click();
  $("#rmImport").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!d.roadmap || !d.roadmap.plan) throw 0; if(!CT.length||typeof d.roadmap.plan!=="object")throw 0;
      RM=rmReadState({rows:CT,sem:REG.sem},REG,{...d.roadmap,catalog:undefined,lastChange:undefined}).rm;
      await saveRM(); render(); status("Đã nhập lộ trình.", "ok"); }
    catch (err) { status("File không đúng định dạng lộ trình IU Helper.", "err"); }
  });
  $("#rmCopy").onclick = async () => {
    const P = rmProgress(CT, REG, RM.plan, RM);
    const lines = [`Lộ trình – ${T().label}`, `Đã học ${P.done} + đăng ký ${P.reg} / ${P.total} TC`, `${rmSemLabel(REG.sem)} (đã đăng ký): ${REG.codes.join(", ")}`];
    for (const [s, c] of Object.entries(RM.plan).sort()) { const cc = c.filter((x) => !isDone(x) && !isReg(x)); if (cc.length) lines.push(`${rmSemLabel(s)} (${cc.reduce((a, x) => a + tcOf(x), 0)} TC): ${cc.join(", ")}`); }
    try { await navigator.clipboard.writeText(lines.join("\n")); status("Đã chép lộ trình.", "ok"); } catch (err) { status("Không chép được.", "err"); }
  };

  // ---- tìm môn (giống ô tìm tab của Chrome) ----
  const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  function where(c) {
    const r = CT.find((x) => x.code === c) || {};
    if (rmPass(r)) return { k: "done", t: "đã học" };
    if (isReg(c)) return { k: "reg", t: "đã đăng ký " + rmSemLabel(REG.sem) };
    const s = Object.entries(RM.plan).find(([, cs]) => cs.includes(c));
    if (s) return { k: "plan", t: "kế hoạch " + rmSemLabel(s[0]) };
    if (r.group) return { k: "free", t: `tự chọn ${r.group} · chưa chọn` };
    return { k: "todo", t: "chưa xếp kỳ" };
  }
  function search() {
    const q = norm($("#rmQ").value.trim()), box = $("#rmResults");
    document.querySelectorAll("#groups .cc, #sems .pc2").forEach((el) => {
      const c = el.dataset.c || (el.querySelector("b") || {}).textContent || "";
      const r = CT.find((x) => x.code === c || x.code === c + "IU") || {};
      const hit = q && (norm(r.code || c).includes(q) || norm(r.name).includes(q));
      el.classList.toggle("hit", !!hit); el.classList.toggle("dim", !!q && !hit);
    });
    if (!q) { box.innerHTML = ""; return; }
    const res = CT.filter((r) => (!legacy()||!rmIsPT(r.code)) && (norm(r.code).includes(q) || norm(r.name).includes(q))).slice(0, 12);
    box.innerHTML = res.length ? res.map((r) => { const w = where(r.code), tag = tagOf(r.code);
      return `<div class="sr"><span class="st ${w.k}"></span><div class="sr-m"><b>${esc(r.code)}</b> ${TAGI[tag] || ""} <span class="muted">${r.tc} TC</span><div class="sm">${esc(r.name)}</div><div class="sm muted">${esc(w.t)} · CTĐT ${rmSemLabel(r.year + "-" + r.term)}</div></div>
        <button class="btn ghost sm" data-edu="${esc(r.code)}" title="Mở trang CTĐT trên Edusoft và tô dòng môn này">🔍 Edusoft</button></div>`; }).join("")
      : '<div class="hint">Không có môn nào khớp.</div>';
  }
  async function openEdu(code) {
    if (!hasChrome) return status("(chạy thử ngoài Chrome)", "");
    const run = await store.get("eds_run");
    if (run && run.active) return status("IU Helper đang đăng ký trên Edusoft – mở CTĐT sau khi chạy xong để không chen vào.", "err");
    const url = "https://edusoftweb.hcmiu.edu.vn/Default.aspx?page=ctdtkhoisv#iu-find=" + encodeURIComponent(code || "all");
    await store.set("eds_goto", { url, until: Date.now() + 300000 });   // chưa đăng nhập thì tự đăng nhập rồi quay lại trang này
    const tabs = await chrome.tabs.query({ url: "https://edusoftweb.hcmiu.edu.vn/*" });
    const t = tabs.find((x) => /ctdtkhoisv/i.test(x.url || ""));
    if (t) { await chrome.tabs.update(t.id, { url, active: true }); try { await chrome.windows.update(t.windowId, { focused: true }); } catch (e) {} }
    else await chrome.tabs.create({ url });
  }
  $("#rmQ").addEventListener("input", search);
  $("#rmQ").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.target.value = ""; search(); } if (e.key === "Enter") { const b = $("#rmResults [data-edu]"); if (b) openEdu(b.dataset.edu); } });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-edu]"); if (b) return openEdu(b.dataset.edu);
    if (e.target.id === "rmEduAll") return openEdu("all");
    if (e.target.id === "rmSeen") { RM.lastChange.seen = true; saveRM().then(render); }
    if (e.target.id === "rmUndo" && RM.lastChange && RM.lastChange.prev) {
      Object.assign(RM, rmClean(CT,{...RM,...RM.lastChange.prev})); RM.basis = rmBasis(CT, REG); RM.lastChange = null; saveRM().then(render);
      status("Đã hoàn tác. Kế hoạch giữ như trước khi tự cân lại.", "ok");
    }
  });
  $("#rmAuto").addEventListener("change", async (e) => { RM.auto = e.target.checked; await saveRM(); });
  // dữ liệu Edusoft đổi trong lúc popup đang mở → đọc lại
  if (hasChrome) chrome.storage.onChanged.addListener((ch, area) => {
    if (area === "local" && (ch.eds_registered || ch.eds_ctdt)) { clearTimeout(window.__rmT); window.__rmT = setTimeout(async () => { await load(); render(); }, 400); }
  });


  (async () => { await load(); render(); })();
  window.__rmReload = async () => { await load(); render(); };
})();
