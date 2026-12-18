// IU Helper – Lộ trình tốt nghiệp: tiến độ tín chỉ, môn tự chọn, kế hoạch từng kỳ.
// Dữ liệu CTĐT thật lấy từ Edusoft (trang Xem CTĐT); bản dưới đây chỉ là dữ liệu mẫu ban đầu
// (CTĐT LSCM khóa 2025, đọc ngày 16/12/2026) chỉ dùng để so khớp hoặc cho hồ sơ cá nhân LSCM.

// [mã, TC, năm, học kỳ (1=HK1, 2=HK2, 3=hè), nhóm tự chọn, tên]
const RM_SEED_CTDT = [
  ["PT001IU",3,2025,1,"","Physical Training 1"],["PE015IU",3,2025,1,"","Philosophy of Marxism and Leninism"],["PH013IU",2,2025,1,"","Physics 1"],
  ["EN008IU",2,2025,1,"","Listening AE1"],["EN007IU",2,2025,1,"","Writing AE1"],["PE021IU",3,2025,1,"","General Law"],["MA001IU",4,2025,1,"","Calculus 1"],
  ["PE016IU",2,2025,2,"","Political economics of Marxism and Leninism"],["MA003IU",4,2025,2,"","Calculus 2"],["EN011IU",2,2025,2,"","Writing AE2"],
  ["PH014IU",2,2025,2,"","Physics 2"],["EN012IU",2,2025,2,"","Speaking AE2"],["PE022IU",3,2025,2,"","Engineering Ethics and Critical Thinking"],
  ["PE017IU",2,2025,2,"","Scientific socialism"],["PT002IU",3,2025,2,"","Physical Training 2"],
  ["IS055IU",3,2026,1,"","Principles of Logistics and SCM"],["IS056IU",1,2026,1,"","Introduction to Logistics and SCM"],["IS112IU",4,2026,1,"","Engineering Probability & Statistics"],
  ["IS019IU",3,2026,1,"","Production Management"],["IS115IU",3,2026,1,"","Introduction to computing"],["CH011IU",3,2026,1,"","Chemistry for Engineers"],
  ["MA027IU",2,2026,1,"","Applied Linear Algebra"],["PE018IU",2,2026,2,"","History of Vietnamese Communist Party"],["BA005IU",3,2026,2,"","Financial Accounting"],
  ["IS020IU",3,2026,2,"","Engineering Economy"],["IS103IU",3,2026,2,"","Deterministic models in OR"],["IS074IU",3,2026,2,"","Import-Export Management"],
  ["IS057IU",3,2026,2,"","Warehouse Engineering Management"],["IS069IU",2,2026,3,"","Internship 1"],["MP001IU",0,2026,3,"","Military Education"],
  ["IS110IU",2,2027,1,"","Procurement Management"],["IS023IU",3,2027,1,"","Inventory Management"],["IS073IU",3,2027,1,"0101","Business Law"],
  ["IS031IU",3,2027,1,"0101","Experimental Design"],["IS105IU",3,2027,1,"","Cold Chain Systems"],["IS109IU",2,2027,1,"","Materials Handling Systems"],
  ["IS058IU",3,2027,1,"","Time Series & forecasting techniques"],["IS035IU",3,2027,1,"0101","Systems Engineering"],
  ["IS024IU",3,2027,1,"0101","Probabilistic Models in OR"],["IS113IU",3,2027,1,"0101","Engineering Computing Skills"],
  ["IS091IU",3,2027,1,"","MIS with ERP Application"],["IS078IU",3,2027,2,"","Logistics Engineering & SC Design"],
  ["IS066IU",3,2027,2,"0202","Data mining in Supply Chain"],["IS082IU",3,2027,2,"0202","Retail management"],["IS114IU",3,2027,2,"0202","Scientific Research Writing"],
  ["PE019IU",2,2027,2,"","Ho Chi Minh's Thoughts"],["IS072IU",3,2027,2,"0202","Port planning and operations"],["IS027IU",3,2027,2,"","Scheduling & Sequencing"],
  ["IS065IU",3,2027,2,"","Supply Security and Risk Management"],["IS106IU",3,2027,2,"0202","E-Commerce Systems"],["IS070IU",3,2027,3,"","Internship 2"],
  ["IS063IU",3,2028,1,"0303","Sustainability in Supply Chain"],["IS107IU",3,2028,1,"","Supply Chain Modelling and Simulation"],
  ["IS067IU",3,2028,1,"","International transportation & Logistics"],["IS045IU",3,2028,1,"0303","Leadership"],["IS041IU",3,2028,1,"0303","Lean Production"],
  ["IS062IU",3,2028,1,"","E-Logistics in SCM"],["IS033IU",3,2028,1,"0303","Multi-Criteria Decision Making"],["IS025IU",3,2028,1,"","Quality Management"],
  ["IS100IU",3,2028,1,"0303","Decision Analytics"],["IS092IU",3,2028,1,"0303","Data Collection, Analysis and Applications"],
  ["MAFE308IU",3,2028,2,"0505","Financial Risk Management 1"],["BA119IU",3,2028,2,"0505","Introduction to Macroeconomics"],
  ["ENEE2008IU",3,2028,2,"0505","Environmental Ecology"],["IT120IU",3,2028,2,"0505","Entrepreneurship"],["BA118IU",3,2028,2,"0505","Introduction to Psychology"],
  ["BM033IU",3,2028,2,"0505","IT in the Health Care System"],["BA156IU",3,2028,2,"0505","Human Resources Management"],
  ["IT007UN",3,2028,2,"0505","Skills for Communicating Information"],["BA032IU",3,2028,2,"0505","Sales Management"],["PH047IU",3,2028,2,"0505","Navigation Systems"],
  ["MAFE209IU",3,2028,2,"0505","Financial markets"],["EE049IU",3,2028,2,"0505","Introduction to Electrical Engineering"],["IS083IU",3,2028,2,"","Capstone Design"],
  ["MAFE207IU",3,2028,2,"0505","Decision Making"],["IS026IU",3,2028,2,"","Project Management"],["CE505IU",3,2028,2,"0505","Geotechnics"],
  ["ENEE2001IU",3,2028,2,"0505","Introduction to Environmental Engineering"],["IS096IU",3,2028,2,"0404","Advanced Industrial Big Data Analytics"],
  ["IS093IU",3,2028,2,"","Predictive data analytics and Applications"],["CHE2041IU",3,2028,2,"0505","Mass Transfer Operations"],
  ["BA197IU",3,2028,2,"0505","Introduction to Sociology"],["IT151IU",3,2028,2,"0505","Statistical Methods"],["BA115IU",3,2028,2,"0505","Introduction to Business Administration"],
  ["BA003IU",3,2028,2,"0505","Principles of Marketing"],["IS095IU",3,2028,2,"0404","Industrial Intelligent Systems"],["BA130IU",3,2028,2,"0505","Organizational Behavior"],
  ["MAFE105IU",3,2028,2,"0505","Financial Economics"],["MAFE215IU",3,2028,2,"0505","Financial Management"],["PH027IU",3,2028,2,"0505","Earth Observation and The Environment"],
  ["BA123IU",3,2028,2,"0505","Principles of Management"],["MAFE402IU",3,2028,2,"0505","Portfolio Management"],["IS099IU",3,2028,2,"0404","Industrial & Commercial Data Systems"],
  ["BA117IU",3,2028,2,"0505","Introduction to Microeconomics"],["PH046IU",3,2028,2,"0505","GIS and Spatial Analysis"],["IT011UN",3,2028,2,"0505","Functional Programming"],
  ["IS071IU",10,2029,1,"","Thesis"]
];
// Ghi chú: CTĐT trên Edusoft xếp Thesis ở "2029 kỳ 1"; kế hoạch dưới đây tự đặt Thesis ở kỳ cuối theo mục tiêu.

// Môn đã học tới 16/12/2026 (theo cột "Đã học" của CTĐT – gồm cả kỳ đang học) và môn đã đăng ký HK2 2026–27.
const RM_SEED_DONE = [];   // bản chia sẻ: bấm "Cập nhật từ Edusoft" để lấy môn đã học của bạn
const RM_SEED_REG = { sem: "2026-2", codes: [] };

// Nhãn ưu tiên cho học Master kỹ thuật ở Đức (UDE): 1 = ưu tiên 1, 2 = ưu tiên 2, x = không nên
const RM_TAGS = { IS024IU:1, IS113IU:1, IS035IU:2, IS031IU:2, IS073IU:"x", IS066IU:1, IS114IU:2, IS072IU:2, IS082IU:"x", IS106IU:"x",
  IS041IU:1, IS100IU:1, IS092IU:2, IS033IU:2, IS063IU:2, IS045IU:"x", IS095IU:1, IS096IU:1, IS099IU:2,
  IT151IU:1, IT011UN:1, EE049IU:1, PH046IU:2, IT120IU:"x", IT007UN:"x" };
function rmTagLSCM(code) { if (RM_TAGS[code] !== undefined) return RM_TAGS[code]; return /^(BA|MAFE)/.test(code) ? "x" : ""; }

const RM_GROUP_NAMES = { "0101": "Tự chọn 1 (HK1 năm 3)", "0202": "Tự chọn 2 (HK2 năm 3)", "0303": "Tự chọn 3 (HK1 năm 4)", "0404": "Tự chọn 4 (HK2 năm 4)", "0505": "Tự chọn tự do" };
const RM_DEFAULT_GROUP_REQ = { "0101": 3, "0202": 3, "0303": 3, "0404": 3, "0505": 6 };   // cần xác nhận với cố vấn
// Mảng nghề logistics cần người 2030–2031 (tra cứu 16/12/2026: L.E.K., TMG Intralogistik Kompass, BVL, VDI/IW) → môn HCMIU phục vụ
const RM_CAREER = [{"id": "intra", "name": "Intralogistik/tự động hóa kho", "full": "Intralogistik & tự động hóa kho", "courses": ["IS057IU", "IS109IU", "IS107IU", "IS041IU", "IS095IU", "EE049IU"], "add": "Kiến thức điện – tự động hóa cơ bản (chọn EE049 ở nhóm 0505)"}, {"id": "wms", "name": "WMS/SAP EWM", "full": "WMS / SAP EWM & tích hợp hệ thống kho", "courses": ["IS091IU", "IS062IU", "IS023IU", "IS110IU"], "add": "Học SAP EWM cơ bản (learning.sap.com)"}, {"id": "data", "name": "Dữ liệu/AI/mô phỏng", "full": "Dữ liệu, AI & mô phỏng (digital twin)", "courses": ["IS115IU", "IS058IU", "IS093IU", "IS107IU", "IS024IU", "IS066IU", "IS096IU", "IT151IU"], "add": "Dự án mô phỏng kho bằng SimPy/AnyLogic cho portfolio"}, {"id": "eng", "name": "Kỹ sư kỹ thuật", "full": "Kỹ sư kỹ thuật nói chung", "courses": ["IS109IU", "IS019IU", "IS025IU", "EE049IU"], "add": "Bù Cơ học kỹ thuật nếu nhắm TU Dortmund"}];
const rmCareerOf = (code) => RM_CAREER.filter((a) => a.courses.includes(code)).map((a) => a.name);

const RM_DEFAULT_PICKS = { "0101": ["IS024IU"], "0202": ["IS066IU"], "0303": ["IS041IU"], "0404": ["IS095IU"], "0505": ["EE049IU", "IT151IU"] };

// Kỳ học: id "2027-1" = HK1 năm học 2027–2028; "2027-3" = học kỳ hè của năm học đó
function rmSemLabel(id) { if (!id) return 'Kỳ chưa xác định'; const [y, k] = id.split("-").map(Number); return (k === 3 ? "Hè " : "HK" + k + " ") + y + "–" + String(y + 1).slice(2); }
function rmSemRange(from, to) {
  const out = []; let [y, k] = from.split("-").map(Number); const [ty, tk] = to.split("-").map(Number);
  while (y < ty || (y === ty && k <= tk)) { out.push(y + "-" + k); k++; if (k > 3) { k = 1; y++; } }
  return out;
}

// Mục tiêu tốt nghiệp: kỳ cuối, Thesis học riêng hay chung, trần TC mỗi kỳ
const RM_TARGETS = {
  "2029-04": { label: "Tốt nghiệp ~4/2029 (3,5 năm)", last: "2028-1", thesis: "2028-1", thesisAlone: false,
    caps: { "2026-3": 2, "2027-1": 25, "2027-2": 24, "2027-3": 12, "2028-1": 16 } },
  "2029-09": { label: "Tốt nghiệp ~8–10/2029 (4 năm, Thesis học riêng) (kế hoạch mẫu)", last: "2028-2", thesis: "2028-2", thesisAlone: true,
    caps: { "2026-3": 2, "2027-1": 22, "2027-2": 21, "2027-3": 9, "2028-1": 15, "2028-2": 10 } },
  "2030-04": { label: "Đúng hạn ~4/2030 (4,5 năm)", last: "2029-1", thesis: "2029-1", thesisAlone: true,
    caps: { "2026-3": 2, "2027-1": 21, "2027-2": 21, "2027-3": 6, "2028-1": 18, "2028-2": 15, "2028-3": 6, "2029-1": 10 } }
};
// Kế hoạch mẫu 4 năm (LSCM K25)
const RM_AGREED_PLAN = {
  "2026-3": ["IS069IU"],
  "2027-1": ["IS109IU","IS105IU","IS058IU","IS091IU","IS110IU","IS023IU","IS107IU","IS024IU"],
  "2027-2": ["IS078IU","IS027IU","IS065IU","IS093IU","IS083IU","IS066IU","IS095IU"],
  "2027-3": ["IS070IU","BA005IU","IT151IU"],
  "2028-1": ["IS062IU","IS067IU","IS025IU","IS041IU","IT011UN"],
  "2028-2": ["IS071IU"]
};
const RM_PREREQ = { IS027IU: ["IS103IU"], IS078IU: ["IS103IU"], IS067IU: ["IS103IU"], IS033IU: ["IS103IU"], IS070IU: ["IS069IU"], IS071IU: ["*"] };

function rmSeedCtdt() {
  return RM_SEED_CTDT.map(([code, tc, year, term, group, name]) => ({ code, tc, year, term, group, name, done: RM_SEED_DONE.includes(code) }));
}
const rmIsPT = (c) => /^PT\d/.test(c);            // Giáo dục thể chất – không tính tín chỉ tốt nghiệp

// Tổng hợp tiến độ
function rmProgressLSCM(ctdt, reg, plan, opts) {
  const req = Object.assign({}, RM_DEFAULT_GROUP_REQ, opts.groupReq || {});
  const regSet = new Set((reg && reg.codes) || []);
  const planned = new Set(Object.values(plan || {}).flat());
  const rows = ctdt.filter((r) => !rmIsPT(r.code));
  const mand = rows.filter((r) => !r.group);
  const sum = (a) => a.reduce((s, r) => s + (+r.tc || 0), 0);
  const st = (r) => (r.done ? "done" : regSet.has(r.code) ? "reg" : planned.has(r.code) ? "plan" : "todo");
  const groups = {};
  for (const g of Object.keys(req).concat([...new Set(rows.filter((r) => r.group).map((r) => r.group))])) {
    if (groups[g]) continue;
    const opt = rows.filter((r) => r.group === g);
    groups[g] = { req: req[g] || 0, options: opt,
      done: sum(opt.filter((r) => st(r) === "done")), reg: sum(opt.filter((r) => st(r) === "reg")), plan: sum(opt.filter((r) => st(r) === "plan")) };
  }
  const electiveReq = Object.values(groups).reduce((s, g) => s + g.req, 0);
  const cap = (g) => (x) => Math.min(x, g.req);   // tín chỉ tự chọn chỉ tính tới mức yêu cầu
  const elDone = Object.values(groups).reduce((s, g) => s + cap(g)(g.done), 0);
  const elReg = Object.values(groups).reduce((s, g) => s + Math.min(g.done + g.reg, g.req) - Math.min(g.done, g.req), 0);
  const elPlan = Object.values(groups).reduce((s, g) => s + Math.min(g.done + g.reg + g.plan, g.req) - Math.min(g.done + g.reg, g.req), 0);
  const m = { total: sum(mand), done: sum(mand.filter((r) => st(r) === "done")), reg: sum(mand.filter((r) => st(r) === "reg")), plan: sum(mand.filter((r) => st(r) === "plan")) };
  const total = opts.total || (m.total + electiveReq);
  const done = m.done + elDone, regc = m.reg + elReg, plan2 = m.plan + elPlan;
  const missingMand = mand.filter((r) => st(r) === "todo");
  const missingEl = Object.entries(groups).filter(([, g]) => g.done + g.reg + g.plan < g.req).map(([k, g]) => ({ group: k, need: g.req - g.done - g.reg - g.plan }));
  return { total, done, reg: regc, plan: plan2, left: Math.max(0, total - done - regc), unplanned: Math.max(0, total - done - regc - plan2),
    mand: m, electiveReq, groups, missingMand, missingEl, status: st };
}

// Tự xếp các môn còn lại vào các kỳ theo mục tiêu.
// Ưu tiên đúng kỳ trong CTĐT; nếu kỳ đó nằm sau kỳ cuối của mục tiêu thì kéo lên kỳ cùng loại (HK1/HK2) sớm nhất còn chỗ.
function rmAutoLSCM(ctdt, reg, picks, targetKey, opts = {}) {
  const T = RM_TARGETS[targetKey];
  const from = opts.fromSem || "2026-3";
  const sems = rmSemRange(from, T.last);
  const caps = Object.assign({}, T.caps, opts.caps || {});
  const regSet = new Set((reg && reg.codes) || []);
  const pickSet = new Set(Object.values(picks || {}).flat());
  const plan = Object.fromEntries(sems.map((s) => [s, []]));
  const load = (s) => plan[s].reduce((a, c) => a + ((ctdt.find((r) => r.code === c) || {}).tc || 0), 0);
  const notes = {};
  const todo = ctdt.filter((r) => !r.done && !regSet.has(r.code) && !rmIsPT(r.code) && r.code !== "MP001IU" && (!r.group || pickSet.has(r.code)))
    .sort((a, b) => a.year - b.year || a.term - b.term);
  const thesis = todo.find((r) => r.code === "IS071IU");
  if (thesis && plan[T.thesis]) plan[T.thesis].push(thesis.code);
  const usable = (s) => !(T.thesisAlone && s === T.thesis);
  const fits = (s, r) => load(s) + r.tc <= (caps[s] ?? 24);
  const unplaced = [];
  for (const r of todo) {
    if (r.code === "IS071IU") continue;
    const home = r.year + "-" + r.term;
    let s = sems.includes(home) && usable(home) && fits(home, r) ? home : null;
    if (!s) {
      // cùng loại kỳ (HK1/HK2/hè): ưu tiên kỳ gần kỳ gốc nhất, trước rồi sau
      const same = sems.filter((x) => x.endsWith("-" + r.term) && usable(x) && fits(x, r));
      const before = same.filter((x) => x <= home).reverse(), after = same.filter((x) => x > home);
      s = before[0] || after[0] || null;
      if (s && s !== home) notes[r.code] = s < home ? "kéo sớm" : "lùi kỳ";
    }
    if (!s && r.term !== 3) {   // thử học hè (cần trường mở lớp hè cho K25)
      const sum = sems.filter((x) => x.endsWith("-3") && usable(x) && fits(x, r));
      s = sum[0] || null;
      if (s) notes[r.code] = "học hè";
    }
    if (!s) {               // hết chỗ cùng loại → kỳ chính bất kỳ còn chỗ
      const any = sems.filter((x) => !x.endsWith("-3") && usable(x) && fits(x, r));
      s = any[any.length - 1] || null;
      if (s) notes[r.code] = "khác kỳ CTĐT";
    }
    if (s) plan[s].push(r.code); else unplaced.push(r.code);
  }
  return { plan, notes, unplaced, sems, caps };
}

function rmPlanLoad(plan, ctdt) {
  const out = {};
  for (const [s, codes] of Object.entries(plan)) out[s] = codes.reduce((a, c) => a + ((ctdt.find((r) => r.code === c) || {}).tc || 0), 0);
  return out;
}


// ---------- Tự cân lại khi đăng ký / CTĐT thay đổi ----------
// "Dấu vân tay" của dữ liệu thật: kỳ đăng ký, môn đã đăng ký, môn đã học.
function rmBasis(ctdt, reg) {
  return { sem: (reg && reg.sem) || "", reg: [...((reg && reg.codes) || [])].sort(), done: ctdt.filter(rmPass).map((r) => r.code).sort() };
}
// So sánh "dấu vân tay" theo từng trường – chrome.storage tự xếp lại thứ tự khóa nên KHÔNG so cả chuỗi JSON
function rmSameBasis(a, b) {
  return !!a && !!b && a.sem === b.sem && JSON.stringify(a.reg || []) === JSON.stringify(b.reg || []) && JSON.stringify(a.done || []) === JSON.stringify(b.done || []);
}
const rmNextSem = (s) => { let [y, k] = s.split("-").map(Number); k++; if (k > 3) { k = 1; y++; } return y + "-" + k; };

// Giữ nguyên kế hoạch cũ, chỉ sửa phần bị ảnh hưởng:
//  1) bỏ khỏi kế hoạch môn đã học / đã đăng ký; bỏ các kỳ đã qua (môn chưa học ở kỳ đó → xếp lại)
//  2) môn tự chọn vừa đăng ký mà chưa chọn → tự thêm vào danh sách chọn; nhóm nào đã đủ thì bỏ bớt môn kế hoạch dư
//  3) môn bị huỷ đăng ký / rớt / chưa có kỳ → xếp vào kỳ còn chỗ (đúng kỳ CTĐT → cùng loại kỳ → hè → kỳ chính bất kỳ)
function rmRebalanceLSCM(ctdt, reg, rm, opts = {}) {
  const T = RM_TARGETS[rm.target] || RM_TARGETS["2029-09"];
  const from = rmNextSem((reg && reg.sem) || "2026-2");
  const caps = Object.assign({}, T.caps, rm.caps || {});
  const req = Object.assign({}, RM_DEFAULT_GROUP_REQ, rm.groupReq || {});
  const row = (c) => ctdt.find((r) => r.code === c) || {};
  const tc = (c) => +row(c).tc || 0;
  const regSet = new Set((reg && reg.codes) || []);
  const isOut = (c) => row(c).done || regSet.has(c);
  const old = rm.basis || rmBasis(ctdt, reg);
  const plan = {}, notes = Object.assign({}, rm.notes || {}), picks = JSON.parse(JSON.stringify(rm.picks || {}));
  const changes = [];
  const lbl = (c) => c.replace(/IU$/, "");

  // diff để báo cho người dùng
  const nowB = rmBasis(ctdt, reg);
  const added = nowB.reg.filter((c) => !old.reg.includes(c)), dropped = old.reg.filter((c) => !nowB.reg.includes(c) && !row(c).done);
  const newDone = nowB.done.filter((c) => !old.done.includes(c));
  if (old.sem && nowB.sem && old.sem !== nowB.sem) changes.push(`Sang kỳ đăng ký mới ${rmSemLabel(nowB.sem)}.`);
  if (added.length) changes.push(`Vừa đăng ký thêm: ${added.map(lbl).join(", ")}.`);
  if (dropped.length) changes.push(`Đã bỏ/huỷ đăng ký: ${dropped.map(lbl).join(", ")}.`);
  if (newDone.length) changes.push(`Ghi nhận đã học: ${newDone.length} môn.`);

  // 1) dọn kế hoạch
  for (const [s, codes] of Object.entries(rm.plan || {})) {
    if (s < from) continue;
    plan[s] = codes.filter((c) => !isOut(c));
  }
  for (const s of rmSemRange(from, T.last)) plan[s] = plan[s] || [];

  // 2) tự chọn
  const groupOf = (c) => row(c).group || "";
  for (const c of regSet) { const g = groupOf(c); if (g && !(picks[g] || []).includes(c)) { (picks[g] = picks[g] || []).push(c); changes.push(`Thêm ${lbl(c)} vào nhóm tự chọn ${g} (đã đăng ký).`); } }
  for (const g of Object.keys(picks)) {
    const need = req[g] || 0;
    let have = (picks[g] || []).filter(isOut).reduce((a, c) => a + tc(c), 0);
    const planned = (picks[g] || []).filter((c) => !isOut(c));
    // giữ môn ưu tiên cao trước, bỏ môn ưu tiên thấp khi đã đủ
    const rank = (c) => ({ 1: 0, 2: 1, "": 2, x: 3 }[rmTagLSCM(c)] ?? 2);
    const keep = [];
    for (const c of planned.sort((a, b) => rank(a) - rank(b))) {
      if (have >= need) { picks[g] = picks[g].filter((x) => x !== c); for (const s of Object.keys(plan)) plan[s] = plan[s].filter((x) => x !== c);
        changes.push(`Bỏ ${lbl(c)} khỏi kế hoạch: nhóm ${g} đã đủ ${need} TC.`); }
      else { keep.push(c); have += tc(c); }
    }
  }

  // 3) xếp môn còn thiếu vào chỗ trống
  const sems = Object.keys(plan).sort();
  const load = (s) => plan[s].reduce((a, c) => a + tc(c), 0);
  const usable = (s) => !(T.thesisAlone && s === T.thesis);
  const fits = (s, r) => load(s) + (+r.tc || 0) <= (caps[s] ?? 24);
  const planned = new Set(Object.values(plan).flat());
  const pickSet = new Set(Object.values(picks).flat());
  const todo = ctdt.filter((r) => !isOut(r.code) && !rmIsPT(r.code) && r.code !== "MP001IU" && !planned.has(r.code) && (!r.group || pickSet.has(r.code)))
    .sort((a, b) => a.year - b.year || a.term - b.term);
  const unplaced = [];
  for (const r of todo) {
    let s = null;
    if (r.code === "IS071IU") s = plan[T.thesis] ? T.thesis : sems[sems.length - 1];
    const home = r.year + "-" + r.term;
    if (!s && plan[home] && usable(home) && fits(home, r)) s = home;
    if (!s) {
      const same = sems.filter((x) => x.endsWith("-" + r.term) && usable(x) && fits(x, r));
      const before = same.filter((x) => x <= home).reverse(), after = same.filter((x) => x > home);
      s = before[0] || after[0] || null;
      if (s && s !== home) notes[r.code] = s < home ? "kéo sớm" : "lùi kỳ";
    }
    if (!s && r.term !== 3) { s = sems.find((x) => x.endsWith("-3") && usable(x) && fits(x, r)) || null; if (s) notes[r.code] = "học hè"; }
    if (!s) { const any = sems.filter((x) => !x.endsWith("-3") && usable(x) && fits(x, r)); s = any[any.length - 1] || null; if (s) notes[r.code] = "khác kỳ CTĐT"; }
    if (s) { plan[s].push(r.code); changes.push(`Xếp ${lbl(r.code)} vào ${rmSemLabel(s)}.`); } else unplaced.push(r.code);
  }
  for (const s of Object.keys(plan)) if (!plan[s].length && s.endsWith("-3") && !T.caps[s]) delete plan[s];
  if (unplaced.length) changes.push(`Không còn chỗ cho: ${unplaced.map(lbl).join(", ")} – nâng trần tín chỉ hoặc đổi mục tiêu.`);
  return { plan, picks, notes, changes, unplaced, basis: nowB, changed: !rmSameBasis(old, nowB) };
}
// Kế hoạch mặc định khi chưa có gì lưu
function rmDefaultLSCM() {
  return { target: "2029-09", plan: JSON.parse(JSON.stringify(RM_AGREED_PLAN)), picks: JSON.parse(JSON.stringify(RM_DEFAULT_PICKS)), groupReq: {}, caps: {}, notes: {} };
}

// Gói dữ liệu gửi sang app Wegweiser (lộ trình du học): tiến độ, kế hoạch từng kỳ, mục tiêu tốt nghiệp
function rmPayload(ctdt, reg, rm, meta = {}) {
  const targets = rmTargets(ctdt,reg,rm), T = targets[rm.target] || targets.normal || RM_TARGETS["2029-09"];
  const row = (c) => ctdt.find((r) => r.code === c) || { code: c, name: c, tc: 0 };
  const course = (c) => { const r = row(c); return { code: c, name: r.name || c, tc: +r.tc || 0, group: r.group || "", note: (rm.notes || {})[c] || "" }; };
  const regCodes = (reg && reg.codes) || [];
  const isOut = (c) => row(c).done || regCodes.includes(c);
  const P = rmProgress(ctdt, reg, rm.plan || {}, rm);
  const plan = Object.keys(rm.plan || {}).sort().filter((s) => s > ((reg && reg.sem) || "")).map((s) => {
    const cs = (rm.plan[s] || []).filter((c) => !isOut(c)).map(course);
    return { sem: s, label: rmSemLabel(s), tc: cs.reduce((a, c) => a + c.tc, 0), cap: (rm.caps || {})[s] ?? T.caps[s] ?? null, courses: cs };
  }).filter((x) => x.courses.length);
  const groups = {};
  for (const [g, G] of Object.entries(P.groups)) groups[g] = { name: G.name || RM_GROUP_NAMES[g] || g, req: G.req, done: G.done, reg: G.reg, plan: G.plan, picks: (rm.picks || {})[g] || [] };
  // Các phương án tốt nghiệp khác (để Wegweiser so sánh với lộ trình du học)
  const fromSem = rmBounds(ctdt,reg).from;
  const tcOf = (c) => +row(c).tc || 0;
  const alternatives = Object.keys(targets).map((key) => {
    const TT = targets[key], cur = key === rm.target;
    const pl = cur ? rm.plan || {} : rmAutoPlan(ctdt, reg, rm.picks, key, { ...rm, fromSem }).plan;
    const sems = Object.keys(pl).sort().filter((s) => s >= fromSem).map((s) => ({ sem: s, tc: (pl[s] || []).filter((c) => !isOut(c)).reduce((a, c) => a + tcOf(c), 0) })).filter((x) => x.tc);
    const main = sems.filter((x) => !x.sem.endsWith("-3"));
    const unplaced = cur ? P.unplanned : rmAutoPlan(ctdt, reg, rm.picks, key, { ...rm, fromSem }).unplaced.length;
    return { key, label: TT.label, gradMonth: key, current: cur, sems, maxTc: Math.max(0, ...main.map((x) => x.tc)), heavy: main.filter((x) => x.tc >= 24).length,
      summerTc: sems.filter((x) => x.sem.endsWith("-3")).reduce((a, x) => a + x.tc, 0), unplaced };
  });
  return {
    v: 1, source: "iu-helper", alternatives, version: meta.version || "", at: Date.now(),
    target: { key: rm.target, label: T.label, last: T.last, thesis: T.thesis, thesisAlone: !!T.thesisAlone, gradMonth: rm.target },
    progress: { total: P.total, done: P.done, reg: P.reg, plan: P.plan, left: P.left, unplanned: P.unplanned, mand: P.mand, electiveReq: P.electiveReq,
      missingMand: P.missingMand.map((r) => r.code), missingEl: P.missingEl, groups },
    doneCodes: ctdt.filter((r) => r.done).map((r) => r.code),
    registered: { sem: (reg && reg.sem) || "", label: reg && reg.sem ? rmSemLabel(reg.sem) : "", courses: regCodes.map(course) },
    plan, ctdtAt: meta.ctdtAt || 0, regAt: meta.regAt || 0, lastChange: rm.lastChange ? { at: rm.lastChange.at, changes: rm.lastChange.changes } : null
  };
}


// --- T1: dữ liệu CTĐT. Không gán dữ liệu mẫu cho người dùng mới. ---
const RM_PROFILES = {
  none: { label: "Không gợi ý" },
  lscm: { label: "LSCM → Master kỹ thuật Đức" },
  // 3.4 – hướng đi đa ngành (đọc theo TÊN môn trong CTĐT của chính bạn; chỉ là gợi ý, không đổi quy định CTĐT)
  ai: { label: "Dữ liệu / AI", match: /\b(data\w*|ai|machine learning|deep learning|analytics?|artificial intelligence|big data|mining|statistic\w*|regression|time series|natural language|computer vision|du lieu|tri tue nhan tao|hoc may|thong ke)\b/, near: /\b(probability|optimization|database|visuali[sz]ation|decision support|xac suat|toi uu)\b/ },
  soft: { label: "Phần mềm / Web / Ứng dụng", match: /\b(software|web|mobile|application development|programming|object.oriented|cloud|devops|human.computer|user interface|game|phan mem|lap trinh|ung dung)\b/, near: /\b(database|project management|algorithm\w*|blockchain|information system\w*|co so du lieu)\b/ },
  net: { label: "Mạng / An ninh mạng", match: /\b(network\w*|security|cyber\w*|cryptograph\w*|blockchain|internet of things|iot|wireless|mang may tinh|bao mat|an ninh)\b/, near: /\b(distributed|cloud|operating system\w*|telecommunication\w*|vien thong)\b/ },
  eng: { label: "Kỹ thuật / Sản xuất / Điện – Điện tử", match: /\b(engineering|automation|robotic\w*|ky thuat|manufacturing|production|san xuat|tu dong hoa|co khi|electrical|electronic\w*|embedded|circuit\w*|control|mechanical|signal\w*|microcontroller\w*|dien|dien tu)\b/, near: /\b(mathematics|toan|vat ly|physics|quality|chat luong|cad)\b/ },
  log: { label: "Logistics / Chuỗi cung ứng / Vận hành", match: /\b(logistic\w*|supply chain|operations?|inventory|warehous\w*|transport\w*|port|shipping|import|export|procurement|chuoi cung ung|van tai|kho van)\b/, near: /\b(scheduling|simulation|lean|quality|project management|decision\w*)\b/ },
  biz: { label: "Kinh doanh / Quản trị / Marketing", match: /\b(business administration|marketing|sales|entrepreneur\w*|human resource\w*|strateg\w*|consumer|brand\w*|e.commerce|hospitality|hotel|leadership|organizational|kinh doanh|quan tri|tiep thi|khoi nghiep)\b/, near: /\b(management|business|economics|kinh te|thuong mai|law|luat|communication)\b/ },
  fin: { label: "Tài chính / Kế toán / Kinh tế", match: /\b(financ\w*|accounting|audit\w*|banking|bank|investment\w*|portfolio|risk|econom\w*|tax\w*|tai chinh|ke toan|ngan hang|dau tu|kinh te)\b/, near: /\b(statistic\w*|quantitative|math\w*|thong ke)\b/ },
  bio: { label: "Sinh học / Y sinh / Thực phẩm", match: /\b(bio\w*|molecular|genetic\w*|genomic\w*|cell\w*|microbio\w*|pharma\w*|food|medical|clinical|immun\w*|sinh hoc|y sinh|thuc pham|vi sinh|di truyen)\b/, near: /\b(chemistry|chemical|organic|hoa)\b/ },
  env: { label: "Môi trường / Năng lượng", match: /\b(environment\w*|energy|sustainab\w*|water|waste|climate|renewable|ecolog\w*|moi truong|nang luong|ben vung)\b/, near: /\b(geographic\w*|gis|earth|spatial)\b/ },
  chem: { label: "Hóa học / Vật liệu", match: /\b(chemi\w*|polymer\w*|material\w*|catalys\w*|hoa hoc|vat lieu)\b/, near: /\b(physics|thermodynamic\w*|vat ly)\b/ },
  civil: { label: "Xây dựng / Hạ tầng", match: /\b(civil|construction|structur\w*|geotechni\w*|concrete|building|bridge\w*|xay dung|ket cau)\b/, near: /\b(mechanics|surveying|hydraulic\w*)\b/ },
  soc: { label: "Ngôn ngữ / Xã hội / Truyền thông", match: /\b(english|linguistic\w*|translation|interpret\w*|psycholog\w*|sociolog\w*|communication\w*|media|journalism|literature|cultur\w*|ngon ngu|tam ly|xa hoi|truyen thong)\b/, near: /\b(writing|speaking|ethic\w*|history)\b/ },
  math: { label: "Toán / Tối ưu", match: /\b(mathemati\w*|calculus|algebra|optimi[sz]ation|numerical|discrete|operations research|graph theory|toan|toi uu)\b/, near: /\b(probability|statistic\w*|theory|xac suat)\b/ }
};
if (typeof IU_EDITION !== "undefined" && IU_EDITION === "guest") delete RM_PROFILES.lscm;   // bản khách: không có hồ sơ du học Đức
const rmNorm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase().trim();
const rmOwn = (o,k) => Object.prototype.hasOwnProperty.call(o || {},k);
const rmSemOK = s => /^(?:19|20|21)\d\d-[123]$/.test(s);
const rmHome = r => r.year + "-" + r.term;
const rmNum = (x,d=0) => Number.isFinite(+x) && +x >= 0 ? +x : d;
const rmClone = v => JSON.parse(JSON.stringify(v));
const rmPass = r => r.done && !r.failed;
function rmTag(code, profile = "none", name = "") {
  if (profile === "lscm") return rmTagLSCM(code);
  const p = RM_PROFILES[profile];
  return p && p.match?.test(rmNorm(name)) ? 1 : p && p.near?.test(rmNorm(name)) ? 2 : "";
}
function rmSeedMatch(ct) {
  const byCode = new Map(ct.map(r => [r.code,r]));
  const hit = RM_SEED_CTDT.filter(([c]) => byCode.has(c)).length;
  // Chỉ gợi ý; chế độ cũ đòi hỏi khớp cả CTĐT.
  const exact = byCode.size === RM_SEED_CTDT.length && RM_SEED_CTDT.every(([c,t,y,k,g]) => {
    const r = byCode.get(c);
    return r && +r.tc === t && +r.year === y && +r.term === k && (r.group || "") === g;
  });
  return { exact, ratio: hit / Math.max(1, RM_SEED_CTDT.length) };
}
const rmLegacy = (ct,opts) => opts?.profile === "lscm" && rmSeedMatch(ct).exact;
function rmDefaultRM(ct=[],profile="none") {
  if (rmLegacy(ct,{profile})) return { ...rmDefaultLSCM(),profile };
  return { target:"normal", profile, plan:{}, picks:{}, groupReq:{}, caps:{}, notes:{} };
}
function rmCareers(ct,profile) {
  if (profile === "lscm") {
    const ok = new Set(ct.map(r=>r.code));
    return RM_CAREER.map(a=>({...a,courses:a.courses.filter(c=>ok.has(c)),add:rmSeedMatch(ct).exact?a.add:"Đối chiếu với yêu cầu chương trình."})).filter(a=>a.courses.length);
  }
  if (!RM_PROFILES[profile]?.match) return [];
  return [{full:RM_PROFILES[profile].label,name:RM_PROFILES[profile].label,add:"Gợi ý theo tên môn, không phải điều kiện tốt nghiệp.",courses:ct.filter(r=>rmTag(r.code,profile,r.name)).map(r=>r.code)}];
}
// Giữ nguyên ngữ nghĩa “n môn”: số TC tối thiểu là dự toán, không thay cho kiểm đếm.
function rmGroups(rows,rm={}) {
  const result = Object.create(null);
  for (const r of rows) if (r.group) (result[r.group] ||= { options:[] }).options.push(r);
  for (const [key,g] of Object.entries(result)) {
    const rr=g.options, field=k=>rr.find(r=>r[k])?.[k];
    const when=rr.map(rmHome).filter(rmSemOK).sort();
    const manual=rmOwn(rm.groupReq,key) && Number.isFinite(+rm.groupReq[key]) && +rm.groupReq[key]>=0;
    g.home=when[0] || "";
    g.name=field("groupName") || (field("groupFree") || key==="FREE" ? "Tự chọn tự do" : "Nhóm tự chọn "+key) + (g.home?" · "+rmSemLabel(g.home):"");
    g.count=manual ? 0 : rmNum(field("groupCount"));
    const values=rr.map(r=>rmNum(r.tc)).sort((a,b)=>a-b);
    g.req=manual ? +rm.groupReq[key] : rmNum(field("groupReq")) || values.slice(0,g.count || 1).reduce((a,b)=>a+b,0);
    g.source=manual?"manual":field("groupReq")?"credits":g.count?"courses":"estimate";
    g.estimated=g.source==="estimate";
  }
  return result;
}
function rmProgress(ct,reg,plan={},opts={}) {
  if (rmLegacy(ct,opts)) return rmProgressLSCM(ct,reg,plan,opts);
  const registered=new Set(reg?.codes || []), planned=new Set(Object.values(plan||{}).flat());
  const status=r=>rmPass(r)?"done":registered.has(r.code)?"reg":planned.has(r.code)?"plan":"todo";
  const groups=rmGroups(ct,opts), mandRows=ct.filter(r=>!r.group);
  const sum=rr=>rr.reduce((n,r)=>n+rmNum(r.tc),0);
  const mand={ total:sum(mandRows) }, totals={}, missingEl=[];
  for (const state of ["done","reg","plan"]) {
    totals[state]=mand[state]=sum(mandRows.filter(r=>status(r)===state));
  }
  for (const [key,g] of Object.entries(groups)) {
    let counted=0,credits=0;
    for (const state of ["done","reg","plan"]) {
      const matches=g.options.filter(r=>status(r)===state);
      g[state]=sum(matches);
      const allowed=g.count ? sum(matches.slice(0,Math.max(0,g.count-counted))) : Math.min(g[state],Math.max(0,g.req-credits));
      counted+=matches.length; credits+=allowed; totals[state]+=allowed;
    }
    g.haveCount=counted;
    const remainder=g.options.filter(r=>status(r)==="todo").map(r=>rmNum(r.tc)).sort((a,b)=>a-b);
    g.needCount=Math.max(0,g.count-counted);
    if(g.count) g.req=credits+remainder.slice(0,g.needCount).reduce((a,b)=>a+b,0);
    if(g.needCount || credits<g.req) missingEl.push({group:key,need:g.req-credits,count:g.needCount});
  }
  const electiveReq=Object.values(groups).reduce((n,g)=>n+g.req,0);
  const total=+opts.total>0 ? +opts.total : mand.total+electiveReq, {done,reg:regc,plan:pl}=totals;
  return {total,done,reg:regc,plan:pl,left:Math.max(0,total-done-regc),unplanned:Math.max(0,total-done-regc-pl),mand,electiveReq,groups,missingMand:mandRows.filter(r=>status(r)==="todo"),missingEl,status};
}
// Kỳ chính sắp đăng ký theo lịch HCMIU: tháng 8–1 → HK2 của năm học hiện tại, tháng 2–7 → HK1 năm học sau
function rmUpcoming(now=new Date()) {
  const m=now.getMonth()+1, a=m>=8?now.getFullYear():now.getFullYear()-1;
  return m>=8||m===1 ? a+"-2" : (a+1)+"-1";
}
function rmBounds(ct,reg,now) {
  const homes=ct.map(rmHome).filter(rmSemOK).sort();
  const begin=homes[0]||new Date().getFullYear()+"-1";
  const up=rmUpcoming(now||(typeof RM_NOW!=="undefined"?RM_NOW:undefined));
  // 3.4: chưa đăng ký kỳ này → gợi ý luôn cho kỳ này; chưa đọc được kỳ đăng ký → từ kỳ sắp tới (không xếp vào kỳ đã qua)
  const from=rmSemOK(reg?.sem) && reg.sem>=begin ? ((reg.codes||[]).length ? rmNextSem(reg.sem) : reg.sem):(ct.some(rmPass)&&up>begin?up:begin);
  let last=homes.at(-1)||begin;
  if(last.endsWith("-3"))last=rmNextSem(last);
  return {from,last};
}
function rmCap(rm,s) {
  if (s.endsWith("-3") && !rm.summer) return 0;
  return Math.min(30,rmNum(rm.caps?.[s],s.endsWith("-3")?9:24));
}
function rmPre(r,rm) {
  const raw=r.prereq || r.prerequisites || rm.prereq?.[r.code] || [];
  return Array.isArray(raw) ? raw : String(raw).split(/[,;\s]+/).filter(Boolean);
}
// Tổ hợp tín chỉ ẩn danh: ít TC dư nhất, cùng tổng thì ít ô hơn.
// Duyệt mỗi mức TC một lần cho từng môn. Không ghi mã vào picks/plan.
function rmSlotSizes(sizes, need, count, room) {
  const choices=sizes.filter(n=>n<=room).sort((a,b)=>a-b);
  if(count) return choices.slice(0,count).reverse();
  const best=new Map([[0,[]]]);
  for(const size of choices.reverse()) {
    for(const [sum,pack] of [...best]) {
      if(sum>=need) continue;
      const total=+(sum+size).toFixed(4);
      if(!best.has(total) || best.get(total).length>pack.length+1) best.set(total,[...pack,size]);
    }
  }
  const sums=[...best.keys()].sort((a,b)=>a-b);
  return best.get(sums.find(x=>x>=need) ?? sums.at(-1));
}
function rmSchedule(ct,reg,rm,last) {
  const {from}=rmBounds(ct,reg);
  const sems=rmSemRange(from,last).filter(s=>!s.endsWith("-3") || rm.summer);
  const plan=Object.fromEntries(sems.map(s=>[s,[]])), caps={}, left={}, slots={};
  for (const s of sems) left[s]=caps[s]=rmCap(rm,s);
  const placed=new Map(), known=new Set(reg?.codes || []);
  for(const r of ct) if(rmPass(r)) known.add(r.code);
  const manual=new Map();
  for(const [s,codes] of Object.entries(rm.plan||{})) if(Array.isArray(codes)) for(const c of codes) manual.set(c,s);
  const todo=ct.filter(r=>!known.has(r.code) && (!r.group || rm.picks?.[r.group]?.includes(r.code)))
    .sort((a,b)=>Number(!!b.failed)-Number(!!a.failed) || a.year-b.year || a.term-b.term);
  // Kế hoạch chỉ đọc tập đã đăng ký. Môn tiên quyết phải nằm ở kỳ sớm hơn.
  const ordered=[],visiting=new Set();
  const byCode=new Map(todo.map(r=>[r.code,r]));
  function visit(r) {
    if(!r || visiting.has(r.code)) return;
    visiting.add(r.code); for(const p of rmPre(r,rm))visit(byCode.get(p)); ordered.push(r);
  }
  todo.forEach(visit);
  const deadline=new Map();
  for(const r of ordered.slice().reverse()) {
    const end=deadline.get(r.code)??(sems.length-1);
    for(const c of rmPre(r,rm)) deadline.set(c,Math.min(deadline.get(c)??end,end-1));
  }
  const unplaced=[],notes={...rm.notes};
  for(const r of ordered) {
    const pre=rmPre(r,rm);
    const fits=sems.filter(s=>caps[s]>0 && left[s]>=+r.tc && pre.every(c=>known.has(c) || placed.has(c) && placed.get(c)<s));
    const due=sems[deadline.get(r.code)??sems.length-1];
    const avail=fits.filter(s=>s<=due);
    const choices=avail.length?avail:fits;
    const requested=manual.get(r.code);
    const home=r.failed?from:rmHome(r);
    const s=choices.includes(requested)?requested:choices.find(x=>x>=home) || choices.at(-1);
    if (!s) { unplaced.push(r.code); continue; }
    placed.set(r.code,s); plan[s].push(r.code);left[s]-=+r.tc;
    if(r.failed && !notes[r.code]) notes[r.code]="học lại";
  }
  // Dành chỗ, không tự chọn mã môn. Nhóm tính theo số môn được xử lý riêng.
  const P=rmProgress(ct,reg,plan,rm),unreserved=[];
  for(const miss of P.missingEl) {
    const g=P.groups[miss.group];
    const available=g.options.filter(r=>P.status(r)==="todo").map(r=>rmNum(r.tc));
    let tc=miss.need,count=miss.count;
    for(const size of rmSlotSizes(available,tc,count,Math.max(0,...Object.values(left)))) {
      const fit=sems.filter(s=>caps[s]>0 && left[s]>=size);
      const s=fit.find(x=>x>=g.home)||fit.at(-1);
      if(!s)break;
      (slots[s] ||= []).push({group:miss.group,tc:size}); left[s]-=size;tc-=size;count--;
    }
    if(g.count?count>0:tc>0) unreserved.push(miss.group);
  }
  return {plan,caps,sems,notes,unplaced,unreserved,slots};
}
function rmTargets(ct,reg,rm) {
  if (rmLegacy(ct,rm))return RM_TARGETS;
  const {from,last}=rmBounds(ct,reg);
  const out={};let end=last;
  for(let i=0;i<3;i++) {
    if(i && end<from) break;
    const q=rmSchedule(ct,reg,rm,end);
    const ok=!q.unplaced.length && !q.unreserved.length;
    if(!i||ok) out[i?"early"+i:"normal"]={last:end,caps:q.caps,feasible:ok,label:(i?"Sớm "+i+" kỳ":"Đúng hạn")+" · "+rmSemLabel(end)+(ok?"":" (chưa đủ chỗ / điều kiện)")};
    const [y,k]=end.split("-").map(Number);
    end=k===1?(y-1)+"-2":y+"-1";
  }
  return out;
}
function rmAutoPlan(ct,reg,picks,target,opts={}) {
  if(rmLegacy(ct,opts)) return rmAutoLSCM(ct,reg,picks,target,opts);
  const rm={...opts,picks,plan:{}}, targets=rmTargets(ct,reg,rm);
  return rmSchedule(ct,reg,rm,(targets[target]||targets.normal).last);
}

// Chỉ lưu mã thuộc CTĐT đang hoạt động. Giữ lựa chọn cũ trong bản sao phục hồi.
function rmClean(ct,rm) {
  const byCode=new Map(ct.map(r=>[r.code,r]));
  const out={...rm,picks:{},plan:{},caps:{},notes:{},groupReq:{}};
  if(!rmOwn(RM_PROFILES,out.profile))out.profile="none";
  const groups=new Set(ct.map(r=>r.group).filter(Boolean));
  for(const [g,codes] of Object.entries(rm.picks||{})) if(groups.has(g) && Array.isArray(codes))
    out.picks[g]=[...new Set(codes.filter(c=>byCode.get(c)?.group===g))];
  for(const [s,codes] of Object.entries(rm.plan||{})) if(rmSemOK(s) && Array.isArray(codes))
    out.plan[s]=[...new Set(codes.filter(c=>byCode.has(c)))];
  for(const [c,v] of Object.entries(rm.notes||{})) if(byCode.has(c))out.notes[c]=String(v);
  for(const [g,v] of Object.entries(rm.groupReq||{})) if(groups.has(g) && Number.isFinite(+v) && +v>=0)out.groupReq[g]=+v;
  for(const [s,v] of Object.entries(rm.caps||{})) if(rmSemOK(s) && Number.isFinite(+v) && +v>=0)out.caps[s]=Math.min(30,+v);
  if(!rmLegacy(ct,out) && !/^(normal|early1|early2)$/.test(out.target))out.target="normal";
  return out;
}
function rmRebalance(ct,reg,rm={},opts={}) {
  if(rmLegacy(ct,rm))return rmRebalanceLSCM(ct,reg,rm,opts);
  const cur=rmClean(ct,rm),basis=rmBasis(ct,reg);
  const targets=rmTargets(ct,reg,cur);
  const target=rmOwn(targets,cur.target)?cur.target:"normal";
  let last=targets[target].last;
  let q=rmSchedule(ct,reg,cur,last);
  // Trễ hạn: vẫn xếp các kỳ bù, không lặng lẽ nâng trần hoặc hứa tốt nghiệp.
  if(target==="normal" && (q.unplaced.length||q.unreserved.length)) {
    const {from}=rmBounds(ct,reg);
    if(last<from)last=from;
    for(let i=0;i<8 && (q.unplaced.length||q.unreserved.length);i++) {
      do last=rmNextSem(last);while(last.endsWith("-3"));
      q=rmSchedule(ct,reg,cur,last);
    }
    while(q.sems.length && q.sems.at(-1)>targets.normal.last && !q.plan[q.sems.at(-1)].length && !q.slots[q.sems.at(-1)]) {
      const key=q.sems.pop();delete q.plan[key];delete q.caps[key];
    }
  }
  const changed=!rmSameBasis(rm.basis,basis);
  const changes=[];
  if(changed && rm.basis)changes.push("Đã cập nhật môn đã học và đã đăng ký theo CTĐT.");
  if(q.unplaced.length)changes.push("Kiểm tra trần hoặc tiên quyết: "+q.unplaced.join(", ")+".");
  return {...q,picks:cur.picks,target,changes,basis,changed};
}
function rmCatalog(ct) {
  return JSON.stringify(ct.map(r=>[r.code,r.tc,r.year,r.term,r.group,r.groupReq,r.groupCount,r.failed,rmPre(r,{})]).sort((a,b)=>a[0].localeCompare(b[0])));
}
function rmReadState(snapshot={},registered,saved) {
  const personal=!!(RM_SEED_DONE.length || RM_SEED_REG.codes.length);
  const rows=snapshot?.rows?.length ? snapshot.rows : personal?rmSeedCtdt():[];
  const ct=[...new Map(rows.filter(r=>r && /^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/.test(r.code)).map(r=>[r.code,r])).values()];
  const match=rmSeedMatch(ct);
  const r=registered || (personal && match.exact ? RM_SEED_REG : {});
  const sem=[r.sem,snapshot?.sem].find(rmSemOK)||"";
  const codes=new Set(ct.map(r=>r.code));
  const reg={sem,codes:[...new Set((r.codes||[]).filter(c=>codes.has(c)))]};
  if(!ct.length) return {ct,reg,rm:rmDefaultRM(),changed:false};
  // Không áp hồ sơ LSCM chỉ vì mã ngành có phần giao nhau.
  const old=saved && typeof saved==="object"?saved:{};
  const legacyOwner=match.exact && personal;
  const profile=rmOwn(RM_PROFILES,old.profile)?old.profile:legacyOwner?"lscm":"none";
  const catalog=rmCatalog(ct);
  const former=old.catalog && old.catalog!==catalog;
  // 3.2.1 không cấp danh tính đáng tin cậy. Không phán đoán người dùng từ mã môn.
  // Phiên bản CTĐT mới: đề nghị phục hồi riêng thay vì áp ngầm ghi chú/picks.
  const revision=Number(snapshot?.at)||0;
  const fresh=!!old.catalog && (former || revision!==Number(old.ctdtAt||0) ||
    JSON.stringify(old.basis?.done||[])!==JSON.stringify(rmBasis(ct,reg).done));
  const stale=fresh && !(personal && match.exact && old.profile==="lscm");
  const prev=stale?{}:old;
  const def=rmDefaultRM(ct,stale?"none":profile);
  const result=rmClean(ct,{...def,...prev,profile:def.profile});
  const legacy=rmLegacy(ct,result);
  if(legacy && !rmOwn(RM_TARGETS,result.target)) result.target=def.target;
  const basis=rmBasis(ct,reg),initial=!old.catalog;
  const changed=initial || stale || former || (result.auto!==false && !rmSameBasis(result.basis,basis));
  if(!changed)return {ct,reg,rm:result,changed:false};
  const backup={plan:old.plan,picks:old.picks,notes:old.notes,caps:old.caps,groupReq:old.groupReq,target:old.target,auto:old.auto,profile:old.profile,total:old.total,summer:old.summer};
  if(stale && old.plan) {
    const manual=Object.keys(old.notes||{}).length || Object.values(old.picks||{}).flat().length ||
      Object.keys(old.caps||{}).length || Object.keys(old.groupReq||{}).length ||
      (old.profile && old.profile!=="none") || old.total || old.summer || old.auto===false || old.target!=="normal";
    const previousCodes=new Set(Object.values(old.plan).flat().concat(Object.values(old.picks||{}).flat()));
    result.beforeT1=manual || !old.beforeT1 ? backup : old.beforeT1;
    result.pendingRestore=!!(manual || old.pendingRestore) &&
      (!previousCodes.size || [...previousCodes].some(c=>codes.has(c)));
  } else if(initial && old.plan)result.beforeT1=backup;
  if(former)delete result.lastChange;
  result.catalog=catalog;
  result.ctdtAt=revision;
  if(!legacy && result.summer===undefined)result.summer=Object.entries(result.caps).some(([s,v])=>s.endsWith("-3") && v>0);
  const needsPlan=legacy?result.auto!==false && result.basis && !rmSameBasis(result.basis,basis):
    (result.auto!==false || !prev.plan || former);
  if(needsPlan){
    const before={plan:result.plan,picks:result.picks,notes:result.notes,basis:result.basis};
    const x=rmRebalance(ct,reg,result);
    Object.assign(result,{plan:x.plan,picks:x.picks,notes:x.notes});
    if(!legacy)Object.assign(result,{target:x.target,slots:x.slots});
    if(x.changes.length && (!initial || (legacy && old.basis)) && !former)result.lastChange={at:Date.now(),changes:x.changes,prev:before,seen:false};   // nâng cấp từ 3.2.x mà kế hoạch đổi thật → vẫn báo + cho hoàn tác
  }
  result.basis=basis;
  return {ct,reg,rm:result,changed:true};
}

// ---- 3.4: hướng đi + gợi ý tự chọn + gợi ý kỳ sau (mọi ngành; không dùng cho kế hoạch LSCM cũ) ----
// Đếm môn tự chọn CHUYÊN NGÀNH (không tính nhóm tự chọn tự do) khớp từng hướng; xếp theo môn tự chọn + cả CTĐT
function rmDirections(ct) {
  // nhóm trộn nhiều ngành (≥ 4 tiền tố mã, vd 0505 của LSCM gồm BA/MAFE/IT/PH…) là tự chọn tự do – không tính vào hướng đi
  const pre = c => (String(c).match(/^[A-Z]+/) || [""])[0], by = {};
  for (const r of ct) if (r && r.group) (by[r.group] = by[r.group] || new Set()).add(pre(r.code));
  const el = ct.filter(r => r && r.group && !r.groupFree && r.group !== "FREE" && by[r.group].size < 4);
  return Object.entries(RM_PROFILES).filter(([, p]) => p.match)
    .map(([id, p]) => ({ id, label: p.label, n: el.filter(r => p.match.test(rmNorm(r.name))).length, all: ct.filter(r => p.match.test(rmNorm(r.name))).length }))
    .sort((a, b) => (2 * b.n + b.all / 2) - (2 * a.n + a.all / 2) || b.n - a.n);
}
function rmElectiveRank(ct, reg, rm, g, from) {
  const regSet = new Set((reg && reg.codes) || []), byCode = new Map(ct.map(r => [r.code, r]));
  const picks = new Set(((rm && rm.picks) || {})[g] || []);
  const ready = c => { const r = byCode.get(c); return !r || rmPass(r) || regSet.has(c); };
  const dir = RM_PROFILES[(rm && rm.profile) || "none"] || {};
  const unlock = c => ct.filter(r => !rmPass(r) && rmPre(r, rm || {}).includes(c)).length;
  // tiên quyết là môn BẮT BUỘC (hoặc tự chọn đã chọn) trong CTĐT → sẽ học trước đó, kế hoạch tự xếp sau → vẫn chọn được cho cả lộ trình
  const allPicked = new Set(Object.values((rm && rm.picks) || {}).flat());
  const willTake = c => { const r = byCode.get(c); return !!r && (!r.group || allPicked.has(c)); };
  return ct.filter(r => r.group === g && !rmPass(r) && !regSet.has(r.code)).map(r => {
    const n = rmNorm(r.name), why = [], pre = rmPre(r, rm || {}).filter(c => !ready(c));
    const plannable = pre.every(willTake);
    let score = 0;
    if (dir.match && dir.match.test(n)) { score += 3; why.push("hợp hướng " + dir.label); }
    else if (dir.near && dir.near.test(n)) { score += 1; why.push("gần hướng " + dir.label); }
    if (!pre.length) score += 1;
    else if (plannable) { score -= 0.5; why.push("học sau " + pre.join(", ")); }
    else { score -= 2; why.push("cần học trước " + pre.join(", ")); }
    const home = rmHome(r);
    if (rmSemOK(home) && from) { if (home <= from) { score += 1; why.push("CTĐT xếp " + rmSemLabel(home)); } else why.push("CTĐT xếp " + rmSemLabel(home)); }
    const u = unlock(r.code); if (u) { score += 0.5; why.push("mở khoá " + u + " môn sau"); }
    if (picks.has(r.code)) why.unshift("bạn đã chọn");
    return { code: r.code, name: r.name, tc: r.tc, score, why, picked: picks.has(r.code), ready: !pre.length, plannable };
  }).sort((a, b) => (b.picked - a.picked) || b.score - a.score || (rmHome(byCode.get(a.code)) < rmHome(byCode.get(b.code)) ? -1 : 1) || a.code.localeCompare(b.code));
}
function rmNextAdvice(ct, reg, rm) {
  const { from } = rmBounds(ct, reg);
  const regSet = new Set((reg && reg.codes) || []), byCode = new Map(ct.map(r => [r.code, r]));
  const sems = Object.keys(rm.plan || {}).filter(s => s >= from && ((rm.plan[s] || []).length || (rm.slots && (rm.slots[s] || []).length))).sort();
  const sem = sems[0] || from;
  const dir = RM_PROFILES[rm.profile || "none"] || {};
  const unlock = c => ct.filter(r => !rmPass(r) && rmPre(r, rm).includes(c)).length;
  const items = (rm.plan[sem] || []).map(c => byCode.get(c)).filter(r => r && !rmPass(r) && !regSet.has(r.code)).map(r => {
    const why = [], n = rmNorm(r.name), home = rmHome(r);
    let kind = r.group ? "el" : "must";
    if (r.failed) { why.push("học lại (đã rớt)"); kind = "retake"; }
    if (r.group) why.push(dir.match && dir.match.test(n) ? "tự chọn hợp hướng " + dir.label : "tự chọn nhóm " + r.group);
    else if (rmSemOK(home)) why.push(home < sem ? "trễ so với CTĐT (" + rmSemLabel(home) + ")" : home === sem ? "đúng kỳ trong CTĐT" : "học sớm (CTĐT " + rmSemLabel(home) + ")");
    const u = unlock(r.code); if (u) why.push("mở khoá " + u + " môn sau");
    if (home < sem && !r.group && kind !== "retake") kind = "late";
    return { code: r.code, name: r.name, tc: r.tc, kind, why };
  }).sort((a, b) => ({ retake: 0, late: 1, must: 2, el: 3 }[a.kind] - { retake: 0, late: 1, must: 2, el: 3 }[b.kind]));
  const slots = ((rm.slots && rm.slots[sem]) || []).map(x => ({ group: x.group, tc: x.tc, top: rmElectiveRank(ct, reg, rm, x.group, sem).filter(o => !o.picked && o.ready).slice(0, 3) }));
  const tc = items.reduce((a, x) => a + (+x.tc || 0), 0) + slots.reduce((a, x) => a + (+x.tc || 0), 0);
  const cap = rmCap(rm, sem), warn = [];
  if (tc > cap) warn.push("Vượt trần " + (tc - cap) + " TC.");
  // Kỳ nhẹ: môn bắt buộc của kỳ sau đã đủ tiên quyết (đã học / đã đăng ký) – học sớm được nếu trường mở lớp
  const early = [];
  if (!sem.endsWith("-3") && tc < 18) {
    const planned = new Set(Object.values(rm.plan || {}).flat().filter(c => (rm.plan[sem] || []).includes(c)));
    let room = cap - tc;
    const late = /internship|thuc tap|thesis|khoa luan|luan van|capstone|do an tot nghiep|graduation|tot nghiep/;   // thực tập, luận văn: không gợi ý học sớm
    for (const r of ct.filter(r => !r.group && !rmPass(r) && !regSet.has(r.code) && !planned.has(r.code) && rmSemOK(rmHome(r)) && rmHome(r) > sem && rmNum(r.tc) <= 6 && !late.test(rmNorm(r.name)))
      .sort((a, b) => (rmHome(a) < rmHome(b) ? -1 : rmHome(a) > rmHome(b) ? 1 : 0) || unlock(b.code) - unlock(a.code) || a.code.localeCompare(b.code))) {
      if (early.length >= 3 || room <= 0) break;
      const pre = rmPre(r, rm);
      if (!pre.every(c => { const x = byCode.get(c); return !x || rmPass(x) || regSet.has(c); }) || +r.tc > room) continue;
      const why = ["CTĐT xếp " + rmSemLabel(rmHome(r))]; if (pre.length) why.push("đã đủ " + pre.join(", "));
      const u = unlock(r.code); if (u) why.push("mở khoá " + u + " môn sau");
      early.push({ code: r.code, name: r.name, tc: r.tc, kind: "early", why }); room -= +r.tc;
    }
  }
  if (tc && tc < 14 && !sem.endsWith("-3")) warn.push("Kỳ này hơi nhẹ (" + tc + " TC)" + (early.length ? " – xem môn có thể học sớm bên dưới." : " – có thể thêm tự chọn."));
  return { sem, items, slots, tc, cap, warn, early };
}

if (typeof module !== "undefined") module.exports = { RM_CAREER, rmCareerOf, RM_SEED_CTDT, RM_SEED_DONE, RM_SEED_REG, RM_TAGS, RM_TARGETS, RM_AGREED_PLAN, RM_DEFAULT_PICKS,
  RM_DEFAULT_GROUP_REQ, RM_GROUP_NAMES, RM_PREREQ, rmTag, rmSemLabel, rmSemRange, rmSeedCtdt, rmProgress, rmAutoPlan, rmPlanLoad, rmBasis, rmSameBasis, rmRebalance, rmDefaultRM, rmPayload, RM_PROFILES, rmGroups, rmReadState, rmTargets, rmLegacy, rmClean, rmSeedMatch, rmBounds, rmCap, rmCareers, rmPre, rmCatalog, rmDirections, rmElectiveRank, rmNextAdvice, rmUpcoming };
